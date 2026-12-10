/**
 * People admin (Phase 6): invites, members (role / deactivate / remove), creating an organisation from a template.
 * Every change writes an audit_log entry. The web app's server actions call these after checking the session;
 * the permission checks are repeated here so they're covered by tests.
 */
import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { audit, schema, withOrg, type Db, type Tx } from "../index";
import { can, isRole, type Role } from "../roles";
import { createChannel, ensureDefaultChannels, newChatEffects } from "../chat/index";
import { EMAIL_RE } from "./csv";
import { ORG_TEMPLATES, slugProblem, type OrgTemplate } from "./templates";
import { isPlatformOwnerUser } from "../platform";

export class PeopleError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** `canInvite`: set when a custom role grants "invite_people" (R2-5) to someone who isn't an owner/admin. */
export type Actor = { userId: string; role: string; ip?: string | null; canInvite?: boolean };
type Invitation = typeof schema.invitations.$inferSelect;

export const INVITE_DAYS = 7;
const DAY = 24 * 3600_000;

/** pending | expired | accepted | revoked */
export function inviteStatus(inv: Pick<Invitation, "status" | "expiresAt">, now = new Date()) {
  if (inv.status === "pending" && inv.expiresAt.getTime() <= now.getTime()) return "expired";
  return inv.status as "pending" | "accepted" | "revoked";
}

/** Long random id — it is also the secret in the invite link (/invite/<id>). */
export function newInviteId() {
  return randomBytes(24).toString("base64url");
}

function assertCanInvite(actor: Actor, role: Role) {
  if (!can(actor.role, "members.invite")) {
    // Custom role with "Invite people": only as Member or Guest (incl. clients)
    if (!actor.canInvite) throw new PeopleError("Only owners and admins can invite people", 403);
    if (role !== "member" && role !== "guest") throw new PeopleError("You can invite people as Member, Guest or Client", 403);
  }
  if (role === "owner" && actor.role !== "owner") throw new PeopleError("Only an owner can invite another owner", 403);
}

/**
 * Invite one email. An existing pending (or expired) invite for the same email is refreshed instead of duplicated.
 * Returns the invite and whether an email should be sent.
 */
export async function createInvite(
  db: Db,
  orgId: string,
  actor: Actor,
  input: { email: string; role?: string; name?: string | null; teamId?: string | null; days?: number; external?: boolean },
): Promise<Invitation> {
  const email = input.email.trim().toLowerCase();
  // "Client" (R2-6) = a guest marked external
  const external = Boolean(input.external) || input.role === "client";
  const role: Role = external ? "guest" : isRole(input.role) ? input.role : "member";
  if (!EMAIL_RE.test(email)) throw new PeopleError(`“${input.email}” isn’t a valid email`);
  assertCanInvite(actor, role);
  const existingUser = await db.query.users.findFirst({ where: eq(schema.users.email, email), columns: { id: true } });
  if (existingUser) {
    const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, existingUser.id)) });
    if (m) throw new PeopleError(m.deactivatedAt ? `${email} is deactivated — reactivate them in Members` : `${email} is already in the organisation`, 409);
  }
  const days = Math.min(Math.max(input.days ?? INVITE_DAYS, 1), 30);
  const expiresAt = new Date(Date.now() + days * DAY);
  const teamId = input.teamId || null;
  const prev = await db.query.invitations.findFirst({
    where: and(eq(schema.invitations.organizationId, orgId), eq(schema.invitations.email, email), eq(schema.invitations.status, "pending")),
  });
  let inv: Invitation;
  if (prev) {
    [inv] = (await db
      .update(schema.invitations)
      .set({ role, external, expiresAt, inviterId: actor.userId, name: input.name ?? prev.name, teamId: external ? null : (teamId ?? prev.teamId), lastSentAt: new Date(), sendCount: prev.sendCount + 1 })
      .where(eq(schema.invitations.id, prev.id))
      .returning()) as [Invitation];
  } else {
    [inv] = (await db
      .insert(schema.invitations)
      .values({ id: newInviteId(), organizationId: orgId, email, role, external, status: "pending", expiresAt, inviterId: actor.userId, name: input.name ?? null, teamId: external ? null : teamId, lastSentAt: new Date(), sendCount: 1 })
      .returning()) as [Invitation];
  }
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: prev ? "invite.resent" : "invite.created", targetType: "invite", targetId: inv.id, ipAddress: actor.ip ?? null, data: { email, role, teamId, ...(external ? { client: true } : {}) } });
  return inv;
}

async function loadInvite(db: Db, orgId: string, id: string) {
  const inv = await db.query.invitations.findFirst({ where: and(eq(schema.invitations.id, id), eq(schema.invitations.organizationId, orgId)) });
  if (!inv) throw new PeopleError("Invite not found", 404);
  return inv;
}

/** Send again with a fresh expiry. */
export async function resendInvite(db: Db, orgId: string, actor: Actor, id: string) {
  const inv = await loadInvite(db, orgId, id);
  assertCanInvite(actor, (inv.role as Role) ?? "member");
  if (inv.status !== "pending") throw new PeopleError(inv.status === "accepted" ? "They already joined" : "This invite was revoked — invite them again");
  const [row] = await db
    .update(schema.invitations)
    .set({ expiresAt: new Date(Date.now() + INVITE_DAYS * DAY), lastSentAt: new Date(), sendCount: inv.sendCount + 1 })
    .where(eq(schema.invitations.id, id))
    .returning();
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "invite.resent", targetType: "invite", targetId: id, ipAddress: actor.ip ?? null, data: { email: inv.email } });
  return row!;
}

export async function revokeInvite(db: Db, orgId: string, actor: Actor, id: string) {
  const inv = await loadInvite(db, orgId, id);
  if (!can(actor.role, "members.invite")) throw new PeopleError("Only owners and admins can revoke invites", 403);
  if (inv.status !== "pending") throw new PeopleError("Only pending invites can be revoked");
  await db.update(schema.invitations).set({ status: "revoked" }).where(eq(schema.invitations.id, id));
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "invite.revoked", targetType: "invite", targetId: id, ipAddress: actor.ip ?? null, data: { email: inv.email } });
}

/** Public: what the invite page shows (no secrets). */
export async function describeInvite(db: Db, id: string) {
  const row = await db
    .select({ inv: schema.invitations, orgName: schema.organizations.name, orgLogo: schema.organizations.logo, inviter: schema.users.name })
    .from(schema.invitations)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.invitations.organizationId))
    .leftJoin(schema.users, eq(schema.users.id, schema.invitations.inviterId))
    .where(eq(schema.invitations.id, id))
    .limit(1);
  const r = row[0];
  if (!r) return null;
  return { id: r.inv.id, organizationId: r.inv.organizationId, orgName: r.orgName, orgLogo: r.orgLogo, inviter: r.inviter, email: r.inv.email, role: r.inv.role ?? "member", status: inviteStatus(r.inv), expiresAt: r.inv.expiresAt };
}

/** Pending, unexpired invites for an email (shown on /no-organisation and after sign-in). */
export async function pendingInvitesFor(db: Db, email: string) {
  return db
    .select({ id: schema.invitations.id, orgName: schema.organizations.name, role: schema.invitations.role, expiresAt: schema.invitations.expiresAt })
    .from(schema.invitations)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.invitations.organizationId))
    .where(and(eq(schema.invitations.email, email.toLowerCase()), eq(schema.invitations.status, "pending"), gt(schema.invitations.expiresAt, new Date())))
    .orderBy(asc(schema.invitations.createdAt));
}

/**
 * The signed-in person accepts an invite. Their email must match the invite (they proved it with the email code,
 * Google or Microsoft). Adds them to the org (+ team, default channels) and returns the org id.
 */
export async function acceptInvite(db: Db, id: string, user: { id: string; email: string; name?: string | null }, ip?: string | null) {
  const inv = await db.query.invitations.findFirst({ where: eq(schema.invitations.id, id) });
  if (!inv) throw new PeopleError("This invite link isn’t valid", 404);
  const st = inviteStatus(inv);
  if (st === "revoked") throw new PeopleError("This invite was cancelled. Ask your admin for a new one.", 410);
  if (st === "expired") throw new PeopleError("This invite has expired. Ask your admin to send it again.", 410);
  if (inv.email.toLowerCase() !== user.email.toLowerCase()) throw new PeopleError(`This invite is for ${inv.email}. Sign in with that email to accept it.`, 403);
  const existing = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, inv.organizationId), eq(schema.members.userId, user.id)) });
  if (existing?.deactivatedAt) throw new PeopleError("Your access to this organisation is switched off. Ask an admin to reactivate you.", 403);
  if (st === "accepted" && existing) return inv.organizationId;
  if (st === "accepted") throw new PeopleError("This invite was already used", 410);
  const role: Role = isRole(inv.role) ? inv.role : "member";
  await db.transaction(async (tx) => {
    if (!existing) await tx.insert(schema.members).values({ id: crypto.randomUUID(), organizationId: inv.organizationId, userId: user.id, role, external: inv.external });
    await tx.update(schema.invitations).set({ status: "accepted", acceptedAt: new Date(), acceptedUserId: user.id }).where(eq(schema.invitations.id, inv.id));
    if (inv.name && !user.name?.trim()) await tx.update(schema.users).set({ name: inv.name }).where(eq(schema.users.id, user.id));
  });
  await withOrg(inv.organizationId, async (tx) => {
    if (inv.teamId) {
      const team = await tx.query.teams.findFirst({ where: eq(schema.teams.id, inv.teamId) });
      if (team) await tx.insert(schema.teamMembers).values({ organizationId: inv.organizationId, teamId: team.id, userId: user.id }).onConflictDoNothing();
    }
    // Guests and clients only get the channels they're added to (R2-6)
    if (role !== "guest" && !inv.external) await ensureDefaultChannels(tx, inv.organizationId, user.id);
  });
  await audit(db, { organizationId: inv.organizationId, actorUserId: user.id, action: "member.joined", targetType: "user", targetId: user.id, ipAddress: ip ?? null, data: { via: "invite", inviteId: inv.id, role, ...(inv.external ? { client: true } : {}) } });
  return inv.organizationId;
}

// ---------- members ----------

async function loadMember(db: Db, orgId: string, userId: string) {
  const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, userId)) });
  if (!m) throw new PeopleError("They aren’t in this organisation", 404);
  return m;
}

async function activeOwnerCount(db: Db, orgId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, orgId), eq(schema.members.role, "owner"), isNull(schema.members.deactivatedAt)));
  return r?.n ?? 0;
}

/** Connect's platform owner can't be changed, deactivated or removed by anyone (R3-6). */
async function assertNotPlatformOwner(db: Db, userId: string) {
  if (await isPlatformOwnerUser(db, userId)) throw new PeopleError("This is JD Connect’s platform owner — they can’t be removed, deactivated or changed", 403);
}

/** Owners can manage anyone; admins can manage everyone except owners. Nobody manages themselves here. */
function assertCanManage(actor: Actor, target: { userId: string; role: string }) {
  if (!can(actor.role, "members.manage")) throw new PeopleError("Only owners and admins can manage people", 403);
  if (actor.userId === target.userId) throw new PeopleError("You can’t do this to yourself — ask another admin", 403);
  if (target.role === "owner" && actor.role !== "owner") throw new PeopleError("Only an owner can change another owner", 403);
}

export async function changeRole(db: Db, orgId: string, actor: Actor, userId: string, newRole: string, opts: { keepCustomRole?: boolean } = {}) {
  if (!isRole(newRole)) throw new PeopleError("Unknown role");
  const m = await loadMember(db, orgId, userId);
  assertCanManage(actor, m);
  await assertNotPlatformOwner(db, userId);
  if (newRole === "owner" && actor.role !== "owner") throw new PeopleError("Only an owner can make someone an owner", 403);
  if (m.external && newRole !== "guest") throw new PeopleError("Clients stay guests — invite them again as a member if they join the company", 409);
  // Picking a built-in role in Members drops their custom role (R2-5); assignCustomRole keeps it.
  if (!opts.keepCustomRole)
    await withOrg(orgId, (tx) => tx.delete(schema.memberCustomRoles).where(and(eq(schema.memberCustomRoles.organizationId, orgId), eq(schema.memberCustomRoles.userId, userId))));
  if (m.role === newRole) return m;
  if (m.role === "owner" && (await activeOwnerCount(db, orgId)) <= 1) throw new PeopleError("An organisation needs at least one owner", 409);
  const [row] = await db.update(schema.members).set({ role: newRole }).where(eq(schema.members.id, m.id)).returning();
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "member.role_changed", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null, data: { from: m.role, to: newRole } });
  return row!;
}

/** Switch someone off: they can't open the org and get no new leads; messages, tasks and lead-site settings stay. */
export async function deactivateMember(db: Db, orgId: string, actor: Actor, userId: string) {
  const m = await loadMember(db, orgId, userId);
  assertCanManage(actor, m);
  await assertNotPlatformOwner(db, userId);
  if (m.deactivatedAt) return m;
  if (m.role === "owner" && (await activeOwnerCount(db, orgId)) <= 1) throw new PeopleError("An organisation needs at least one active owner", 409);
  const [row] = await db.update(schema.members).set({ deactivatedAt: new Date(), deactivatedBy: actor.userId }).where(eq(schema.members.id, m.id)).returning();
  // Sign them out wherever this org is open (web, phone, desktop); sessions in their other orgs stay.
  await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), eq(schema.sessions.activeOrganizationId, orgId)));
  await dropOrphanPushDevices(db, userId); // phones on those sessions went with them
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "member.deactivated", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null });
  return row!;
}

export async function reactivateMember(db: Db, orgId: string, actor: Actor, userId: string) {
  const m = await loadMember(db, orgId, userId);
  assertCanManage(actor, m);
  if (!m.deactivatedAt) return m;
  const [row] = await db.update(schema.members).set({ deactivatedAt: null, deactivatedBy: null }).where(eq(schema.members.id, m.id)).returning();
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "member.reactivated", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null });
  return row!;
}

/** Remove from the org (membership, teams, channel memberships). Their past messages and tasks stay. */
export async function removeMember(db: Db, orgId: string, actor: Actor, userId: string) {
  const m = await loadMember(db, orgId, userId);
  assertCanManage(actor, m);
  await assertNotPlatformOwner(db, userId);
  if (m.role === "owner" && (await activeOwnerCount(db, orgId)) <= 1) throw new PeopleError("An organisation needs at least one owner", 409);
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { email: true } });
  await withOrg(orgId, async (tx) => {
    await tx.delete(schema.teamMembers).where(and(eq(schema.teamMembers.organizationId, orgId), eq(schema.teamMembers.userId, userId)));
    await tx.delete(schema.leadSourceMembers).where(and(eq(schema.leadSourceMembers.organizationId, orgId), eq(schema.leadSourceMembers.userId, userId)));
    await tx.delete(schema.conversationMembers).where(and(eq(schema.conversationMembers.organizationId, orgId), eq(schema.conversationMembers.userId, userId)));
  });
  await db.delete(schema.members).where(eq(schema.members.id, m.id));
  await db.update(schema.sessions).set({ activeOrganizationId: null }).where(and(eq(schema.sessions.userId, userId), eq(schema.sessions.activeOrganizationId, orgId)));
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "member.removed", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null, data: { email: u?.email, role: m.role } });
}

/** Is this person also a member (active or not) of another organisation? Then their account isn't only ours to manage. */
export async function inOtherOrganisation(db: Db, userId: string, orgId: string) {
  const other = await db.query.members.findFirst({ where: and(eq(schema.members.userId, userId), sql`${schema.members.organizationId} <> ${orgId}`), columns: { id: true } });
  return Boolean(other);
}

/**
 * After sessions are deleted: phones registered with one of them already went with it (mobile_devices.session_id
 * cascades). Phones registered before that link existed (session_id null) go once the person has no live sign-in
 * left — they'd otherwise keep showing message / lead previews on the lock screen (P0-11).
 */
export async function dropOrphanPushDevices(db: Db | Tx, userId: string) {
  await db
    .delete(schema.mobileDevices)
    .where(
      and(
        eq(schema.mobileDevices.userId, userId),
        isNull(schema.mobileDevices.sessionId),
        sql`not exists (select 1 from sessions s where s.user_id = ${userId} and s.expires_at > now())`,
      ),
    );
}

/** Admin: sign this person out everywhere (all devices, all orgs) — or only out of this org if they also use another one. */
export async function signOutEverywhere(db: Db, orgId: string, actor: Actor, userId: string) {
  await assertNotPlatformOwner(db, userId);
  const m = await loadMember(db, orgId, userId);
  assertCanManage(actor, m);
  const where = (await inOtherOrganisation(db, userId, orgId))
    ? and(eq(schema.sessions.userId, userId), eq(schema.sessions.activeOrganizationId, orgId))
    : eq(schema.sessions.userId, userId);
  const gone = await db.delete(schema.sessions).where(where).returning({ id: schema.sessions.id });
  await dropOrphanPushDevices(db, userId); // phones on those sessions went with them
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "member.signed_out", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null, data: { sessions: gone.length } });
  return gone.length;
}

/** Admin: remove someone's two-step sign-in (lost phone). They can set it up again. */
export async function resetTwoFactor(db: Db, orgId: string, actor: Actor, userId: string) {
  await assertNotPlatformOwner(db, userId);
  const m = await loadMember(db, orgId, userId);
  assertCanManage(actor, m);
  // Two-step sign-in protects their whole account, so another organisation's admin mustn't be able to switch it off
  if (await inOtherOrganisation(db, userId, orgId))
    throw new PeopleError("They also use another organisation, so only they (or JD Connect support) can reset their two-step sign-in", 409);
  await db.delete(schema.twoFactors).where(eq(schema.twoFactors.userId, userId));
  await db.update(schema.users).set({ twoFactorEnabled: false }).where(eq(schema.users.id, userId));
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "security.2fa_reset", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null });
}

/** Members admin list: active + deactivated, with last active and 2FA. */
export async function listMembers(db: Db, orgId: string) {
  return db
    .select({
      userId: schema.members.userId,
      role: schema.members.role,
      external: schema.members.external,
      joinedAt: schema.members.createdAt,
      deactivatedAt: schema.members.deactivatedAt,
      lastActiveAt: schema.members.lastActiveAt,
      name: schema.users.name,
      email: schema.users.email,
      image: schema.users.image,
      twoFactor: schema.users.twoFactorEnabled,
      lastSession: sql<Date | null>`(select max(s.updated_at) from sessions s where s.user_id = ${schema.members.userId})`.mapWith((v) => (v ? new Date(v) : null)),
    })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .where(eq(schema.members.organizationId, orgId))
    .orderBy(asc(schema.users.name));
}

export async function listInvites(db: Db, orgId: string) {
  return db
    .select({ inv: schema.invitations, inviter: schema.users.name })
    .from(schema.invitations)
    .leftJoin(schema.users, eq(schema.users.id, schema.invitations.inviterId))
    .where(and(eq(schema.invitations.organizationId, orgId), inArray(schema.invitations.status, ["pending"])))
    .orderBy(asc(schema.invitations.createdAt));
}

/**
 * Activity shown in Settings → Members → member drawer: channels they're in, open tasks assigned to them,
 * and the kinds of device they get notifications on (phone app / browser).
 */
export async function memberActivity(db: Db, orgId: string) {
  const [channels, tasks, phones, browsers] = await Promise.all([
    withOrg(orgId, (tx) =>
      tx
        .select({ userId: schema.conversationMembers.userId, n: sql<number>`count(*)::int` })
        .from(schema.conversationMembers)
        .innerJoin(schema.conversations, eq(schema.conversations.id, schema.conversationMembers.conversationId))
        .where(and(eq(schema.conversationMembers.organizationId, orgId), inArray(schema.conversations.kind, ["channel", "private"]), isNull(schema.conversations.archivedAt)))
        .groupBy(schema.conversationMembers.userId),
    ),
    withOrg(orgId, (tx) =>
      tx
        .select({ userId: schema.taskAssignees.userId, n: sql<number>`count(*)::int` })
        .from(schema.taskAssignees)
        .innerJoin(schema.tasks, eq(schema.tasks.id, schema.taskAssignees.taskId))
        .where(and(eq(schema.taskAssignees.organizationId, orgId), isNull(schema.tasks.completedAt), isNull(schema.tasks.deletedAt)))
        .groupBy(schema.taskAssignees.userId),
    ),
    db
      .select({ userId: schema.mobileDevices.userId, platform: schema.mobileDevices.platform })
      .from(schema.mobileDevices)
      .innerJoin(schema.members, and(eq(schema.members.userId, schema.mobileDevices.userId), eq(schema.members.organizationId, orgId))),
    db
      .select({ userId: schema.pushSubscriptions.userId, ua: schema.pushSubscriptions.userAgent })
      .from(schema.pushSubscriptions)
      .innerJoin(schema.members, and(eq(schema.members.userId, schema.pushSubscriptions.userId), eq(schema.members.organizationId, orgId))),
  ]);
  const out = new Map<string, { channels: number; openTasks: number; devices: string[] }>();
  const get = (id: string) => {
    let e = out.get(id);
    if (!e) out.set(id, (e = { channels: 0, openTasks: 0, devices: [] }));
    return e;
  };
  for (const c of channels) get(c.userId).channels = c.n;
  for (const t of tasks) get(t.userId).openTasks = t.n;
  const add = (id: string, d: string) => {
    const e = get(id);
    if (!e.devices.includes(d)) e.devices.push(d);
  };
  for (const p of phones) add(p.userId, p.platform === "ios" ? "iPhone" : "Android");
  for (const b of browsers) add(b.userId, /Electron\//.test(b.ua ?? "") ? "Desktop" : "Web");
  return out;
}

// ---------- create organisation ----------

export async function slugAvailable(db: Db, slug: string) {
  if (slugProblem(slug)) return false;
  return !(await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug), columns: { id: true } }));
}

function taskPrefixFor(name: string) {
  const words = name.toUpperCase().replace(/[^A-Z\s]/g, "").split(/\s+/).filter(Boolean);
  const p = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "T").slice(0, 3);
  return p.slice(0, 6) || "T";
}

/**
 * Self-serve: a signed-in person creates an organisation and becomes its owner. The template sets up channels
 * (everyone joins them) and projects. Returns the org and its #general channel.
 */
export async function createOrganization(
  db: Db,
  owner: { userId: string; ip?: string | null },
  input: { name: string; slug: string; logo?: string | null; template: string; teamSize?: string | null; industry?: string | null },
) {
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) throw new PeopleError("Give your organisation a name");
  const slug = input.slug.trim().toLowerCase();
  const problem = slugProblem(slug);
  if (problem) throw new PeopleError(problem);
  if (!(await slugAvailable(db, slug))) throw new PeopleError("That address is taken — try another", 409);
  const tpl = ORG_TEMPLATES[(input.template in ORG_TEMPLATES ? input.template : "general") as OrgTemplate];
  const logo = input.logo && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(input.logo) && input.logo.length < 300_000 ? input.logo : null;
  const id = `org_${randomBytes(9).toString("base64url")}`;
  const metadata = JSON.stringify({ template: input.template, teamSize: input.teamSize ?? null, industry: input.industry?.slice(0, 80) ?? null, createdVia: "wizard" });
  try {
    await db.transaction(async (tx) => {
      await tx.insert(schema.organizations).values({ id, name, slug, logo, metadata });
      await tx.insert(schema.members).values({ id: crypto.randomUUID(), organizationId: id, userId: owner.userId, role: "owner" });
    });
  } catch {
    throw new PeopleError("That address is taken — try another", 409);
  }
  const fx = newChatEffects();
  const general = await withOrg(id, async (tx) => {
    await tx.insert(schema.orgSettings).values({ organizationId: id, taskPrefix: taskPrefixFor(name) }).onConflictDoNothing();
    let first: { id: string } | null = null;
    for (const ch of tpl.channels) {
      const c = await createChannel(tx, fx, { organizationId: id, createdBy: owner.userId, creatorRole: "owner", name: ch, kind: "channel", isDefault: true, topic: ch === "general" ? "Everyone’s here — say hello" : null });
      if (ch === "general") first = c;
    }
    for (const p of tpl.projects) {
      const [proj] = await tx.insert(schema.projects).values({ organizationId: id, name: p, visibility: "org", createdBy: owner.userId, channelId: first?.id ?? null }).returning();
      await tx.insert(schema.projectMembers).values({ organizationId: id, projectId: proj!.id, userId: owner.userId, role: "admin" });
    }
    return first!;
  });
  await audit(db, { organizationId: id, actorUserId: owner.userId, action: "org.created", targetType: "organization", targetId: id, ipAddress: owner.ip ?? null, data: { name, slug, template: input.template } });
  return { id, slug, name, generalChannelId: general.id };
}

/** Is this person an active member? (deactivated members are treated as not in the org) */
export async function activeMembership(db: Db, orgId: string, userId: string) {
  const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, userId)) });
  return m && !m.deactivatedAt ? m : null;
}

