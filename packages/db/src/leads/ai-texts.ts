/**
 * AI texts (2026-12-30, Amit). When nobody taps "Call customer" in time, a call isn't answered, or the customer texts and
 * no person answers, that website's AI texts the customer herself. Discounts, reports, orders and anything unsure go to
 * an agent, who is alerted; managers hear about it if nobody takes it.
 *
 * Each website writes and sends its own texts (docs/AI_TEXTS.md): it has its own catalog, prices, policies, text number,
 * chat and AI name. Connect only says when. A request carries one website's own lead id, signed with that website's own
 * secret, so one website never learns about another. As a last check, a text that names another of the organisation's
 * websites is never sent.
 *
 * Off until switched on in Settings → Leads and, per website, in Settings → Lead sources ("test" = listed numbers only).
 */
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { publicRequest } from "@connect/shared/net";
import * as schema from "../schema/index";
import type { Db } from "../index";
import { filterCanSee } from "./access";
import {
  addEvent, adminIds, assignLead, createNotification, dropAiText, getLeadForUpdate, getLeadSettings, leadLabel, leadSummary, leadUrl, markReplied, missRecipients,
  newEffects, setStatusFromConnect, type DbLike, type Effects, type Lead, type LeadSource,
} from "./core";
import { signedHeaders } from "./signing";

export type LeadAiText = typeof schema.leadAiTexts.$inferSelect;
type Actor = { userId: string; label: string };
/** A message the person sees. */
export class TextError extends Error {}

/** She starts a chat for these. Orders and checkouts go straight to a person. */
export const AI_KINDS = ["quote", "price_text", "inbound_text", "other"] as const;
export const MAX_TEXT = 1000;
/** After a person has replied, she only answers a new customer text when nobody else has within this time. */
const PERSON_FIRST_SECONDS = 120;
const ESCALATE_MINUTES = 5;
/** Two machines answering each other must stop. */
export const MAX_AI_TEXTS_PER_DAY = 15;
const WRITING_TIMEOUT_MS = 3 * 60_000;
const MAX_ATTEMPTS = 3;

// ───────────── talking to the website ─────────────

export type SiteMessage = { id: string; at: string; from: "customer" | "staff" | "ai" | "auto"; text: string; failed?: boolean };
type SiteAnswer = Record<string, unknown> & { ok?: boolean; error?: string };
export type SitePost = (url: string, init: { headers: Record<string, string>; body: string; timeoutMs: number }) => Promise<{ status: number; text: string }>;

const post: SitePost = async (url, init) => {
  const res = await publicRequest(url, { method: "POST", headers: init.headers, body: init.body, timeoutMs: init.timeoutMs, allowPrivate: process.env.NODE_ENV !== "production" });
  return { status: res.status, text: await res.text() };
};

/** https://site/api/connect/sync → https://site/api/connect/texts */
export const textsUrl = (source: Pick<LeadSource, "syncUrl">) => (source.syncUrl && /\/sync\/?$/.test(source.syncUrl) ? source.syncUrl.replace(/\/sync\/?$/, "/texts") : null);

/** One signed request about one lead, to that lead's own website only. */
export async function askSite(source: LeadSource, lead: Pick<Lead, "externalId" | "sourceId">, event: "text.thread" | "text.write" | "text.send", extra: Record<string, unknown> = {}, opts: { timeoutMs?: number; send?: SitePost } = {}): Promise<SiteAnswer> {
  if (source.id !== lead.sourceId) throw new Error("lead belongs to another website");
  if (lead.externalId?.startsWith("seed-")) throw new TextError("This is a demo lead, so nothing is sent"); // never reaches the real websites
  const url = textsUrl(source);
  if (!url) throw new TextError(`${source.name} isn't connected for texts yet`);
  const body = JSON.stringify({ event, occurredAt: new Date().toISOString(), lead: { id: lead.externalId }, ...extra });
  const res = await (opts.send ?? post)(url, { headers: signedHeaders(source.secret, body), body, timeoutMs: opts.timeoutMs ?? 15_000 });
  let json: SiteAnswer = {};
  try {
    json = JSON.parse(res.text) as SiteAnswer;
  } catch {}
  if (res.status !== 200 || !json.ok) throw new Error(typeof json.error === "string" ? json.error.slice(0, 200) : `the website answered ${res.status}`);
  return json;
}

/** The text chat of one lead, read live from its website. */
export async function siteThread(source: LeadSource, lead: Pick<Lead, "externalId" | "sourceId">, send?: SitePost) {
  const a = await askSite(source, lead, "text.thread", {}, { send });
  const messages = (Array.isArray(a.messages) ? a.messages : []) as SiteMessage[];
  const off = source.aiMode === "off";
  return { messages: messages.filter((m) => m && typeof m.text === "string").slice(-200), canText: a.canText !== false && !off, why: typeof a.why === "string" ? a.why : off ? `Texting from JD Connect is switched off for ${source.name}.` : null };
}

// ───────────── keeping the websites apart ─────────────

type SiteName = Pick<LeadSource, "id" | "name" | "domain">;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The other website a text names (by name or web address), or null. */
export function otherSiteIn(text: string, own: Pick<LeadSource, "id" | "name">, all: SiteName[]): string | null {
  const words = ` ${text.replace(/\s+/g, " ")} `;
  const flat = text.toLowerCase().replace(/\s+/g, "");
  for (const s of all) {
    if (s.id === own.id) continue;
    const host = s.domain.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    if (host && flat.includes(host)) return s.name;
    // Names are ordinary words ("used engine transmission"), so only the written name counts: capitals, or run together
    const run = squash(s.name);
    if (words.includes(s.name) || (run.length > 8 && new RegExp(`\\b${run}\\b`, "i").test(words))) return s.name;
  }
  return null;
}
const sitesOf = (db: DbLike, orgId: string) =>
  db.select({ id: schema.leadSources.id, name: schema.leadSources.name, domain: schema.leadSources.domain }).from(schema.leadSources).where(eq(schema.leadSources.organizationId, orgId));

// ───────────── when to text ─────────────

/**
 * Every request or text gets one answer, at any hour and however long it waited for a person (Amit, 2026-12-30); after
 * that she is quiet until the customer writes again. Only after a whole day (we were down) a person has to contact them.
 */
export const ANSWER_WITHIN_HOURS = 24;
const askedAt = (lead: Pick<Lead, "receivedAt" | "lastCustomerTextAt">) => Math.max(lead.receivedAt.getTime(), lead.lastCustomerTextAt?.getTime() ?? 0);
const tooLate = (lead: Pick<Lead, "receivedAt" | "lastCustomerTextAt">, now: Date) => now.getTime() - askedAt(lead) > ANSWER_WITHIN_HOURS * 3600_000;
/** The longest an assigned lead is left to its agent, however long the reply limit is, so the customer isn't lost (Amit: 30 minutes at most). */
const AGENT_FIRST_MINUTES = 30;

/**
 * With tap to call off, nobody can tell whether the agent is on the phone with their customer right now. So a lead that
 * is with an agent is left to them for the reply limit (30 minutes at most), counted from the request or from the customer's last text.
 */
const maybeOnPhone = (settings: { tapToCallSince: Date | null; replyLimitMinutes: number }, lead: Pick<Lead, "assignedTo" | "receivedAt" | "lastCustomerTextAt">, reason: string, now: Date) => {
  if (settings.tapToCallSince || !lead.assignedTo) return false;
  const since = reason === "customer_text" ? lead.lastCustomerTextAt ?? lead.receivedAt : lead.receivedAt;
  return now.getTime() < since.getTime() + Math.min(settings.replyLimitMinutes, AGENT_FIRST_MINUTES) * 60_000;
};

/** A newer event replaces whatever was waiting. A text that is being sent is left alone. */
async function requestText(db: DbLike, lead: Pick<Lead, "id" | "organizationId">, reason: schema.AiTextReason, now: Date) {
  await dropAiText(db, lead.id);
  const rows = await db.insert(schema.leadAiTexts).values({ organizationId: lead.organizationId, leadId: lead.id, reason, createdAt: now }).onConflictDoNothing().returning({ id: schema.leadAiTexts.id });
  return rows.length > 0;
}

/** Worker, every few seconds: which customers need a text now. */
export async function queueAiTexts(db: Db, now = new Date()): Promise<Effects & { queued: number }> {
  const fx = newEffects();
  const at = sql`${now.toISOString()}::timestamptz`;
  let queued = 0;
  await db.transaction(async (tx) => {
    const L = schema.leads, S = schema.leadSettings, W = schema.leadSources;
    const agentsOwn = sql`(${S.tapToCallSince} is null and ${L.assignedTo} is not null)`; // see maybeOnPhone
    const limit = sql`make_interval(mins => least(${S.replyLimitMinutes}, ${AGENT_FIRST_MINUTES}::int))`;
    // One text for each event. A dropped one (an agent called or got the lead while she was writing) leaves room for
    // another; everything that makes her drop a text also keeps it out of this list, so it can't repeat.
    const noneSince = (col: unknown) => sql`not exists (select 1 from lead_ai_texts d where d.lead_id = ${L.id} and d.created_at >= ${col} and d.status <> 'dropped')`;
    // What they last asked or wrote has no text from her yet: a call nobody answered hours later is no reason for a second one
    const unanswered = sql`not exists (select 1 from lead_ai_texts d where d.lead_id = ${L.id} and d.created_at >= greatest(${L.receivedAt}, ${L.lastCustomerTextAt}) and d.status not in ('dropped', 'failed'))`;
    const onCall = sql`coalesce(${L.callDueAt} > ${at}, false)`;
    const from = sql`greatest(${S.aiTextsSince}, ${W.aiSince})`; // switching her on never texts yesterday's customers
    const personTexted = sql`coalesce(${L.lastStaffTextAt} >= ${L.lastCustomerTextAt}, false)`;
    // A call doesn't answer a text (Amit, 2026-12-30), so a lead that began as a text is answered too when it was only called.
    // A person already works with them: that person gets two minutes to answer first
    const wait = sql`case when ${agentsOwn} then ${limit} else make_interval(secs => case when ${L.firstReplyAt} is null then 0 else ${PERSON_FIRST_SECONDS} end) end`;
    const reason = sql<schema.AiTextReason | null>`case
      when ${onCall} then null
      when ${L.lastCustomerTextAt} >= ${from} and ${L.lastCustomerTextAt} + ${wait} <= ${at} and not ${personTexted} and ${noneSince(L.lastCustomerTextAt)} then 'customer_text'
      when ${L.kind} = 'inbound_text' and ${L.lastCustomerTextAt} is null and ${L.firstReplyAt} is not null and ${L.firstReplyChannel} <> 'email' and ${L.lastStaffTextAt} is null
        and ${L.receivedAt} >= ${from} and ${L.receivedAt} + ${wait} <= ${at} and ${noneSince(L.receivedAt)} then 'customer_text'
      when ${L.firstReplyAt} is not null or ${L.status} <> 'new' or ${L.receivedAt} < ${from} then null
      when ${L.callOutcome} = 'no_answer' and ${unanswered} and ${noneSince(L.callStartedAt)} then 'no_answer'
      when ${L.callDueAt} <= ${at} and ${unanswered} and ${noneSince(L.callDueAt)} then 'ran_out'
      when ${agentsOwn} and ${inArray(L.kind, [...AI_KINDS])} and ${L.receivedAt} + ${limit} <= ${at} and ${noneSince(L.receivedAt)} then 'ran_out'
      when not ${agentsOwn} and ${L.callStartedAt} is null and ${inArray(L.kind, [...AI_KINDS])} and ${L.receivedAt} + make_interval(secs => ${S.aiWaitSeconds}) <= ${at} and ${noneSince(L.receivedAt)} then 'no_tap'
      end`;
    const due = await tx
      .select({ id: L.id, organizationId: L.organizationId, reason })
      .from(L)
      .innerJoin(S, eq(S.organizationId, L.organizationId))
      .innerJoin(W, eq(W.id, L.sourceId))
      .where(
        and(
          sql`${S.aiTextsSince} is not null`, eq(W.enabled, true), eq(L.aiPaused, false), isNull(L.deletedAt), eq(L.test, false), sql`${L.phone} is not null`,
          or(eq(W.aiMode, "on"), and(eq(W.aiMode, "test"), sql`${L.phone} = any(${S.aiTestPhones})`)),
          sql`${L.status} not in ('won', 'lost')`,
          sql`greatest(${L.receivedAt}, ${L.lastCustomerTextAt}) >= ${at} - make_interval(hours => ${ANSWER_WITHIN_HOURS})`, // see tooLate
          sql`${reason} is not null`,
        ),
      )
      .orderBy(asc(L.receivedAt))
      .limit(50)
      .for("update", { of: L, skipLocked: true });
    for (const l of due) if (await requestText(tx, l, l.reason!, now)) queued++;
  });
  return { ...fx, queued };
}

// ───────────── writing and sending ─────────────

type Written = { text: string; handOff: string | null };

/** Worker: each waiting text is written by that lead's own website, checked, and sent from that website's number. */
export async function runAiTexts(db: Db, opts: { now?: () => Date; send?: SitePost; limit?: number } = {}): Promise<Effects & { sent: number; failed: number }> {
  const fx = newEffects();
  const D = schema.leadAiTexts;
  const clock = opts.now ?? (() => new Date());
  const now = clock();
  const stale = new Date(now.getTime() - WRITING_TIMEOUT_MS);
  const claimed = await db.transaction(async (tx) => {
    const rows = await tx.select({ id: D.id }).from(D).where(or(eq(D.status, "requested"), and(inArray(D.status, ["writing", "sending"]), lt(D.startedAt, stale)))).orderBy(asc(D.createdAt)).limit(opts.limit ?? 5).for("update", { skipLocked: true });
    if (!rows.length) return [];
    // One that stopped halfway through sending keeps its text: the website sends each id only once
    return tx.update(D).set({ status: sql`case when ${D.status} = 'sending' then 'sending' else 'writing' end`, startedAt: now, attempts: sql`${D.attempts} + 1` }).where(inArray(D.id, rows.map((r) => r.id))).returning();
  });
  let sent = 0, failed = 0;
  await Promise.all(
    claimed.map(async (d) => {
      const lead = (await db.query.leads.findFirst({ where: eq(schema.leads.id, d.leadId) })) as Lead;
      const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!;
      const giveUp = async (error: string, final: boolean) => {
        await db.transaction(async (tx) => {
          const fresh = (await getLeadForUpdate(tx, lead.id)) as Lead | undefined;
          const again = !final && d.attempts < MAX_ATTEMPTS;
          const [saved] = await tx.update(D).set({ status: again ? (d.status === "sending" ? "sending" : "requested") : "failed", error: error.slice(0, 300) }).where(and(eq(D.id, d.id), eq(D.attempts, d.attempts), inArray(D.status, ["writing", "sending"]))).returning();
          if (!saved || saved.status !== "failed" || !fresh) return;
          failed++;
          await tellAgent(tx, fx, fresh, `Customer waiting · ${leadLabel(fresh)}`, `${leadSummary(fresh)}. ${source.aiName} couldn't text them. Please contact them.`);
          fx.changed.push({ orgId: d.organizationId, leadId: lead.id });
        });
      };

      const late = "Too long since the customer wrote, so it was not sent";
      if (tooLate(lead, now)) return await giveUp(late, true); // also one that kept failing, or waited while we were down
      // Half sent when we stopped, and a person has texted them since
      if (d.status === "sending" && lead.lastStaffTextAt && lead.lastStaffTextAt >= d.createdAt) return void (await db.update(D).set({ status: "dropped" }).where(and(eq(D.id, d.id), eq(D.attempts, d.attempts))));

      let w: Written;
      if (d.status === "sending") w = { text: d.text ?? "", handOff: d.handOff };
      else {
        try {
          const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(D).where(and(eq(D.leadId, lead.id), eq(D.status, "sent"), sql`${D.createdAt} > ${now.toISOString()}::timestamptz - interval '1 day'`));
          if (n >= MAX_AI_TEXTS_PER_DAY) return await giveUp("Too many texts in one day", true);
          const a = await askSite(source, lead, "text.write", { reason: d.reason, name: source.aiName, intro: `${source.aiName}, the AI assistant` }, { timeoutMs: 90_000, send: opts.send });
          w = { text: typeof a.text === "string" ? a.text.trim().slice(0, MAX_TEXT) : "", handOff: typeof a.handOff === "string" && a.handOff.trim() ? a.handOff.trim().slice(0, 300) : null };
        } catch (e) {
          return await giveUp((e as Error).message, e instanceof TextError);
        }
        const other = otherSiteIn(w.text, source, await sitesOf(db, d.organizationId));
        if (other) return await giveUp("The text named another website, so it was not sent", true);

        // A person may have tapped Call, texted or paused her while she was writing. Nobody can do so between this
        // check and the claim, because both hold the lead.
        const go = await db.transaction(async (tx) => {
          const fresh = (await getLeadForUpdate(tx, lead.id)) as Lead | undefined;
          const settings = fresh && (await getLeadSettings(tx, fresh.organizationId));
          const src = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
          const at = clock();
          const allowed = fresh && settings?.aiTextsSince && src && aiMayText(src, settings.aiTestPhones, fresh) && !(fresh.callDueAt && fresh.callDueAt > at) && !maybeOnPhone(settings, fresh, d.reason, at) && !tooLate(fresh, at);
          const status = !allowed ? "dropped" : w.text ? "sending" : w.handOff ? "sent" : "nothing";
          const [saved] = await tx.update(D).set({ status, text: w.text || null, handOff: w.handOff, startedAt: at }).where(and(eq(D.id, d.id), eq(D.status, "writing"), eq(D.attempts, d.attempts))).returning();
          if (saved && status === "sent") await handOver(tx, fx, fresh!, w.handOff!);
          return Boolean(saved) && status === "sending";
        });
        if (!go) return;
      }
      try {
        await askSite(source, lead, "text.send", { sendId: d.id, text: w.text, as: "ai", by: source.aiName }, { timeoutMs: 30_000, send: opts.send });
      } catch (e) {
        // Stays "sending" and is tried again with the same id, so a lost answer can't text the customer twice
        d.status = "sending";
        return await giveUp((e as Error).message, false);
      }
      await db.transaction(async (tx) => {
        const fresh = (await getLeadForUpdate(tx, lead.id)) as Lead;
        const [saved] = await tx.update(D).set({ status: "sent", error: null }).where(and(eq(D.id, d.id), eq(D.status, "sending"))).returning();
        if (!saved) return;
        sent++;
        // Not a reply: the reply limit keeps running and the number stays hidden, so somebody still calls
        await addEvent(tx, fresh, "text", { actorLabel: source.aiName, data: { reason: d.reason } });
        if (w.handOff) await handOver(tx, fx, fresh, w.handOff);
        fx.changed.push({ orgId: d.organizationId, leadId: lead.id });
      });
    }),
  );
  return { ...fx, sent, failed };
}

/** The switches, for one lead. */
export const aiMayText = (source: Pick<LeadSource, "aiMode" | "enabled">, testPhones: string[], lead: Pick<Lead, "phone" | "aiPaused" | "test" | "deletedAt" | "status">) =>
  source.enabled && !lead.aiPaused && !lead.test && !lead.deletedAt && !!lead.phone && lead.status !== "won" && lead.status !== "lost" &&
  (source.aiMode === "on" || (source.aiMode === "test" && testPhones.includes(lead.phone)));

/** The agent the lead is with; the owners and admins when it is with nobody. */
async function tellAgent(db: DbLike, fx: Effects, lead: Lead, title: string, body: string) {
  const to = lead.assignedTo ? [lead.assignedTo] : await filterCanSee(db, lead.organizationId, await adminIds(db, lead.organizationId), lead);
  for (const userId of to) fx.notifications.push(await createNotification(db, { organizationId: lead.organizationId, userId, kind: "lead.text", priority: "high", title, body, url: leadUrl(lead) }));
}
const handOver = (db: DbLike, fx: Effects, lead: Lead, why: string) => tellAgent(db, fx, lead, `Needs your answer · ${leadLabel(lead)}`, `${leadSummary(lead)}. ${why}`);

/** Has a person called, texted or closed this lead since? */
const personTookOver = (lead: Lead, since: Date) => [lead.lastStaffTextAt, lead.callStartedAt, lead.firstReplyAt].some((t) => t && t >= since) || lead.status === "won" || lead.status === "lost";

/** Worker: a question passed to an agent that nobody took within five minutes → managers, once. */
export async function escalateHandOffs(db: Db, now = new Date()): Promise<Effects & { escalated: number }> {
  const fx = newEffects();
  const D = schema.leadAiTexts, L = schema.leads;
  let escalated = 0;
  await db.transaction(async (tx) => {
    const cut = new Date(now.getTime() - ESCALATE_MINUTES * 60_000);
    const rows = await tx.select({ id: D.id, leadId: D.leadId, handOff: D.handOff, createdAt: D.createdAt }).from(D).where(and(eq(D.status, "sent"), sql`${D.handOff} is not null`, isNull(D.escalatedAt), lt(D.createdAt, cut))).orderBy(asc(D.createdAt)).limit(50).for("update", { skipLocked: true });
    for (const d of rows) {
      await tx.update(D).set({ escalatedAt: now }).where(eq(D.id, d.id));
      const lead = (await tx.query.leads.findFirst({ where: eq(L.id, d.leadId) })) as Lead;
      if (lead.deletedAt || personTookOver(lead, d.createdAt)) continue;
      const settings = await getLeadSettings(tx, lead.organizationId);
      let to = await missRecipients(tx, { ...settings, alertAssignee: false }, lead);
      if (!to.length) to = await filterCanSee(tx, lead.organizationId, await adminIds(tx, lead.organizationId), lead);
      for (const userId of to) if (userId !== lead.assignedTo) fx.notifications.push(await createNotification(tx, { organizationId: lead.organizationId, userId, kind: "lead.text", priority: "high", title: `Nobody has answered yet · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. ${d.handOff}`, url: leadUrl(lead) }));
      escalated++;
    }
  });
  return { ...fx, escalated };
}

// ───────────── the customer texted ─────────────

/** The website says the customer sent a text (event lead.message). Only the time is kept; the chat stays on the website. */
export async function customerTexted(db: DbLike, fx: Effects, lead: Lead, msg: { at: Date }): Promise<Lead> {
  if (lead.lastCustomerTextAt && lead.lastCustomerTextAt >= msg.at) return lead;
  const [updated] = await db.update(schema.leads).set({ lastCustomerTextAt: msg.at }).where(eq(schema.leads.id, lead.id)).returning();
  await dropAiText(db, lead.id); // what she was writing didn't know about this text
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  // She answers right away unless a person is already working with them; then that person should know
  const settings = await getLeadSettings(db, lead.organizationId);
  const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!;
  const hers = !lead.firstReplyAt && !maybeOnPhone(settings, updated as Lead, "customer_text", msg.at) && !!settings.aiTextsSince && aiMayText(source, settings.aiTestPhones, lead);
  if (lead.assignedTo && !lead.test && !hers) await tellAgent(db, fx, lead, `Customer texted · ${leadLabel(lead)}`, `${leadSummary(lead)}. Open the lead to read it.`);
  return updated as Lead;
}

// ───────────── an agent texts from Connect ─────────────

/** Texting works for a website once its AI mode isn't "off" (that is also when its side is ready). */
export async function checkOwnText(db: DbLike, lead: Lead, raw: string, now = new Date()): Promise<{ text: string; source: LeadSource }> {
  const text = raw.trim();
  if (!text) throw new TextError("Write a text first");
  if (text.length > MAX_TEXT) throw new TextError(`Keep the text under ${MAX_TEXT} characters`);
  const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!;
  if (source.aiMode === "off") throw new TextError(`Texting from JD Connect is switched off for ${source.name}`);
  if (lead.test) throw new TextError("This is a test lead, so nothing is sent");
  if (!lead.phone) throw new TextError("This customer has no phone number");
  const other = otherSiteIn(text, source, await sitesOf(db, lead.organizationId));
  if (other) throw new TextError(`This customer came from ${source.name}. Take "${other}" out of the text.`);
  return { text, source };
}

/** `sendId` stays the same when the agent tries again: the website sends each id once. */
export async function sendOwnText(source: LeadSource, lead: Lead, input: { text: string; sendId: string }, actor: Actor, send?: SitePost): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await askSite(source, lead, "text.send", { sendId: input.sendId, text: input.text, as: "staff", by: actor.label }, { timeoutMs: 30_000, send });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Not sent: ${(e as Error).message}`.slice(0, 300) };
  }
}

/** An agent's own text is a reply, like a text sent from the website's admin. */
export async function ownTextSent(db: DbLike, fx: Effects, lead: Lead, actor: Actor, now = new Date()) {
  let current = lead.assignedTo ? lead : await assignLead(db, fx, lead, actor.userId, { ...actor, reason: "self" });
  current = await markReplied(db, fx, current, { at: now, by: actor.label, channel: "sms", actorUserId: actor.userId, fromSite: false });
  if (current.status === "new") await setStatusFromConnect(db, fx, current, "contacted", actor);
}

export async function pauseAi(db: DbLike, fx: Effects, lead: Lead, paused: boolean) {
  await db.update(schema.leads).set({ aiPaused: paused }).where(eq(schema.leads.id, lead.id));
  if (paused) await dropAiText(db, lead.id);
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
}

/**
 * For the lead page: will she text, and is she waiting for a person? The customer's texts are always shown, also when
 * texting is switched off for the website (Amit, 2026-12-30). null = no texts possible: no phone, or not connected.
 */
export async function textsInfo(db: DbLike, lead: Lead, source: LeadSource) {
  if (lead.test || !lead.phone || !textsUrl(source)) return null;
  const settings = await getLeadSettings(db, lead.organizationId);
  const D = schema.leadAiTexts;
  const last = await db.query.leadAiTexts.findFirst({ where: and(eq(D.leadId, lead.id), eq(D.status, "sent"), sql`${D.handOff} is not null`), orderBy: desc(D.createdAt) });
  return {
    name: source.aiName,
    canAuto: !!settings.aiTextsSince && aiMayText(source, settings.aiTestPhones, { ...lead, aiPaused: false }),
    paused: lead.aiPaused,
    waitSeconds: settings.aiWaitSeconds,
    handOff: last && !personTookOver(lead, last.createdAt) ? last.handOff : null,
  };
}
