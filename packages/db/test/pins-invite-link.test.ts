/** Personal pins + organisation invite link — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { describeInviteLink, emailAllowed, getInviteLink, joinViaInviteLink, parseDomains, PeopleError, updateInviteLink, type Actor } from "../src/people/index";
import { importPins, listPins, PinError, setPin } from "../src/pins";

const db = getDb();
const run = Date.now().toString(36);
const A = `lorg_a_${run}`, B = `lorg_b_${run}`;
const owner = `lu_owner_${run}`, mem = `lu_mem_${run}`, other = `lu_other_${run}`, gone = `lu_gone_${run}`, outsider = `lu_out_${run}`;
const act = (userId: string, role: string): Actor => ({ userId, role, ip: "127.0.0.1" });
let conv = "", convB = "", project = "";

const rejects = async (p: Promise<unknown>, status: number, re?: RegExp) => {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof PeopleError || e instanceof PinError, String(e));
    assert.equal(e.status, status, e.message);
    if (re) assert.match(e.message, re);
    return true;
  });
};

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "Link A", slug: `la-${run}` }, { id: B, name: "Link B", slug: `lb-${run}` }]);
  await db.insert(schema.users).values([
    { id: owner, name: "Owner", email: `owner-${run}@acme.test` }, { id: mem, name: "Mem", email: `mem-${run}@acme.test` },
    { id: other, name: "Other", email: `other-${run}@elsewhere.test` }, { id: gone, name: "Gone", email: `gone-${run}@acme.test` },
    { id: outsider, name: "Out", email: `out-${run}@acme.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `lm1${run}`, organizationId: A, userId: owner, role: "owner" }, { id: `lm2${run}`, organizationId: A, userId: mem, role: "member" },
    { id: `lm3${run}`, organizationId: A, userId: gone, role: "member", deactivatedAt: new Date() }, { id: `lm4${run}`, organizationId: B, userId: outsider, role: "owner" },
  ]);
  await withOrg(A, async (tx) => {
    const [c] = await tx.insert(schema.conversations).values({ organizationId: A, kind: "channel", name: `pins-${run}`, createdBy: owner }).returning();
    conv = c!.id;
    await tx.insert(schema.conversationMembers).values({ organizationId: A, conversationId: conv, userId: mem });
    const [p] = await tx.insert(schema.projects).values({ organizationId: A, name: `Pins ${run}`, visibility: "org", createdBy: owner }).returning();
    project = p!.id;
  });
  await withOrg(B, async (tx) => {
    const [c] = await tx.insert(schema.conversations).values({ organizationId: B, kind: "channel", name: `pins-b-${run}`, createdBy: outsider }).returning();
    convB = c!.id;
  });
});
after(() => closeDb());

test("pins: pin/unpin conversations and projects, only things you can see, ordered, per person", async () => {
  await withOrg(A, async (tx) => {
    assert.deepEqual(await listPins(tx, A, mem, "conversation"), []);
    assert.deepEqual(await setPin(tx, A, mem, "conversation", conv, true), [conv]);
    assert.deepEqual(await setPin(tx, A, mem, "conversation", conv, true), [conv]); // idempotent
    await rejects(setPin(tx, A, owner, "conversation", conv, true), 404); // owner isn't in that channel
    await rejects(setPin(tx, A, mem, "conversation", convB, true), 404); // another organisation's conversation
    await rejects(setPin(tx, A, mem, "conversation", "not-a-uuid", true), 404);
    assert.deepEqual(await setPin(tx, A, mem, "project", project, true), [project]);
    assert.deepEqual(await listPins(tx, A, owner, "project"), []); // per person
    assert.deepEqual(await setPin(tx, A, mem, "conversation", conv, false), []);
  });
  // row-level security: org B can't see A's pins
  const rows = await withOrg(B, (tx) => tx.select().from(schema.userPins).where(eq(schema.userPins.userId, mem)));
  assert.equal(rows.length, 0);
});

test("pins: one-time import from the browser only when the account has none, skipping unknown ids", async () => {
  await withOrg(A, async (tx) => {
    assert.deepEqual(await importPins(tx, A, owner, "project", [project, crypto.randomUUID(), 42, project]), [project]);
    // already has pins → import is ignored
    assert.deepEqual(await importPins(tx, A, owner, "project", [crypto.randomUUID()]), [project]);
    assert.deepEqual(await importPins(tx, A, mem, "conversation", "junk"), []);
  });
});

test("invite link: domains parse; email check", () => {
  assert.deepEqual(parseDomains("@ACME.test, acme.test example.com"), ["acme.test", "example.com"]);
  assert.throws(() => parseDomains("not a domain!"), PeopleError);
  assert.equal(emailAllowed("x@acme.test", []), true);
  assert.equal(emailAllowed("x@acme.test", ["acme.test"]), true);
  assert.equal(emailAllowed("x@evil.test", ["acme.test"]), false);
  assert.equal(emailAllowed("x@sub.acme.test", ["acme.test"]), false);
});

test("invite link: off by default; only admins manage it; allowed domain joins, other domain refused; reset kills the old link", async () => {
  assert.deepEqual(await getInviteLink(db, A), { token: null, domains: [] });
  await rejects(updateInviteLink(db, A, act(mem, "member"), { kind: "enable" }), 403);
  await rejects(updateInviteLink(db, A, act(owner, "owner"), { kind: "reset" }), 400, /on first/);

  const on = await updateInviteLink(db, A, act(owner, "owner"), { kind: "enable" });
  assert.ok(on.token && on.token.length >= 20);
  assert.equal((await updateInviteLink(db, A, act(owner, "owner"), { kind: "enable" })).token, on.token); // enabling again keeps the link
  assert.equal((await describeInviteLink(db, on.token!))?.orgId, A);
  assert.equal(await describeInviteLink(db, "x".repeat(24)), null);

  await updateInviteLink(db, A, act(owner, "owner"), { kind: "domains", domains: "acme.test" });
  await rejects(joinViaInviteLink(db, on.token!, { id: other, email: `other-${run}@elsewhere.test` }), 403, /@acme\.test/);
  assert.equal(await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, A), eq(schema.members.userId, other)) }), undefined);

  assert.equal(await joinViaInviteLink(db, on.token!, { id: outsider, email: `out-${run}@acme.test` }, "127.0.0.1"), A);
  const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, A), eq(schema.members.userId, outsider)) });
  assert.equal(m?.role, "member");
  assert.equal(await joinViaInviteLink(db, on.token!, { id: outsider, email: `out-${run}@acme.test` }), A); // joining twice is fine
  const joined = await db.query.auditLog.findMany({ where: and(eq(schema.auditLog.organizationId, A), eq(schema.auditLog.action, "member.joined"), eq(schema.auditLog.actorUserId, outsider)) });
  assert.equal(joined.length, 1);
  assert.equal((joined[0]!.data as { via: string }).via, "invite_link");
  await rejects(joinViaInviteLink(db, on.token!, { id: gone, email: `gone-${run}@acme.test` }), 403, /switched off/); // deactivated stays out

  const reset = await updateInviteLink(db, A, act(owner, "owner"), { kind: "reset" });
  assert.notEqual(reset.token, on.token);
  await rejects(joinViaInviteLink(db, on.token!, { id: mem, email: `mem-${run}@acme.test` }), 404);
  assert.equal(await describeInviteLink(db, on.token!), null);
  assert.equal((await describeInviteLink(db, reset.token!))?.orgId, A);

  await updateInviteLink(db, A, act(owner, "owner"), { kind: "disable" });
  assert.equal(await describeInviteLink(db, reset.token!), null);
  const actions = (await db.query.auditLog.findMany({ where: eq(schema.auditLog.organizationId, A) })).map((a) => a.action);
  for (const a of ["invite_link.enabled", "invite_link.domains_changed", "invite_link.reset", "invite_link.disabled"]) assert.ok(actions.includes(a), a);
});
