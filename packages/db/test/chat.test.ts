/** Chat integration tests — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq, isNull } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  ChatError, createChannel, deleteMessage, editMessage, ensureDefaultChannels, inDnd, joinChannel, listMyConversations, loadMessages, loadThread,
  markRead, newChatEffects, openDirect, parseMentions, normalizeChannelName, searchMessages, sendMessage, toggleReaction,
  cancelMessageReminder, leaveConversation, listMyReminders, processMessageReminders, remindAtFor, reminderLabel, setMessageReminder,
} from "../src/chat/index";
import { activityUnread, listActivity } from "../src/home/index";
import { pushAllowed } from "../src/people/notify-prefs";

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
  // the phone sent it over several connections at the same instant → still one message, the same answer to all
  const twins = await Promise.all(Array.from({ length: 6 }, () => withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: dm.id, authorId: amit, body: "private twin", clientId: "c2" }))));
  assert.equal(new Set(twins.map((m) => m.id)).size, 1);
  assert.equal((await withOrg(A, (tx) => loadMessages(tx, dm.id))).length, 2);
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

test("reactions notify the author only, once per person per message in 10 min, and respect the setting", async () => {
  const ch = await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: amit, creatorRole: "owner", name: "reacts", kind: "channel", memberIds: [ravi, neha] }));
  const m = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: amit, body: "Shipped the fix" }));
  const mine = () => db.select().from(schema.notifications).where(and(eq(schema.notifications.kind, "chat.reaction"), eq(schema.notifications.url, `/chat/${ch.id}?m=${m.id}`)));

  const fx0 = newChatEffects();
  await withOrg(A, (tx) => toggleReaction(tx, fx0, m.id, amit, "🎉")); // own reaction: nothing
  assert.equal(fx0.notifications.length, 0);

  const fx1 = newChatEffects();
  await withOrg(A, (tx) => toggleReaction(tx, fx1, m.id, ravi, "👍"));
  assert.equal(fx1.notifications.length, 1);
  const [n] = await mine();
  assert.equal(n!.userId, amit); // the author, nobody else
  assert.equal(n!.actorId, ravi);
  assert.equal(n!.priority, "low");
  assert.equal(n!.title, "Ravi reacted 👍 to your message");
  assert.equal(n!.body, "Shipped the fix");

  // same person, more emoji within 10 min → no second notification; another person → one more
  const fx2 = newChatEffects();
  await withOrg(A, (tx) => toggleReaction(tx, fx2, m.id, ravi, "🔥"));
  await withOrg(A, (tx) => toggleReaction(tx, fx2, m.id, ravi, "🔥")); // removed again
  await withOrg(A, (tx) => toggleReaction(tx, fx2, m.id, neha, "👀"));
  assert.equal(fx2.notifications.length, 1);
  assert.equal((await mine()).length, 2);
  assert.ok((await mine()).every((x) => x.userId === amit));

  // Settings → Reactions off → nothing; pushes start off for new prefs rows and for people without one
  await db.insert(schema.notificationPrefs).values({ organizationId: A, userId: amit, reactions: false });
  const p = await db.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, A), eq(schema.notificationPrefs.userId, amit)) });
  assert.ok(p!.mobileOff.includes("reactions") && p!.desktopOff.includes("reactions"));
  assert.equal(pushAllowed(p, "chat.reaction", "mobile"), false);
  assert.equal(pushAllowed(null, "chat.reaction", "desktop"), false);
  assert.equal(pushAllowed(null, "chat.mention", "desktop"), true);
  const fx3 = newChatEffects();
  await withOrg(A, (tx) => toggleReaction(tx, fx3, m.id, neha, "✅"));
  assert.equal(fx3.notifications.length, 0);
  await db.delete(schema.notificationPrefs).where(and(eq(schema.notificationPrefs.organizationId, A), eq(schema.notificationPrefs.userId, amit)));

  // Activity → Reactions filter
  const feed = await withOrg(A, (tx) => listActivity(tx, A, amit, { type: "reactions" }));
  assert.ok(feed.rows.length >= 2 && feed.rows.every((r) => r.kind === "chat.reaction"));
  assert.ok((await withOrg(A, (tx) => activityUnread(tx, A, amit))).reactions >= 2);
});

test("message reminders: only the setter, fire once, skip deleted messages and lost access", async () => {
  const ch = await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: amit, creatorRole: "owner", name: "remind", kind: "private", memberIds: [ravi, neha] }));
  const m = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: amit, body: "Call the customer back" }));
  const gone = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: amit, body: "to be deleted" }));
  const leaver = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: amit, body: "Neha leaves" }));

  // presets and labels in the person's time zone
  const at = new Date("2026-11-25T10:00:00Z"); // 15:30 IST
  assert.equal(remindAtFor("20m", "Asia/Kolkata", at).toISOString(), "2026-11-25T10:20:00.000Z");
  assert.equal(remindAtFor("tomorrow", "Asia/Kolkata", at).toISOString(), "2026-11-26T03:30:00.000Z"); // 9:00 IST
  assert.equal(reminderLabel(remindAtFor("tomorrow", "Asia/Kolkata", at), "Asia/Kolkata", at), "Tomorrow 9:00 AM");
  await assert.rejects(withOrg(A, (tx) => setMessageReminder(tx, { messageId: m.id, userId: ravi, when: new Date(Date.now() - 60_000).toISOString() })), ChatError);
  await assert.rejects(withOrg(A, (tx) => setMessageReminder(tx, { messageId: m.id, userId: other, when: "1h" })), ChatError); // can't read it

  const r1 = await withOrg(A, (tx) => setMessageReminder(tx, { messageId: m.id, userId: ravi, when: "20m" }));
  const again = await withOrg(A, (tx) => setMessageReminder(tx, { messageId: m.id, userId: ravi, when: "1h" })); // moves it
  assert.notEqual(r1.id, again.id);
  const list = await withOrg(A, (tx) => listMyReminders(tx, A, ravi, { messageId: m.id }));
  assert.equal(list.length, 1);
  assert.equal(list[0]!.where, "#remind");
  assert.equal((await withOrg(A, (tx) => listMyReminders(tx, A, neha))).length, 0); // only mine
  await withOrg(A, (tx) => setMessageReminder(tx, { messageId: gone.id, userId: ravi, when: "20m" }));
  await withOrg(A, (tx) => setMessageReminder(tx, { messageId: leaver.id, userId: neha, when: "20m" }));
  const r4 = await withOrg(A, (tx) => setMessageReminder(tx, { messageId: m.id, userId: neha, when: "3h" }));
  await withOrg(A, (tx) => cancelMessageReminder(tx, neha, r4.id));
  await assert.rejects(withOrg(A, (tx) => cancelMessageReminder(tx, neha, again.id)), ChatError); // not hers
  await withOrg(A, (tx) => deleteMessage(tx, newChatEffects(), gone.id, amit, false));
  await withOrg(A, (tx) => leaveConversation(tx, newChatEffects(), ch.id, neha));
  // another org can't see them (row-level security)
  assert.equal((await withOrg(B, (tx) => tx.select().from(schema.messageReminders))).filter((x) => x.organizationId === A).length, 0);

  const reminded = () => db.select().from(schema.notifications).where(and(eq(schema.notifications.kind, "chat.reminder"), eq(schema.notifications.organizationId, A)));
  const early = await processMessageReminders(db, new Date(Date.now() + 5 * 60_000));
  assert.equal(early.notifications.length, 0); // nothing due yet
  assert.equal((await reminded()).length, 0);

  const later = new Date(Date.now() + 2 * 3600_000);
  const first = await processMessageReminders(db, later);
  const second = await processMessageReminders(db, later); // next tick: nothing more
  assert.equal(first.notifications.length, 1);
  assert.equal(second.notifications.length, 0);
  const ours = (await reminded()).filter((x) => x.url?.startsWith(`/chat/${ch.id}`));
  assert.equal(ours.length, 1); // deleted message and Neha (left the private channel) skipped
  assert.equal(ours[0]!.userId, ravi);
  assert.equal(ours[0]!.priority, "normal");
  assert.equal(ours[0]!.title, "Reminder: message from Amit in #remind");
  assert.equal(ours[0]!.body, "Call the customer back");
  assert.equal(ours[0]!.url, `/chat/${ch.id}?m=${m.id}`);
  const pending = await db.select().from(schema.messageReminders).where(and(eq(schema.messageReminders.conversationId, ch.id), isNull(schema.messageReminders.sentAt)));
  assert.equal(pending.length, 0);
});
