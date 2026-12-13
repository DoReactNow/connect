/**
 * "Delete my account" (App Store 5.1.1(v), Google Play account-deletion rule). Decided 2026-11-25: request → admin.
 *
 * 1. requestAccountDeletion — the person asks (phone You tab, website Settings, or app.jdconnect.in/delete-account):
 *    they're signed out everywhere and switched off in every organisation at once; owners + admins get a notice.
 * 2. erasePersonalData — an admin finishes it (Settings → Members → Delete personal data), or the worker does it
 *    after 30 days: name becomes "Deleted user", email / passwords / sign-ins / phones / profile are removed.
 *    Company records stay (their messages, tasks and lead notes show "Deleted user").
 * No new tables: the request is an audit-log entry ("account.deletion_requested").
 */
import { and, asc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { audit, schema, withOrg, type Db } from "../index";
import { createNotification } from "../leads/core";
import { isPlatformOwnerUser } from "../platform";
import { PeopleError } from "./core";

export const DELETION_GRACE_DAYS = 30;
export const DELETED_NAME = "Deleted user";
export const isErasedEmail = (email: string) => /^deleted-[^@]+@deleted\.invalid$/.test(email);

export type DeletionPlan = { orgId: string; orgName: string; /** null = nobody else is there, the organisation closes */ newOwner: { id: string; name: string } | null }[];

/**
 * Organisations where this person is the only active owner, and what happens to each when they delete their account
 * (Amit 2026-12-13, Apple 5.1.1(v): everyone must be able to delete their account in the app):
 *  - other people there → the longest-serving admin becomes owner, or the longest-serving member without an admin
 *    (never a guest or a client);
 *  - nobody else → the organisation closes and is deleted with the account (after the 30 days).
 */
export async function deletionPlan(db: Db, userId: string): Promise<DeletionPlan> {
  const mine = await db
    .select({ orgId: schema.members.organizationId, name: schema.organizations.name })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
    .where(and(eq(schema.members.userId, userId), eq(schema.members.role, "owner"), isNull(schema.members.deactivatedAt)));
  const out: DeletionPlan = [];
  for (const o of mine) {
    const others = await db
      .select({ id: schema.members.userId, role: schema.members.role, external: schema.members.external, name: schema.users.name, email: schema.users.email })
      .from(schema.members)
      .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
      .where(and(eq(schema.members.organizationId, o.orgId), ne(schema.members.userId, userId), isNull(schema.members.deactivatedAt)))
      .orderBy(asc(schema.members.createdAt), asc(schema.members.id));
    if (others.some((m) => m.role === "owner")) continue;
    const staff = others.filter((m) => m.role !== "guest" && !m.external);
    const next = staff.find((m) => m.role === "admin") ?? staff[0];
    out.push({ orgId: o.orgId, orgName: o.name, newOwner: next ? { id: next.id, name: next.name || next.email } : null });
  }
  return out;
}

/** The person asks to delete their account. Returns how many organisations were told. */
export async function requestAccountDeletion(db: Db, userId: string, opts: { reason?: string | null; ip?: string | null } = {}) {
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  if (!user || isErasedEmail(user.email)) throw new PeopleError("Account not found", 404);
  // JD Connect's own platform owner can't be switched off by a tap on a phone (same protection as everywhere else)
  if (await isPlatformOwnerUser(db, userId)) throw new PeopleError("This is JD Connect’s platform owner account. It can’t be deleted from the app.", 403);
  // Only owner somewhere? Hand the organisation over, or close it when nobody else is there
  for (const p of await deletionPlan(db, userId)) {
    if (p.newOwner) {
      await db.update(schema.members).set({ role: "owner" }).where(and(eq(schema.members.organizationId, p.orgId), eq(schema.members.userId, p.newOwner.id)));
      await audit(db, { organizationId: p.orgId, actorUserId: userId, action: "member.role_changed", targetType: "user", targetId: p.newOwner.id, ipAddress: opts.ip ?? null, data: { to: "owner", reason: "the only owner deleted their account" } });
      const heir = p.newOwner.id;
      await withOrg(p.orgId, (tx) =>
        createNotification(tx, {
          organizationId: p.orgId,
          userId: heir,
          kind: "people.role_changed",
          title: `You’re now the owner of ${p.orgName}`,
          body: `${user.name || user.email} deleted their account, so the organisation was handed over to you.`,
          url: "/settings/members",
          priority: "high",
          actorId: userId,
        }),
      );
    } else {
      // Closed: nobody can join it any more; eraseOverdueDeletions deletes it with the account
      await db.update(schema.invitations).set({ status: "revoked" }).where(and(eq(schema.invitations.organizationId, p.orgId), eq(schema.invitations.status, "pending")));
      await db.delete(schema.organizationDomains).where(eq(schema.organizationDomains.organizationId, p.orgId));
      await withOrg(p.orgId, (tx) => tx.update(schema.orgSettings).set({ inviteLinkToken: null }).where(eq(schema.orgSettings.organizationId, p.orgId)));
      await audit(db, { organizationId: p.orgId, actorUserId: userId, action: "org.closed", targetType: "organization", targetId: p.orgId, ipAddress: opts.ip ?? null, data: { reason: "the only person deleted their account" } });
    }
  }

  const memberships = await db.select().from(schema.members).where(eq(schema.members.userId, userId));
  const now = new Date();
  for (const m of memberships) {
    if (!m.deactivatedAt) await db.update(schema.members).set({ deactivatedAt: now, deactivatedBy: userId }).where(eq(schema.members.id, m.id));
    await audit(db, { organizationId: m.organizationId, actorUserId: userId, action: "account.deletion_requested", targetType: "user", targetId: userId, ipAddress: opts.ip ?? null, data: opts.reason ? { reason: opts.reason.slice(0, 500) } : undefined });
    // Owners + admins of each organisation get a notice (Activity, push, email per their settings)
    const admins = await db
      .select({ userId: schema.members.userId })
      .from(schema.members)
      .where(and(eq(schema.members.organizationId, m.organizationId), inArray(schema.members.role, ["owner", "admin"]), isNull(schema.members.deactivatedAt)));
    await withOrg(m.organizationId, async (tx) => {
      for (const a of admins)
        if (a.userId !== userId)
          await createNotification(tx, {
          organizationId: m.organizationId,
          userId: a.userId,
          kind: "people.deletion_requested",
          title: `${user.name || user.email} asked to delete their account`,
          body: `They’re switched off and signed out. Finish it in Settings → Members → ${user.name || user.email} → Delete personal data (done automatically after ${DELETION_GRACE_DAYS} days).`,
          url: "/settings/members",
          priority: "high",
          actorId: userId,
        });
    });
  }
  // Not in any organisation (signed up, never created or joined one): nobody has to finish it, so it's done now
  if (!memberships.length) {
    await erasePersonalData(db, userId, "system");
    return 0;
  }
  // Signed out everywhere, no more push
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await db.delete(schema.mobileDevices).where(eq(schema.mobileDevices.userId, userId));
  await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId));
  return memberships.length;
}

/** When this person asked (newest request), or null. */
export async function deletionRequestedAt(db: Db, userId: string): Promise<Date | null> {
  const row = await db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.action, "account.deletion_requested"), eq(schema.auditLog.targetId, userId)),
    orderBy: (t, { desc }) => [desc(t.createdAt)],
  });
  return row?.createdAt ?? null;
}

/**
 * Remove the person's personal data. Admins can do it only after the person asked (or for someone who is already
 * switched off everywhere); the worker calls it with `system` after the grace period.
 */
export async function erasePersonalData(db: Db, userId: string, by: { orgId: string; actorUserId: string } | "system") {
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  if (!user) throw new PeopleError("Account not found", 404);
  if (isErasedEmail(user.email)) return { already: true };
  if (by !== "system") {
    const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, by.orgId), eq(schema.members.userId, userId)) });
    if (!m) throw new PeopleError("Not a member of this organisation", 404);
    if (!m.deactivatedAt) throw new PeopleError("Deactivate them first", 409);
    const asked = await deletionRequestedAt(db, userId);
    const elsewhere = await db.query.members.findFirst({ where: and(eq(schema.members.userId, userId), sql`${schema.members.organizationId} <> ${by.orgId}`) });
    if (!asked && elsewhere) throw new PeopleError("They still belong to another organisation — only they can delete their account", 409);
  }
  const orgIds = (await db.select({ id: schema.members.organizationId }).from(schema.members).where(eq(schema.members.userId, userId))).map((r) => r.id);
  // Per-organisation personal data (row-level security: one organisation at a time)
  for (const orgId of orgIds)
    await withOrg(orgId, async (tx) => {
      await tx.delete(schema.memberProfiles).where(and(eq(schema.memberProfiles.organizationId, orgId), eq(schema.memberProfiles.userId, userId)));
      await tx.delete(schema.memberStatus).where(and(eq(schema.memberStatus.organizationId, orgId), eq(schema.memberStatus.userId, userId)));
      await tx.delete(schema.userBlocks).where(and(eq(schema.userBlocks.organizationId, orgId), eq(schema.userBlocks.userId, userId)));
      await tx.delete(schema.notificationPrefs).where(and(eq(schema.notificationPrefs.organizationId, orgId), eq(schema.notificationPrefs.userId, userId)));
      await tx.delete(schema.userPins).where(and(eq(schema.userPins.organizationId, orgId), eq(schema.userPins.userId, userId)));
      await tx.delete(schema.inboxSnoozes).where(and(eq(schema.inboxSnoozes.organizationId, orgId), eq(schema.inboxSnoozes.userId, userId)));
      await tx.delete(schema.messageDrafts).where(and(eq(schema.messageDrafts.organizationId, orgId), eq(schema.messageDrafts.userId, userId)));
      await tx.delete(schema.chatSections).where(and(eq(schema.chatSections.organizationId, orgId), eq(schema.chatSections.userId, userId)));
      await tx.delete(schema.teamMembers).where(and(eq(schema.teamMembers.organizationId, orgId), eq(schema.teamMembers.userId, userId)));
      await tx.delete(schema.leadSourceMembers).where(and(eq(schema.leadSourceMembers.organizationId, orgId), eq(schema.leadSourceMembers.userId, userId)));
    });
  // Switched off everywhere (the members table is outside the per-organisation context)
  await db.update(schema.members).set({ deactivatedAt: sql`coalesce(${schema.members.deactivatedAt}, now())` }).where(eq(schema.members.userId, userId));
  // Account-wide: sign-ins, passwords, two-step, phones, preferences
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await db.delete(schema.accounts).where(eq(schema.accounts.userId, userId));
  await db.delete(schema.twoFactors).where(eq(schema.twoFactors.userId, userId));
  await db.delete(schema.mobileDevices).where(eq(schema.mobileDevices.userId, userId));
  await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId));
  await db.delete(schema.userPrefs).where(eq(schema.userPrefs.userId, userId));
  await db.delete(schema.verifications).where(eq(schema.verifications.identifier, user.email));
  await db
    .update(schema.users)
    .set({ name: DELETED_NAME, email: `deleted-${userId}@deleted.invalid`, image: null, emailVerified: false, twoFactorEnabled: false })
    .where(eq(schema.users.id, userId));
  for (const orgId of orgIds)
    await audit(db, { organizationId: orgId, actorUserId: by === "system" ? null : by.actorUserId, action: "account.erased", targetType: "user", targetId: userId, data: { by: by === "system" ? "automatic after 30 days" : "admin" } });
  return { already: false };
}

/** Worker, daily: finish requests older than the grace period that no admin finished. Returns how many. */
export async function eraseOverdueDeletions(db: Db, now = new Date()) {
  const cutoff = new Date(now.getTime() - DELETION_GRACE_DAYS * 86400000);
  const rows = await db
    .selectDistinct({ userId: schema.auditLog.targetId })
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.action, "account.deletion_requested"), lt(schema.auditLog.createdAt, cutoff)));
  let n = 0;
  for (const r of rows) {
    if (!r.userId) continue;
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, r.userId), columns: { email: true } });
    if (!u || isErasedEmail(u.email)) continue;
    // Reactivated since asking (they changed their mind and an admin let them back in)? Then leave it.
    const active = await db.query.members.findFirst({ where: and(eq(schema.members.userId, r.userId), isNull(schema.members.deactivatedAt)) });
    if (active) continue;
    await erasePersonalData(db, r.userId, "system");
    await deleteClosedOrganisations(db, r.userId);
    n++;
  }
  return n;
}

/** Delete the organisations this person closed by deleting their account (org.closed), unless someone is active there again. */
async function deleteClosedOrganisations(db: Db, userId: string) {
  const closed = await db
    .selectDistinct({ orgId: schema.auditLog.organizationId })
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.action, "org.closed"), eq(schema.auditLog.actorUserId, userId)));
  for (const { orgId } of closed) {
    if (!orgId) continue;
    const active = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), isNull(schema.members.deactivatedAt)) });
    const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, orgId) });
    if (active || !org) continue;
    // Kept outside the organisation (its own audit log goes with it)
    await audit(db, { organizationId: null, actorUserId: null, action: "org.deleted", targetType: "organization", targetId: orgId, data: { name: org.name, slug: org.slug, by: "account deletion, after 30 days" } });
    await db.transaction(async (tx) => {
      await tx.delete(schema.leads).where(eq(schema.leads.organizationId, orgId)); // leads → lead sources is "restrict"
      await tx.update(schema.sessions).set({ activeOrganizationId: null }).where(eq(schema.sessions.activeOrganizationId, orgId));
      await tx.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
    });
  }
}

/**
 * Settings → Members → "Delete user" (Amit 2026-11-26). Owners/admins (same rules as Remove; never the platform
 * owner, never yourself):
 *  - they also use another organisation → just removed from this one (their account stays for the other);
 *  - otherwise → removed and their account deleted: name becomes "Deleted user", email / password / sign-ins /
 *    phones / profile gone (erasePersonalData). Past messages and tasks stay. Their email can sign up again fresh.
 */
export async function deleteUser(db: Db, orgId: string, actor: { userId: string; role: string; ip?: string | null }, userId: string): Promise<"removed" | "deleted"> {
  const { deactivateMember, removeMember } = await import("./core");
  // Any other membership counts, even a switched-off one: that organisation still decides about its own people
  const elsewhere = await db.query.members.findFirst({
    where: and(eq(schema.members.userId, userId), sql`${schema.members.organizationId} <> ${orgId}`),
  });
  if (elsewhere) {
    await removeMember(db, orgId, actor, userId); // all the usual checks
    return "removed";
  }
  await deactivateMember(db, orgId, actor, userId); // permissions, platform owner, last owner — throws if not allowed
  await erasePersonalData(db, userId, { orgId, actorUserId: actor.userId });
  await withOrg(orgId, (tx) => tx.delete(schema.conversationMembers).where(and(eq(schema.conversationMembers.organizationId, orgId), eq(schema.conversationMembers.userId, userId))));
  await db.delete(schema.members).where(and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, userId)));
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "member.deleted", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null });
  return "deleted";
}
