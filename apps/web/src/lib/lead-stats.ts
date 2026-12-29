import "server-only";
import { and, asc, eq, gte, isNotNull, isNull, lt, lte, notInArray, sql } from "drizzle-orm";
import { schema, type Tx } from "@connect/db";
import { currentOrLastShift, leadScopeWhere, leadWonByHandSql, leadWonSql, maskLeadNames, type LeadScope, type LeadSettings, zonedTimeToUtc } from "@connect/db/leads";
import { filterWhere, type LeadFilters } from "./leads";

export const RANGES = { shift: "Tonight’s shift", week: "Last 7 days", month: "Last 30 days", quarter: "Last 90 days", year: "Last 12 months", all: "All time" } as const;
export type Range = keyof typeof RANGES | "custom";
const DAYS = { week: 7, month: 30, quarter: 90, year: 365 } as const;

const isDay = (d?: string): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

/** The dashboard's period from the address: a known range, or custom with at least one valid date. */
export function periodFrom(sp: Record<string, string | undefined>): { range: Range; from?: string; to?: string } {
  let from = isDay(sp.from) ? sp.from : undefined;
  let to = isDay(sp.to) ? sp.to : undefined;
  if (from && to && from > to) [from, to] = [to, from];
  if (from || to) return { range: "custom", from, to };
  return { range: sp.range && sp.range in RANGES ? (sp.range as Range) : "shift" };
}
export type Period = ReturnType<typeof periodFrom>;

export function rangeWindow(p: Period, settings: LeadSettings, now = new Date()) {
  if (p.range === "shift") return currentOrLastShift(settings, now);
  if (p.range === "all") return { start: new Date(0), end: now };
  if (p.range !== "custom") return { start: new Date(now.getTime() - DAYS[p.range] * 86400000), end: now };
  const midnight = (day: string, plus = 0) => {
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    return zonedTimeToUtc(settings.timezone || "Asia/Kolkata", y, m, d + plus, 0, 0);
  };
  const end = p.to ? new Date(midnight(p.to, 1).getTime() - 1) : now;
  return { start: p.from ? midnight(p.from) : new Date(0), end: end > now ? now : end };
}

const replySecs = sql<number>`extract(epoch from (${schema.leads.firstReplyAt} - ${schema.leads.receivedAt}))`;
const median = sql<number | null>`percentile_cont(0.5) within group (order by ${replySecs}) filter (where ${schema.leads.timed} and ${schema.leads.firstReplyAt} is not null)`.mapWith((v) => (v == null ? null : Number(v)));
const cnt = (cond: ReturnType<typeof sql>) => sql<number>`count(*) filter (where ${cond})`.mapWith(Number);

/**
 * Dashboard numbers. Leads count in the period they came in; sales and revenue in the period the customer bought
 * (Amit, 2026-12-29). `converted` = how many of the period's leads have bought so far, so it never mixes the two.
 * Only leads this person may see (Lead access), with the dashboard filters.
 */
export async function leadStats(tx: Tx, period: Period, settings: LeadSettings, scope: LeadScope, allFilters: LeadFilters = {}) {
  const now = new Date();
  const w = rangeWindow(period, settings, now);
  const filters = { ...allFilters, from: undefined, to: undefined }; // the dates are the period
  const scoped = and(leadScopeWhere(scope), ...filterWhere(filters, settings.timezone || "Asia/Kolkata"));
  const inRange = and(
    scoped,
    gte(schema.leads.receivedAt, w.start),
    lte(schema.leads.receivedAt, w.end),
    eq(schema.leads.test, false),
    isNull(schema.leads.deletedAt),
  );
  const [totals] = await tx
    .select({
      total: sql<number>`count(*)`.mapWith(Number),
      quoted: cnt(sql`${schema.leads.status} = 'quoted'`),
      converted: cnt(leadWonSql()),
      missed: cnt(sql`${schema.leads.missCount} > 0`),
      median,
    })
    .from(schema.leads)
    .where(inRange);

  const bySource = await tx
    .select({
      sourceId: schema.leads.sourceId,
      name: schema.leadSources.name,
      short: schema.leadSources.short,
      total: sql<number>`count(*)`.mapWith(Number),
      answered: cnt(sql`${schema.leads.firstReplyAt} is not null`),
      late: cnt(sql`${schema.leads.missCount} > 0`),
      converted: cnt(leadWonSql()),
      median,
    })
    .from(schema.leads)
    .innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
    .where(inRange)
    .groupBy(schema.leads.sourceId, schema.leadSources.name, schema.leadSources.short)
    .orderBy(asc(schema.leadSources.name));

  const byPerson = await tx
    .select({
      userId: schema.leads.assignedTo,
      name: sql<string | null>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})`,
      assigned: sql<number>`count(*)`.mapWith(Number),
      missed: cnt(sql`${schema.leads.missCount} > 0`),
      quoted: cnt(sql`${schema.leads.status} = 'quoted'`),
      converted: cnt(leadWonSql()),
      median,
    })
    .from(schema.leads)
    .leftJoin(schema.users, eq(schema.users.id, schema.leads.assignedTo))
    .where(inRange)
    .groupBy(schema.leads.assignedTo, schema.users.name, schema.users.email)
    .orderBy(sql`count(*) desc`);

  const pastLimit = await tx
    .select({
      id: schema.leads.id,
      number: schema.leads.number,
      name: schema.leads.name,
      firstReplyAt: schema.leads.firstReplyAt,
      callBy: schema.leads.callBy,
      vehicle: schema.leads.vehicle,
      partType: schema.leads.partType,
      short: schema.leadSources.short,
      assignee: sql<string | null>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})`,
      replyDueAt: schema.leads.replyDueAt,
    })
    .from(schema.leads)
    .innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
    .leftJoin(schema.users, eq(schema.users.id, schema.leads.assignedTo))
    .where(
      and(
        eq(schema.leads.timed, true),
        isNull(schema.leads.firstReplyAt),
        isNull(schema.leads.deletedAt),
        isNotNull(schema.leads.replyDueAt),
        lt(schema.leads.replyDueAt, now),
        notInArray(schema.leads.status, ["won", "lost"]),
        eq(schema.leads.test, false),
        scoped,
      ),
    )
    .orderBy(asc(schema.leads.replyDueAt))
    .limit(20);

  const sources = (await tx.select().from(schema.leadSources).orderBy(asc(schema.leadSources.name))).filter((x) => !scope.sourceIds || scope.sourceIds.includes(x.id));

  // Sales in the period, whenever the lead came in: CRM orders, plus leads marked won by hand with no order.
  const L = schema.leads;
  const live = and(scoped, eq(L.test, false), isNull(L.deletedAt));
  const who = { sourceId: L.sourceId, userId: L.assignedTo, name: sql<string | null>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})`, site: schema.leadSources.name, short: schema.leadSources.short };
  const orders = await tx
    .select({ ...who, amount: schema.leadSales.amount })
    .from(schema.leadSales)
    .innerJoin(L, eq(L.id, schema.leadSales.leadId))
    .innerJoin(schema.leadSources, eq(schema.leadSources.id, L.sourceId))
    .leftJoin(schema.users, eq(schema.users.id, L.assignedTo))
    .where(and(live, gte(schema.leadSales.soldAt, w.start), lte(schema.leadSales.soldAt, w.end)));
  const byHand = await tx
    .select(who)
    .from(L)
    .innerJoin(schema.leadSources, eq(schema.leadSources.id, L.sourceId))
    .leftJoin(schema.users, eq(schema.users.id, L.assignedTo))
    .where(and(live, leadWonByHandSql(), gte(L.statusUpdatedAt, w.start), lte(L.statusUpdatedAt, w.end)));
  const sold = [...orders, ...byHand.map((r) => ({ ...r, amount: 0 }))];
  const sum = (rows: typeof sold) => ({ won: rows.length, revenue: rows.reduce((n, r) => n + r.amount, 0) });

  // A website or person can have a sale without a new lead in the period: they still need their row.
  const sites = bySource.map((b) => ({ ...b, ...sum(sold.filter((r) => r.sourceId === b.sourceId)) }));
  for (const r of sold)
    if (!sites.some((b) => b.sourceId === r.sourceId))
      sites.push({ sourceId: r.sourceId, name: r.site, short: r.short, total: 0, answered: 0, late: 0, converted: 0, median: null, ...sum(sold.filter((x) => x.sourceId === r.sourceId)) });
  sites.sort((a, b) => a.name.localeCompare(b.name));
  const people = byPerson.map((p) => ({ ...p, ...sum(sold.filter((r) => r.userId === p.userId)) }));
  for (const r of sold)
    if (!people.some((p) => p.userId === r.userId))
      people.push({ userId: r.userId, name: r.name, assigned: 0, missed: 0, quoted: 0, converted: 0, median: null, ...sum(sold.filter((x) => x.userId === r.userId)) });
  return { calls: await callStats(tx, settings, scope, filters, w), window: w, totals: { ...totals!, ...sum(sold) }, bySource: sites, byPerson: people, pastLimit: maskLeadNames(scope, pastLimit), sources };
}

/**
 * Tap to call, per person who tapped (or was given a lead and never tapped). Only leads that came in after it was switched
 * on count as "not tapped". null = switched off.
 */
async function callStats(tx: Tx, settings: LeadSettings, scope: LeadScope, filters: LeadFilters, w: { start: Date; end: Date }) {
  const since = settings.tapToCallSince;
  if (!since) return null;
  const C = schema.leadCalls, L = schema.leads;
  const live = and(leadScopeWhere(scope), ...filterWhere(filters, settings.timezone || "Asia/Kolkata"), eq(L.test, false), isNull(L.deletedAt));
  const person = sql<string>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})`;
  const outcome = (o: string) => cnt(sql`${C.outcome} = ${o}`);
  const taps = await tx
    .select({
      userId: C.userId,
      name: person,
      leads: sql<number>`count(distinct ${C.leadId})`.mapWith(Number),
      wait: sql<number | null>`percentile_cont(0.5) within group (order by ${C.waitedSeconds}) filter (where ${C.waitedSeconds} is not null)`.mapWith((v) => (v == null ? null : Number(v))),
      inTime: cnt(sql`${C.waitedSeconds} <= ${settings.callTapSeconds}`),
      timed: cnt(sql`${C.waitedSeconds} is not null`),
      spoke: outcome("spoke"),
      noAnswer: outcome("no_answer"),
      wrong: outcome("wrong_number"),
      extended: sql<number>`coalesce(sum(${C.extensions}), 0)`.mapWith(Number),
      ranOut: cnt(sql`${C.ranOut} > 0`),
      sales: sql<number>`count(distinct ${C.leadId}) filter (where ${leadWonSql()})`.mapWith(Number),
    })
    .from(C)
    .innerJoin(L, eq(L.id, C.leadId))
    .innerJoin(schema.users, eq(schema.users.id, C.userId))
    .where(and(live, gte(C.startedAt, w.start), lte(C.startedAt, w.end)))
    .groupBy(C.userId, schema.users.name, schema.users.email);
  const never = await tx
    .select({ userId: schema.users.id, name: person, n: sql<number>`count(*)`.mapWith(Number) })
    .from(L)
    .innerJoin(schema.users, eq(schema.users.id, L.assignedTo))
    .where(and(live, gte(L.receivedAt, since > w.start ? since : w.start), lte(L.receivedAt, w.end), sql`not exists (select 1 from lead_calls lc where lc.lead_id = ${L.id} and lc.user_id = ${L.assignedTo})`))
    .groupBy(schema.users.id, schema.users.name, schema.users.email);
  const rows = taps.map((t) => ({ ...t, notTapped: never.find((n) => n.userId === t.userId)?.n ?? 0 }));
  for (const n of never)
    if (!rows.some((r) => r.userId === n.userId)) rows.push({ userId: n.userId, name: n.name, leads: 0, wait: null, inTime: 0, timed: 0, spoke: 0, noAnswer: 0, wrong: 0, extended: 0, ranOut: 0, sales: 0, notTapped: n.n });
  return { tapSeconds: settings.callTapSeconds, people: rows.sort((a, b) => b.leads - a.leads || a.name.localeCompare(b.name)) };
}

/** $12,345 — revenue on the dashboard is in US dollars, like the CRM. */
export const fmtUsd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const pct = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : "—");

export function fmtDuration(secs: number | null) {
  if (secs == null) return "—";
  const s = Math.round(secs);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
