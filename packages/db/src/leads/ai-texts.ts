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
import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { publicRequest } from "@connect/shared/net";
import * as schema from "../schema/index";
import type { Db } from "../index";
import { filterCanSee } from "./access";
import {
  addEvent, adminIds, assignLead, createNotification, dropAiText, getLeadForUpdate, getLeadSettings, leadLabel, leadSummary, leadUrl, markReplied, missRecipients,
  newEffects, setStatusFromConnect, type DbLike, type Effects, type Lead, type LeadSource,
} from "./core";
import { canTextAt, customerPlace, mustSayAi } from "./customer-hours";
import { signedHeaders } from "./signing";
import type { OutgoingFile } from "./text-files";

export type LeadAiText = typeof schema.leadAiTexts.$inferSelect;
type Actor = { userId: string; label: string };
/** A message the person sees. */
export class TextError extends Error {}

/** She starts a chat for these. A placed order ("checkout") goes straight to a person; for "abandoned_checkout" see CHECKOUT_MINUTES. */
export const AI_KINDS = ["quote", "price_text", "inbound_text", "other", "order_request"] as const;
/** The website reports a checkout as soon as the phone number is typed. This long without an order means they left (and a placed order takes the lead away). */
const CHECKOUT_MINUTES = 45;
export const MAX_TEXT = 1000;
/** After a person has replied, she only answers a new customer text when nobody else has within this time. */
const PERSON_FIRST_SECONDS = 120;
const ESCALATE_MINUTES = 5;
/** Two machines answering each other must stop. */
export const MAX_AI_TEXTS_PER_DAY = 15;
const WRITING_TIMEOUT_MS = 3 * 60_000;
const MAX_ATTEMPTS = 3;

// ───────────── talking to the website ─────────────

export type SiteMessage = { id: string; at: string; from: "customer" | "staff" | "ai" | "auto"; text: string; failed?: boolean; /** set for texts Connect asked for */ sendId?: string; /** how many pictures the customer sent with it */ pictures?: number };
type SiteAnswer = Record<string, unknown> & { ok?: boolean; error?: string };
export type SitePost = (url: string, init: { headers: Record<string, string>; body: string; timeoutMs: number; maxBytes?: number }) => Promise<{ status: number; text: string }>;

const post: SitePost = async (url, init) => {
  const res = await publicRequest(url, { method: "POST", headers: init.headers, body: init.body, timeoutMs: init.timeoutMs, maxResponseBytes: init.maxBytes ?? 1024 * 1024, allowPrivate: process.env.NODE_ENV !== "production" });
  return { status: res.status, text: await res.text() };
};

/** https://site/api/connect/sync → https://site/api/connect/texts */
export const textsUrl = (source: Pick<LeadSource, "syncUrl">) => (source.syncUrl && /\/sync\/?$/.test(source.syncUrl) ? source.syncUrl.replace(/\/sync\/?$/, "/texts") : null);

/** One signed request about one lead, to that lead's own website only. */
export async function askSite(source: LeadSource, lead: Pick<Lead, "externalId" | "sourceId">, event: "text.thread" | "text.write" | "text.send" | "text.picture", extra: Record<string, unknown> = {}, opts: { timeoutMs?: number; maxBytes?: number; send?: SitePost } = {}): Promise<SiteAnswer> {
  if (source.id !== lead.sourceId) throw new Error("lead belongs to another website");
  if (lead.externalId?.startsWith("seed-")) throw new TextError("This is a demo lead, so nothing is sent"); // never reaches the real websites
  const url = textsUrl(source);
  if (!url) throw new TextError(`${source.name} isn't connected for texts yet`);
  const body = JSON.stringify({ event, occurredAt: new Date().toISOString(), lead: { id: lead.externalId }, ...extra });
  const res = await (opts.send ?? post)(url, { headers: signedHeaders(source.secret, body), body, timeoutMs: opts.timeoutMs ?? 15_000, maxBytes: opts.maxBytes });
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
  return { messages: messages.filter((m) => m && typeof m.text === "string").slice(-200), canText: a.canText !== false && !off, canAttach: a.canAttach === true, why: typeof a.why === "string" ? a.why : off ? `Texting from JD Connect is switched off for ${source.name}.` : null };
}

/** One picture the customer texted. The website reads it from its phone company; it takes files up to 5 MB (base64 is a third longer). */
export async function sitePicture(source: LeadSource, lead: Pick<Lead, "externalId" | "sourceId">, messageId: string, n: number, send?: SitePost): Promise<Uint8Array> {
  const a = await askSite(source, lead, "text.picture", { message: messageId, n }, { timeoutMs: 30_000, maxBytes: 7 * 1024 * 1024, send });
  if (typeof a.data !== "string" || !a.data) throw new Error("the website sent no picture");
  return new Uint8Array(Buffer.from(a.data, "base64"));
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
 * that she is quiet until the customer writes again. Only after two days (we were down) a person has to contact them.
 */
export const ANSWER_WITHIN_HOURS = 48;
const askedAt = (lead: Pick<Lead, "receivedAt" | "lastCustomerTextAt">) => Math.max(lead.receivedAt.getTime(), lead.lastCustomerTextAt?.getTime() ?? 0);
const tooLate = (lead: Pick<Lead, "receivedAt" | "lastCustomerTextAt">, now: Date) => now.getTime() - askedAt(lead) > (ANSWER_WITHIN_HOURS + 24) * 3600_000; // the list below keeps to 48 hours; a day more for one that is on its way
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

const askedSql = sql`greatest(${schema.leads.receivedAt}, ${schema.leads.lastCustomerTextAt})`;
/** This customer has bought: an order on the website, a lead marked Won, or a sale in JD CRM. Any of our websites counts: nobody should be sold a part they have. */
const bought = sql`exists (select 1 from leads b where b.organization_id = ${schema.leads.organizationId} and b.phone = ${schema.leads.phone} and b.deleted_at is null and b.received_at > ${schema.leads.receivedAt} - interval '1 day'
  and (b.status = 'won' or b.kind = 'checkout' or exists (select 1 from lead_sales s where s.lead_id = b.id)))`;

/** Which customers need a text at this moment. */
export function customersToText(tx: DbLike, now: Date) {
  const at = sql`${now.toISOString()}::timestamptz`;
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
  const newest = sql`not exists (select 1 from leads n where n.source_id = ${L.sourceId} and n.phone = ${L.phone} and n.received_at > ${L.receivedAt} and n.deleted_at is null and not n.test)`;
  // Phone companies allow one text about an order somebody left, so not again for a second try or a second lead of theirs
  const heard = sql`exists (select 1 from leads n join lead_ai_texts d on d.lead_id = n.id where n.organization_id = ${L.organizationId} and n.phone = ${L.phone} and n.id <> ${L.id} and d.created_at > ${L.receivedAt} - interval '7 days' and d.status <> 'dropped')`;
  const reason = sql<schema.AiTextReason | null>`case
    when ${onCall} then null
    when ${L.lastCustomerTextAt} >= ${from} and ${L.lastCustomerTextAt} + ${wait} <= ${at} and not ${personTexted} and ${noneSince(L.lastCustomerTextAt)} then 'customer_text'
    when ${L.kind} = 'inbound_text' and ${L.lastCustomerTextAt} is null and ${L.firstReplyAt} is not null and ${L.firstReplyChannel} not in ('email', 'sms') and ${L.lastStaffTextAt} is null
      and ${L.receivedAt} >= ${from} and ${L.receivedAt} + ${wait} <= ${at} and ${noneSince(L.receivedAt)} then 'customer_text'
    when ${L.firstReplyAt} is not null or ${L.status} <> 'new' or ${L.receivedAt} < ${from} then null
    when ${L.callOutcome} = 'no_answer' and ${unanswered} and ${noneSince(L.callStartedAt)} then 'no_answer'
    when ${L.callDueAt} <= ${at} and ${unanswered} and ${noneSince(L.callDueAt)} then 'ran_out'
    when ${agentsOwn} and ${inArray(L.kind, [...AI_KINDS])} and ${L.receivedAt} + ${limit} <= ${at} and ${noneSince(L.receivedAt)} then 'ran_out'
    when not ${agentsOwn} and ${L.callStartedAt} is null and ${inArray(L.kind, [...AI_KINDS])} and ${L.receivedAt} + make_interval(secs => ${S.aiWaitSeconds}) <= ${at} and ${noneSince(L.receivedAt)} then 'no_tap'
    when ${L.kind} = 'abandoned_checkout' and ${L.callStartedAt} is null and ${L.receivedAt} + make_interval(mins => ${CHECKOUT_MINUTES}::int) <= ${at} and ${noneSince(L.receivedAt)} and ${newest} and not ${heard} and not ${bought} then 'left_checkout'
    end`;
  const asked = askedSql;
  const hours = sql`make_interval(hours => ${ANSWER_WITHIN_HOURS})`;
  // The catch-up: messages from the two days before this was switched on. Not at night, and once for a customer who asked
  // more than once. Where the customer is unknown, it waits until it is 9 AM on the west coast.
  const backlog = sql`coalesce(${asked} < ${W.aiBacklogBefore}, false)`;
  const daytime = sql`extract(hour from ${at} at time zone coalesce(${L.customerTimezone}, 'America/Los_Angeles')) between 9 and 19`;
  return tx
    .select({ id: L.id, organizationId: L.organizationId, sourceId: L.sourceId, number: L.number, backlog: sql<boolean>`${backlog}`, reason })
    .from(L)
    .innerJoin(S, eq(S.organizationId, L.organizationId))
    .innerJoin(W, eq(W.id, L.sourceId))
    .where(
      and(
        sql`${S.aiTextsSince} is not null`, eq(W.enabled, true), eq(L.aiPaused, false), isNull(L.deletedAt), eq(L.test, false), sql`${L.phone} is not null`,
        or(eq(W.aiMode, "on"), and(eq(W.aiMode, "test"), sql`${L.phone} = any(${S.aiTestPhones})`)),
        sql`${L.status} not in ('won', 'lost')`,
        sql`case when ${backlog} then ${asked} >= ${W.aiBacklogBefore} - ${hours} and ${at} < ${W.aiBacklogBefore} + interval '1 day' and ${daytime} and ${newest} else ${asked} >= ${at} - ${hours} end`,
        sql`${reason} is not null`,
      ),
    )
    .orderBy(asc(L.receivedAt));
}

// ───────────── follow-ups (2026-12-31) ─────────────

/**
 * Amit: "only 10-20% buy on the first call, rest takes weeks", so she keeps in touch until the customer buys or says stop,
 * also after an agent's quote. Days of quiet before each one: 1, 3, 7, 14, 21, 31, 45, 59 and 80 days after they last
 * wrote. Any text or call in between, hers or an agent's, starts the wait again. It ends three months after the customer's
 * last word: that is how long an inquiry counts as a business relationship (47 CFR 64.1200(f)(5)). A new text starts over.
 */
export const FOLLOW_UP_DAYS = [1, 2, 4, 7, 7, 10, 14, 14, 21];
const FOLLOW_UP_WITHIN_DAYS = 90;
/** Customers from before this was switched on are followed up too, back to here. */
const FOLLOW_UP_BACK_DAYS = 30;
/** One website's number sends a follow-up at most this often, so many due at once go out spread over the day. */
const FOLLOW_UP_EVERY_MINUTES = 3;

/** Who has gone quiet and is due, in any place at any hour; queueFollowUps then looks at the clock where they are. */
export function customersToFollowUp(tx: DbLike, now: Date) {
  const at = sql`${now.toISOString()}::timestamptz`;
  const L = schema.leads, S = schema.leadSettings, W = schema.leadSources;
  const sentTo = sql`from lead_ai_texts d where d.lead_id = ${L.id} and d.status = 'sent' and d.text is not null`;
  const count = sql<number>`(select count(*)::int ${sentTo} and d.reason = 'follow_up' and d.created_at >= ${askedSql})`;
  const touched = sql`greatest(${askedSql}, ${L.lastStaffTextAt}, ${L.firstReplyAt}, ${L.callStartedAt}, (select max(d.created_at) ${sentTo}))`;
  const gap = sql`make_interval(days => (array[${sql.raw(FOLLOW_UP_DAYS.join(","))}]::int[])[${count} + 1])`;
  // Someone who asked on more than one of our websites, or twice, hears from one of them only: where they wrote last
  const newest = sql`not exists (select 1 from leads n where n.organization_id = ${L.organizationId} and n.phone = ${L.phone} and n.id <> ${L.id} and n.deleted_at is null and not n.test
    and (greatest(n.received_at, n.last_customer_text_at), n.id) > (${askedSql}, ${L.id}))`;
  const saidStop = sql`exists (select 1 from leads n where n.organization_id = ${L.organizationId} and n.phone = ${L.phone} and n.ai_done_why = 'stop' and n.ai_done_at >= ${askedSql})`;
  return tx
    .select({ id: L.id, organizationId: L.organizationId, sourceId: L.sourceId, number: L.number, phone: L.phone, zip: L.zip, state: L.state, count })
    .from(L)
    .innerJoin(S, eq(S.organizationId, L.organizationId))
    .innerJoin(W, eq(W.id, L.sourceId))
    .where(
      and(
        sql`${S.aiTextsSince} is not null and ${S.aiFollowUpsSince} is not null`, eq(W.enabled, true), eq(L.aiPaused, false), isNull(L.deletedAt), eq(L.test, false), sql`${L.phone} is not null`,
        or(eq(W.aiMode, "on"), and(eq(W.aiMode, "test"), sql`${L.phone} = any(${S.aiTestPhones})`)),
        sql`${L.status} not in ('won', 'lost') and ${L.kind} <> 'checkout'`,
        // Phone companies allow one text about a checkout somebody left; more only once they have answered
        sql`(${L.kind} <> 'abandoned_checkout' or ${L.lastCustomerTextAt} is not null)`,
        sql`coalesce(${L.callOutcome}, '') <> 'wrong_number'`,
        sql`${askedSql} > ${at} - make_interval(days => ${FOLLOW_UP_WITHIN_DAYS}::int) and ${askedSql} > ${S.aiFollowUpsSince} - make_interval(days => ${FOLLOW_UP_BACK_DAYS}::int)`,
        sql`${count} < ${FOLLOW_UP_DAYS.length}::int and ${touched} + ${gap} <= ${at}`,
        sql`(${L.aiDoneAt} is null or ${L.lastCustomerTextAt} > ${L.aiDoneAt})`,
        sql`(${L.aiNotBefore} is null or ${L.aiNotBefore} <= ${at}) and (${L.callDueAt} is null or ${L.callDueAt} <= ${at})`,
        sql`(${L.followUpAt} is null or ${L.followUpAt} < ${at} - interval '1 day')`, // an agent has planned to contact them
        // Being written right now, or it failed today
        sql`not exists (select 1 from lead_ai_texts d where d.lead_id = ${L.id} and (d.status in ('requested', 'writing', 'sending') or (d.status in ('failed', 'dropped') and d.reason = 'follow_up' and d.created_at > ${at} - interval '6 hours')))`,
        newest, sql`not ${saidStop}`, sql`not ${bought}`,
      ),
    )
    .orderBy(desc(askedSql));
}

/** Worker, every minute: the next customer of each website who may be texted now where they are. */
export async function queueFollowUps(db: Db, now = new Date()): Promise<{ queued: number }> {
  let queued = 0;
  await db.transaction(async (tx) => {
    const D = schema.leadAiTexts;
    const due = await customersToFollowUp(tx, now);
    if (!due.length) return;
    const busy = new Set((await tx.selectDistinct({ id: schema.leads.sourceId }).from(D).innerJoin(schema.leads, eq(schema.leads.id, D.leadId)).where(and(eq(D.reason, "follow_up"), sql`${D.createdAt} > ${now.toISOString()}::timestamptz - make_interval(mins => ${FOLLOW_UP_EVERY_MINUTES}::int)`))).map((x) => x.id));
    for (const l of due) {
      if (busy.has(l.sourceId) || !canTextAt(customerPlace(l.phone!, l.zip, l.state), now)) continue;
      const [free] = await tx.select({ id: schema.leads.id }).from(schema.leads).where(eq(schema.leads.id, l.id)).for("update", { skipLocked: true });
      if (free && (await requestText(tx, l, "follow_up", now))) { queued++; busy.add(l.sourceId); }
    }
  });
  return { queued };
}

/** Worker, every few seconds: puts them on the list. */
export async function queueAiTexts(db: Db, now = new Date()): Promise<Effects & { queued: number }> {
  const fx = newEffects();
  let queued = 0;
  await db.transaction(async (tx) => {
    const due = await customersToText(tx, now).limit(50).for("update", { of: schema.leads, skipLocked: true });
    for (const l of due) if (await requestText(tx, l, l.reason!, now)) queued++;
  });
  return { ...fx, queued };
}

// ───────────── writing and sending ─────────────

type Written = { text: string; handOff: string | null; done: string | null; later: Date | null };
/** What the website can say about a customer she shouldn't follow up any more. */
const DONE = ["stop", "bought", "not_interested", "no_texts"];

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
      const name = d.name ?? (await aiNameFor(db, lead, source));
      const giveUp = async (error: string, final: boolean) => {
        await db.transaction(async (tx) => {
          const fresh = (await getLeadForUpdate(tx, lead.id)) as Lead | undefined;
          const again = !final && d.attempts < MAX_ATTEMPTS;
          const [saved] = await tx.update(D).set({ status: again ? (d.status === "sending" ? "sending" : "requested") : "failed", error: error.slice(0, 300) }).where(and(eq(D.id, d.id), eq(D.attempts, d.attempts), inArray(D.status, ["writing", "sending"]))).returning();
          if (!saved || saved.status !== "failed" || !fresh) return;
          failed++;
          if (d.reason !== "follow_up") await tellAgent(tx, fx, fresh, `Customer waiting · ${leadLabel(fresh)}`, `${leadSummary(fresh)}. ${name} couldn't text them. Please contact them.`);
          if (error.startsWith("AI key")) await tellOwnersKeyIsDead(tx, fx, source, d.id, error, name, now);
          fx.changed.push({ orgId: d.organizationId, leadId: lead.id });
        });
      };

      const late = "Too long since the customer wrote, so it was not sent";
      const following = d.reason === "follow_up";
      const place = customerPlace(lead.phone ?? "", lead.zip, lead.state);
      if (following ? !canTextAt(place, now) : tooLate(lead, now)) return await giveUp(following ? "Outside the hours for follow-ups where they are" : late, true); // also one that kept failing, or waited while we were down
      // Half sent when we stopped, and a person has texted them since
      if (d.status === "sending" && lead.lastStaffTextAt && lead.lastStaffTextAt >= d.createdAt) return void (await db.update(D).set({ status: "dropped" }).where(and(eq(D.id, d.id), eq(D.attempts, d.attempts))));

      let w: Written;
      if (d.status === "sending") w = { text: d.text ?? "", handOff: d.handOff, done: null, later: null };
      else {
        try {
          const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(D).where(and(eq(D.leadId, lead.id), eq(D.status, "sent"), sql`${D.createdAt} > ${now.toISOString()}::timestamptz - interval '1 day'`));
          if (n >= MAX_AI_TEXTS_PER_DAY) return await giveUp("Too many texts in one day", true);
          // She doesn't bring up that she's an AI (Amit, 2026-12-31), except where the law wants it said first
          const intro = mustSayAi(lead.phone ?? "", lead.zip, lead.state) ? `${name}, the AI assistant` : name;
          const extra = following ? await followUpFacts(db, lead) : {};
          const a = await askSite(source, lead, "text.write", { reason: d.reason, name, intro, ...extra }, { timeoutMs: 90_000, send: opts.send });
          w = { text: typeof a.text === "string" ? a.text.trim().slice(0, MAX_TEXT) : "", handOff: typeof a.handOff === "string" && a.handOff.trim() ? a.handOff.trim().slice(0, 300) : null, done: DONE.includes(a.done as string) ? (a.done as string) : null, later: typeof a.later === "string" && !isNaN(Date.parse(a.later)) ? new Date(a.later) : null };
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
          const allowed = fresh && settings?.aiTextsSince && src && aiMayText(src, settings.aiTestPhones, fresh) && !(fresh.callDueAt && fresh.callDueAt > at) && !maybeOnPhone(settings, fresh, d.reason, at) && (following ? !!settings.aiFollowUpsSince : !tooLate(fresh, at));
          const status = !allowed ? "dropped" : w.text ? "sending" : w.handOff ? "sent" : "nothing";
          const [saved] = await tx.update(D).set({ status, name, text: w.text || null, handOff: w.handOff, startedAt: at }).where(and(eq(D.id, d.id), eq(D.status, "writing"), eq(D.attempts, d.attempts))).returning();
          // A follow-up she didn't write, without a reason: look again in a few days, not every minute
          if (following && !w.text && !w.done) w.later ??= new Date(at.getTime() + 3 * 86400_000);
          if (saved && status !== "dropped" && (w.done || w.later)) await tx.update(schema.leads).set({ ...(w.done ? { aiDoneAt: at, aiDoneWhy: w.done } : {}), ...(w.later ? { aiNotBefore: w.later } : {}) }).where(eq(schema.leads.id, lead.id));
          if (saved && status === "sent") await handOver(tx, fx, fresh!, w.handOff!);
          return Boolean(saved) && status === "sending";
        });
        if (!go) return;
      }
      try {
        await askSite(source, lead, "text.send", { sendId: d.id, text: w.text, as: "ai", by: name }, { timeoutMs: 30_000, send: opts.send });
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
        await addEvent(tx, fresh, "text", { actorLabel: name, data: { reason: d.reason } });
        if (w.handOff) await handOver(tx, fx, fresh, w.handOff);
        fx.changed.push({ orgId: d.organizationId, leadId: lead.id });
      });
    }),
  );
  return { ...fx, sent, failed };
}

/** Which follow-up this is since they last wrote, and whether an agent has been in touch. The website knows the chat itself. */
async function followUpFacts(db: DbLike, lead: Lead) {
  const D = schema.leadAiTexts;
  const asked = new Date(askedAt(lead));
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(D).where(and(eq(D.leadId, lead.id), eq(D.reason, "follow_up"), eq(D.status, "sent"), sql`${D.text} is not null and ${D.createdAt} >= ${asked.toISOString()}::timestamptz`));
  return { attempt: n + 1, spokenTo: lead.firstReplyChannel === "call" || lead.callOutcome === "spoke" };
}

/** Her name for this customer: the one she used in the last 30 days (then she introduces herself again), or the website's. */
async function aiNameFor(db: DbLike, lead: Pick<Lead, "phone" | "sourceId">, source: Pick<LeadSource, "aiName">) {
  const D = schema.leadAiTexts, L = schema.leads;
  if (!lead.phone) return source.aiName;
  const [last] = await db.select({ name: D.name }).from(D).innerJoin(L, eq(L.id, D.leadId)).where(and(eq(L.sourceId, lead.sourceId), eq(L.phone, lead.phone), eq(D.status, "sent"), sql`${D.text} is not null and ${D.name} is not null and ${D.createdAt} > now() - interval '30 days'`)).orderBy(desc(D.createdAt)).limit(1);
  return last?.name ?? source.aiName;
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

/** A dead AI key silences her for every customer of that website, so the owners hear it too: at most every six hours. */
async function tellOwnersKeyIsDead(db: DbLike, fx: Effects, source: LeadSource, id: string, error: string, name: string, now: Date) {
  const D = schema.leadAiTexts;
  const [told] = await db.select({ id: D.id }).from(D).innerJoin(schema.leads, eq(schema.leads.id, D.leadId)).where(and(eq(schema.leads.sourceId, source.id), eq(D.status, "failed"), sql`${D.error} like 'AI key%'`, ne(D.id, id), sql`${D.startedAt} > ${now.toISOString()}::timestamptz - interval '6 hours'`)).limit(1);
  if (told) return;
  const body = `The website's AI key is ${error.slice(7)}, so ${name} can't answer customers there. Agents have to until the key is replaced or topped up.`;
  for (const userId of await adminIds(db, source.organizationId)) fx.notifications.push(await createNotification(db, { organizationId: source.organizationId, userId, kind: "lead.text", priority: "high", title: `${name} has stopped · ${source.name}`, body, url: "/leads" }));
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
    const rows = await tx.select({ id: D.id, leadId: D.leadId, handOff: D.handOff, text: D.text, name: D.name, createdAt: D.createdAt }).from(D).where(and(eq(D.status, "sent"), sql`${D.handOff} is not null`, isNull(D.escalatedAt), lt(D.createdAt, cut))).orderBy(asc(D.createdAt)).limit(50).for("update", { skipLocked: true });
    for (const d of rows) {
      await tx.update(D).set({ escalatedAt: now }).where(eq(D.id, d.id));
      const lead = (await tx.query.leads.findFirst({ where: eq(L.id, d.leadId) })) as Lead;
      if (lead.deletedAt || personTookOver(lead, d.createdAt)) continue;
      const settings = await getLeadSettings(tx, lead.organizationId);
      let to = await missRecipients(tx, { ...settings, alertAssignee: false }, lead);
      if (!to.length) to = await filterCanSee(tx, lead.organizationId, await adminIds(tx, lead.organizationId), lead);
      for (const userId of to) if (userId !== lead.assignedTo) fx.notifications.push(await createNotification(tx, { organizationId: lead.organizationId, userId, kind: "lead.text", priority: "high", title: `${d.text ? "Needs a person" : "Nobody has answered yet"} · ${leadLabel(lead)}`, body: `${leadSummary(lead)}. ${d.text ? `${d.name ?? "The AI"} texted them, but this needs a person: ` : ""}${d.handOff}`, url: leadUrl(lead) }));
      escalated++;
    }
  });
  return { ...fx, escalated };
}

// ───────────── the one-time catch-up (2026-12-30) ─────────────

const KEYWORD = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|start|unstop|subscribe|resume|continue|help|info)\s*[.!?]?\s*$/i;

/**
 * Before that day Connect was not told about later texts, or about texts staff typed in the RingCentral app. The websites
 * know both, so each recent lead's chat is read once: who wrote last? Run after a deploy; harmless to run again.
 */
export async function readBacklog(db: Db, send?: SitePost) {
  const L = schema.leads, W = schema.leadSources;
  const out: { source: string; read: number; stopped: string[]; errors: string[] }[] = [];
  for (const s of await db.select().from(W).where(sql`${W.aiMode} <> 'off' and ${W.enabled} and ${W.aiBacklogBefore} > now() - interval '1 day'`)) {
    const row = { source: s.name, read: 0, stopped: [] as string[], errors: [] as string[] };
    const rows = (await db.selectDistinctOn([L.phone]).from(L).where(and(eq(L.sourceId, s.id), isNull(L.deletedAt), eq(L.test, false), sql`${L.phone} is not null`, sql`${L.receivedAt} > ${W.aiBacklogBefore} - interval '30 days'`)).innerJoin(W, eq(W.id, L.sourceId)).orderBy(L.phone, desc(L.receivedAt))).map((x) => x.leads as Lead);
    const todo = rows.filter((l) => l.status !== "won" && l.status !== "lost");
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let l: Lead | undefined; (l = todo.shift()); ) {
        try {
          const chat = await siteThread(s, l, send);
          row.read++;
          if (!chat.canText) row.stopped.push(leadLabel(l));
          const real = chat.messages.filter((m) => !m.failed && m.from !== "auto" && !(m.from === "customer" && KEYWORD.test(m.text)));
          const last = (from: string) => real.filter((m) => m.from === from).reduce<Date | null>((t, m) => (!t || new Date(m.at) > t ? new Date(m.at) : t), null);
          const byHand = [last("staff"), l.lastStaffTextAt, l.firstReplyChannel === "sms" ? l.firstReplyAt : null].reduce<Date | null>((a, b) => (b && (!a || b > a) ? b : a), null);
          const customer = last("customer");
          const set: Partial<typeof L.$inferInsert> = {};
          if (byHand && byHand.getTime() !== l.lastStaffTextAt?.getTime()) set.lastStaffTextAt = byHand;
          // Not when an AI answered it already, or they can't be texted
          if (customer && customer > (l.lastCustomerTextAt ?? l.receivedAt) && real.at(-1)!.from !== "ai" && chat.canText) set.lastCustomerTextAt = customer;
          if (Object.keys(set).length) await db.update(L).set(set).where(eq(L.id, l.id));
        } catch (e) {
          row.errors.push(`${leadLabel(l)}: ${(e as Error).message}`);
        }
      }
    }));
    out.push(row);
  }
  return out;
}

// ───────────── the customer texted ─────────────

/** The website says the customer sent a text (event lead.message). Only the time is kept; the chat stays on the website. */
export async function customerTexted(db: DbLike, fx: Effects, lead: Lead, msg: { at: Date; pictures?: number }, now = new Date()): Promise<Lead> {
  // The AI can't look at a picture, so a person always hears about one, also when she answers the words
  if (msg.pictures && !lead.test) await tellAgent(db, fx, lead, `${msg.pictures > 1 ? "Pictures" : "Picture"} from a customer · ${leadLabel(lead)}`, `${leadSummary(lead)}. Open the lead to see ${msg.pictures > 1 ? "them" : "it"}.`);
  if (lead.lastCustomerTextAt && lead.lastCustomerTextAt >= msg.at) {
    // Texts that arrive out of order: nothing new to answer, but nobody has read this one either
    const [late] = await db.update(schema.leads).set({ customerTextInAt: now }).where(eq(schema.leads.id, lead.id)).returning();
    fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
    return late as Lead;
  }
  const [updated] = await db.update(schema.leads).set({ lastCustomerTextAt: msg.at, customerTextInAt: now }).where(eq(schema.leads.id, lead.id)).returning();
  await dropAiText(db, lead.id); // what she was writing didn't know about this text
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  // She answers right away unless a person is already working with them; then that person should know
  const settings = await getLeadSettings(db, lead.organizationId);
  const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!;
  const hers = !lead.firstReplyAt && !maybeOnPhone(settings, updated as Lead, "customer_text", msg.at) && !!settings.aiTextsSince && aiMayText(source, settings.aiTestPhones, lead);
  if (lead.assignedTo && !lead.test && !hers && !msg.pictures) await tellAgent(db, fx, lead, `Customer texted · ${leadLabel(lead)}`, `${leadSummary(lead)}. Open the lead to read it.`);
  return updated as Lead;
}

// ───────────── an agent texts from Connect ─────────────

/** Texting works for a website once its AI mode isn't "off" (that is also when its side is ready). */
export async function checkOwnText(db: DbLike, lead: Lead, raw: string, now = new Date(), fileNames: string[] = []): Promise<{ text: string; source: LeadSource }> {
  const text = raw.trim();
  if (!text && !fileNames.length) throw new TextError("Write a text first");
  if (text.length > MAX_TEXT) throw new TextError(`Keep the text under ${MAX_TEXT} characters`);
  const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!;
  if (source.aiMode === "off") throw new TextError(`Texting from JD Connect is switched off for ${source.name}`);
  if (lead.test) throw new TextError("This is a test lead, so nothing is sent");
  if (!lead.phone) throw new TextError("This customer has no phone number");
  const sites = await sitesOf(db, lead.organizationId);
  const other = otherSiteIn(text, source, sites);
  if (other) throw new TextError(`This customer came from ${source.name}. Take "${other}" out of the text.`);
  const inName = otherSiteIn(fileNames.map((f) => f.replace(/[-_.]+/g, " ")).join("\n"), source, sites) ?? otherSiteIn(fileNames.join("\n"), source, sites);
  if (inName) throw new TextError(`This customer came from ${source.name}, but a file is named after ${inName}. Attach the right file or rename it.`);
  return { text, source };
}

/** `sendId` stays the same when the agent tries again: the website sends each id once. */
export async function sendOwnText(source: LeadSource, lead: Lead, input: { text: string; sendId: string; files?: OutgoingFile[] }, actor: Actor, send?: SitePost): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await askSite(source, lead, "text.send", { sendId: input.sendId, text: input.text, ...(input.files?.length ? { files: input.files } : {}), as: "staff", by: actor.label }, { timeoutMs: input.files?.length ? 60_000 : 30_000, send });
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
    name: await aiNameFor(db, lead, source),
    canAuto: !!settings.aiTextsSince && aiMayText(source, settings.aiTestPhones, { ...lead, aiPaused: false }),
    paused: lead.aiPaused,
    waitSeconds: settings.aiWaitSeconds,
    handOff: last && !personTookOver(lead, last.createdAt) ? last.handOff : null,
  };
}
