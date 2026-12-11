import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { ChatError, createChannel, newChatEffects, reportContent, sendMessage } from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const orgId = `rep_${run}`;
const owner = `rep_own_${run}`;
const admin = `rep_adm_${run}`;
const alice = `rep_a_${run}`;
const bob = `rep_b_${run}`;
const outsider = `rep_out_${run}`;
const users = [owner, admin, alice, bob, outsider];
let channelId = "";
let privateId = "";
let bobMsg = "";
let privateMsg = "";

before(async () => {
  await db.insert(schema.organizations).values({ id: orgId, name: "Reports Test", slug: `rep-${run}` });
  await db.insert(schema.users).values(users.map((id, i) => ({ id, name: ["Owner", "Admin", "Alice", "Bob", "Outsider"][i]!, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${owner}m`, organizationId: orgId, userId: owner, role: "owner" },
    { id: `${admin}m`, organizationId: orgId, userId: admin, role: "admin" },
    { id: `${alice}m`, organizationId: orgId, userId: alice, role: "member" },
    { id: `${bob}m`, organizationId: orgId, userId: bob, role: "member" },
    { id: `${outsider}m`, organizationId: orgId, userId: outsider, role: "member" },
  ]);
  const fx = newChatEffects();
  await withOrg(orgId, async (tx) => {
    channelId = (await createChannel(tx, fx, { organizationId: orgId, createdBy: owner, creatorRole: "owner", name: `general-${run}`, kind: "channel", memberIds: [admin, alice, bob] })).id;
    privateId = (await createChannel(tx, fx, { organizationId: orgId, createdBy: alice, creatorRole: "member", name: `secret-${run}`, kind: "private", memberIds: [bob] })).id;
    bobMsg = (await sendMessage(tx, fx, { conversationId: channelId, authorId: bob, body: "buy cheap stuff now" })).id;
    privateMsg = (await sendMessage(tx, fx, { conversationId: privateId, authorId: bob, body: "private words" })).id;
  });
});

after(async () => {
  await db.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
  for (const id of users) await db.delete(schema.users).where(eq(schema.users.id, id));
  await closeDb();
});

test("report a message: saved with the text, owner + admin notified", async () => {
  const fx = newChatEffects();
  const r = await withOrg(orgId, (tx) => reportContent(tx, fx, orgId, alice, { messageId: bobMsg, reason: "spam", note: "keeps posting this" }));
  assert.equal(r.targetName, "Bob");
  assert.equal(r.reasonLabel, "Spam");
  assert.match(r.url, new RegExp(`/chat/${channelId}`));
  const row = await withOrg(orgId, (tx) => tx.query.contentReports.findFirst({ where: eq(schema.contentReports.id, r.id) }));
  assert.equal(row?.targetUserId, bob);
  assert.equal(row?.excerpt, "buy cheap stuff now");
  assert.equal(row?.status, "open");
  const notes = await withOrg(orgId, (tx) => tx.select().from(schema.notifications).where(eq(schema.notifications.kind, "chat.report")));
  assert.deepEqual(new Set(notes.map((n) => n.userId)), new Set([owner, admin]));
  assert.equal(fx.notifications.length, 2);
  assert.match(notes[0]!.title, /Alice reported a message from Bob/);
});

test("report a person", async () => {
  const fx = newChatEffects();
  const r = await withOrg(orgId, (tx) => reportContent(tx, fx, orgId, alice, { userId: bob, reason: "harassment" }));
  assert.equal(r.targetName, "Bob");
  assert.equal(r.url, "/settings/members");
});

test("refused: own message, yourself, bad reason, a conversation you're not in", async () => {
  const fx = newChatEffects();
  await assert.rejects(withOrg(orgId, (tx) => reportContent(tx, fx, orgId, bob, { messageId: bobMsg, reason: "spam" })), ChatError);
  await assert.rejects(withOrg(orgId, (tx) => reportContent(tx, fx, orgId, bob, { userId: bob, reason: "spam" })), ChatError);
  await assert.rejects(withOrg(orgId, (tx) => reportContent(tx, fx, orgId, alice, { messageId: bobMsg, reason: "boring" })), ChatError);
  await assert.rejects(withOrg(orgId, (tx) => reportContent(tx, fx, orgId, outsider, { messageId: privateMsg, reason: "spam" })), /not found/);
});

test("at most 20 reports an hour per person", async () => {
  const fx = newChatEffects();
  for (let i = 0; i < 18; i++) await withOrg(orgId, (tx) => reportContent(tx, fx, orgId, alice, { userId: bob, reason: "other" }));
  await assert.rejects(withOrg(orgId, (tx) => reportContent(tx, fx, orgId, alice, { userId: bob, reason: "other" })), /Too many/);
});
