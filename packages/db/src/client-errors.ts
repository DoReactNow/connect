/** Error reports (client_errors): store with 24 h de-duplication, list for /platform/errors, delete after 30 days. */
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { setErrorSink } from "@connect/shared";
import { cleanReport, ERROR_LIMITS, errorFingerprint, type ClientErrorSource } from "@connect/shared/client-errors";
import { getDb, schema, type Db } from "./index";

export interface RecordErrorInput {
  source: ClientErrorSource;
  message: string;
  stack?: string | null;
  url?: string | null;
  release?: string | null;
  platform?: string | null;
  extra?: Record<string, unknown> | null;
  organizationId?: string | null;
  userId?: string | null;
}

/**
 * Store one error. Text is scrubbed + cut again here (whoever calls). The same fingerprint seen in the last 24 h
 * bumps that row's count and last_seen_at (and keeps the newest release) instead of adding a row.
 */
export async function recordError(db: Db, input: RecordErrorInput): Promise<{ id: string; deduped: boolean }> {
  const r = cleanReport(input);
  const fingerprint = errorFingerprint(r.source, r.message, r.stack);
  const since = new Date(Date.now() - ERROR_LIMITS.dedupeHours * 3600_000);
  const t = schema.clientErrors;
  const bumped = await db
    .update(t)
    .set({ count: sql`${t.count} + 1`, lastSeenAt: new Date(), ...(r.release ? { release: r.release } : {}) })
    .where(
      eq(
        t.id,
        sql`(select id from client_errors where fingerprint = ${fingerprint} and last_seen_at >= ${since.toISOString()} order by last_seen_at desc limit 1)`,
      ),
    )
    .returning({ id: t.id });
  if (bumped[0]) return { id: bumped[0].id, deduped: true };
  const [row] = await db
    .insert(t)
    .values({ ...r, fingerprint, organizationId: input.organizationId ?? null, userId: input.userId ?? null })
    .returning({ id: t.id });
  return { id: row!.id, deduped: false };
}

/** Delete errors not seen for 30 days (worker, daily). */
export async function pruneClientErrors(db: Db, days: number = ERROR_LIMITS.retentionDays): Promise<number> {
  const t = schema.clientErrors;
  const gone = await db.delete(t).where(lt(t.lastSeenAt, new Date(Date.now() - days * 86400_000))).returning({ id: t.id });
  return gone.length;
}

export interface ErrorGroup {
  fingerprint: string;
  source: string;
  message: string;
  stack: string | null;
  url: string | null;
  release: string | null;
  platform: string | null;
  orgName: string | null;
  total: number;
  orgs: number;
  users: number;
  firstSeen: Date;
  lastSeen: Date;
}

/** Errors grouped by fingerprint (newest last-seen first). Message / stack / release etc. come from the newest row. */
export async function listErrorGroups(db: Db, opts: { source?: string | null; sinceHours: number; limit?: number }): Promise<ErrorGroup[]> {
  const t = schema.clientErrors;
  const since = new Date(Date.now() - opts.sinceHours * 3600_000);
  const where = and(gte(t.lastSeenAt, since), opts.source ? eq(t.source, opts.source) : undefined);
  const stats = await db
    .select({
      fingerprint: t.fingerprint,
      total: sql<number>`sum(${t.count})::int`,
      orgs: sql<number>`count(distinct ${t.organizationId})::int`,
      users: sql<number>`count(distinct ${t.userId})::int`,
      firstSeen: sql<Date>`min(${t.createdAt})`,
      lastSeen: sql<Date>`max(${t.lastSeenAt})`,
    })
    .from(t)
    .where(where)
    .groupBy(t.fingerprint)
    .orderBy(desc(sql`max(${t.lastSeenAt})`))
    .limit(opts.limit ?? 200);
  if (!stats.length) return [];
  const latest = await db
    .selectDistinctOn([t.fingerprint], {
      fingerprint: t.fingerprint,
      source: t.source,
      message: t.message,
      stack: t.stack,
      url: t.url,
      release: t.release,
      platform: t.platform,
      orgName: schema.organizations.name,
    })
    .from(t)
    .leftJoin(schema.organizations, eq(schema.organizations.id, t.organizationId))
    .where(and(where, inArray(t.fingerprint, stats.map((s) => s.fingerprint))))
    .orderBy(t.fingerprint, desc(t.lastSeenAt));
  const byFp = new Map(latest.map((l) => [l.fingerprint, l]));
  return stats.flatMap((s) => {
    const l = byFp.get(s.fingerprint);
    return l ? [{ ...l, total: Number(s.total), orgs: Number(s.orgs), users: Number(s.users), firstSeen: new Date(s.firstSeen), lastSeen: new Date(s.lastSeen) }] : [];
  });
}

/**
 * Make logError() (web app, worker) also store a "server" row. Best effort: never throws, at most 60 rows a minute
 * per process, and a failure to store is silent (no logError → no loop).
 */
export function installServerErrorReporting(service: "web" | "worker" | "realtime") {
  let windowStart = 0;
  let n = 0;
  setErrorSink((svc, message, err, extra) => {
    const now = Date.now();
    if (now - windowStart > 60_000) {
      windowStart = now;
      n = 0;
    }
    if (++n > 60) return;
    const e = err instanceof Error ? err : null;
    const detail = e ? e.message : typeof err === "string" ? err : "";
    const path = typeof extra?.path === "string" ? extra.path : null;
    return recordError(getDb(), {
      source: "server",
      message: detail ? `${message}: ${detail}` : message,
      stack: e?.stack ?? null,
      url: path,
      release: process.env.APP_VERSION ?? "dev",
      platform: `${svc ?? service} · Node ${process.version}`,
      extra: extra ?? null,
      organizationId: null,
      userId: null,
    }).catch(() => {});
  });
}
