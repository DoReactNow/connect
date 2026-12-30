/**
 * Lead actions shared by the web app (intake, inbox) and the worker (reply-limit checks, reminders).
 * They only touch the database; side effects (push delivery, sync to the site, live refresh) are collected in
 * `Effects` and run by the caller.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, max, ne, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import { isOnShift } from "./shift";
import { takesLeads } from "../people/status";
import { filterCanSee, hidePhones } from "./access";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbLike = Db | Tx;
export type Lead = typeof schema.leads.$inferSelect;
export type LeadSource = typeof schema.leadSources.$inferSelect;
export type LeadSettings = typeof schema.leadSettings.$inferSelect;

export interface Effects {
  notifications: string[]; // notification ids to deliver
  sync: string[]; // lead ids to sync back to their site
  changed: { orgId: string; leadId: string }[]; // live-refresh inboxes
  emits?: { rooms: string[]; event: string; payload: unknown }[]; // other live events (e.g. task changes)
}
export const newEffects = (): Effects => ({ notifications: [], sync: [], changed: [], emits: [] });

/** Keep the lead's follow-up task in step (Phase 3, decision 5). */
export async function syncFollowUpTask(db: DbLike, fx: Effects, leadId: string, actor: { id: string | null; label: string }) {
  const { syncLeadFollowUpTask, newTaskEffects } = await import("../tasks/index");
  const tfx = newTaskEffects();
  await syncLeadFollowUpTask(db as Tx, tfx, leadId, { id: actor.id ?? "", label: actor.label });
  fx.notifications.push(...tfx.notifications);
  (fx.emits ??= []).push(...tfx.emits);
}

export const leadLabel = (l: Pick<Lead, "number">) => `LD-${l.number}`;
export const leadUrl = (l: Pick<Lead, "id">) => `/leads?id=${l.id}`;

export function leadSummary(l: Pick<Lead, "name" | "partType" | "vehicle" | "state">): string {
  const who = [l.name || "Customer", l.state ? `(${l.state})` : null].filter(Boolean).join(" ");
  const what = [l.vehicle, l.partType?.toLowerCase()].filter(Boolean).join(" ");
  return what ? `${who} · ${what}` : who;
}

/** Settings row for an org (created with defaults on first use). */
export async function getLeadSettings(db: DbLike, organizationId: string): Promise<LeadSettings> {
  const row = await db.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, organizationId) });
  if (row) return row;
  await db.insert(schema.leadSettings).values({ organizationId }).onConflictDoNothing();
  return (await db.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, organizationId) }))!;
}

export async function nextLeadNumber(db: DbLike, organizationId: string): Promise<number> {
  const [r] = await db.select({ n: max(schema.leads.number) }).from(schema.leads).where(eq(schema.leads.organizationId, organizationId));
  return Math.max(2000, r?.n ?? 2000) + 1;
}

export async function addEvent(
  db: DbLike,
  lead: Pick<Lead, "id" | "organizationId">,
  type: (typeof schema.LEAD_EVENT_TYPES)[number],
  opts: { actorUserId?: string | null; actorLabel?: string | null; data?: Record<string, unknown> } = {},
) {
  const [e] = await db
    .insert(schema.leadEvents)
    .values({ organizationId: lead.organizationId, leadId: lead.id, type, actorUserId: opts.actorUserId ?? null, actorLabel: opts.actorLabel ?? null, data: opts.data })
    .returning({ id: schema.leadEvents.id });
  return e!.id;
}

export async function createNotification(
  db: DbLike,
  n: { organizationId: string; userId: string; kind: string; title: string; body?: string | null; url?: string | null; priority?: "low" | "normal" | "high"; actorId?: string | null },
): Promise<string> {
  // Tap to call: a text lead is often named after its phone number, so alerts must not give it away
  const s = n.kind.startsWith("lead.") ? await db.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, n.organizationId), columns: { tapToCallSince: true } }) : null;
  if (s?.tapToCallSince) n = { ...n, title: hidePhones(n.title), body: n.body && hidePhones(n.body) };
  const [row] = await db
    .insert(schema.notifications)
    .values({ ...n, priority: n.priority ?? "normal" })
    .returning({ id: schema.notifications.id });
  return row!.id;
}

async function idsWithRoles(db: DbLike, organizationId: string, roles: string[]) {
  const rows = await db
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, organizationId), inArray(schema.members.role, roles), isNull(schema.members.deactivatedAt)));
  return rows.map((r) => r.userId);
}
export const ownerIds = (db: DbLike, orgId: string) => idsWithRoles(db, orgId, ["owner"]);
export const adminIds = (db: DbLike, orgId: string) => idsWithRoles(db, orgId, ["owner", "admin"]);

export async function displayName(db: DbLike, userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { name: true, email: true } });
  return u ? u.name || u.email : null;
}

/** People who can take a lead from this source right now: rotation members, on shift, not Away or Out of office (Busy / DND / Invisible still do — R2-3). */
export async function availableRotation(db: DbLike, source: LeadSource, settings: LeadSettings, now = new Date()) {
  if (!isOnShift(settings, now)) return [];
  const rows = await db
    .select({ userId: schema.leadSourceMembers.userId, st: schema.memberStatus })
    .from(schema.leadSourceMembers)
    .leftJoin(
      schema.memberStatus,
      and(eq(schema.memberStatus.userId, schema.leadSourceMembers.userId), eq(schema.memberStatus.organizationId, schema.leadSourceMembers.organizationId)),
    )
    .innerJoin(
      schema.members,
      and(eq(schema.members.userId, schema.leadSourceMembers.userId), eq(schema.members.organizationId, schema.leadSourceMembers.organizationId)),
    )
    .where(and(eq(schema.leadSourceMembers.sourceId, source.id), ne(schema.members.role, "guest"), isNull(schema.members.deactivatedAt))) // deactivated people get no leads
    .orderBy(asc(schema.leadSourceMembers.userId));
  return rows.filter((r) => takesLeads(r.st, now.getTime())).map((r) => r.userId);
}

/** Next person in the rotation after the source's cursor (skipping `exclude`). */
export async function pickNext(db: DbLike, source: LeadSource, settings: LeadSettings, exclude?: string | null, now = new Date()) {
  // Re-read the cursor with a row lock: two leads arriving together (or intake + the worker's reassign) would
  // otherwise both read the same cursor and give the same person two leads in a row. Callers run inside a
  // transaction, so the lock holds until that lead is saved.
  const [fresh] = await db
    .select({ rrLastUserId: schema.leadSources.rrLastUserId })
    .from(schema.leadSources)
    .where(eq(schema.leadSources.id, source.id))
    .for("update");
  const cursor = fresh ? fresh.rrLastUserId : source.rrLastUserId;
  const pool = (await availableRotation(db, source, settings, now)).filter((u) => u !== exclude);
  if (!pool.length) return null;
  const after = cursor ? pool.findIndex((u) => u > cursor) : 0;
  const next = pool[after === -1 ? 0 : after]!;
  await db.update(schema.leadSources).set({ rrLastUserId: next }).where(eq(schema.leadSources.id, source.id));
  return next;
}

/**
 * Round-robin websites: the agent who already has this customer (decision D06, changed 2026-12-17 by Amit).
 * The newest earlier lead from the same phone number on the same website that has someone assigned — any age.
 * Kept with that person even when they're off shift or Away; only someone no longer an active member of the
 * organisation (removed, deactivated, guest) is skipped, since they couldn't open the lead at all. Test leads don't count.
 */
export async function repeatCustomerAgent(db: DbLike, source: LeadSource, phone: string | null, excludeLeadId: string) {
  if (!phone) return null;
  const [row] = await db
    .select({ userId: schema.leads.assignedTo })
    .from(schema.leads)
    .innerJoin(schema.members, and(eq(schema.members.userId, schema.leads.assignedTo), eq(schema.members.organizationId, schema.leads.organizationId)))
    .where(
      and(
        eq(schema.leads.organizationId, source.organizationId),
        eq(schema.leads.sourceId, source.id),
        eq(schema.leads.phone, phone),
        ne(schema.leads.id, excludeLeadId),
        isNull(schema.leads.deletedAt),
        eq(schema.leads.test, false),
        isNotNull(schema.leads.assignedTo),
        isNull(schema.members.deactivatedAt),
        ne(schema.members.role, "guest"),
      ),
    )
    .orderBy(desc(schema.leads.receivedAt))
    .limit(1);
  return row?.userId ?? null;
}

/** "11:45 PM IST" / "1:15 PM EST". India spelled out as IST because Intl only gives "GMT+5:30" for it. */
export function replyByTime(at: Date, timeZone: string) {
  const ist = (d: Date) => `${d.toLocaleTimeString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })} IST`;
  if (timeZone === "Asia/Kolkata" || timeZone === "Asia/Calcutta") return ist(at);
  try {
    return at.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  } catch {
    return ist(at); // unknown zone name
  }
}

/** Assign (or unassign with null). Notifies the new assignee. */
export async function assignLead(
  db: DbLike,
  fx: Effects,
  lead: Lead,
  userId: string | null,
  actor: { userId?: string | null; label: string; reason: "manual" | "round_robin" | "repeat_customer" | "reassigned_after_miss" | "self" },
) {
  if (lead.assignedTo === userId) return lead;
  const [updated] = await db
    .update(schema.leads)
    .set({ assignedTo: userId, assignedAt: userId ? new Date() : null, callBy: null, callStartedAt: null, callDueAt: null, callOutcome: null })
    .where(eq(schema.leads.id, lead.id))
    .returning();
  // Tap to call: a call still open ends here, and the new person taps for themselves
  if (lead.callDueAt)
    await db.update(schema.leadCalls).set({ outcome: "moved", endedAt: new Date() }).where(and(eq(schema.leadCalls.leadId, lead.id), isNull(schema.leadCalls.endedAt)));
  const toName = await displayName(db, userId);
  await addEvent(db, lead, userId ? "assigned" : "unassigned", {
    actorUserId: actor.userId,
    actorLabel: actor.label,
    data: { to: userId, toName, from: lead.assignedTo, reason: actor.reason },
  });
  if (userId && userId !== actor.userId) {
    const due = updated!.timed && !updated!.firstReplyAt && updated!.replyDueAt;
    // "reply by" in the org's lead time zone (Settings → Leads), not always IST
    const tz = due ? (await db.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, lead.organizationId), columns: { timezone: true } }))?.timezone : null;
    fx.notifications.push(
      await createNotification(db, {
        organizationId: lead.organizationId,
        userId,
        kind: "lead.assigned",
        priority: "high",
        title: `Lead assigned to you · ${leadLabel(lead)}`,
        body: `${leadSummary(lead)}${due ? ` — reply by ${replyByTime(new Date(due), tz || "Asia/Kolkata")}` : ""}`,
        url: leadUrl(lead),
      }),
    );
  }
  fx.sync.push(lead.id);
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  if (updated!.followUpAt) await syncFollowUpTask(db, fx, lead.id, { id: actor.userId ?? null, label: actor.label });
  return updated!;
}

/** A person is with this customer now, or something newer happened: a text the AI hasn't sent yet is dropped. */
export async function dropAiText(db: DbLike, leadId: string) {
  const D = schema.leadAiTexts;
  await db.update(D).set({ status: "dropped" }).where(and(eq(D.leadId, leadId), inArray(D.status, ["requested", "writing"])));
}

/** Record a staff reply (first or later). Only the first one stops the reply-limit timer. */
export async function markReplied(
  db: DbLike,
  fx: Effects,
  lead: Lead,
  reply: { at: Date; by: string | null; channel: "sms" | "call" | "email" | "other"; actorUserId?: string | null; fromSite: boolean },
) {
  const first = !lead.firstReplyAt;
  const texted = reply.channel === "sms" && !(lead.lastStaffTextAt && lead.lastStaffTextAt >= reply.at) ? { lastStaffTextAt: reply.at } : {};
  const [updated] = await db
    .update(schema.leads)
    .set(
      first
        ? { ...texted, firstReplyAt: reply.at, firstReplyBy: reply.by, firstReplyChannel: reply.channel, nextMissCheckAt: null }
        : { ...texted, updatedAt: new Date() },
    )
    .where(eq(schema.leads.id, lead.id))
    .returning();
  await dropAiText(db, lead.id);
  await addEvent(db, lead, "replied", {
    actorUserId: reply.actorUserId,
    actorLabel: reply.fromSite ? `${reply.by ?? "Staff"} (on site)` : reply.by,
    data: { channel: reply.channel, first, minutes: first ? Math.round((reply.at.getTime() - lead.receivedAt.getTime()) / 60000) : undefined },
  });
  if (!reply.fromSite) fx.sync.push(lead.id);
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  return updated!;
}

/** Status set by a Connect user (Connect wins on conflict). */
export async function setStatusFromConnect(db: DbLike, fx: Effects, lead: Lead, status: Lead["status"], actor: { userId: string; label: string }) {
  if (lead.status === status) return lead;
  const [updated] = await db
    .update(schema.leads)
    .set({ status, statusUpdatedAt: new Date(), statusSource: "connect" })
    .where(eq(schema.leads.id, lead.id))
    .returning();
  await addEvent(db, lead, "status", { actorUserId: actor.userId, actorLabel: actor.label, data: { from: lead.status, to: status } });
  fx.sync.push(lead.id);
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  return updated!;
}

export async function getLeadForUpdate(db: DbLike, id: string) {
  const rows = await db.select().from(schema.leads).where(eq(schema.leads.id, id)).for("update");
  return rows[0] ?? null;
}

/**
 * Take a lead out of JD Connect: an admin deleted it, or the website did. The row stays (hidden everywhere), because it is
 * what stops a website's retry or later update from creating the lead again. Nothing is sent to the website.
 */
export async function deleteLead(db: DbLike, fx: Effects, lead: Lead, actor: { userId: string | null; label: string }, now = new Date()): Promise<Lead> {
  if (lead.deletedAt) return lead;
  const [gone] = await db.update(schema.leads).set({ deletedAt: now, nextMissCheckAt: null }).where(eq(schema.leads.id, lead.id)).returning();
  await dropAiText(db, lead.id);
  await syncFollowUpTask(db, fx, lead.id, { id: actor.userId, label: actor.label }); // removes the open follow-up task
  // Alerts about it have nothing left to open
  await db
    .update(schema.notifications)
    .set({ readAt: now })
    .where(and(eq(schema.notifications.organizationId, lead.organizationId), eq(schema.notifications.url, leadUrl(lead)), isNull(schema.notifications.readAt)));
  await addEvent(db, lead, "deleted", { actorUserId: actor.userId, actorLabel: actor.label });
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  return gone!;
}

/** Recipients of a missed-limit alert, per Settings → Leads. */
export async function missRecipients(db: DbLike, settings: LeadSettings, lead: Lead): Promise<string[]> {
  const ids = new Set<string>(settings.alertUserIds);
  if (settings.alertOwners) for (const id of await ownerIds(db, lead.organizationId)) ids.add(id);
  if (settings.alertAssignee && lead.assignedTo) ids.add(lead.assignedTo);
  // only people who are still members
  if (!ids.size) return [];
  const rows = await db
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, lead.organizationId), inArray(schema.members.userId, [...ids]), isNull(schema.members.deactivatedAt)));
  // Lead access (2026-11-26): only people allowed to see this lead get the alert
  return filterCanSee(db, lead.organizationId, rows.map((r) => r.userId), lead);
}

export const sqlNow = sql`now()`;
