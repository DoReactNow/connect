/**
 * Tap to call (2026-12-29, Amit). Agents call from landlines Connect can't see, so they say so: "Call customer" shows
 * the number and starts a timer that the agent and managers see. Before it runs out the agent answers with one tap:
 * still talking, spoke to them, no answer, or wrong number. If nobody answers, the agent and managers are alerted.
 * Switched on in Settings → Leads (off by default). Nothing here texts a customer.
 */
import { and, asc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import { filterCanSee } from "./access";
import {
  addEvent,
  assignLead,
  createNotification,
  displayName,
  dropAiText,
  getLeadSettings,
  leadLabel,
  leadSummary,
  leadUrl,
  markReplied,
  missRecipients,
  newEffects,
  ownerIds,
  setStatusFromConnect,
  type DbLike,
  type Effects,
  type Lead,
  type LeadSettings,
} from "./core";

/** The agent is asked "still talking?" this long before the timer runs out. */
export const CALL_WARN_SECONDS = 60;

export const CALL_ANSWERS = ["still_talking", "spoke", "no_answer", "wrong_number"] as const;
export type CallAnswer = (typeof CALL_ANSWERS)[number];
type Actor = { userId: string; label: string };
type LeadCall = typeof schema.leadCalls.$inferSelect;

/** A message the person sees (for example "Ravi is already on a call with this customer"). */
export class CallError extends Error {}

const minutes = (n: number) => n * 60_000;

async function openCall(db: DbLike, leadId: string): Promise<LeadCall | null> {
  return (await db.query.leadCalls.findFirst({ where: and(eq(schema.leadCalls.leadId, leadId), isNull(schema.leadCalls.endedAt)) })) ?? null;
}

async function closeCall(db: DbLike, call: LeadCall, outcome: schema.CallOutcome, now: Date) {
  await db.update(schema.leadCalls).set({ outcome, endedAt: now }).where(eq(schema.leadCalls.id, call.id));
  const [lead] = await db.update(schema.leads).set({ callDueAt: null, callOutcome: outcome }).where(eq(schema.leads.id, call.leadId)).returning();
  return lead!;
}

/** "Call customer" / "They called us": shows the number to this person and starts the timer. The lead row must be locked. */
export async function startCall(db: DbLike, fx: Effects, lead: Lead, actor: Actor, opts: { incoming?: boolean; now?: Date } = {}): Promise<Lead> {
  const now = opts.now ?? new Date();
  const settings = await getLeadSettings(db, lead.organizationId);
  if (!settings.tapToCallSince) throw new CallError("Tap to call is switched off");
  let current = lead;
  const before = await openCall(db, lead.id);
  if (before) {
    if (before.dueAt > now) {
      if (before.userId === actor.userId) return lead; // tapped twice
      throw new CallError(`${(await displayName(db, before.userId)) ?? "Someone"} is already on a call with this customer`);
    }
    current = await closeCall(db, before, "no_update", now);
  }
  if (!current.assignedTo) current = await assignLead(db, fx, current, actor.userId, { ...actor, reason: "self" });
  // How long the customer waited: only the first tap since this person got the lead, and only if nobody replied yet
  const from = lead.assignedTo && lead.assignedAt && lead.assignedAt > lead.receivedAt ? lead.assignedAt : lead.receivedAt;
  const first = !opts.incoming && !lead.firstReplyAt && !lead.callStartedAt;
  const dueAt = new Date(now.getTime() + minutes(settings.callMinutes));
  await db.insert(schema.leadCalls).values({
    organizationId: lead.organizationId,
    leadId: lead.id,
    userId: actor.userId,
    incoming: opts.incoming ?? false,
    startedAt: now,
    waitedSeconds: first ? Math.max(0, Math.round((now.getTime() - from.getTime()) / 1000)) : null,
    dueAt,
  });
  [current] = (await db
    .update(schema.leads)
    .set({ callBy: actor.userId, callStartedAt: now, callDueAt: dueAt, callOutcome: null })
    .where(eq(schema.leads.id, lead.id))
    .returning()) as [Lead];
  await dropAiText(db, lead.id); // she never texts over a call
  await addEvent(db, lead, "call", { actorUserId: actor.userId, actorLabel: actor.label, data: { action: "started", incoming: opts.incoming || undefined } });
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  return current;
}

/** The agent's one-tap answer. Also works after the timer ran out. */
export async function answerCall(db: DbLike, fx: Effects, lead: Lead, answer: CallAnswer, actor: Actor, now = new Date()): Promise<Lead> {
  const call = await openCall(db, lead.id);
  if (!call) throw new CallError("This call was already closed");
  const settings = await getLeadSettings(db, lead.organizationId);
  if (answer === "still_talking") {
    const base = Math.max(call.dueAt.getTime(), now.getTime());
    // Tapping it several times in a row must not stack hours
    const dueAt = new Date(Math.min(base, now.getTime() + minutes(settings.callMinutes)) + minutes(settings.callExtendMinutes));
    await db.update(schema.leadCalls).set({ dueAt, extensions: call.extensions + 1 }).where(eq(schema.leadCalls.id, call.id));
    const [updated] = await db.update(schema.leads).set({ callDueAt: dueAt }).where(eq(schema.leads.id, lead.id)).returning();
    fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
    return updated!;
  }
  let current = await closeCall(db, call, answer, now);
  await addEvent(db, lead, "call", { actorUserId: actor.userId, actorLabel: actor.label, data: { action: answer } });
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  if (answer === "spoke") {
    current = await markReplied(db, fx, current, { at: now, by: actor.label, channel: "call", actorUserId: actor.userId, fromSite: false });
    if (current.status === "new") current = await setStatusFromConnect(db, fx, current, "contacted", actor);
  } else if (answer === "wrong_number") {
    // Nobody can call back, so the reply limit stops and a manager checks the lead
    [current] = (await db.update(schema.leads).set({ nextMissCheckAt: null }).where(eq(schema.leads.id, lead.id)).returning()) as [Lead];
    await notifyManagers(db, fx, settings, lead, actor.userId, { kind: "lead.wrong_number", title: `Wrong number · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. ${actor.label} says the number is wrong. Please check the lead.` });
  }
  return current;
}

/** A reply or a new status was saved while a call was open: that is the answer, so the timer stops. */
export async function closeCallAsAnswered(db: DbLike, fx: Effects, lead: Lead, now = new Date()): Promise<Lead> {
  if (!lead.callDueAt) return lead;
  const call = await openCall(db, lead.id);
  if (!call) return lead;
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  return closeCall(db, call, "spoke", now);
}

/** Managers = the people Settings → Leads alerts on a missed limit, or the owners when none are set. Never the caller. */
async function notifyManagers(db: DbLike, fx: Effects, settings: LeadSettings, lead: Lead, except: string, n: { kind: string; title: string; body: string }) {
  let to = await missRecipients(db, { ...settings, alertAssignee: false }, lead);
  if (!to.length) to = await filterCanSee(db, lead.organizationId, await ownerIds(db, lead.organizationId), lead);
  for (const userId of to)
    if (userId !== except) fx.notifications.push(await createNotification(db, { organizationId: lead.organizationId, userId, priority: "high", url: leadUrl(lead), ...n }));
}

/**
 * Worker job: "1 min left" to the agent, "timer ran out" to the agent and managers, and one alert to managers when a call
 * has been going for a long time. Each goes once per deadline. Safe to run from several workers.
 */
export async function processCallTimers(db: Db, now = new Date()): Promise<Effects & { warned: number; expired: number; long: number }> {
  const fx = newEffects();
  let warned = 0, expired = 0, long = 0;
  const C = schema.leadCalls;
  const soon = new Date(now.getTime() + CALL_WARN_SECONDS * 1000);
  const nowIso = now.toISOString();
  await db.transaction(async (tx) => {
    const due = await tx
      .select({ leadId: C.leadId })
      .from(C)
      .innerJoin(schema.leadSettings, eq(schema.leadSettings.organizationId, C.organizationId))
      .where(
        and(
          isNull(C.endedAt),
          or(
            and(lte(C.dueAt, soon), or(isNull(C.expiredForAt), ne(C.expiredForAt, C.dueAt)), or(lte(C.dueAt, now), isNull(C.warnedForAt), ne(C.warnedForAt, C.dueAt))),
            and(isNull(C.managersAlertedAt), sql`${C.startedAt} + make_interval(mins => ${schema.leadSettings.callAlertMinutes}) <= ${nowIso}::timestamptz`),
          ),
        ),
      )
      .orderBy(asc(C.dueAt))
      .limit(100);
    if (!due.length) return;
    // Lock the lead first, like the app does when someone taps, so the two can't wait for each other
    const leads = (await tx.select().from(schema.leads).where(inArray(schema.leads.id, due.map((d) => d.leadId))).orderBy(asc(schema.leads.id)).for("update", { skipLocked: true })) as Lead[];
    for (const lead of leads) {
      const call = await openCall(tx, lead.id);
      if (!call) continue;
      if (lead.deletedAt) {
        await closeCall(tx, call, "no_update", now);
        continue;
      }
      const settings = await getLeadSettings(tx, lead.organizationId);
      const who = (await displayName(tx, call.userId)) ?? "Someone";
      const mins = Math.round((now.getTime() - call.startedAt.getTime()) / 60000);
      const same = (a: Date | null) => a?.getTime() === call.dueAt.getTime();
      if (call.dueAt <= now) {
        if (same(call.expiredForAt)) continue;
        await tx.update(C).set({ expiredForAt: call.dueAt, ranOut: call.ranOut + 1 }).where(eq(C.id, call.id));
        await addEvent(tx, lead, "call", { actorUserId: call.userId, actorLabel: who, data: { action: "ran_out", minutes: mins } });
        fx.notifications.push(
          await createNotification(tx, { organizationId: lead.organizationId, userId: call.userId, kind: "lead.call_expired", priority: "high", title: `Did you reach them? · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. The call timer ran out. Open the lead and tap what happened.`, url: leadUrl(lead) }),
        );
        await notifyManagers(tx, fx, settings, lead, call.userId, { kind: "lead.call_expired", title: `No update after the call · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. ${who} tapped Call ${mins} min ago and hasn't said what happened.` });
        fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
        expired++;
        continue;
      }
      if (call.dueAt <= soon && !same(call.warnedForAt)) {
        await tx.update(C).set({ warnedForAt: call.dueAt }).where(eq(C.id, call.id));
        fx.notifications.push(
          await createNotification(tx, { organizationId: lead.organizationId, userId: call.userId, kind: "lead.call_check", priority: "high", title: `Still on the call? · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. 1 min left on the timer. Open the lead and tap what happened.`, url: leadUrl(lead) }),
        );
        warned++;
      }
      if (!call.managersAlertedAt && mins >= settings.callAlertMinutes) {
        await tx.update(C).set({ managersAlertedAt: now }).where(eq(C.id, call.id));
        await notifyManagers(tx, fx, settings, lead, call.userId, { kind: "lead.call_long", title: `Long call · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. ${who} has been on this call for ${mins} min.` });
        long++;
      }
    }
  });
  return { ...fx, warned, expired, long };
}

/** Tap to call was just switched on: take the number out of open follow-up tasks for customers nobody has reached yet. */
export async function hideNumbersInTasks(db: DbLike, organizationId: string) {
  await db.execute(sql`
    update tasks t set
      description = regexp_replace(t.description, E'\\nPhone: [^\\n]*', ''),
      title = regexp_replace(t.title, '[+]?[(]?[0-9]([ ().-]{0,3}[0-9]){9,14}', 'customer')
    from leads l
    where l.id = t.lead_id and t.organization_id = ${organizationId} and l.first_reply_at is null
      and t.completed_at is null and t.deleted_at is null and l.phone is not null`);
}
