/** People admin integration tests (invites, members, create org) — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  acceptInvite, activeMembership, changeRole, createInvite, createOrganization, deactivateMember, describeInvite, inviteStatus,
  PeopleError, pendingInvitesFor, reactivateMember, removeMember, resendInvite, resetTwoFactor, revokeInvite, slugAvailable, type Actor,
} from "../src/people/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `porg_a_${run}`;
const owner = `pu_owner_${run}`, admin = `pu_admin_${run}`, mem = `pu_mem_${run}`, guest = `pu_guest_${run}`, newbie = `pu_new_${run}`;
const email = (k: string) => `${k}-${run}@p.test`;
const act = (userId: string, role: string): Actor => ({ userId, role, ip: "127.0.0.1" });
let teamId = "";

const rejects = async (p: Promise<unknown>, status: number, re?: RegExp) => {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof PeopleError, String(e));
    assert.equal(e.status, status, e.message);
    if (re) assert.match(e.message, re);
    return true;
  });
};
const lastAudit = async (action: string) =>
  db.query.auditLog.findFirst({ where: and(eq(schema.auditLog.organizationId, A), eq(schema.auditLog.action, action)), orderBy: (t, { desc }) => desc(t.createdAt) });

before(async () => {
  await db.insert(schema.organizations).values({ id: A, name: "People A", slug: `pa-${run}` });
  await db.insert(schema.users).values([
    { id: owner, name: "Owner", email: email("owner") }, { id: admin, name: "Admin", email: email("admin") },
    { id: mem, name: "Mem", email: email("mem") }, { id: guest, name: "Guest", email: email("guest") }, { id: newbie, name: "", email: email("new") },
  ]);
  await db.insert(schema.members).values([
    { id: `pm1${run}`, organizationId: A, userId: owner, role: "owner" }, { id: `pm2${run}`, organizationId: A, userId: admin, role: "admin" },
    { id: `pm3${run}`, organizationId: A, userId: mem, role: "member" }, { id: `pm4${run}`, organizationId: A, userId: guest, role: "guest" },
  ]);
  const [t] = await withOrg(A, (tx) => tx.insert(schema.teams).values({ organizationId: A, name: `Night ${run}` }).returning());
  teamId = t!.id;
});
after(() => closeDb());

test("invites: only admins invite; role is kept; owner role only by owners; duplicates refresh", async () => {
  await rejects(createInvite(db, A, act(mem, "member"), { email: email("x") }), 403);
  await rejects(createInvite(db, A, act(guest, "guest"), { email: email("x") }), 403);
  await rejects(createInvite(db, A, act(admin, "admin"), { email: email("x"), role: "owner" }), 403, /owner/);
  await rejects(createInvite(db, A, act(admin, "admin"), { email: "nope" }), 400);
  await rejects(createInvite(db, A, act(admin, "admin"), { email: email("mem") }), 409, /already/);
  const inv = await createInvite(db, A, act(admin, "admin"), { email: email("New").toUpperCase(), role: "manager", name: "New Person", teamId });
  assert.equal(inv.email, email("new"));
  assert.equal(inv.role, "manager");
  assert.equal(inviteStatus(inv), "pending");
  assert.ok(inv.id.length >= 30); // the id is the link secret
  assert.ok(inv.expiresAt.getTime() > Date.now() + 6.9 * 24 * 3600_000);
  const again = await createInvite(db, A, act(admin, "admin"), { email: email("new"), role: "member" });
  assert.equal(again.id, inv.id); // refreshed, not duplicated
  assert.equal(again.role, "member");
  assert.equal(again.sendCount, 2);
  assert.equal(again.teamId, teamId); // kept
  assert.ok(await lastAudit("invite.created"));
  assert.ok(await lastAudit("invite.resent"));
  const p = await pendingInvitesFor(db, email("new"));
  assert.equal(p.length, 1);
  assert.equal((await describeInvite(db, inv.id))?.orgName, "People A");
});

test("invites: expiry, revoke, resend, wrong email", async () => {
  const inv = await createInvite(db, A, act(owner, "owner"), { email: email("late"), role: "guest" });
  await db.update(schema.invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.invitations.id, inv.id));
  assert.equal((await describeInvite(db, inv.id))?.status, "expired");
  const lateUser = `pu_late_${run}`;
  await db.insert(schema.users).values({ id: lateUser, name: "Late", email: email("late") });
  await rejects(acceptInvite(db, inv.id, { id: lateUser, email: email("late") }), 410, /expired/);
  const re = await resendInvite(db, A, act(admin, "admin"), inv.id); // fresh expiry
  assert.equal(inviteStatus(re), "pending");
  await rejects(acceptInvite(db, inv.id, { id: mem, email: email("mem") }), 403, /for /); // someone else's invite
  await rejects(revokeInvite(db, A, act(mem, "member"), inv.id), 403);
  await revokeInvite(db, A, act(admin, "admin"), inv.id);
  await rejects(acceptInvite(db, inv.id, { id: lateUser, email: email("late") }), 410, /cancelled/);
  await rejects(resendInvite(db, A, act(admin, "admin"), inv.id), 400, /revoked/);
  assert.equal((await pendingInvitesFor(db, email("late"))).length, 0);
  await rejects(acceptInvite(db, "no-such-invite", { id: lateUser, email: email("late") }), 404);
});

test("accept: joins with the invite's role, team, name and default channels; second accept is harmless", async () => {
  const fx = (await import("../src/chat/index")).newChatEffects();
  const general = await withOrg(A, async (tx) => (await import("../src/chat/index")).createChannel(tx, fx, { organizationId: A, createdBy: owner, creatorRole: "owner", name: `general-${run}`, kind: "channel", isDefault: true }));
  const [inv] = await db.select().from(schema.invitations).where(and(eq(schema.invitations.organizationId, A), eq(schema.invitations.email, email("new"))));
  const orgId = await acceptInvite(db, inv!.id, { id: newbie, email: email("NEW"), name: "" });
  assert.equal(orgId, A);
  const m = await activeMembership(db, A, newbie);
  assert.equal(m?.role, "member");
  assert.equal((await db.query.users.findFirst({ where: eq(schema.users.id, newbie) }))?.name, "New Person");
  const tm = await withOrg(A, (tx) => tx.query.teamMembers.findFirst({ where: and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.userId, newbie)) }));
  assert.ok(tm);
  const cm = await withOrg(A, (tx) => tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, general.id), eq(schema.conversationMembers.userId, newbie)) }));
  assert.ok(cm);
  assert.equal(await acceptInvite(db, inv!.id, { id: newbie, email: email("new") }), A);
  assert.equal((await describeInvite(db, inv!.id))?.status, "accepted");
  assert.ok(await lastAudit("member.joined"));
});

test("members: non-admins can't manage; admins can't touch owners; last owner protected", async () => {
  await rejects(changeRole(db, A, act(mem, "member"), newbie, "admin"), 403);
  await rejects(changeRole(db, A, act(guest, "guest"), newbie, "guest"), 403);
  await rejects(deactivateMember(db, A, act(mem, "member"), newbie), 403);
  await rejects(removeMember(db, A, act(mem, "member"), newbie), 403);
  await rejects(resetTwoFactor(db, A, act(mem, "member"), newbie), 403);
  await rejects(changeRole(db, A, act(admin, "admin"), owner, "member"), 403, /owner/);
  await rejects(changeRole(db, A, act(admin, "admin"), mem, "owner"), 403, /owner/);
  await rejects(changeRole(db, A, act(admin, "admin"), admin, "member"), 403, /yourself/);
  await rejects(changeRole(db, A, act(admin, "admin"), mem, "boss"), 400);
  const r = await changeRole(db, A, act(admin, "admin"), newbie, "manager");
  assert.equal(r.role, "manager");
  const log = await lastAudit("member.role_changed");
  assert.deepEqual(log?.data, { from: "member", to: "manager" });
  // a second owner, then the first can't be demoted below one active owner
  await changeRole(db, A, act(owner, "owner"), admin, "owner");
  await changeRole(db, A, act(admin, "owner"), owner, "admin"); // fine: admin is now an owner too
  await rejects(changeRole(db, A, act(owner, "admin"), admin, "member"), 403); // owner was demoted to admin → can't touch owners
  await rejects(changeRole(db, A, act(mem, "owner"), admin, "member"), 409, /at least one owner/); // admin is the only owner left
  await changeRole(db, A, act(admin, "owner"), owner, "owner");
});

test("deactivate / reactivate / remove", async () => {
  const d = await deactivateMember(db, A, act(admin, "owner"), mem);
  assert.ok(d.deactivatedAt);
  assert.equal(await activeMembership(db, A, mem), null);
  await rejects(createInvite(db, A, act(admin, "owner"), { email: email("mem") }), 409, /deactivated/);
  await reactivateMember(db, A, act(admin, "owner"), mem);
  assert.ok(await activeMembership(db, A, mem));
  assert.ok(await lastAudit("member.deactivated"));
  assert.ok(await lastAudit("member.reactivated"));
  await removeMember(db, A, act(admin, "owner"), guest);
  assert.equal(await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, A), eq(schema.members.userId, guest)) }), undefined);
  assert.equal((await lastAudit("member.removed"))?.targetId, guest);
  await rejects(removeMember(db, A, act(admin, "owner"), guest), 404);
});

test("create organisation: owner, template channels + projects, slug rules", async () => {
  const slug = `acme-${run}`.slice(0, 40).toLowerCase();
  assert.equal(await slugAvailable(db, "admin"), false); // reserved
  assert.equal(await slugAvailable(db, "a"), false); // too short
  const o = await createOrganization(db, { userId: mem }, { name: "Acme Support", slug, template: "support", teamSize: "1–10" });
  assert.equal((await activeMembership(db, o.id, mem))?.role, "owner");
  const chans = await withOrg(o.id, (tx) => tx.select({ name: schema.conversations.name, isDefault: schema.conversations.isDefault }).from(schema.conversations).where(eq(schema.conversations.organizationId, o.id)));
  assert.deepEqual(chans.map((c) => c.name).sort(), ["customer-feedback", "general", "support-escalations"]);
  assert.ok(chans.every((c) => c.isDefault));
  const projs = await withOrg(o.id, (tx) => tx.select({ name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.organizationId, o.id)));
  assert.deepEqual(projs.map((p) => p.name), ["Ticket queue"]);
  assert.ok(o.generalChannelId);
  assert.equal((await withOrg(o.id, (tx) => tx.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, o.id) })))?.taskPrefix, "AS");
  await rejects(createOrganization(db, { userId: mem }, { name: "Again", slug, template: "empty" }), 409);
  await rejects(createOrganization(db, { userId: mem }, { name: "Bad", slug: "Bad Slug!", template: "empty" }), 400);
  await db.delete(schema.organizations).where(eq(schema.organizations.id, o.id));
});
