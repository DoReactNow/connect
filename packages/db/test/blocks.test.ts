/** Block a person + delete the account of an only owner (Apple review, 2026-12-13) — needs a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { blockedIdsOf, createChannel, createPoll, listMyConversations, newChatEffects, openDirect, searchMessages, sendMessage, setBlocked, toggleReaction, unreadBadge } from "../src/chat/index";
import { deletionPlan, eraseOverdueDeletions, requestAccountDeletion } from "../src/people/index";
import { channelsToCatchUp, listActivity } from "../src/home/index";

const db = getDb();
const run = Date.now().toString(36);
const org = `blk_${run}`;
const u = (k: string) => `blk_${k}_${run}`;
const [own, alice, bob, cara] = [u("own"), u("a"), u("b"), u("c")];
let channel = "", dm = "", aliceMsg = "";
const fxNew = newChatEffects;

const addOrg = (id: string) => db.insert(schema.organizations).values({ id, name: id, slug: id.replaceAll("_", "-") });
const addUser = (id: string) => db.insert(schema.users).values({ id, name: id, email: `${id}@t.test` }).onConflictDoNothing();
const join = (o: string, id: string, role: string, at = new Date(), external = false) => db.insert(schema.members).values({ id: `${o}:${id}`, organizationId: o, userId: id, role, createdAt: at, external });
const roleOf = async (o: string, id: string) => db.query.members.findFirst({ where: and(eq(schema.members.organizationId, o), eq(schema.members.userId, id)) });

before(async () => {
  await addOrg(org);
  for (const id of [own, alice, bob, cara]) { await addUser(id); await join(org, id, id === own ? "owner" : "member"); }
  await withOrg(org, async (tx) => {
    const fx = fxNew();
    channel = (await createChannel(tx, fx, { organizationId: org, createdBy: own, creatorRole: "owner", name: `gen-${run}`, kind: "channel", memberIds: [alice, bob, cara] })).id;
    dm = (await openDirect(tx, fx, org, alice, [bob])).id;
    aliceMsg = (await sendMessage(tx, fx, { conversationId: channel, authorId: alice, body: "from alice" })).id;
  });
});
after(() => closeDb());

test("blocking stops direct messages both ways and hides them; unblocking brings everything back", async () => {
  await withOrg(org, (tx) => setBlocked(tx, fxNew(), org, alice, bob, true));
  assert.deepEqual(await withOrg(org, (tx) => blockedIdsOf(tx, org, alice)), [bob]);
  assert.deepEqual(await withOrg(org, (tx) => blockedIdsOf(tx, org, bob)), []);
  const send = (from: string) => withOrg(org, (tx) => sendMessage(tx, fxNew(), { conversationId: dm, authorId: from, body: "hi" }));
  await assert.rejects(send(alice), /You blocked/);
  await assert.rejects(send(bob), /can't message/);
  await assert.rejects(withOrg(org, (tx) => createPoll(tx, fxNew(), { organizationId: org, conversationId: dm, authorId: bob, question: "Q?", options: ["a", "b"] } as never)), /can't message/);
  const ids = async (who: string) => (await withOrg(org, (tx) => listMyConversations(tx, org, who))).map((c) => c.id);
  assert.ok(!(await ids(alice)).includes(dm));
  assert.ok((await ids(bob)).includes(dm)); // Bob isn't told

  // Channel: Bob's message neither notifies, counts, previews nor appears in search for Alice — Cara still gets it
  const fx = fxNew();
  await withOrg(org, (tx) => sendMessage(tx, fx, { conversationId: channel, authorId: bob, body: `<@${alice}> <@${cara}> zebra${run}` }));
  await withOrg(org, (tx) => toggleReaction(tx, fxNew(), aliceMsg, bob, "👍"));
  const notes = await withOrg(org, (tx) => tx.select().from(schema.notifications).where(eq(schema.notifications.organizationId, org)));
  assert.equal(notes.filter((n) => n.userId === alice && n.actorId === bob).length, 0);
  assert.equal(notes.filter((n) => n.userId === cara && n.kind === "chat.mention").length, 1);
  const row = (await withOrg(org, (tx) => listMyConversations(tx, org, alice))).find((c) => c.id === channel)!;
  assert.equal(row.unread, 0);
  assert.equal(row.mentions, 0);
  assert.equal(row.last_body, "from alice");
  assert.equal(await withOrg(org, (tx) => unreadBadge(tx, org, alice)), 0);
  assert.equal((await withOrg(org, (tx) => channelsToCatchUp(tx, org, alice))).length, 0);
  assert.equal((await withOrg(org, (tx) => listActivity(tx, org, alice, { type: "all" }))).rows.length, 0);
  const find = (who: string) => withOrg(org, (tx) => searchMessages(tx, org, who, { text: `zebra${run}` }));
  assert.equal((await find(alice)).length, 0);
  assert.equal((await find(cara)).length, 1);

  await withOrg(org, (tx) => setBlocked(tx, fxNew(), org, alice, bob, false));
  await send(bob);
  assert.ok((await ids(alice)).includes(dm));
  assert.equal((await find(alice)).length, 1);
  assert.equal((await withOrg(org, (tx) => listMyConversations(tx, org, alice))).find((c) => c.id === channel)!.unread, 1);
});

test("no new direct message with someone who blocked me; can't block yourself or a stranger", async () => {
  await withOrg(org, (tx) => setBlocked(tx, fxNew(), org, cara, alice, true));
  await assert.rejects(withOrg(org, (tx) => openDirect(tx, fxNew(), org, alice, [cara])), /can't message/);
  await withOrg(org, (tx) => openDirect(tx, fxNew(), org, alice, [cara, bob])); // groups still work
  await assert.rejects(withOrg(org, (tx) => setBlocked(tx, fxNew(), org, alice, alice, true)), /yourself/);
  await assert.rejects(withOrg(org, (tx) => setBlocked(tx, fxNew(), org, alice, "nobody", true)), /not found/);
});

test("only owner deletes their account: the longest-serving admin takes over, else member, never a guest or client", async () => {
  const o = `del_${run}`, me = u("me"), m1 = u("m1"), ad = u("ad"), guest = u("g"), client = u("cl");
  await addOrg(o);
  for (const id of [me, m1, ad, guest, client]) await addUser(id);
  await join(o, me, "owner", new Date("2026-01-01"));
  await join(o, guest, "guest", new Date("2026-01-02"));
  await join(o, client, "member", new Date("2026-01-03"), true);
  await join(o, m1, "member", new Date("2026-02-01"));
  await join(o, ad, "admin", new Date("2026-03-01"));
  assert.equal((await deletionPlan(db, me))[0]!.newOwner!.id, ad);
  await requestAccountDeletion(db, me);
  assert.equal((await roleOf(o, ad))!.role, "owner");
  assert.ok((await roleOf(o, me))!.deactivatedAt);
  assert.equal((await deletionPlan(db, ad))[0]!.newOwner!.id, m1);
  await requestAccountDeletion(db, ad);
  assert.equal((await roleOf(o, m1))!.role, "owner");
  assert.equal((await deletionPlan(db, m1))[0]!.newOwner, null); // only a guest and a client left
});

test("only person deletes their account: the company closes, and goes with the account after 30 days", async () => {
  const o = `solo_${run}`, me = u("solo");
  await addOrg(o); await addUser(me); await join(o, me, "owner");
  await db.insert(schema.invitations).values({ id: `inv_${run}`, organizationId: o, email: `x${run}@t.test`, role: "member", inviterId: me, expiresAt: new Date(Date.now() + 86400000) });
  await requestAccountDeletion(db, me);
  assert.equal((await db.query.invitations.findFirst({ where: eq(schema.invitations.id, `inv_${run}`) }))!.status, "revoked");
  await eraseOverdueDeletions(db, new Date(Date.now() + 29 * 86400000));
  assert.ok(await db.query.organizations.findFirst({ where: eq(schema.organizations.id, o) }));
  await eraseOverdueDeletions(db, new Date(Date.now() + 31 * 86400000));
  assert.equal(await db.query.organizations.findFirst({ where: eq(schema.organizations.id, o) }), undefined);
  assert.equal((await db.query.users.findFirst({ where: eq(schema.users.id, me) }))!.name, "Deleted user");
  assert.ok(await db.query.organizations.findFirst({ where: eq(schema.organizations.id, `del_${run}`) })); // others untouched
});

test("the platform owner can't be deleted from the app", async () => {
  const me = u("plat");
  await addUser(me);
  const was = process.env.PLATFORM_ADMIN_EMAILS;
  process.env.PLATFORM_ADMIN_EMAILS = `${me}@t.test`;
  try {
    await assert.rejects(requestAccountDeletion(db, me), /platform owner/);
  } finally {
    if (was === undefined) delete process.env.PLATFORM_ADMIN_EMAILS;
    else process.env.PLATFORM_ADMIN_EMAILS = was;
  }
});

test("signed up but never joined a company: deleted straight away", async () => {
  const me = u("lone");
  await addUser(me);
  await requestAccountDeletion(db, me);
  assert.equal((await db.query.users.findFirst({ where: eq(schema.users.id, me) }))!.name, "Deleted user");
});
