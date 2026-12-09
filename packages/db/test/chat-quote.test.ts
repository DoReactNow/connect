import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { createChannel, editMessage, forwardMessage, loadChangedMessages, newChatEffects, openDirect, sendMessage } from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const orgId = `cq_${run}`;
const u1 = `cq_u1_${run}`;
const u2 = `cq_u2_${run}`;

before(async () => {
  await db.insert(schema.organizations).values({ id: orgId, name: "Quote Test", slug: `cq-${run}` });
  await db.insert(schema.users).values([
    { id: u1, name: "User One", email: `u1-${run}@t.test` },
    { id: u2, name: "User Two", email: `u2-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `${u1}m`, organizationId: orgId, userId: u1, role: "member" },
    { id: `${u2}m`, organizationId: orgId, userId: u2, role: "member" },
  ]);
});

after(async () => {
  await db.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
  await db.delete(schema.users).where(eq(schema.users.id, u1));
  await db.delete(schema.users).where(eq(schema.users.id, u2));
  await closeDb();
});

test("quoteId works for text messages, attachment-only messages, and ignores deleted/cross-chat messages", async () => {
  const ch = await withOrg(orgId, (tx) =>
    createChannel(tx, newChatEffects(), { organizationId: orgId, createdBy: u1, creatorRole: "member", name: `q-${run}`, kind: "channel", memberIds: [u2] }),
  );
  const otherDm = await withOrg(orgId, (tx) => openDirect(tx, newChatEffects(), orgId, u1, [u2]));

  const textMsg = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u1, body: "Please check this" }));
  const reply1 = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u2, body: "Done!", quoteId: textMsg.id }));
  assert.deepEqual(reply1.data?.quote, { id: textMsg.id, authorId: u1, text: "Please check this" });

  // Attachment-only message (empty body + file attachment) should populate quote text with file name
  const attId = await withOrg(orgId, async (tx) => {
    const [a] = await tx
      .insert(schema.attachments)
      .values({ organizationId: orgId, conversationId: ch.id, uploaderId: u1, name: "invoice.pdf", mime: "application/pdf", size: 1024, storageKey: `k-${run}` })
      .returning({ id: schema.attachments.id });
    return a!.id;
  });
  const fileMsg = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u1, body: "", attachmentIds: [attId] }));
  const reply2 = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u2, body: "Received", quoteId: fileMsg.id }));
  assert.deepEqual(reply2.data?.quote, { id: fileMsg.id, authorId: u1, text: "📎 invoice.pdf" });

  // Cross-conversation quoteId must be ignored
  const cross = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: otherDm.id, authorId: u2, body: "Wrong room", quoteId: textMsg.id }));
  assert.equal(cross.data?.quote, undefined);

  // Deleted message quoteId must be ignored
  await withOrg(orgId, (tx) => tx.update(schema.messages).set({ deletedAt: new Date() }).where(eq(schema.messages.id, textMsg.id)));
  const delReply = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u2, body: "Late", quoteId: textMsg.id }));
  assert.equal(delReply.data?.quote, undefined);
});

test("editing a forward keeps the forwarded original (note may be emptied); edits/deletes come back in catch-up", async () => {
  const ch = await withOrg(orgId, (tx) =>
    createChannel(tx, newChatEffects(), { organizationId: orgId, createdBy: u1, creatorRole: "member", name: `fw-${run}`, kind: "channel", memberIds: [u2] }),
  );
  const orig = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u2, body: "Original text" }));
  const since = new Date(Date.now() - 1000);
  const [fw] = await withOrg(orgId, (tx) => forwardMessage(tx, newChatEffects(), { messageId: orig.id, userId: u1, conversationIds: [ch.id], note: "FYI" }));
  assert.ok(fw?.data?.forwarded);
  const edited = await withOrg(orgId, (tx) => editMessage(tx, newChatEffects(), fw!.id, u1, "FYI, see below"));
  assert.deepEqual(edited.data?.forwarded, fw!.data!.forwarded);
  const emptied = await withOrg(orgId, (tx) => editMessage(tx, newChatEffects(), fw!.id, u1, "   "));
  assert.equal(emptied.body, "");
  assert.ok(emptied.data?.forwarded);
  // A plain message still can't be emptied
  await assert.rejects(withOrg(orgId, (tx) => editMessage(tx, newChatEffects(), orig.id, u2, " ")));

  const changed = await withOrg(orgId, (tx) => loadChangedMessages(tx, ch.id, since));
  assert.deepEqual(changed.map((m) => m.id), [fw!.id]);
  assert.equal((await withOrg(orgId, (tx) => loadChangedMessages(tx, ch.id, new Date(Date.now() + 60_000)))).length, 0);
});

test("quoteId works for card messages (tasks / polls) with readable fallback preview", async () => {
  const ch = await withOrg(orgId, (tx) =>
    createChannel(tx, newChatEffects(), { organizationId: orgId, createdBy: u1, creatorRole: "member", name: `qc-${run}`, kind: "channel", memberIds: [u2] }),
  );
  const [cardMsg] = await withOrg(orgId, async (tx) => {
    await tx.update(schema.conversations).set({ lastSeq: 2 }).where(eq(schema.conversations.id, ch.id));
    return tx
      .insert(schema.messages)
      .values({
        organizationId: orgId,
        conversationId: ch.id,
        seq: 2,
        authorId: u1,
        kind: "card",
        body: "",
        data: { type: "task", key: "JD-42", title: "Call customer back" },
      })
      .returning();
  });
  const reply = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u2, body: "On it", quoteId: cardMsg!.id }));
  assert.deepEqual(reply.data?.quote, { id: cardMsg!.id, authorId: u1, text: "JD-42 · Call customer back" });
});
