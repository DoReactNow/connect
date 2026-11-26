/**
 * Connect's platform owner (R3-6): in every channel (public + private, not other people's DMs), and nobody can
 * remove, deactivate or change them.
 *   node --import tsx --test test/platform-owner.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { createChannel, ensureDefaultChannels, leaveConversation, newChatEffects, openDirect } from "../src/chat/index";
import { changeRole, deactivateMember, removeMember } from "../src/people/core";

const db = getDb();
const run = Date.now().toString(36);
const A = `po_${run}`;
const boss = `po_boss_${run}`, admin = `po_admin_${run}`, a = `po_a_${run}`, b = `po_b_${run}`;
let priv = "", dm = "";

before(async () => {
  process.env.PLATFORM_ADMIN_EMAILS = `${boss}@t.test`;
  await db.insert(schema.organizations).values({ id: A, name: "A", slug: `po-${run}` });
  await db.insert(schema.users).values([boss, admin, a, b].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${boss}m`, organizationId: A, userId: boss, role: "owner" },
    { id: `${admin}m`, organizationId: A, userId: admin, role: "owner" },
    { id: `${a}m`, organizationId: A, userId: a, role: "member" },
    { id: `${b}m`, organizationId: A, userId: b, role: "member" },
  ]);
  priv = (await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: a, creatorRole: "member", name: `secret-${run}`, kind: "private", memberIds: [b] }))).id;
  dm = (await withOrg(A, (tx) => openDirect(tx, newChatEffects(), A, a, [b]))).id;
});
after(() => {
  delete process.env.PLATFORM_ADMIN_EMAILS;
  return closeDb();
});

const isIn = async (conv: string, user: string) => Boolean(await db.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, conv), eq(schema.conversationMembers.userId, user)) }));

test("platform owner joins every channel (also private), never other people's DMs; can't leave", async () => {
  await withOrg(A, (tx) => ensureDefaultChannels(tx, A, boss));
  assert.equal(await isIn(priv, boss), true);
  assert.equal(await isIn(dm, boss), false);
  await assert.rejects(withOrg(A, (tx) => leaveConversation(tx, newChatEffects(), priv, boss)), /every channel/);
  // An ordinary owner isn't added
  await withOrg(A, (tx) => ensureDefaultChannels(tx, A, admin));
  assert.equal(await isIn(priv, admin), false);
});

test("nobody can remove, deactivate or change the platform owner", async () => {
  const actor = { userId: admin, role: "owner" };
  await assert.rejects(removeMember(db, A, actor, boss), /platform owner/);
  await assert.rejects(deactivateMember(db, A, actor, boss), /platform owner/);
  await assert.rejects(changeRole(db, A, actor, boss, "member"), /platform owner/);
  // Others are unaffected
  await deactivateMember(db, A, actor, b);
  assert.ok((await db.query.members.findFirst({ where: eq(schema.members.id, `${b}m`) }))!.deactivatedAt);
});

test("Delete user: account erased and membership gone; the platform owner can't be deleted", async () => {
  const { deleteUser } = await import("../src/people/account-deletion");
  const actor = { userId: admin, role: "owner" };
  await assert.rejects(deleteUser(db, A, actor, boss), /platform owner/);
  // b was deactivated by the previous test and is only in A → full delete
  assert.equal(await deleteUser(db, A, actor, b), "deleted");
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, b) });
  assert.equal(u!.name, "Deleted user");
  assert.match(u!.email, /@deleted\.invalid$/);
  assert.equal(await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, A), eq(schema.members.userId, b)) }), undefined);
});
