import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { checkIpAccess, normalizeIp } from "@connect/db/access";
import { touchActivity } from "@connect/db/billing";
import { auth } from "./auth";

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

/** For pages and server actions: redirect to /blocked when this network isn't allowed. */
export async function enforceIp(orgId: string, userId: string, role: string) {
  const ip = await clientIp();
  const d = await checkIpAccess(getDb(), orgId, userId, role, ip);
  if (d.allowed) return;
  await logBlocked(orgId, userId, ip, d.reason);
  redirect(`/blocked?r=${d.reason}`);
}

/** For API routes: the session + org, or a 401/403 response. */
export async function apiAuth() {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const m = await getDb().query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, s.user.id)) });
  if (!m) return Response.json({ error: "unauthorized" }, { status: 401 });
  const ip = await clientIp();
  const d = await checkIpAccess(getDb(), orgId, s.user.id, m.role, ip);
  if (!d.allowed) {
    await logBlocked(orgId, s.user.id, ip, d.reason);
    return Response.json({ error: "Connect isn't available on this network" }, { status: 403 });
  }
  await touchActivity(getDb(), orgId, s.user.id).catch(() => {}); // phone app + API calls count as active (billing)
  return { s, orgId, role: m.role };
}
