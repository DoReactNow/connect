import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq, sql } from "drizzle-orm";
import * as schema from "./schema/index";
import { DEFAULT_ON, type FeatureKey } from "./features";

export * from "./schema/index";
export * from "./roles";
export * from "./features";
export { schema };

export type Db = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __connectDb?: Db; __connectSql?: ReturnType<typeof postgres> };

/** One shared connection pool per process. */
export function getDb(): Db {
  if (globalForDb.__connectDb) return globalForDb.__connectDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 10), onnotice: () => {} });
  globalForDb.__connectSql = client;
  globalForDb.__connectDb = drizzle(client, { schema });
  return globalForDb.__connectDb;
}

/** Close the pool (scripts and tests). */
export async function closeDb() {
  await globalForDb.__connectSql?.end({ timeout: 5 });
  globalForDb.__connectSql = undefined;
  globalForDb.__connectDb = undefined;
}

export async function isFeatureOn(db: Db, organizationId: string, feature: FeatureKey): Promise<boolean> {
  const row = await db.query.orgFeatures.findFirst({
    where: and(eq(schema.orgFeatures.organizationId, organizationId), eq(schema.orgFeatures.feature, feature)),
  });
  return row ? row.enabled : DEFAULT_ON.includes(feature);
}

export async function audit(
  db: Db,
  entry: {
    organizationId?: string | null;
    actorUserId?: string | null;
    action: string;
    targetType?: string;
    targetId?: string;
    data?: Record<string, unknown>;
    ipAddress?: string | null;
  },
): Promise<void> {
  await db.insert(schema.auditLog).values({ ...entry, organizationId: entry.organizationId ?? null });
}

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Run user-facing queries with the tenant guard on: inside this transaction Postgres only shows rows of `orgId`
 * for the protected tables (leads, lead_events, lead_sources, lead_settings, member_status, notifications,
 * org_features), even if a query forgets its organization_id filter.
 */
export async function withOrg<T>(orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    await tx.execute(sql`set local role connect_app`);
    return fn(tx);
  });
}
