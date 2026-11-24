import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { checkIpAccess, normalizeIp } from "@connect/db/access";
import { touchActivity } from "@connect/db/billing";
import { auth } from "./auth";
import { expireIfIdle } from "./session-timeout";

/** The visitor's IP. Behind Traefik it is X-Real-Ip (Traefik overwrites it; clients can't spoof it). */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const direct = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0];
  const ip = normalizeIp(direct);
  if (ip) return ip;
  return process.env.NODE_ENV === "production" ? null : "127.0.0.1";
}

const logged = new Map<string, number>();
async function logBlocked(orgId: string, userId: string, ip: string | null, reason: string) {
  const key = `${orgId}:${userId}:${ip}`;
  if ((logged.get(key) ?? 0) > Date.now() - 3600_000) return; // once an hour per person + IP
  logged.set(key, Date.now());
  await audit(getDb(), { organizationId: orgId, actorUserId: userId, action: "access.ip_blocked", ipAddress: ip, data: { reason } }).catch(() => {});
}

/** "Last active" in Members admin + "active this month" (billing): written at most every 5 minutes per person + org. */
const touched = new Map<string, number>();
export async function touchLastActive(orgId: string, userId: string) {
  const key = `${orgId}:${userId}`;
  const now = Date.now();
  if ((touched.get(key) ?? 0) > now - 5 * 60_000) return;
  touched.set(key, now);
  await getDb()
    .update(schema.members)
    .set({ lastActiveAt: new Date(now) })
    .where(and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, userId)))
    .catch(() => {});
  await touchActivity(getDb(), orgId, userId).catch(() => {}); // "active this month" for Plan & billing
}

/** For pages and server actions: redirect to /blocked when this network isn't allowed. */
export async function enforceIp(orgId: string, userId: string, role: string) {
  const ip = await clientIp();
  const d = await checkIpAccess(getDb(), orgId, userId, role, ip);
  if (d.allowed) return;
  await logBlocked(orgId, userId, ip, d.reason);
  redirect(`/blocked?r=${d.reason}`);
}

/** For API routes: the session + org, or a 401/403 response. */
export async function apiAuth(opts: { allowMissing2fa?: boolean } = {}) {
  const h = await headers();
  await expireIfIdle(h); // org's session timeout (Settings → Security)
  const s = await auth.api.getSession({ headers: h });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const m = await getDb().query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, s.user.id)) });
  if (!m) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (m.deactivatedAt) return Response.json({ error: "Your access to this organisation is switched off. Ask an admin to reactivate you." }, { status: 403 });
  if (!s.user.twoFactorEnabled && !opts.allowMissing2fa) {
    const st = await getDb().query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, orgId), columns: { require2fa: true } });
    if (st?.require2fa) return Response.json({ error: "Your organisation requires two-step sign-in. Set it up now to keep using Connect.", code: "2fa_required" }, { status: 403 });
  }
  const ip = await clientIp();
  const d = await checkIpAccess(getDb(), orgId, s.user.id, m.role, ip);
  if (!d.allowed) {
    await logBlocked(orgId, s.user.id, ip, d.reason);
    return Response.json({ error: "Connect isn't available on this network" }, { status: 403 });
  }
  void touchLastActive(orgId, s.user.id);
  return { s, orgId, role: m.role };
}
