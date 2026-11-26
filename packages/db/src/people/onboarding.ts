/**
 * Onboarding (2026-11-26, Amit): after signing up, a person whose email domain belongs to an organisation on
 * Connect (tagoreautoparts.com → JD Fusion) is offered "Join JD Fusion" — one click — instead of being added
 * silently. Creating their own organisation is the second choice and asks once first.
 */
import { and, count, eq, isNull } from "drizzle-orm";
import * as schema from "../schema/index";
import { audit, type Db } from "../index";

export type DomainOrg = { id: string; name: string; domain: string; members: number; logo: string | null };

/** The organisation that owns this email's domain, if the person may join it (not already in it, not removed). */
export async function domainOrgFor(db: Db, user: { id: string; email: string }): Promise<DomainOrg | null> {
  const domain = user.email.split("@")[1]?.toLowerCase();
  if (!domain) return null;
  const d = await db.query.organizationDomains.findFirst({ where: eq(schema.organizationDomains.domain, domain) });
  if (!d) return null;
  const mine = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, d.organizationId), eq(schema.members.userId, user.id)) });
  if (mine) return null; // already in (or switched off there — that's shown separately)
  // Someone an admin removed doesn't get back in just by having the email
  const removed = await db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.organizationId, d.organizationId), eq(schema.auditLog.action, "member.removed"), eq(schema.auditLog.targetId, user.id)),
  });
  if (removed) return null;
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, d.organizationId) });
  if (!org) return null;
  const [n] = await db.select({ n: count() }).from(schema.members).where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt)));
  return { id: org.id, name: org.name, domain, members: n?.n ?? 0, logo: org.logo ?? null };
}

/** "Join JD Fusion": adds the person with the domain's default role. Returns the organisation id (or null). */
export async function joinByDomain(db: Db, user: { id: string; email: string }, ip?: string | null): Promise<string | null> {
  const org = await domainOrgFor(db, user);
  if (!org) return null;
  const d = await db.query.organizationDomains.findFirst({ where: eq(schema.organizationDomains.domain, org.domain) });
  await db.insert(schema.members).values({ id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role: d?.defaultRole ?? "member" }).onConflictDoNothing();
  await audit(db, { organizationId: org.id, actorUserId: user.id, action: "member.joined", ipAddress: ip ?? null, data: { via: "email-domain", domain: org.domain } });
  return org.id;
}
