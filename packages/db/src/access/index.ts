import { and, eq } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import { decideIp, type IpDecision, type IpPolicy, type IpRuleLike } from "./ip";

export * from "./ip";
export * from "./office-lock";
import { invalidateOfficeLocks } from "./office-lock";

interface Cached {
  at: number;
  policy: IpPolicy;
  rules: IpRuleLike[];
}
const g = globalThis as unknown as { __connectIpCache?: Map<string, Cached> };
const cache = (g.__connectIpCache ??= new Map());
const TTL_MS = 30_000;

export function invalidateIpCache(orgId: string) {
  cache.delete(orgId);
  invalidateOfficeLocks(); // allow rules feed the office lock too
}

async function load(db: Db, orgId: string): Promise<Cached> {
  const hit = cache.get(orgId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  const s = await db.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, orgId) });
  const rules = await db.select().from(schema.ipRules).where(eq(schema.ipRules.organizationId, orgId));
  const v: Cached = { at: Date.now(), policy: { ipMode: s?.ipMode ?? "off", ipExemptRoles: s?.ipExemptRoles ?? ["owner"], ipExemptUserIds: s?.ipExemptUserIds ?? [] }, rules };
  cache.set(orgId, v);
  return v;
}

/** Is this person allowed to use this organisation from this IP? (Emergency switch: CONNECT_IP_RULES_OFF=1.) */
export async function checkIpAccess(db: Db, orgId: string, userId: string, role: string, ip: string | null): Promise<IpDecision> {
  if (process.env.CONNECT_IP_RULES_OFF === "1") return { allowed: true, reason: "off" };
  const { policy, rules } = await load(db, orgId);
  if (policy.ipMode === "off" && !rules.some((r) => r.enabled && r.kind === "block")) return { allowed: true, reason: "off" };
  const prof = await db.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, orgId), eq(schema.memberProfiles.userId, userId)) });
  return decideIp(ip, policy, rules, { userId, role, locationId: prof?.locationId ?? null });
}
