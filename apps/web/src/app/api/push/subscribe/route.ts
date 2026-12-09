import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

interface Body {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

/**
 * Real browser push services only (Chrome/Edge/Android → FCM, Firefox → Mozilla, Safari → Apple, old Edge / Windows
 * → WNS). Anything else would make the worker POST to an address of the caller's choosing.
 */
function knownPushHost(endpoint: string) {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const h = u.hostname.toLowerCase();
  return (
    h === "fcm.googleapis.com" ||
    h.endsWith(".push.services.mozilla.com") ||
    h.endsWith(".push.apple.com") ||
    h.endsWith(".notify.windows.com")
  );
}

/** Save this browser's Web Push subscription for the signed-in user. */
export async function POST(req: Request) {
  const h = await headers();
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s } = a;
  const b = (await req.json().catch(() => ({}))) as Body;
  if (!b.endpoint || !knownPushHost(b.endpoint) || !b.keys?.p256dh || !b.keys.auth || b.endpoint.length > 1000)
    return Response.json({ error: "invalid subscription" }, { status: 400 });
  const db = getDb();
  const existing = await db.query.pushSubscriptions.findFirst({ where: eq(schema.pushSubscriptions.endpoint, b.endpoint) });
  // Someone else's endpoint: only the same browser (same subscription keys) may move it to the person now signed in
  // there. Knowing an endpoint URL alone must not let anyone take over another person's notifications.
  if (existing && existing.userId !== s.user.id && (existing.p256dh !== b.keys.p256dh || existing.auth !== b.keys.auth))
    return Response.json({ error: "subscription belongs to someone else" }, { status: 409 });
  await db
    .insert(schema.pushSubscriptions)
    .values({ userId: s.user.id, endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, userAgent: h.get("user-agent") })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: { userId: s.user.id, p256dh: b.keys.p256dh, auth: b.keys.auth, userAgent: h.get("user-agent") },
    });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s } = a;
  const b = (await req.json().catch(() => ({}))) as Body;
  if (b.endpoint)
    await getDb()
      .delete(schema.pushSubscriptions)
      .where(and(eq(schema.pushSubscriptions.endpoint, b.endpoint), eq(schema.pushSubscriptions.userId, s.user.id)));
  return Response.json({ ok: true });
}
