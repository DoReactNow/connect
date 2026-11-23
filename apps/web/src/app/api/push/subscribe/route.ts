import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface Body {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

/** Save this browser's Web Push subscription for the signed-in user. */
export async function POST(req: Request) {
  const h = await headers();
  const s = await auth.api.getSession({ headers: h });
  if (!s) return Response.json({ error: "unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  if (!b.endpoint?.startsWith("https://") || !b.keys?.p256dh || !b.keys.auth)
    return Response.json({ error: "invalid subscription" }, { status: 400 });
  await getDb()
    .insert(schema.pushSubscriptions)
    .values({ userId: s.user.id, endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, userAgent: h.get("user-agent") })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: { userId: s.user.id, p256dh: b.keys.p256dh, auth: b.keys.auth, userAgent: h.get("user-agent") },
    });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return Response.json({ error: "unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  if (b.endpoint)
    await getDb()
      .delete(schema.pushSubscriptions)
      .where(and(eq(schema.pushSubscriptions.endpoint, b.endpoint), eq(schema.pushSubscriptions.userId, s.user.id)));
  return Response.json({ ok: true });
}
