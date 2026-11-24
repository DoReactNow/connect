/**
 * Organisation invite link (Phase 6): one reusable link per organisation, /join/<token>. Off unless an admin turns it on.
 * Anyone with the link — and, if set, an email at one of the allowed domains — signs in (email code, Google or
 * Microsoft) and joins as a Member. Admins can reset it (the old link stops working) or turn it off. Every change and
 * every join is written to the audit log. The web app rate-limits joins.
 */
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { audit, schema, withOrg, type Db } from "../index";
import { can } from "../roles";
import { canAddMembers } from "../billing/core";
import { ensureDefaultChannels } from "../chat/index";
import { PeopleError, type Actor } from "./core";

export type InviteLink = { token: string | null; domains: string[] };

const DOMAIN_RE = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "@JDFusion.in, example.com" → ["jdfusion.in", "example.com"]. Throws on anything that isn't a domain. */
export function parseDomains(raw: string | string[]): string[] {
  const parts = (Array.isArray(raw) ? raw : raw.split(/[\s,;]+/)).map((d) => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
  for (const d of parts) if (!DOMAIN_RE.test(d)) throw new PeopleError(`“${d}” isn’t a domain like company.com`);
  const out = [...new Set(parts)];
  if (out.length > 20) throw new PeopleError("Up to 20 domains");
  return out;
}

export function emailAllowed(email: string, domains: string[]) {
  if (!domains.length) return true;
  const at = email.toLowerCase().split("@")[1] ?? "";
  return domains.includes(at);
}

/** A long random secret; the org can't be guessed from it. */
export function newInviteLinkToken() {
  return randomBytes(18).toString("base64url");
}

export async function getInviteLink(db: Db, orgId: string): Promise<InviteLink> {
  const s = await db.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, orgId), columns: { inviteLinkToken: true, inviteLinkDomains: true } });
  return { token: s?.inviteLinkToken ?? null, domains: s?.inviteLinkDomains ?? [] };
}

async function save(orgId: string, actorId: string, set: { inviteLinkToken?: string | null; inviteLinkDomains?: string[] }) {
  await withOrg(orgId, (tx) =>
    tx
      .insert(schema.orgSettings)
      .values({ organizationId: orgId, ...set, updatedBy: actorId })
      .onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: { ...set, updatedAt: new Date(), updatedBy: actorId } }),
  );
}

/**
 * Admin: turn the link on / off, reset it (new token, old link stops working) and set the allowed domains.
 * Returns the link as it is now.
 */
export async function updateInviteLink(db: Db, orgId: string, actor: Actor, op: { kind: "enable" } | { kind: "disable" } | { kind: "reset" } | { kind: "domains"; domains: string | string[] }): Promise<InviteLink> {
  if (!can(actor.role, "members.invite")) throw new PeopleError("Only owners and admins can manage the invite link", 403);
  const cur = await getInviteLink(db, orgId);
  const log = (action: string, data?: Record<string, unknown>) =>
    audit(db, { organizationId: orgId, actorUserId: actor.userId, action, targetType: "organization", targetId: orgId, ipAddress: actor.ip ?? null, data });
  if (op.kind === "enable") {
    if (cur.token) return cur;
    const token = newInviteLinkToken();
    await save(orgId, actor.userId, { inviteLinkToken: token });
    await log("invite_link.enabled", { domains: cur.domains });
    return { ...cur, token };
  }
  if (op.kind === "disable") {
    if (!cur.token) return cur;
    await save(orgId, actor.userId, { inviteLinkToken: null });
    await log("invite_link.disabled");
    return { ...cur, token: null };
  }
  if (op.kind === "reset") {
    if (!cur.token) throw new PeopleError("Turn the invite link on first");
    const token = newInviteLinkToken();
    await save(orgId, actor.userId, { inviteLinkToken: token });
    await log("invite_link.reset");
    return { ...cur, token };
  }
  const domains = parseDomains(op.domains);
  await save(orgId, actor.userId, { inviteLinkDomains: domains });
  await log("invite_link.domains_changed", { from: cur.domains, to: domains });
  return { ...cur, domains };
}

/** Public: what /join/<token> shows (no secrets). null = wrong, reset or switched-off link. */
export async function describeInviteLink(db: Db, token: string) {
  if (!token || token.length < 16 || token.length > 64) return null;
  const [r] = await db
    .select({ orgId: schema.organizations.id, orgName: schema.organizations.name, orgLogo: schema.organizations.logo, domains: schema.orgSettings.inviteLinkDomains })
    .from(schema.orgSettings)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgSettings.organizationId))
    .where(eq(schema.orgSettings.inviteLinkToken, token))
    .limit(1);
  return r ?? null;
}

/**
 * The signed-in person joins with the link. Same rules as an emailed invite: deactivated people stay out, the plan's
 * people limit applies; they join as Member and get the default channels. Returns the org id.
 */
export async function joinViaInviteLink(db: Db, token: string, user: { id: string; email: string }, ip?: string | null) {
  const link = await describeInviteLink(db, token);
  if (!link) throw new PeopleError("This invite link isn’t valid any more. Ask your admin for a new one.", 404);
  if (!emailAllowed(user.email, link.domains)) {
    throw new PeopleError(`This link is only for ${link.domains.map((d) => `@${d}`).join(", ")} emails. Sign in with your work email, or ask your admin for an invite.`, 403);
  }
  const existing = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, link.orgId), eq(schema.members.userId, user.id)) });
  if (existing?.deactivatedAt) throw new PeopleError("Your access to this organisation is switched off. Ask an admin to reactivate you.", 403);
  if (existing) return link.orgId;
  const room = await canAddMembers(db, link.orgId, 1);
  if (!room.ok) throw new PeopleError(`${link.orgName} can’t add more people right now. ${room.reason.replace(/ Change plan.*$/, "")} Ask an admin.`, 409);
  await db.insert(schema.members).values({ id: crypto.randomUUID(), organizationId: link.orgId, userId: user.id, role: "member" }).onConflictDoNothing();
  await withOrg(link.orgId, (tx) => ensureDefaultChannels(tx, link.orgId, user.id));
  await audit(db, { organizationId: link.orgId, actorUserId: user.id, action: "member.joined", targetType: "user", targetId: user.id, ipAddress: ip ?? null, data: { via: "invite_link", role: "member", email: user.email.toLowerCase() } });
  return link.orgId;
}
