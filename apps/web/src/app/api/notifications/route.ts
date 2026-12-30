import { and, count, desc, eq, isNull, notInArray, notLike } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { MESSAGE_NOTIFICATION_KINDS, type NotificationPayload } from "@connect/shared";
import { apiAuth } from "@/lib/access";
import { notificationsRead } from "@/lib/effects";

export const dynamic = "force-dynamic";

async function current() {
  const a = await apiAuth();
  if (a instanceof Response) return null;
  return { userId: a.s.user.id, orgId: a.orgId };
}

export async function GET() {
  const c = await current();
  if (!c) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = getDb();
  // The bell is for everything except messages and lead alerts (those count on the Chats and Leads icons)
  const mine = and(eq(schema.notifications.userId, c.userId), eq(schema.notifications.organizationId, c.orgId), notInArray(schema.notifications.kind, [...MESSAGE_NOTIFICATION_KINDS]), notLike(schema.notifications.kind, "lead.%"));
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
    .where(and(eq(schema.notifications.userId, c.userId), eq(schema.notifications.organizationId, c.orgId), isNull(schema.notifications.readAt), notInArray(schema.notifications.kind, [...MESSAGE_NOTIFICATION_KINDS])));
  notificationsRead(c.userId);
  return Response.json({ ok: true });
}
