/**
 * Tap to call (2026-12-29): the number is hidden until the tap, the timer asks and alerts once, answers do the right thing,
 * the reply limit waits for a call, and nothing changes while it is switched off.
 *   node --import tsx --test test/tap-to-call.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  answerCall, assignLead, CallError, closeCallAsAnswered, getLeadForUpdate, hideNumbersInTasks, hidePhones, leadScopeOf, maskLead, newEffects,
  processCallTimers, processDueLeads, startCall, syncFollowUpTask, type CallAnswer, type Lead,
} from "../src/leads/index";
import { searchEverything } from "../src/home/index";
import { viewerFor } from "../src/tasks/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `tc_${run}`, B = `tcb_${run}`, SRC = `tc_src_${run}`;
const [owner, admin, mgr, ravi, karan] = ["owner", "admin", "mgr", "ravi", "karan"].map((x) => `tc_${x}_${run}`) as [string, string, string, string, string];
const PHONE = "+16145550187";
const t0 = new Date("2026-12-28T21:00:00+05:30");
const at = (sec: number) => new Date(t0.getTime() + sec * 1000);
const act = (id: string) => ({ userId: id, label: id });
let n = 0;

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `tc-${run}` }, { id: B, name: "B", slug: `tcb-${run}` }]);
  await db.insert(schema.users).values([owner, admin, mgr, ravi, karan].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values(([[owner, "owner"], [admin, "admin"], [mgr, "manager"], [ravi, "member"], [karan, "member"]] as const).map(([userId, role]) => ({ id: `${userId}m`, organizationId: A, userId, role })));
  await db.insert(schema.leadSources).values({ id: SRC, organizationId: A, name: "Junkyard Gold", short: "JG", domain: `tc-${run}.test`, secret: "s" });
  await db.insert(schema.leadSettings).values({ organizationId: A, tapToCallSince: t0 });
});
after(() => closeDb());

async function newLead(over: Partial<typeof schema.leads.$inferInsert> = {}) {
  n++;
  const [l] = await db
    .insert(schema.leads)
    .values({ organizationId: A, sourceId: SRC, externalId: `x${n}`, number: n, name: "Sarah", phone: PHONE, email: "s@example.com", message: "call me at (614) 555-0187 after 5", assignedTo: ravi, assignedAt: t0, receivedAt: t0, timed: true, replyDueAt: at(900), nextMissCheckAt: at(900), ...over })
    .returning();
  return l as Lead;
}
const fresh = async (id: string) => (await db.query.leads.findFirst({ where: eq(schema.leads.id, id) }))!;
const start = (id: string, who: string, sec: number, incoming = false) => {
  const fx = newEffects();
  return withOrg(A, async (tx) => startCall(tx, fx, (await getLeadForUpdate(tx, id))!, act(who), { now: at(sec), incoming }));
};
const answer = (id: string, a: CallAnswer, sec: number, who = ravi) => {
  const fx = newEffects();
  return withOrg(A, async (tx) => answerCall(tx, fx, (await getLeadForUpdate(tx, id))!, a, act(who), at(sec)));
};
const calls = (id: string) => db.select().from(schema.leadCalls).where(eq(schema.leadCalls.leadId, id));
const sent = async (id: string, kind: string) => (await db.select().from(schema.notifications).where(and(eq(schema.notifications.url, `/leads?id=${id}`), eq(schema.notifications.kind, kind)))).map((x) => x.userId).sort();
const view = async (who: string, id: string) => maskLead(await leadScopeOf(db, A, who), await fresh(id));

test("phone numbers inside text", () => {
  for (const s of ["6145550187", "(614) 555-0187", "+1 614.555.0187", "1-614-555-0187", "614 - 555 - 0187"]) assert.equal(hidePhones(`a ${s} b`), "a [number hidden] b", s);
  for (const s of ["VIN 1HGCM82633A004352", "2014 Pilot 3.5L 79909 miles", "$1,450", "zip 60629", "LD-2041"]) assert.equal(hidePhones(s), s);
});

test("the number is hidden until the tap: only owners, admins and the person who tapped see it", async () => {
  const l = await newLead();
  for (const who of [ravi, mgr]) {
    const v = await view(who, l.id);
    assert.equal(v.phone, null);
    assert.equal(v.tapHidden, true);
    assert.equal(v.message, "call me at [number hidden] after 5");
  }
  for (const who of [owner, admin]) assert.equal((await view(who, l.id)).phone, PHONE);
  await start(l.id, ravi, 20);
  assert.equal((await view(ravi, l.id)).phone, PHONE);
  assert.equal((await view(mgr, l.id)).phone, null);
  const [c] = await calls(l.id);
  assert.equal(c!.waitedSeconds, 20);
  assert.equal((await fresh(l.id)).callDueAt!.getTime(), at(320).getTime());
});

test("moving the lead hides the number again and ends the call", async () => {
  const l = await newLead();
  const taken = await start(l.id, ravi, 5);
  await withOrg(A, (tx) => assignLead(tx, newEffects(), taken, karan, { userId: owner, label: "o", reason: "manual" }));
  assert.equal((await view(karan, l.id)).phone, null);
  assert.equal((await calls(l.id))[0]!.outcome, "moved");
  await start(l.id, karan, 60);
  assert.equal((await view(karan, l.id)).phone, PHONE);
});

test("two people can't call at once; tapping twice is one call", async () => {
  const l = await newLead();
  await start(l.id, ravi, 5);
  await start(l.id, ravi, 6);
  await assert.rejects(start(l.id, owner, 10), CallError);
  assert.equal((await calls(l.id)).length, 1);
});

test("spoke = first reply by phone; status moves to contacted; number stays visible", async () => {
  const l = await newLead();
  await start(l.id, ravi, 5);
  await answer(l.id, "spoke", 100);
  const f = await fresh(l.id);
  assert.equal(f.firstReplyChannel, "call");
  assert.equal(f.status, "contacted");
  assert.equal(f.callDueAt, null);
  assert.equal((await view(ravi, l.id)).phone, PHONE);
  await assert.rejects(answer(l.id, "no_answer", 110), CallError);
});

test("no answer is not a reply: the reply limit still runs; wrong number stops it and tells the owner", async () => {
  const a = await newLead();
  await start(a.id, ravi, 5);
  await answer(a.id, "no_answer", 60);
  let f = await fresh(a.id);
  assert.equal(f.firstReplyAt, null);
  assert.ok(f.nextMissCheckAt);
  const b = await newLead();
  await start(b.id, ravi, 5);
  await answer(b.id, "wrong_number", 60);
  f = await fresh(b.id);
  assert.equal(f.nextMissCheckAt, null);
  assert.deepEqual(await sent(b.id, "lead.wrong_number"), [owner]);
});

test("timer: one warning, one alert when it runs out; still talking extends; late answer works", async () => {
  const l = await newLead();
  await start(l.id, ravi, 0);
  await processCallTimers(db, at(200));
  assert.deepEqual(await sent(l.id, "lead.call_check"), []);
  await processCallTimers(db, at(245));
  await processCallTimers(db, at(255));
  assert.deepEqual(await sent(l.id, "lead.call_check"), [ravi]);
  await answer(l.id, "still_talking", 260); // due 300 → 900
  assert.equal((await fresh(l.id)).callDueAt!.getTime(), at(900).getTime());
  await processCallTimers(db, at(400));
  assert.deepEqual(await sent(l.id, "lead.call_expired"), []);
  await processCallTimers(db, at(905));
  await processCallTimers(db, at(915));
  assert.deepEqual(await sent(l.id, "lead.call_expired"), [owner, ravi].sort());
  assert.equal((await calls(l.id))[0]!.ranOut, 1);
  await answer(l.id, "spoke", 1000);
  assert.ok((await fresh(l.id)).firstReplyAt);
});

test("tapping still talking many times doesn't stack up", async () => {
  const l = await newLead();
  await start(l.id, ravi, 0);
  for (let i = 0; i < 5; i++) await answer(l.id, "still_talking", 10);
  assert.ok((await fresh(l.id)).callDueAt!.getTime() <= at(10 + 15 * 60).getTime());
});

test("managers hear once about a call past 30 minutes", async () => {
  const l = await newLead({ nextMissCheckAt: null });
  await start(l.id, ravi, 0);
  for (const s of [290, 880, 1480]) await answer(l.id, "still_talking", s);
  await processCallTimers(db, at(1790));
  assert.deepEqual(await sent(l.id, "lead.call_long"), []);
  await processCallTimers(db, at(1801));
  await processCallTimers(db, at(1811));
  assert.deepEqual(await sent(l.id, "lead.call_long"), [owner]);
});

test("the reply limit waits while someone is on the call, then runs", async () => {
  const l = await newLead();
  await start(l.id, ravi, 800); // timer to 1100, reply limit 900
  await processDueLeads(db, at(950));
  assert.equal((await fresh(l.id)).missCount, 0);
  await processDueLeads(db, at(1101));
  assert.equal((await fresh(l.id)).missCount, 1);
});

test("calling again after the timer ran out closes the first call as no update", async () => {
  const l = await newLead();
  await start(l.id, ravi, 0);
  await start(l.id, ravi, 400);
  const c = (await calls(l.id)).sort((a, b) => +a.startedAt - +b.startedAt);
  assert.deepEqual(c.map((x) => [x.outcome, x.waitedSeconds]), [["no_update", 0], [null, null]]);
});

test("an unassigned lead becomes the caller's; an incoming call has no waiting time", async () => {
  const l = await newLead({ assignedTo: null, assignedAt: null });
  await start(l.id, mgr, 30, true);
  const f = await fresh(l.id);
  assert.equal(f.assignedTo, mgr);
  assert.equal(f.callBy, mgr);
  assert.equal((await calls(l.id))[0]!.waitedSeconds, null);
});

test("a saved status answers the open call", async () => {
  const l = await newLead();
  const taken = await start(l.id, ravi, 0);
  await withOrg(A, (tx) => closeCallAsAnswered(tx, newEffects(), taken, at(50)));
  assert.equal((await calls(l.id))[0]!.outcome, "spoke");
  assert.equal((await fresh(l.id)).callDueAt, null);
});

test("text leads named after their number: hidden in alerts, search and the follow-up task", async () => {
  const l = await newLead({ name: "(614) 555-0199", phone: "+16145550199", assignedTo: null, assignedAt: null, followUpAt: at(86400) });
  await withOrg(A, (tx) => assignLead(tx, newEffects(), l, karan, { label: "x", reason: "round_robin" }));
  const [note] = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, karan), eq(schema.notifications.url, `/leads?id=${l.id}`)));
  assert.doesNotMatch(`${note!.title} ${note!.body}`, /0199/);
  const task = (await db.query.tasks.findFirst({ where: eq(schema.tasks.leadId, l.id) }))!;
  assert.doesNotMatch(`${task.title} ${task.description}`, /0199/);
  assert.equal((await view(karan, l.id)).name, null);
  const found = await withOrg(A, async (tx) => searchEverything(tx, A, await viewerFor(tx, A, karan, "member"), { q: "0199" }, { leadsOn: true, tasksOn: true }));
  assert.equal(found.leads.length, 1); // the agent can find who is ringing, but the result shows no number
  assert.equal(found.leads[0]!.name, null);
});

test("switched off: the number shows as before and calls can't start; switching on cleans open tasks", async () => {
  await db.update(schema.leadSettings).set({ tapToCallSince: null }).where(eq(schema.leadSettings.organizationId, A));
  const l = await newLead({ followUpAt: at(86400) });
  assert.equal((await view(ravi, l.id)).phone, PHONE);
  await assert.rejects(start(l.id, ravi, 0), CallError);
  await withOrg(A, (tx) => syncFollowUpTask(tx, newEffects(), l.id, { id: ravi, label: "r" }));
  const task = async () => (await db.query.tasks.findFirst({ where: eq(schema.tasks.leadId, l.id) }))!;
  assert.match((await task()).description!, /0187/);
  await withOrg(A, (tx) => hideNumbersInTasks(tx, A));
  assert.doesNotMatch((await task()).description!, /0187/);
  assert.match((await task()).description!, /Lead: \/leads/);
});

test("another organisation can't see the calls", async () => {
  assert.equal((await withOrg(B, (tx) => tx.select().from(schema.leadCalls))).length, 0);
  assert.ok((await withOrg(A, (tx) => tx.select().from(schema.leadCalls))).length > 0);
});
