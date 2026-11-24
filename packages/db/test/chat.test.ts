/** Chat integration tests — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  ChatError, createChannel, deleteMessage, editMessage, ensureDefaultChannels, inDnd, joinChannel, listMyConversations, loadMessages, loadThread,
  markRead, newChatEffects, openDirect, parseMentions, normalizeChannelName, searchMessages, sendMessage, toggleReaction,
} from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `corg_a_${run}`, B = `corg_b_${run}`;
const amit = `cu_amit_${run}`, ravi = `cu_ravi_${run}`, neha = `cu_neha_${run}`, other = `cu_other_${run}`;

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `ca-${run}` }, { id: B, name: "B", slug: `cb-${run}` }]);
  await db.insert(schema.users).values([
    { id: amit, name: "Amit", email: `amit-${run}@t.test` },
    { id: ravi, name: "Ravi", email: `ravi-${run}@t.test` },
    { id: neha, name: "Neha", email: `neha-${run}@t.test` },
    { id: other, name: "Other", email: `other-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `cm1${run}`, organizationId: A, userId: amit, role: "owner" },
    { id: `cm2${run}`, organizationId: A, userId: ravi, role: "member" },
    { id: `cm3${run}`, organizationId: A, userId: neha, role: "member" },
    { id: `cm4${run}`, organizationId: B, userId: other, role: "owner" },
  ]);
});
after(() => closeDb());

test("text helpers", () => {
  assert.deepEqual(parseMentions("hi <@a> and <@zzz> @here", new Set(["a"])), { mentions: ["a"], mentionAll: true });
  assert.equal(normalizeChannelName("#Sales Team!"), "sales-team");
  assert.equal(normalizeChannelName("x"), null);
});

test("channel, messages, mentions, unread, threads, edit, delete, reactions, search", async () => {
  const fx = newChatEffects();
  const ch = await withOrg(A, (tx) => createChannel(tx, fx, { organizationId: A, createdBy: amit, creatorRole: "owner", name: "Sales", kind: "channel", isDefault: true }));
  assert.equal(ch.name, "sales");
  await assert.rejects(withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: ravi, creatorRole: "member", name: "sales", kind: "channel" })), ChatError);

  // default channel: everyone joined
  const members = await db.select().from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, ch.id));
  assert.equal(members.length, 3);

  const fx2 = newChatEffects();
  const m1 = await withOrg(A, (tx) => sendMessage(tx, fx2, { conversationId: ch.id, authorId: amit, body: "Hi <@" + ravi + "> see https://example.com" }));
  assert.equal(fx2.notifications.length, 1); // Ravi mentioned; Neha not (no mention, not a DM)
  assert.deepEqual(fx2.unfurl, [m1.id]);
  assert.ok(fx2.emits.some((e) => e.rooms.length === 3));

  const ravisList = await withOrg(A, (tx) => listMyConversations(tx, A, ravi));
  const row = ravisList.find((c) => c.id === ch.id)!;
  assert.equal(row.unread, 1);
  assert.equal(row.mentions, 1);
  await withOrg(A, (tx) => markRead(tx, newChatEffects(), ch.id, ravi, m1.seq));
  assert.equal((await withOrg(A, (tx) => listMyConversations(tx, A, ravi))).find((c) => c.id === ch.id)!.unread, 0);

  // thread reply notifies the root author (follower)
  const fx3 = newChatEffects();
  await withOrg(A, (tx) => sendMessage(tx, fx3, { conversationId: ch.id, authorId: ravi, body: "On it", threadRootId: m1.id }));
  assert.equal(fx3.notifications.length, 1);
  const th = await withOrg(A, (tx) => loadThread(tx, m1.id));
  assert.equal(th!.root.replyCount, 1);
  assert.equal(th!.replies.length, 1);
  assert.equal((await withOrg(A, (tx) => loadMessages(tx, ch.id))).filter((m) => m.kind === "text").length, 1); // replies not in main list

  // edit / delete only by the author
  await assert.rejects(withOrg(A, (tx) => editMessage(tx, newChatEffects(), m1.id, ravi, "hack")), ChatError);
  const ed = await withOrg(A, (tx) => editMessage(tx, newChatEffects(), m1.id, amit, "Hello team"));
  assert.ok(ed.editedAt);
  const rx = await withOrg(A, (tx) => toggleReaction(tx, newChatEffects(), m1.id, neha, "👍"));
  assert.deepEqual(rx, [{ emoji: "👍", userIds: [neha] }]);
  assert.deepEqual(await withOrg(A, (tx) => toggleReaction(tx, newChatEffects(), m1.id, neha, "👍")), []);

  const found = await withOrg(A, (tx) => searchMessages(tx, A, neha, { text: "hello" }));
  assert.equal(found.length, 1);
  await withOrg(A, (tx) => deleteMessage(tx, newChatEffects(), m1.id, amit, false));
  assert.equal((await withOrg(A, (tx) => searchMessages(tx, A, neha, { text: "hello" }))).length, 0);
});

test("direct messages are unique per pair, private to members, and notify", async () => {
  const dm = await withOrg(A, (tx) => openDirect(tx, newChatEffects(), A, amit, [ravi]));
  const again = await withOrg(A, (tx) => openDirect(tx, newChatEffects(), A, ravi, [amit]));
  assert.equal(dm.id, again.id);
  const fx = newChatEffects();
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: dm.id, authorId: amit, body: "private note", clientId: "c1" }));
  assert.equal(fx.notifications.length, 1);
  // same clientId → no duplicate
  await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: dm.id, authorId: amit, body: "private note", clientId: "c1" }));
  assert.equal((await withOrg(A, (tx) => loadMessages(tx, dm.id))).length, 1);
  await assert.rejects(withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: dm.id, authorId: neha, body: "let me in" })), ChatError);
  assert.equal((await withOrg(A, (tx) => searchMessages(tx, A, neha, { text: "private" }))).length, 0);
});

test("tenant guard: another org sees nothing", async () => {
  const theirs = await withOrg(B, (tx) => tx.select().from(schema.messages));
  assert.equal(theirs.filter((m) => m.organizationId === A).length, 0);
  const convs = await withOrg(B, (tx) => tx.select().from(schema.conversations));
  assert.equal(convs.filter((c) => c.organizationId === A).length, 0);
});

test("join public channel, default channels, DND window", async () => {
  const fx = newChatEffects();
  const ch = await withOrg(A, (tx) => createChannel(tx, fx, { organizationId: A, createdBy: amit, creatorRole: "owner", name: "random", kind: "channel" }));
  await assert.rejects(withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: neha, body: "hi" })), ChatError);
  await withOrg(A, (tx) => joinChannel(tx, newChatEffects(), ch.id, neha));
  await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: neha, body: "hi" }));
  await withOrg(A, (tx) => ensureDefaultChannels(tx, A, neha));
  const ist = (iso: string) => new Date(iso + "+05:30");
  const p = { dndEnabled: true, dndStart: "22:00", dndEnd: "08:00", dndDays: [1, 2, 3, 4, 5, 6, 7], timezone: "Asia/Kolkata" };
  assert.equal(inDnd(p, ist("2026-11-24T23:00:00")), true);
  assert.equal(inDnd(p, ist("2026-11-24T12:00:00")), false);
});
