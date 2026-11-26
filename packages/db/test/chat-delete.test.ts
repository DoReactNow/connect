/**
 * Deleting a channel / group (2026-11-26): org admins, channel admins and a group's starter can; others can't;
 * default channels and DMs can't be deleted; messages go with it.
 *   node --import tsx --test test/chat-delete.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { createChannel, deleteConversation, newChatEffects, openDirect, sendMessage } from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `cd_${run}`;
const [admin, a, b, c] = ["admin", "a", "b", "c"].map((x) => `cd_${x}_${run}`) as [string, string, string, string];

before(async () => {
  await db.insert(schema.organizations).values({ id: A, name: "A", slug: `cd-${run}` });
  await db.insert(schema.users).values([admin, a, b, c].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${admin}m`, organizationId: A, userId: admin, role: "admin" },
    ...[a, b, c].map((u) => ({ id: `${u}m`, organizationId: A, userId: u, role: "member" })),
  ]);
});
after(() => closeDb());

const fx = () => newChatEffects();
const exists = async (id: string) => Boolean(await db.query.conversations.findFirst({ where: eq(schema.conversations.id, id) }));

test("channel: its admin can delete it (messages go too), a plain member can't", async () => {
  const ch = await withOrg(A, (tx) => createChannel(tx, fx(), { organizationId: A, createdBy: a, creatorRole: "member", name: `del-${run}`, kind: "channel", memberIds: [b] }));
  await withOrg(A, (tx) => sendMessage(tx, fx(), { conversationId: ch.id, authorId: b, body: "hello" }));
  await assert.rejects(withOrg(A, (tx) => deleteConversation(tx, fx(), ch.id, { userId: b, orgRole: "member" })), /channel admins/);
  await withOrg(A, (tx) => deleteConversation(tx, fx(), ch.id, { userId: a, orgRole: "member" }));
  assert.equal(await exists(ch.id), false);
  assert.equal((await db.select().from(schema.messages).where(eq(schema.messages.conversationId, ch.id))).length, 0);
});

test("group: the starter or an org admin; never a DM or a default channel", async () => {
  const g = await withOrg(A, (tx) => openDirect(tx, fx(), A, a, [b, c]));
  await assert.rejects(withOrg(A, (tx) => deleteConversation(tx, fx(), g.id, { userId: b, orgRole: "member" })), /started this group/);
  await withOrg(A, (tx) => deleteConversation(tx, fx(), g.id, { userId: admin, orgRole: "admin" }));
  assert.equal(await exists(g.id), false);
  const dm = await withOrg(A, (tx) => openDirect(tx, fx(), A, a, [b]));
  await assert.rejects(withOrg(A, (tx) => deleteConversation(tx, fx(), dm.id, { userId: admin, orgRole: "admin" })), /not found/);
  const gen = await withOrg(A, (tx) => createChannel(tx, fx(), { organizationId: A, createdBy: admin, creatorRole: "admin", name: `general-${run}`, kind: "channel", isDefault: true }));
  await assert.rejects(withOrg(A, (tx) => deleteConversation(tx, fx(), gen.id, { userId: admin, orgRole: "admin" })), /Default channels/);
});
