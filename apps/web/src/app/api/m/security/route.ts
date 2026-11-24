import { and, eq, isNotNull } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { apiAuth, clientIp } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Phone app → two-step sign-in screen. Works even when the org requires 2FA and it isn't set up yet. */
export async function GET() {
  const a = await apiAuth({ allowMissing2fa: true });
  if (a instanceof Response) return a;
  const db = getDb();
  const [u, pw, st] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.id, a.s.user.id), columns: { twoFactorEnabled: true } }),
    db.query.accounts.findFirst({ where: and(eq(schema.accounts.userId, a.s.user.id), eq(schema.accounts.providerId, "credential"), isNotNull(schema.accounts.password)), columns: { id: true } }),
    db.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, a.orgId), columns: { require2fa: true } }),
  ]);
  return Response.json({ enabled: Boolean(u?.twoFactorEnabled), hasPassword: Boolean(pw), required: Boolean(st?.require2fa) });
}

/** Called after turning it on or off on the phone, for the audit log (same as the website's recordTwoFactorChange). */
export async function POST() {
  const a = await apiAuth({ allowMissing2fa: true });
  if (a instanceof Response) return a;
  const db = getDb();
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, a.s.user.id), columns: { twoFactorEnabled: true } });
  await audit(db, { organizationId: a.orgId, actorUserId: a.s.user.id, action: u?.twoFactorEnabled ? "security.2fa_enabled" : "security.2fa_disabled", targetType: "user", targetId: a.s.user.id, ipAddress: await clientIp() });
  return Response.json({ ok: true, enabled: Boolean(u?.twoFactorEnabled) });
}
