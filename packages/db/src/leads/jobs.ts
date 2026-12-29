/** Worker jobs: reply-limit checks, follow-up reminders, and the payload for syncing a lead back to its site. */
import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, ne, notInArray, or } from "drizzle-orm";
import * as schema from "../schema/index";
import { filterCanSee } from "./access";
import type { Db } from "../index";
import {
  addEvent,
  adminIds,
  assignLead,
  availableRotation,
  createNotification,
  displayName,
  getLeadSettings,
  leadLabel,
  leadSummary,
  leadUrl,
  missRecipients,
  newEffects,
  pickNext,
  type Effects,
  type Lead,
} from "./core";

const CLOSED = ["won", "lost"] as const;

/** Tap to call: nobody is on the phone with this customer right now. The reply limit waits for the call to end. */
const notOnCall = (now: Date) => or(isNull(schema.leads.callDueAt), lte(schema.leads.callDueAt, now));

/** Leads past their reply limit. Safe to run from several workers (row locks, skip locked). */
export async function processDueLeads(db: Db, now = new Date()): Promise<Effects & { processed: number }> {
  const fx = newEffects();
  let processed = 0;
  await db.transaction(async (tx) => {
    const due = (await tx
      .select()
      .from(schema.leads)
      .where(
        and(
          eq(schema.leads.timed, true),
          isNull(schema.leads.firstReplyAt),
          isNull(schema.leads.deletedAt),
          lte(schema.leads.nextMissCheckAt, now),
          notOnCall(now),
          notInArray(schema.leads.status, [...CLOSED]),
        ),
      )
      .orderBy(asc(schema.leads.nextMissCheckAt))
      .limit(50)
      .for("update", { skipLocked: true })) as Lead[];

    for (const lead of due) {
      processed++;
      const settings = await getLeadSettings(tx, lead.organizationId);
      const source = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
      const minutes = Math.round((now.getTime() - lead.receivedAt.getTime()) / 60000);
      const before = await displayName(tx, lead.assignedTo);

      let current = lead;
      let movedTo: string | null = null;
      let freshDue: Date | null = null;
      // Each person on shift in the rotation gets one turn; after that the lead stays where it is (admins keep getting alerts).
      const rotation = settings.reassignOnMiss && source ? await availableRotation(tx, source, settings, now) : [];
      if (settings.reassignOnMiss && source && lead.missCount + 1 < rotation.length) {
        const next = await pickNext(tx, source, settings, lead.assignedTo, now);
        if (next) {
          // The next person gets a full reply limit of their own (QA 2026-12-09: it used to arrive already late).
          freshDue = new Date(now.getTime() + settings.replyLimitMinutes * 60000);
          [current] = (await tx.update(schema.leads).set({ replyDueAt: freshDue }).where(eq(schema.leads.id, lead.id)).returning()) as [Lead];
          current = await assignLead(tx, fx, current, next, { label: "Reply limit", reason: "reassigned_after_miss" });
          movedTo = await displayName(tx, next);
        }
      }

      [current] = (await tx
        .update(schema.leads)
        .set({
          missedAt: lead.missedAt ?? now,
          missCount: lead.missCount + 1,
          // Moved: watch the new person's limit. Not moved: repeat the alert if the org asked for it.
          nextMissCheckAt: freshDue ?? (settings.repeatEveryMinutes ? new Date(now.getTime() + settings.repeatEveryMinutes * 60000) : null),
        })
        .where(eq(schema.leads.id, lead.id))
        .returning()) as [Lead];
      await addEvent(tx, lead, "missed", {
        actorLabel: "Reply limit",
        data: { minutes, limit: settings.replyLimitMinutes, assignee: before, movedTo, count: lead.missCount + 1 },
      });

      const who = before ? `with ${before}` : "unassigned";
      const body = `${leadSummary(lead)} — ${who}, no reply after ${minutes} min${movedTo ? `. Moved to ${movedTo}.` : "."}`;
      for (const uid of await missRecipients(tx, settings, lead)) {
        fx.notifications.push(
          await createNotification(tx, {
            organizationId: lead.organizationId,
            userId: uid,
            kind: "lead.missed",
            priority: "high",
            title: `Past reply limit · ${leadLabel(lead)}${source ? ` · ${source.short}` : ""}`,
            body,
            url: leadUrl(lead),
          }),
        );
      }
      fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
    }
  });
  return { ...fx, processed };
}

/** How long before the reply limit the assignee gets the "N min left to reply" push (design MLeadPush). */
export const WARN_BEFORE_MINUTES = 5;

/**
 * "5 min left to reply" — one push to the person the lead is with, 5 minutes before the reply limit (and before each
 * repeat check when the org repeats alerts). Doesn't change the limit, reassignment or the admin alerts.
 * Skipped when the lead is unassigned (admins already got the new-lead alert) or the person got it less than
 * 5 minutes before the deadline (their new-lead push already says when to reply by).
 */
export async function processReplyWarnings(db: Db, now = new Date()): Promise<Effects & { warned: number }> {
  const fx = newEffects();
  let warned = 0;
  const soon = new Date(now.getTime() + WARN_BEFORE_MINUTES * 60000);
  await db.transaction(async (tx) => {
    const due = (await tx
      .select()
      .from(schema.leads)
      .where(
        and(
          eq(schema.leads.timed, true),
          isNull(schema.leads.firstReplyAt),
          isNull(schema.leads.deletedAt),
          isNotNull(schema.leads.assignedTo),
          gt(schema.leads.nextMissCheckAt, now),
          notOnCall(now),
          lte(schema.leads.nextMissCheckAt, soon),
          or(isNull(schema.leads.warnedForAt), ne(schema.leads.warnedForAt, schema.leads.nextMissCheckAt)),
          notInArray(schema.leads.status, [...CLOSED]),
        ),
      )
      .limit(50)
      .for("update", { skipLocked: true })) as Lead[];

    for (const lead of due) {
      const deadline = lead.nextMissCheckAt!;
      await tx.update(schema.leads).set({ warnedForAt: deadline }).where(eq(schema.leads.id, lead.id));
      // Got it inside the last 5 minutes (e.g. just reassigned): the assignment push already covers it.
      if (lead.assignedAt && lead.assignedAt.getTime() > deadline.getTime() - WARN_BEFORE_MINUTES * 60000) continue;
      const settings = await getLeadSettings(tx, lead.organizationId);
      const source = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
      const left = Math.max(1, Math.round((deadline.getTime() - now.getTime()) / 60000));
      const at = deadline.toLocaleTimeString("en-IN", { timeZone: settings.timezone || "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).replace(/\s?(am|pm)$/i, (_, x: string) => ` ${x.toUpperCase()}`);
      const then = settings.reassignOnMiss ? `will move to the next person at ${at}` : `— the reply limit ends at ${at} and admins are alerted`;
      fx.notifications.push(
        await createNotification(tx, {
          organizationId: lead.organizationId,
          userId: lead.assignedTo!,
          kind: "lead.warning",
          priority: "high",
          title: `${left} min left to reply${source ? ` · ${source.short}` : ""}`,
          body: `${leadSummary(lead)} ${then}.`,
          url: leadUrl(lead),
        }),
      );
      warned++;
    }
  });
  return { ...fx, warned };
}

/** Follow-up reminders that are due. */
export async function processFollowUps(db: Db, now = new Date()): Promise<Effects> {
  const fx = newEffects();
  await db.transaction(async (tx) => {
    const due = (await tx
      .select()
      .from(schema.leads)
      .where(
        and(
          lte(schema.leads.followUpAt, now),
          isNull(schema.leads.followUpNotifiedAt),
          isNull(schema.leads.deletedAt),
          notInArray(schema.leads.status, [...CLOSED]),
        ),
      )
      .limit(50)
      .for("update", { skipLocked: true })) as Lead[];
    for (const lead of due) {
      await tx.update(schema.leads).set({ followUpNotifiedAt: now }).where(eq(schema.leads.id, lead.id));
      const to = lead.assignedTo ? [lead.assignedTo] : await filterCanSee(tx, lead.organizationId, await adminIds(tx, lead.organizationId), lead);
      for (const uid of to)
        fx.notifications.push(
          await createNotification(tx, {
            organizationId: lead.organizationId,
            userId: uid,
            kind: "lead.follow_up",
            priority: "normal",
            title: `Follow-up due · ${leadLabel(lead)}`,
            body: leadSummary(lead),
            url: leadUrl(lead),
          }),
        );
      fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
    }
  });
  return fx;
}

export interface SyncRequest {
  url: string;
  secret: string;
  sourceId: string;
  body: string;
  noteEventIds: string[];
}

/** What to POST to the site for this lead, or null if the source doesn't sync (or it's a test lead). */
export async function buildSyncRequest(db: Db, leadId: string, appUrl: string): Promise<SyncRequest | null> {
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, leadId) });
  if (!lead || lead.test || lead.deletedAt) return null;
  const source = await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
  if (!source?.syncEnabled || !source.syncUrl) return null;
  const notes = await db
    .select({ id: schema.leadEvents.id, data: schema.leadEvents.data, at: schema.leadEvents.createdAt, by: schema.leadEvents.actorLabel })
    .from(schema.leadEvents)
    .where(and(eq(schema.leadEvents.leadId, lead.id), eq(schema.leadEvents.type, "note"), isNull(schema.leadEvents.syncedAt)))
    .orderBy(asc(schema.leadEvents.createdAt));
  const body = JSON.stringify({
    event: "lead.sync",
    occurredAt: new Date().toISOString(),
    lead: {
      id: lead.externalId,
      status: lead.status,
      assignedTo: await displayName(db, lead.assignedTo),
      followUpAt: lead.followUpAt?.toISOString() ?? null,
      connectUrl: `${appUrl}${leadUrl(lead)}`,
    },
    notes: notes.map((n) => ({ id: n.id, text: String((n.data as { text?: string } | null)?.text ?? ""), by: n.by ?? "JD Connect", at: n.at.toISOString() })),
  });
  return { url: source.syncUrl, secret: source.secret, sourceId: source.id, body, noteEventIds: notes.map((n) => n.id) };
}

export async function recordSyncResult(db: Db, req: SyncRequest, leadId: string, ok: boolean, error?: string) {
  const now = new Date();
  if (ok) {
    if (req.noteEventIds.length) await db.update(schema.leadEvents).set({ syncedAt: now }).where(inArray(schema.leadEvents.id, req.noteEventIds));
    await db.update(schema.leadSources).set({ lastSyncOkAt: now }).where(eq(schema.leadSources.id, req.sourceId));
  } else {
    await db
      .update(schema.leadSources)
      .set({ lastSyncErrorAt: now, lastSyncError: (error ?? "unknown").slice(0, 300) })
      .where(eq(schema.leadSources.id, req.sourceId));
    const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, leadId), columns: { id: true, organizationId: true } });
    if (lead) await addEvent(db, lead, "sync_failed", { actorLabel: "system", data: { error: (error ?? "").slice(0, 200) } });
  }
}

