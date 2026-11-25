/**
 * Round-2 access rules: guests / clients (R2-6) can't read or join public channels they weren't added to and aren't
 * added to default channels; custom roles (R2-5) grant and revoke named permissions.
 *   node --import tsx --test test/round2-admin.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { createChannel, ensureDefaultChannels, newChatEffects, readableConversation } from "../src/chat/index";
import { can } from "../src/people/permissions";

const db = getDb();
const run = Date.now().toString(36);
const A = `r2a_${run}`;
const owner = `r2a_owner_${run}`, member = `r2a_mem_${run}`, guest = `r2a_guest_${run}`, client = `r2a_client_${run}`;
let publicId = "", defaultId = "";

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `r2aa-${run}` }]);
  await db.insert(schema.users).values([owner, member, guest, client].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${owner}m`, organizationId: A, userId: owner, role: "owner" },
    { id: `${member}m`, organizationId: A, userId: member, role: "member" },
    { id: `${guest}m`, organizationId: A, userId: guest, role: "guest" },
    { id: `${client}m`, organizationId: A, userId: client, role: "guest", external: true },
  ]);
  publicId = (await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: owner, creatorRole: "owner", name: `pub-${run}`, kind: "channel" }))).id;
  defaultId = (await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: owner, creatorRole: "owner", name: `all-${run}`, kind: "channel", isDefault: true }))).id;
});
after(() => closeDb());

test("guests and clients can't read public channels they weren't added to; members can", async () => {
  assert.ok(await withOrg(A, (tx) => readableConversation(tx, publicId, member)));
  assert.equal(await withOrg(A, (tx) => readableConversation(tx, publicId, guest)), null);
  assert.equal(await withOrg(A, (tx) => readableConversation(tx, publicId, client)), null);
});

test("default channels: everyone but guests and clients", async () => {
  await withOrg(A, (tx) => ensureDefaultChannels(tx, A, guest));
  await withOrg(A, (tx) => ensureDefaultChannels(tx, A, client));
  const rows = await withOrg(A, (tx) => tx.select({ u: schema.conversationMembers.userId, c: schema.conversationMembers.conversationId }).from(schema.conversationMembers));
  const members = new Set(rows.filter((r) => r.c === defaultId).map((r) => r.u));
  assert.ok(members.has(owner) && members.has(member));
  assert.ok(!members.has(guest) && !members.has(client));
});

test("custom roles grant and revoke permissions on top of the built-in role", async () => {
  assert.equal(await can(db, A, member, "see_all_leads"), false);
  assert.equal(await can(db, A, member, "create_channels"), true);
  const [role] = await db.insert(schema.orgRoles).values({ organizationId: A, name: `Sales lead ${run}`, baseRole: "member", grants: ["see_all_leads"], revokes: ["create_channels"] }).returning();
  await db.insert(schema.memberCustomRoles).values({ organizationId: A, userId: member, roleId: role!.id });
  assert.equal(await can(db, A, member, "see_all_leads"), true);
  assert.equal(await can(db, A, member, "create_channels"), false);
  assert.equal(await can(db, A, guest, "see_all_leads"), false);
});

test("office profile: phones / email / birthday follow each person's 'who can see it'", async () => {
  const { saveOfficeProfile, officeProfileFor } = await import("../src/people/profile");
  await withOrg(A, (tx) => saveOfficeProfile(tx, A, member, { title: "Sales", workPhone: "+91 80 4000 1234", mobilePhone: "+91 98765 43210", birthday: "03-14", emailVisibility: "me", birthdayVisibility: "admins" }));
  const asOwner = await withOrg(A, (tx) => officeProfileFor(tx, A, member, { userId: owner, role: "owner" }));
  const asPeer = await withOrg(A, (tx) => officeProfileFor(tx, A, member, { userId: guest, role: "member" }));
  const asSelf = await withOrg(A, (tx) => officeProfileFor(tx, A, member, { userId: member, role: "member" }));
  assert.equal(asPeer.workPhone, "+91 80 4000 1234"); // work phone: everyone (default)
  assert.equal(asPeer.mobilePhone, null); // mobile: admins (default)
  assert.equal(asOwner.mobilePhone, "+91 98765 43210");
  assert.equal(asPeer.email, null); // email: only me
  assert.equal(asOwner.email, null);
  assert.ok(asSelf.email);
  assert.equal(asPeer.birthday, null);
  assert.equal(asOwner.birthday, "03-14");
  await assert.rejects(withOrg(A, (tx) => saveOfficeProfile(tx, A, member, { mobilePhone: "call me" })));
  await assert.rejects(withOrg(A, (tx) => saveOfficeProfile(tx, A, member, { birthday: "02-30" })));
});
