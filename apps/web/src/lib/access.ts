import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { checkIpAccess, normalizeIp, officeAllowsOrg, officeLockFor, type OfficeLock } from "@connect/db/access";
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
  if (!s) return Response.json({ error: "unauthorized" }, { status: 401 });
  // Signed in but not in an organisation yet: the phone shows "Join your company / create one" (/api/m/start)
  const noOrg = () => Response.json({ error: "You're not in an organisation yet", code: "no_org" }, { status: 403 });
  const orgId = s.session.activeOrganizationId;
  if (!orgId) return noOrg();
  const m = await getDb().query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, s.user.id)) });
  if (!m) return noOrg();
  if (m.deactivatedAt) return Response.json({ error: "Your access to this organisation is switched off. Ask an admin to reactivate you." }, { status: 403 });
  if (!s.user.twoFactorEnabled && !opts.allowMissing2fa) {
    const st = await getDb().query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, orgId), columns: { require2fa: true } });
    if (st?.require2fa) return Response.json({ error: "Your organisation requires two-step sign-in. Set it up now to keep using JD Connect.", code: "2fa_required" }, { status: 403 });
  }
  const ip = await clientIp();
  const lock = await officeLockFor(getDb(), ip, { userId: s.user.id, email: s.user.email });
  if (!officeAllowsOrg(lock, orgId)) {
    await logOfficeBlock(lock, ip, { userId: s.user.id, email: s.user.email }, "open_other_org", { orgId, via: "app" });
    return Response.json({ error: "On this office network only your company’s JD Connect can be used", code: "office_lock" }, { status: 403 });
  }
  const d = await checkIpAccess(getDb(), orgId, s.user.id, m.role, ip);
  if (!d.allowed) {
    await logBlocked(orgId, s.user.id, ip, d.reason);
    return Response.json({ error: "JD Connect isn't available on this network" }, { status: 403 });
  }
  void touchLastActive(orgId, s.user.id);
  return { s, orgId, role: m.role };
}

// ---------- Office network lock (docs/OFFICE_NETWORK_LOCK.md) ----------

/** The office lock for this person on the network they're on now. */
export async function officeLockNow(who: { userId?: string | null; email?: string | null }): Promise<{ lock: OfficeLock; ip: string | null }> {
  const ip = await clientIp();
  return { lock: await officeLockFor(getDb(), ip, who), ip };
}

const officeLogged = new Map<string, number>();
/** Note a refused attempt in the audit log of each organisation whose office lock refused it (once an hour per person + what). */
export async function logOfficeBlock(lock: OfficeLock, ip: string | null, who: { userId?: string | null; email?: string | null }, what: string, extra: Record<string, unknown> = {}) {
  if (!lock.locked) return;
  const key = `${who.userId ?? who.email}:${what}:${ip}`;
  if ((officeLogged.get(key) ?? 0) > Date.now() - 3600_000) return;
  officeLogged.set(key, Date.now());
  for (const orgId of lock.lockOrgIds)
    await audit(getDb(), { organizationId: orgId, actorUserId: who.userId ?? null, action: "access.office_lock_blocked", ipAddress: ip, data: { what, email: who.email ?? null, ...extra } }).catch(() => {});
}

/**
 * Pages: on a locked office network, people can only use the locking organisation. Opening another one moves them
 * to it; with none, they see the "not available on this network" page.
 */
export async function enforceOfficeLock(user: { id: string; email: string }, orgId: string | null, sessionId: string) {
  const { lock, ip } = await officeLockNow({ userId: user.id, email: user.email });
  if (!lock.locked || (orgId && officeAllowsOrg(lock, orgId))) return;
  await logOfficeBlock(lock, ip, { userId: user.id, email: user.email }, orgId ? "open_other_org" : "no_org", orgId ? { orgId } : {});
  const home = lock.allowedOrgIds[0];
  if (home) {
    await getDb().update(schema.sessions).set({ activeOrganizationId: home }).where(eq(schema.sessions.id, sessionId));
    redirect("/");
  }
  redirect("/blocked?r=office");
}
