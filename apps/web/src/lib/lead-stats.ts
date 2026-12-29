import "server-only";
import { and, asc, eq, gte, isNotNull, isNull, lt, lte, notInArray, sql } from "drizzle-orm";
import { schema, type Tx } from "@connect/db";
import { currentOrLastShift, leadRevenueSql, leadScopeWhere, leadWonSql, type LeadScope, type LeadSettings } from "@connect/db/leads";
import { filterWhere, type LeadFilters } from "./leads";

export const RANGES = { shift: "Tonight’s shift", week: "Last 7 days", month: "Last 30 days" } as const;
export type Range = keyof typeof RANGES;

export function rangeWindow(range: Range, settings: LeadSettings, now = new Date()) {
  if (range === "shift") return currentOrLastShift(settings, now);
  return { start: new Date(now.getTime() - (range === "week" ? 7 : 30) * 86400000), end: now };
}

const replySecs = sql<number>`extract(epoch from (${schema.leads.firstReplyAt} - ${schema.leads.receivedAt}))`;
const median = sql<number | null>`percentile_cont(0.5) within group (order by ${replySecs}) filter (where ${schema.leads.timed} and ${schema.leads.firstReplyAt} is not null)`.mapWith((v) => (v == null ? null : Number(v)));
const revenue = sql<number>`coalesce(sum(${leadRevenueSql()}), 0)`.mapWith(Number);
const cnt = (cond: ReturnType<typeof sql>) => sql<number>`count(*) filter (where ${cond})`.mapWith(Number);

/** Dashboard numbers — only leads this person may see (Lead access), with the dashboard filters. */
export async function leadStats(tx: Tx, range: Range, settings: LeadSettings, scope: LeadScope, filters: LeadFilters = {}) {
  const now = new Date();
  const w = rangeWindow(range, settings, now);
  const scoped = and(leadScopeWhere(scope), ...filterWhere(filters, settings.timezone || "Asia/Kolkata"));
  const inRange = and(
    scoped,
    gte(schema.leads.receivedAt, w.start),
    lte(schema.leads.receivedAt, range === "shift" ? w.end : now),
    eq(schema.leads.test, false),
    isNull(schema.leads.deletedAt),
  );
  const [totals] = await tx
    .select({
      total: sql<number>`count(*)`.mapWith(Number),
      quoted: cnt(sql`${schema.leads.status} = 'quoted'`),
      won: cnt(leadWonSql()),
      revenue,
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
      won: cnt(leadWonSql()),
      revenue,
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
      won: cnt(leadWonSql()),
      revenue,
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
  return { window: w, totals: totals!, bySource, byPerson, pastLimit, sources };
}

/** $12,345 — revenue on the dashboard is in US dollars, like the CRM. */
export const fmtUsd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const pct = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : "—");

export function fmtDuration(secs: number | null) {
  if (secs == null) return "—";
  const s = Math.round(secs);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
