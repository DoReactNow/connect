import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  createChannel,
  deleteMessage,
  listMyConversations,
  newChatEffects,
  openDirect,
  postCard,
  sendMessage,
} from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const orgId = `clp_${run}`;
const u1 = `clp_u1_${run}`;
const u2 = `clp_u2_${run}`;

before(async () => {
  await db.insert(schema.organizations).values({ id: orgId, name: "Preview Test", slug: `clp-${run}` });
  await db.insert(schema.users).values([
    { id: u1, name: "User One", email: `u1-${run}@clp.test` },
    { id: u2, name: "User Two", email: `u2-${run}@clp.test` },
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

async function makeAtt(conversationId: string, name: string, mime: string, suffix: string) {
  return withOrg(orgId, async (tx) => {
    const [a] = await tx
      .insert(schema.attachments)
      .values({ organizationId: orgId, conversationId, uploaderId: u1, name, mime, size: 1234, storageKey: `clp-${run}-${suffix}` })
      .returning({ id: schema.attachments.id });
    return a!.id;
  });
}

test("listMyConversations includes last_attachments and last_data cleanly across edge cases", async () => {
  const ch = await withOrg(orgId, (tx) =>
    createChannel(tx, newChatEffects(), { organizationId: orgId, createdBy: u1, creatorRole: "member", name: `ch-${run}`, kind: "channel", memberIds: [u2] }),
  );
  const emptyCh = await withOrg(orgId, (tx) =>
    createChannel(tx, newChatEffects(), { organizationId: orgId, createdBy: u1, creatorRole: "member", name: `empty-${run}`, kind: "channel", memberIds: [u2] }),
  );
  const dm = await withOrg(orgId, (tx) => openDirect(tx, newChatEffects(), orgId, u1, [u2]));

  // Empty conversation has empty last_attachments & null last_data
  let list = await withOrg(orgId, (tx) => listMyConversations(tx, orgId, u2));
  const eRow = list.find((c) => c.id === emptyCh.id) as Record<string, unknown> | undefined;
  assert.ok(eRow);
  assert.equal(eRow.last_body, null);
  assert.deepEqual(eRow.last_attachments, []);
  assert.equal(eRow.last_data, null);

  // Image-only message in DM
  const imgId = await makeAtt(dm.id, "Dazai_1.jpg", "image/jpeg", "img");
  await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: dm.id, authorId: u1, body: "", attachmentIds: [imgId] }));

  // Thread reply with a PDF should NOT replace the DM's top-level preview
  const rootMsg = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u1, body: "Main post" }));
  const threadPdf = await makeAtt(ch.id, "reply.pdf", "application/pdf", "tpdf");
  await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u1, body: "", threadRootId: rootMsg.id, attachmentIds: [threadPdf] }));

  list = await withOrg(orgId, (tx) => listMyConversations(tx, orgId, u2));
  const dmRow = list.find((c) => c.id === dm.id) as Record<string, unknown>;
  assert.equal(dmRow.last_body, "");
  assert.deepEqual(dmRow.last_attachments, [{ name: "Dazai_1.jpg", mime: "image/jpeg" }]);

  const chRow = list.find((c) => c.id === ch.id) as Record<string, unknown>;
  assert.equal(chRow.last_body, "Main post");
  assert.deepEqual(chRow.last_attachments, []);

  // Multi-file attachment followed by delete should fall back to previous message ("Main post")
  const doc1 = await makeAtt(ch.id, "quote.pdf", "application/pdf", "doc1");
  const doc2 = await makeAtt(ch.id, "spec.xlsx", "application/vnd.ms-excel", "doc2");
  const fileMsg = await withOrg(orgId, (tx) => sendMessage(tx, newChatEffects(), { conversationId: ch.id, authorId: u1, body: "", attachmentIds: [doc1, doc2] }));

  list = await withOrg(orgId, (tx) => listMyConversations(tx, orgId, u2));
  const chWithFiles = list.find((c) => c.id === ch.id) as Record<string, unknown>;
  assert.deepEqual(chWithFiles.last_attachments, [
    { name: "quote.pdf", mime: "application/pdf" },
    { name: "spec.xlsx", mime: "application/vnd.ms-excel" },
  ]);

  await withOrg(orgId, (tx) => deleteMessage(tx, newChatEffects(), fileMsg.id, u1, false));
  list = await withOrg(orgId, (tx) => listMyConversations(tx, orgId, u2));
  const chAfterDelete = list.find((c) => c.id === ch.id) as Record<string, unknown>;
  assert.equal(chAfterDelete.last_body, "Main post");
  assert.deepEqual(chAfterDelete.last_attachments, []);

  // Card message exposes last_kind and last_data
  await withOrg(orgId, (tx) => postCard(tx, newChatEffects(), dm.id, u1, { type: "task", taskId: "t1", key: "JD-99", title: "Verify invoice" }));
  list = await withOrg(orgId, (tx) => listMyConversations(tx, orgId, u2));
  const dmWithCard = list.find((c) => c.id === dm.id) as Record<string, unknown>;
  assert.equal(dmWithCard.last_kind, "card");
  assert.deepEqual(dmWithCard.last_data, { type: "task", taskId: "t1", key: "JD-99", title: "Verify invoice" });
});

