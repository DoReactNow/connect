import { headers } from "next/headers";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import type { NotificationPayload } from "@connect/shared";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function current() {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s?.session.activeOrganizationId) return null;
  return { userId: s.user.id, orgId: s.session.activeOrganizationId };
}

export async function GET() {
  const c = await current();
  if (!c) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = getDb();
  const mine = and(eq(schema.notifications.userId, c.userId), eq(schema.notifications.organizationId, c.orgId));
  const rows = await db.select().from(schema.notifications).where(mine).orderBy(desc(schema.notifications.createdAt)).limit(20);
  const [unread] = await db.select({ n: count() }).from(schema.notifications).where(and(mine, isNull(schema.notifications.readAt)));
  const items = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    priority: r.priority as NotificationPayload["priority"],
    title: r.title,
    body: r.body,
    url: r.url,
    createdAt: r.createdAt.toISOString(),
    read: Boolean(r.readAt),
  }));
  return Response.json({ items, unread: unread?.n ?? 0 });
}

/** Mark all as read. */
export async function POST() {
  const c = await current();
  if (!c) return Response.json({ error: "unauthorized" }, { status: 401 });
  await getDb()
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(and(eq(schema.notifications.userId, c.userId), eq(schema.notifications.organizationId, c.orgId), isNull(schema.notifications.readAt)));
  return Response.json({ ok: true });
}
