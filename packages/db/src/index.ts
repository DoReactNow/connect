import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq } from "drizzle-orm";
import * as schema from "./schema/index";
import { DEFAULT_ON, type FeatureKey } from "./features";

export * from "./schema/index";
export * from "./roles";
export * from "./features";
export { schema };

export type Db = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __connectDb?: Db };

/** One shared connection pool per process. */
export function getDb(): Db {
  if (globalForDb.__connectDb) return globalForDb.__connectDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 10) });
  globalForDb.__connectDb = drizzle(client, { schema });
  return globalForDb.__connectDb;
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
