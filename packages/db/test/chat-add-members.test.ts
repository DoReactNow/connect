import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { addConversationMembers, createChannel, newChatEffects, openDirect } from "../src/chat/index";

const db = getDb();
const run = Date.now().toString(36);
const orgId = `cam_${run}`;
const owner = `cam_own_${run}`;
const memberA = `cam_a_${run}`;
const memberB = `cam_b_${run}`;
const memberC = `cam_c_${run}`;
const inactive = `cam_off_${run}`;

before(async () => {
  await db.insert(schema.organizations).values({ id: orgId, name: "AddMembers Test", slug: `cam-${run}` });
  await db.insert(schema.users).values([
    { id: owner, name: "Owner", email: `own-${run}@t.test` },
    { id: memberA, name: "Member A", email: `a-${run}@t.test` },
    { id: memberB, name: "Member B", email: `b-${run}@t.test` },
    { id: memberC, name: "Member C", email: `c-${run}@t.test` },
    { id: inactive, name: "Inactive", email: `off-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `${owner}m`, organizationId: orgId, userId: owner, role: "owner" },
    { id: `${memberA}m`, organizationId: orgId, userId: memberA, role: "member" },
    { id: `${memberB}m`, organizationId: orgId, userId: memberB, role: "member" },
    { id: `${memberC}m`, organizationId: orgId, userId: memberC, role: "member" },
    { id: `${inactive}m`, organizationId: orgId, userId: inactive, role: "member", deactivatedAt: new Date() },
  ]);
});

after(async () => {
  await db.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
  await db.delete(schema.users).where(eq(schema.users.id, owner));
  await db.delete(schema.users).where(eq(schema.users.id, memberA));
  await db.delete(schema.users).where(eq(schema.users.id, memberB));
  await db.delete(schema.users).where(eq(schema.users.id, memberC));
  await db.delete(schema.users).where(eq(schema.users.id, inactive));
  await closeDb();
});

test("group chat: member can add new teammates, duplicates & deactivated users are ignored", async () => {
  const fx = newChatEffects();
  const group = await withOrg(orgId, (tx) => openDirect(tx, fx, orgId, memberA, [memberB, owner]));

  const addFx = newChatEffects();
  const added = await withOrg(orgId, (tx) =>
    addConversationMembers(tx, addFx, {
      organizationId: orgId,
      conversationId: group.id,
      actorId: memberA,
      actorOrgRole: "member",
      userIds: [memberC, memberC, memberB, inactive, "non-existent"],
    }),
  );

  assert.deepEqual(added, [memberC]);
  const rows = await withOrg(orgId, (tx) =>
    tx.select({ userId: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, group.id)),
  );
  assert.deepEqual(rows.map((r) => r.userId).sort(), [memberA, memberB, memberC, owner].sort());
  assert.ok(addFx.emits.some((e) => e.event === "chat.conversation"));
  assert.ok(addFx.emits.some((e) => e.event === "chat.message"));
});

test("private channel: regular member cannot add, channel admin or org owner can", async () => {
  const priv = await withOrg(orgId, (tx) =>
    createChannel(tx, newChatEffects(), {
      organizationId: orgId,
      createdBy: memberA,
      creatorRole: "member",
      name: `priv-add-${run}`,
      kind: "private",
      memberIds: [memberB],
    }),
  );

  // memberB is a plain channel member -> rejected
  await assert.rejects(
    withOrg(orgId, (tx) =>
      addConversationMembers(tx, newChatEffects(), {
        organizationId: orgId,
        conversationId: priv.id,
        actorId: memberB,
        actorOrgRole: "member",
        userIds: [memberC],
      }),
    ),
    /channel admins/,
  );

  // memberA created it (channel admin) -> allowed
  const added = await withOrg(orgId, (tx) =>
    addConversationMembers(tx, newChatEffects(), {
      organizationId: orgId,
      conversationId: priv.id,
      actorId: memberA,
      actorOrgRole: "member",
      userIds: [memberC],
    }),
  );
  assert.deepEqual(added, [memberC]);

  // non-member org owner -> must join first (same rule as addMembersAction)
  await assert.rejects(
    withOrg(orgId, (tx) =>
      addConversationMembers(tx, newChatEffects(), {
        organizationId: orgId,
        conversationId: priv.id,
        actorId: owner,
        actorOrgRole: "owner",
        userIds: [memberC],
      }),
    ),
    /Join first/,
  );
});

test("DM conversations reject adding members", async () => {
  const dm = await withOrg(orgId, (tx) => openDirect(tx, newChatEffects(), orgId, memberA, [memberB]));
  await assert.rejects(
    withOrg(orgId, (tx) =>
      addConversationMembers(tx, newChatEffects(), {
        organizationId: orgId,
        conversationId: dm.id,
        actorId: memberA,
        actorOrgRole: "member",
        userIds: [memberC],
      }),
    ),
    /Conversation not found/,
  );
  // Ensure memberC was not added
  const row = await withOrg(orgId, (tx) =>
    tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, dm.id), eq(schema.conversationMembers.userId, memberC)) }),
  );
  assert.equal(row, undefined);
});

