import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Register this phone for push (Expo push token). A token moves to whoever signs in on that phone. */
export async function POST(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const b = (await req.json().catch(() => ({}))) as { token?: string; platform?: string; deviceName?: string; appVersion?: string };
  if (!b.token || !/^Expo(nent)?PushToken\[[^\]]+\]$/.test(b.token)) return Response.json({ error: "Bad token" }, { status: 400 });
  const platform = b.platform === "android" ? "android" : "ios";
  // Tied to this sign-in: when the session ends (signed out from Devices, expired, account deleted) the row goes too.
  const values = { userId: a.s.user.id, sessionId: a.s.session.id, token: b.token, platform, deviceName: b.deviceName?.slice(0, 80) ?? null, appVersion: b.appVersion?.slice(0, 20) ?? null, lastSeenAt: new Date() };
  await getDb().insert(schema.mobileDevices).values(values).onConflictDoUpdate({ target: schema.mobileDevices.token, set: values });
  return Response.json({ ok: true });
}

/** Sign-out on the phone: stop pushing to it. */
export async function DELETE(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const b = (await req.json().catch(() => ({}))) as { token?: string };
  if (b.token) await getDb().delete(schema.mobileDevices).where(and(eq(schema.mobileDevices.token, b.token), eq(schema.mobileDevices.userId, a.s.user.id)));
  return Response.json({ ok: true });
}
