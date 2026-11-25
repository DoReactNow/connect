/**
 * Round-2 message features: edit history, scheduled send (R2-1), polls (R2-2), custom emoji.
 * Integration tests — need DATABASE_URL pointing at a migrated, disposable database:
 *   node --import tsx --test test/round2.test.ts
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  ChatError, addCustomEmoji, cancelScheduled, checkNewCustomEmoji, closePoll, createChannel, createPoll, deleteMessage, editMessage, getPollForViewer,
  leaveConversation, listCustomEmoji, listMessageEdits, listScheduled, loadMessages, newChatEffects, normalizeEmojiName, processScheduledMessages,
  scheduleAtFor, scheduleMessage, sendMessage, sendScheduledNow, toggleReaction, updateScheduled, votePoll, SCHEDULE_MAX_PENDING,
} from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `r2org_${run}`;
const amit = `r2_amit_${run}`, ravi = `r2_ravi_${run}`, neha = `r2_neha_${run}`;
let channelId = "";

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `r2a-${run}` }]);
  await db.insert(schema.users).values([
    { id: amit, name: "Amit", email: `r2amit-${run}@t.test` },
    { id: ravi, name: "Ravi", email: `r2ravi-${run}@t.test` },
    { id: neha, name: "Neha", email: `r2neha-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `r2m1${run}`, organizationId: A, userId: amit, role: "owner" },
    { id: `r2m2${run}`, organizationId: A, userId: ravi, role: "member" },
    { id: `r2m3${run}`, organizationId: A, userId: neha, role: "member" },
  ]);
  const ch = await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: amit, creatorRole: "owner", name: `r2-${run}`, kind: "channel", memberIds: [ravi, neha] }));
  channelId = ch.id;
});
after(() => closeDb());

test("edit history: every version, newest first; members only; gone with the message", async () => {
  const m = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: channelId, authorId: ravi, body: "first" }));
  await withOrg(A, (tx) => editMessage(tx, newChatEffects(), m.id, ravi, "second"));
  await withOrg(A, (tx) => editMessage(tx, newChatEffects(), m.id, ravi, "third"));
  const h = await withOrg(A, (tx) => listMessageEdits(tx, m.id, neha));
  assert.deepEqual(h.versions.map((v) => v.body), ["third", "second", "first"]);
  assert.ok(h.versions[0]!.current && h.versions[2]!.original);
  // not a member → not found
  await withOrg(A, (tx) => leaveConversation(tx, newChatEffects(), channelId, neha));
  await assert.rejects(withOrg(A, (tx) => listMessageEdits(tx, m.id, neha)), ChatError);
  await withOrg(A, async (tx) => tx.insert(schema.conversationMembers).values({ organizationId: A, conversationId: channelId, userId: neha }).onConflictDoNothing());
  await withOrg(A, (tx) => deleteMessage(tx, newChatEffects(), m.id, ravi, false));
  assert.equal((await db.select().from(schema.messageEdits).where(eq(schema.messageEdits.messageId, m.id))).length, 0);
});

test("schedule times: presets in the person's time zone, limits", () => {
  const now = new Date("2026-11-25T10:00:00Z"); // Wednesday, 15:30 IST
  assert.equal(scheduleAtFor("30m", "Asia/Kolkata", now).toISOString(), "2026-11-25T10:30:00.000Z");
  assert.equal(scheduleAtFor("tomorrow", "Asia/Kolkata", now).toISOString(), "2026-11-26T03:30:00.000Z"); // 9:00 IST
  assert.equal(scheduleAtFor("monday", "Asia/Kolkata", now).toISOString(), "2026-11-30T03:30:00.000Z");
  assert.equal(scheduleAtFor("local:2026-11-27T18:45", "America/New_York", now).toISOString(), "2026-11-27T23:45:00.000Z");
  assert.throws(() => scheduleAtFor("local:2026-11-25T15:00", "Asia/Kolkata", now), ChatError); // in the past
  assert.throws(() => scheduleAtFor("2027-01-30T00:00:00Z", "Asia/Kolkata", now), ChatError); // > 30 days
});

test("scheduled send: list, edit, cancel, send now, worker posts due ones, fails when no longer a member", async () => {
  const fx = newChatEffects();
  const s1 = await withOrg(A, (tx) => scheduleMessage(tx, fx, { conversationId: channelId, authorId: ravi, body: "later <@" + amit + ">", when: "30m" }));
  assert.ok(s1.label);
  let mine = await withOrg(A, (tx) => listScheduled(tx, A, ravi));
  assert.equal(mine.length, 1);
  assert.equal(mine[0]!.text, "later @Amit");
  await withOrg(A, (tx) => updateScheduled(tx, newChatEffects(), ravi, s1.id, { body: "changed" }));
  await assert.rejects(withOrg(A, (tx) => updateScheduled(tx, newChatEffects(), amit, s1.id, { body: "x" })), ChatError); // not mine

  // send now
  const sent = await withOrg(A, (tx) => sendScheduledNow(tx, newChatEffects(), ravi, s1.id));
  assert.equal(sent.body, "changed");
  await assert.rejects(withOrg(A, (tx) => cancelScheduled(tx, newChatEffects(), ravi, s1.id)), ChatError); // already sent

  // due → posted by the worker, once
  const s2 = await withOrg(A, (tx) => scheduleMessage(tx, newChatEffects(), { conversationId: channelId, authorId: ravi, body: "due one", when: "30m" }));
  await db.update(schema.scheduledMessages).set({ sendAt: new Date(Date.now() - 1000) }).where(eq(schema.scheduledMessages.id, s2.id));
  const r = await processScheduledMessages(db);
  assert.ok(r.sent >= 1);
  const row = await db.query.scheduledMessages.findFirst({ where: eq(schema.scheduledMessages.id, s2.id) });
  assert.equal(row!.status, "sent");
  assert.ok(row!.sentMessageId);
  const again = await processScheduledMessages(db);
  assert.equal(again.sent, 0);

  // author left → failed + notification
  const s3 = await withOrg(A, (tx) => scheduleMessage(tx, newChatEffects(), { conversationId: channelId, authorId: neha, body: "bye", when: "30m" }));
  await withOrg(A, (tx) => leaveConversation(tx, newChatEffects(), channelId, neha));
  await db.update(schema.scheduledMessages).set({ sendAt: new Date(Date.now() - 1000) }).where(eq(schema.scheduledMessages.id, s3.id));
  const f = await processScheduledMessages(db);
  assert.equal(f.failed, 1);
  assert.equal(f.notifications.length, 1);
  assert.equal((await db.query.scheduledMessages.findFirst({ where: eq(schema.scheduledMessages.id, s3.id) }))!.status, "failed");
  await withOrg(A, async (tx) => tx.insert(schema.conversationMembers).values({ organizationId: A, conversationId: channelId, userId: neha }).onConflictDoNothing());

  // the 25-per-person limit
  for (let i = 0; i < SCHEDULE_MAX_PENDING; i++) await withOrg(A, (tx) => scheduleMessage(tx, newChatEffects(), { conversationId: channelId, authorId: amit, body: `n${i}`, when: "tomorrow" }));
  await assert.rejects(withOrg(A, (tx) => scheduleMessage(tx, newChatEffects(), { conversationId: channelId, authorId: amit, body: "one too many", when: "tomorrow" })), ChatError);
});

test("polls: create, vote, change, several answers, anonymous hides voters, close", async () => {
  await assert.rejects(withOrg(A, (tx) => createPoll(tx, newChatEffects(), { conversationId: channelId, authorId: ravi, question: "Q", options: ["only one"] })), ChatError);
  const p = await withOrg(A, (tx) => createPoll(tx, newChatEffects(), { conversationId: channelId, authorId: ravi, question: "Lunch?", options: ["Pizza", "Dosa", "pizza"] }));
  assert.equal(p.kind, "card");
  const poll = (p.data as { poll: { id: string; options: { id: string; count: number; voters?: string[] }[] } }).poll;
  assert.equal(poll.options.length, 2); // duplicates merged
  const fx = newChatEffects();
  await withOrg(A, (tx) => votePoll(tx, fx, poll.id, amit, ["o1"]));
  assert.ok(fx.emits.length > 0); // everyone sees the new results
  await assert.rejects(withOrg(A, (tx) => votePoll(tx, newChatEffects(), poll.id, amit, ["o1", "o2"])), ChatError); // one answer only
  const v = await withOrg(A, (tx) => votePoll(tx, newChatEffects(), poll.id, amit, ["o2"]));
  const after = (v.message!.data as { poll: { options: { count: number; voters?: string[] }[]; voters: number } }).poll;
  assert.deepEqual(after.options.map((o) => o.count), [0, 1]);
  assert.deepEqual(after.options[1]!.voters, [amit]);
  // only the creator or an admin can close
  await assert.rejects(withOrg(A, (tx) => closePoll(tx, newChatEffects(), poll.id, neha, false)), ChatError);
  await withOrg(A, (tx) => closePoll(tx, newChatEffects(), poll.id, ravi, false));
  await assert.rejects(withOrg(A, (tx) => votePoll(tx, newChatEffects(), poll.id, neha, ["o1"])), ChatError);

  const anon = await withOrg(A, (tx) => createPoll(tx, newChatEffects(), { conversationId: channelId, authorId: ravi, question: "Secret?", options: ["Yes", "No"], anonymous: true, multiple: true }));
  const aid = (anon.data as { poll: { id: string } }).poll.id;
  await withOrg(A, (tx) => votePoll(tx, newChatEffects(), aid, neha, ["o1", "o2"]));
  const [msg] = (await withOrg(A, (tx) => loadMessages(tx, channelId))).filter((m) => m.id === anon.id);
  const ap = (msg!.data as { poll: { options: { count: number; voters?: string[] }[]; voters: number } }).poll;
  assert.deepEqual(ap.options.map((o) => o.count), [1, 1]);
  assert.equal(ap.voters, 1);
  assert.ok(ap.options.every((o) => o.voters === undefined));
  assert.deepEqual((await withOrg(A, (tx) => getPollForViewer(tx, aid, neha))).myVotes.sort(), ["o1", "o2"]);
});

test("custom emoji: names, uniqueness, reactions only with known names", async () => {
  assert.equal(normalizeEmojiName(":Party_Parrot:"), "party_parrot");
  assert.equal(normalizeEmojiName("a"), null);
  assert.equal(normalizeEmojiName("has space"), null);
  const name = await withOrg(A, (tx) => checkNewCustomEmoji(tx, A, { name: "jd_logo", contentType: "image/png", size: 1000 }));
  await withOrg(A, (tx) => addCustomEmoji(tx, { organizationId: A, name, fileKey: `${A}/emoji/x.png`, contentType: "image/png", createdBy: amit }));
  await assert.rejects(withOrg(A, (tx) => checkNewCustomEmoji(tx, A, { name: "jd_logo", contentType: "image/png", size: 1000 })), ChatError);
  await assert.rejects(withOrg(A, (tx) => checkNewCustomEmoji(tx, A, { name: "big", contentType: "image/png", size: 300 * 1024 })), ChatError);
  await assert.rejects(withOrg(A, (tx) => checkNewCustomEmoji(tx, A, { name: "svg", contentType: "image/svg+xml", size: 100 })), ChatError);
  assert.equal((await withOrg(A, (tx) => listCustomEmoji(tx, A))).length, 1);
  const m = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: channelId, authorId: amit, body: "hello :jd_logo:" }));
  const rx = await withOrg(A, (tx) => toggleReaction(tx, newChatEffects(), m.id, ravi, ":jd_logo:"));
  assert.deepEqual(rx.map((r) => r.emoji), [":jd_logo:"]);
  await assert.rejects(withOrg(A, (tx) => toggleReaction(tx, newChatEffects(), m.id, ravi, ":unknown_one:")), ChatError);
});
