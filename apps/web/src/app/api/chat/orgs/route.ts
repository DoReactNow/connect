import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema, withOrg } from "@connect/db";
import { unreadBadge } from "@connect/db/chat";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Org switcher + rail tile: my organisations with member counts and unread (DMs + mentions, like the app badge). */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const db = getDb();
  const mine = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name, slug: schema.organizations.slug, role: schema.members.role })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
    .where(and(eq(schema.members.userId, a.s.user.id), isNull(schema.members.deactivatedAt)))
    .orderBy(schema.organizations.name);
  if (!mine.length) return Response.json({ orgs: [] });
  const sizes = await db
    .select({ orgId: schema.members.organizationId, n: count() })
    .from(schema.members)
    .where(and(inArray(schema.members.organizationId, mine.map((o) => o.id)), isNull(schema.members.deactivatedAt)))
    .groupBy(schema.members.organizationId);
  const orgs = await Promise.all(
    mine.slice(0, 20).map(async (o) => ({
      ...o,
      members: sizes.find((x) => x.orgId === o.id)?.n ?? 0,
      unread: await withOrg(o.id, (tx) => unreadBadge(tx, o.id, a.s.user.id)).catch(() => 0),
      current: o.id === a.orgId,
    })),
  );
  return Response.json({ orgs });
}
