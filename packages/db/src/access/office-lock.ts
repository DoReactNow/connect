/**
 * Office network lock (2026-11-26, Amit; docs/OFFICE_NETWORK_LOCK.md). An organisation can switch on
 * "Only our organisation on our office network" (Settings → Access). Then, from any of its own allow-listed
 * office addresses:
 *  - only its members can sign in (plus new people whose email domain is one of its company domains);
 *  - they can only open that organisation — not another one they belong to;
 *  - nobody can create an organisation or join another one (invite or invite link).
 * Its owners are exempt (they can't lock themselves out). Everywhere else nothing changes, so the public product
 * keeps working. Uses the owner connection (no tenant guard): it has to look across organisations.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import { ipInCidr, normalizeIp, parseCidr } from "./ip";

type Lock = { orgId: string; cidrs: NonNullable<ReturnType<typeof parseCidr>>[] };
const g = globalThis as unknown as { __connectOfficeLocks?: { at: number; locks: Lock[] } };
const TTL_MS = 30_000;

export function invalidateOfficeLocks() {
  g.__connectOfficeLocks = undefined;
}

async function loadLocks(db: Db): Promise<Lock[]> {
  const hit = g.__connectOfficeLocks;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.locks;
  const orgs = await db.select({ orgId: schema.orgSettings.organizationId }).from(schema.orgSettings).where(eq(schema.orgSettings.officeLock, true));
  const ids = orgs.map((o) => o.orgId);
  const rules = ids.length
    ? await db.select({ orgId: schema.ipRules.organizationId, cidr: schema.ipRules.cidr }).from(schema.ipRules).where(and(inArray(schema.ipRules.organizationId, ids), eq(schema.ipRules.kind, "allow"), eq(schema.ipRules.enabled, true)))
    : [];
  const locks = ids
    .map((orgId) => ({ orgId, cidrs: rules.filter((r) => r.orgId === orgId).map((r) => parseCidr(r.cidr)).filter((c): c is NonNullable<typeof c> => Boolean(c)) }))
    .filter((l) => l.cidrs.length);
  g.__connectOfficeLocks = { at: Date.now(), locks };
  return locks;
}

/** Organisations whose office lock covers this address. */
export async function locksAt(db: Db, ipRaw: string | null): Promise<string[]> {
  if (process.env.CONNECT_IP_RULES_OFF === "1") return [];
  const ip = normalizeIp(ipRaw);
  if (!ip) return [];
  return (await loadLocks(db)).filter((l) => l.cidrs.some((c) => ipInCidr(ip, c))).map((l) => l.orgId);
}

export type OfficeLock =
  | { locked: false }
  | { locked: true; exempt: boolean; lockOrgIds: string[]; allowedOrgIds: string[]; byDomain: boolean };

/**
 * What this person may do on this network. `allowedOrgIds` = the locking organisations they're an active member of.
 * `byDomain` = not a member yet, but their email domain belongs to a locking organisation (they'll join it).
 */
export async function officeLockFor(db: Db, ip: string | null, who: { userId?: string | null; email?: string | null }): Promise<OfficeLock> {
  const lockOrgIds = await locksAt(db, ip);
  if (!lockOrgIds.length) return { locked: false };
  let userId = who.userId ?? null;
  if (!userId && who.email) userId = (await db.query.users.findFirst({ where: eq(schema.users.email, who.email.trim().toLowerCase()), columns: { id: true } }))?.id ?? null;
  const mine = userId
    ? await db
        .select({ orgId: schema.members.organizationId, role: schema.members.role })
        .from(schema.members)
        .where(and(eq(schema.members.userId, userId), inArray(schema.members.organizationId, lockOrgIds), isNull(schema.members.deactivatedAt)))
    : [];
  const domain = (who.email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  const dom = domain ? await db.query.organizationDomains.findFirst({ where: eq(schema.organizationDomains.domain, domain) }) : undefined;
  return {
    locked: true,
    exempt: mine.some((m) => m.role === "owner"),
    lockOrgIds,
    allowedOrgIds: mine.map((m) => m.orgId),
    byDomain: Boolean(dom && lockOrgIds.includes(dom.organizationId)),
  };
}

/** May this person open organisation `orgId` from this network? */
export const officeAllowsOrg = (l: OfficeLock, orgId: string) => !l.locked || l.exempt || l.allowedOrgIds.includes(orgId);
/** May they sign in at all from this network? (members, owners, or a company-domain email that will join) */
export const officeAllowsSignIn = (l: OfficeLock) => !l.locked || l.exempt || l.allowedOrgIds.length > 0 || l.byDomain;
/** May they create an organisation, or join one that isn't the locking organisation? */
export const officeAllowsNewOrg = (l: OfficeLock, targetOrgId?: string | null) => !l.locked || l.exempt || (targetOrgId ? l.lockOrgIds.includes(targetOrgId) : false);
