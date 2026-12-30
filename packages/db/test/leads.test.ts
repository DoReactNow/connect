/** Integration tests — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { deleteLead, getLeadForUpdate, handleSiteEvent, syncFollowUpTask, processDueLeads, processReplyWarnings, setStatusFromConnect, newEffects, sign, verify } from "../src/leads/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `org_a_${run}`, B = `org_b_${run}`;
const SRC = `src_${run}`;
const owner = `u_owner_${run}`, ravi = `u_ravi_${run}`, karan = `u_karan_${run}`;
const ist = (iso: string) => new Date(iso + "+05:30");
const onShift = ist("2026-11-23T21:00:00"); // Monday 9 PM IST

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `a-${run}` }, { id: B, name: "B", slug: `b-${run}` }]);
  await db.insert(schema.users).values([
    { id: owner, name: "Owner", email: `owner-${run}@t.test` },
    { id: ravi, name: "Ravi Kumar", email: `ravi-${run}@t.test` },
    { id: karan, name: "Karan Mehta", email: `karan-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `m1${run}`, organizationId: A, userId: owner, role: "owner" },
    { id: `m2${run}`, organizationId: A, userId: ravi, role: "member" },
    { id: `m3${run}`, organizationId: A, userId: karan, role: "member" },
  ]);
  await db.insert(schema.leadSources).values({ id: SRC, organizationId: A, name: "Junkyard Gold", short: "JG", domain: "junkyardgold.com", secret: "s3cret" });
});

after(() => closeDb());

const src = async () => (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, SRC) }))!;
const ev = (event: string, lead: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ event, occurredAt: onShift.toISOString(), lead, ...extra });

test("signature verify", () => {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = sign("k", ts, "{}");
  assert.equal(verify("k", ts, sig, "{}"), true);
  assert.equal(verify("k", ts, sig, "{ }"), false);
  assert.equal(verify("other", ts, sig, "{}"), false);
  assert.equal(verify("k", String(Number(ts) - 1000), sign("k", String(Number(ts) - 1000), "{}"), "{}"), false);
});

test("lead.created → timed, unassigned, admin alerted; repeat is idempotent; card data stripped", async () => {
  const body = ev("lead.created", { id: "L1", kind: "quote", name: "Sarah", phone: "(614) 555-0123", zip: "43215", message: "hi\nCVV: 999", cardNumber: "4111111111111111", createdAt: onShift.toISOString() });
  const r = await handleSiteEvent(db, await src(), body, onShift);
  assert.equal(r.status, 200);
  const lead = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "L1")) }))!;
  assert.equal(lead.number, 2001);
  assert.equal(lead.timed, true);
  assert.equal(lead.assignedTo, null);
  assert.equal(lead.phone, "+16145550123");
  assert.equal(lead.state, "OH");
  assert.equal(lead.customerTimezone, "America/New_York");
  assert.equal(lead.message, "hi");
  assert.equal(lead.replyDueAt!.getTime() - onShift.getTime(), 15 * 60000);
  assert.equal(r.fx.notifications.length, 1); // the owner
  await handleSiteEvent(db, await src(), body, onShift);
  const count = await db.select().from(schema.leads).where(eq(schema.leads.sourceId, SRC));
  assert.equal(count.length, 1);
});

test("tenant guard hides other orgs' leads", async () => {
  const mine = await withOrg(A, (tx) => tx.select().from(schema.leads));
  const theirs = await withOrg(B, (tx) => tx.select().from(schema.leads));
  assert.ok(mine.length >= 1 && mine.every((l) => l.organizationId === A));
  assert.equal(theirs.filter((l) => l.organizationId === A).length, 0);
  await assert.rejects(withOrg(B, (tx) => tx.insert(schema.leadEvents).values({ organizationId: A, leadId: mine[0]!.id, type: "note" })));
});

test("missed limit alerts owner; reply stops the timer", async () => {
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "L2", kind: "quote", name: "Mike", phone: "+17135550111", createdAt: onShift.toISOString() }), onShift);
  const r = await processDueLeads(db, new Date(onShift.getTime() + 16 * 60000));
  assert.ok(r.processed >= 2);
  const l2 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "L2")) }))!;
  assert.equal(l2.missCount, 1);
  assert.equal(l2.nextMissCheckAt, null);
  await handleSiteEvent(db, await src(), ev("lead.replied", { id: "L2" }, { reply: { at: new Date(onShift.getTime() + 17 * 60000).toISOString(), by: "Ravi", channel: "sms" } }), onShift);
  const after = (await db.query.leads.findFirst({ where: eq(schema.leads.id, l2.id) }))!;
  assert.equal(after.firstReplyBy, "Ravi");
  assert.equal(after.firstReplyChannel, "sms");
  assert.equal(after.status, "contacted"); // a reply moves "New" on
});

test("5 min left warning: once, to the assignee only, never for unassigned or replied leads", async () => {
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "W1", kind: "quote", name: "Warn", phone: "+17135550199", createdAt: onShift.toISOString() }), onShift);
  const w1 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "W1")) }))!;
  // unassigned → no warning
  assert.equal((await processReplyWarnings(db, new Date(onShift.getTime() + 11 * 60000))).warned, 0);
  await db.update(schema.leads).set({ assignedTo: ravi, assignedAt: onShift, warnedForAt: null }).where(eq(schema.leads.id, w1.id));
  // 9 minutes in: too early (limit 15, warn at 10)
  let r = await processReplyWarnings(db, new Date(onShift.getTime() + 9 * 60000));
  assert.equal(r.warned, 0);
  // 11 minutes in: warns Ravi once
  r = await processReplyWarnings(db, new Date(onShift.getTime() + 11 * 60000));
  assert.equal(r.warned, 1);
  const n = (await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, ravi), eq(schema.notifications.kind, "lead.warning"))));
  assert.equal(n.length, 1);
  assert.match(n[0]!.title, /^4 min left to reply/);
  // again a minute later: no repeat
  r = await processReplyWarnings(db, new Date(onShift.getTime() + 12 * 60000));
  assert.equal(r.warned, 0);
  const after = (await db.query.leads.findFirst({ where: eq(schema.leads.id, w1.id) }))!;
  assert.equal(after.warnedForAt!.getTime(), after.nextMissCheckAt!.getTime());
  // a replied lead never warns
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "W2", kind: "quote", name: "Warn2", phone: "+17135550198", createdAt: onShift.toISOString() }), onShift);
  const w2 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "W2")) }))!;
  await db.update(schema.leads).set({ assignedTo: ravi, assignedAt: onShift, firstReplyAt: new Date(onShift.getTime() + 60000), nextMissCheckAt: null }).where(eq(schema.leads.id, w2.id));
  r = await processReplyWarnings(db, new Date(onShift.getTime() + 11 * 60000));
  assert.equal(r.warned, 0);
  // tidy: stop these two from affecting the reply-limit tests below
  await db.update(schema.leads).set({ deletedAt: new Date() }).where(inArray(schema.leads.id, [w1.id, w2.id]));
});

test("round-robin alternates among on-shift rotation members, skips Away", async () => {
  await db.update(schema.leadSources).set({ assignmentMode: "round_robin" }).where(eq(schema.leadSources.id, SRC));
  await db.insert(schema.leadSourceMembers).values([{ organizationId: A, sourceId: SRC, userId: ravi }, { organizationId: A, sourceId: SRC, userId: karan }]);
  const who: (string | null)[] = [];
  for (const id of ["R1", "R2", "R3"]) {
    await handleSiteEvent(db, await src(), ev("lead.created", { id, kind: "quote", name: id, phone: `+1312555${id === "R1" ? "0001" : id === "R2" ? "0002" : "0003"}` }), onShift);
    who.push((await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, id)) }))!.assignedTo);
  }
  assert.notEqual(who[0], who[1]);
  assert.equal(who[0], who[2]);
  await db.insert(schema.memberStatus).values({ organizationId: A, userId: karan, status: "away" });
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "R4", kind: "quote", name: "R4", phone: "+13125550004" }), onShift);
  assert.equal((await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "R4")) }))!.assignedTo, ravi);
  // off shift → nobody
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "R5", kind: "quote", name: "R5", phone: "+13125550005" }), ist("2026-11-24T12:00:00"));
  assert.equal((await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "R5")) }))!.assignedTo, null);
});

test("same customer or a site's assignee never auto-assigns (manual mode)", async () => {
  await db.update(schema.leadSources).set({ assignmentMode: "manual" }).where(eq(schema.leadSources.id, SRC));
  const r1 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "R1")) }))!;
  assert.ok(r1.assignedTo); // assigned earlier by round-robin
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "D1", kind: "quote", name: "Again", phone: "+13125550001", assignedTo: "Ravi Kumar" }), onShift);
  const d1 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "D1")) }))!;
  assert.equal(d1.duplicateOfId, r1.id); // linked as the same customer…
  assert.equal(d1.assignedTo, null); // …but stays Unassigned
  await handleSiteEvent(db, await src(), { event: "lead.updated", occurredAt: new Date().toISOString(), lead: { id: "D1", assignedTo: "Ravi Kumar" } }, onShift);
  assert.equal((await db.query.leads.findFirst({ where: eq(schema.leads.id, d1.id) }))!.assignedTo, null);
});

test("Connect wins on status conflict", async () => {
  const l1 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "L1")) }))!;
  await setStatusFromConnect(db, newEffects(), l1, "quoted", { userId: owner, label: "Owner" });
  const r = await handleSiteEvent(db, await src(), { event: "lead.updated", occurredAt: new Date(Date.now() - 60000).toISOString(), lead: { id: "L1", status: "contacted" } });
  assert.deepEqual(r.fx.sync.includes(l1.id), true);
  assert.equal((await db.query.leads.findFirst({ where: eq(schema.leads.id, l1.id) }))!.status, "quoted");
  await handleSiteEvent(db, await src(), { event: "lead.updated", occurredAt: new Date(Date.now() + 1000).toISOString(), lead: { id: "L1", status: "won" } });
  assert.equal((await db.query.leads.findFirst({ where: eq(schema.leads.id, l1.id) }))!.status, "won");
});

test("lead.deleted hides the lead and stops its timer", async () => {
  await handleSiteEvent(db, await src(), ev("lead.deleted", { id: "R5" }), onShift);
  const r5 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "R5")) }))!;
  assert.ok(r5.deletedAt);
  assert.equal(r5.nextMissCheckAt, null);
});

test("productUrl: stores valid https/relative URLs, rejects unsafe ones, updates via lead.updated, and allows null for general queries", async () => {
  // General query with no productUrl -> null
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "P1", kind: "quote", name: "Gen", phone: "+13125550011" }), onShift);
  const p1 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "P1")) }))!;
  assert.equal((p1 as { productUrl?: string | null }).productUrl, null);

  // Full https productUrl stored as-is
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "P2", kind: "quote", name: "Prod", phone: "+13125550012", productUrl: "https://junkyardgold.com/parts/2015-honda-accord-engine?ref=JG-1" }), onShift);
  const p2 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "P2")) }))!;
  assert.equal((p2 as { productUrl?: string | null }).productUrl, "https://junkyardgold.com/parts/2015-honda-accord-engine?ref=JG-1");

  // Site-relative path normalized using source.domain
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "P3", kind: "order_request", name: "Rel", phone: "+13125550013", productUrl: "/parts/2018-camry-trans" }), onShift);
  const p3 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "P3")) }))!;
  assert.equal((p3 as { productUrl?: string | null }).productUrl, "https://junkyardgold.com/parts/2018-camry-trans");

  // Unsafe URLs rejected
  for (const [idx, bad] of ["javascript:alert(1)", "data:text/html,hi", "//evil.com/steal", "https://user:pass@junkyardgold.com/parts/x", "   "].entries()) {
    const ext = `P_BAD_${idx}`;
    await handleSiteEvent(db, await src(), ev("lead.created", { id: ext, kind: "quote", name: "Bad", phone: `+1312555002${idx}`, productUrl: bad }), onShift);
    const row = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, ext)) }))!;
    assert.equal((row as { productUrl?: string | null }).productUrl, null, `rejected ${bad}`);
  }

  // lead.updated updates productUrl
  await handleSiteEvent(db, await src(), ev("lead.updated", { id: "P1", productUrl: "https://junkyardgold.com/parts/updated-slug" }), onShift);
  const p1After = (await db.query.leads.findFirst({ where: eq(schema.leads.id, p1.id) }))!;
  assert.equal((p1After as { productUrl?: string | null }).productUrl, "https://junkyardgold.com/parts/updated-slug");
});

test("missed limit: the next person gets a fresh reply limit; each person gets one turn, then it stays put", async () => {
  await db.update(schema.leadSources).set({ assignmentMode: "round_robin" }).where(eq(schema.leadSources.id, SRC));
  await db.delete(schema.memberStatus).where(and(eq(schema.memberStatus.organizationId, A), eq(schema.memberStatus.userId, karan)));
  await db.update(schema.leadSettings).set({ reassignOnMiss: true, replyLimitMinutes: 15, repeatEveryMinutes: null }).where(eq(schema.leadSettings.organizationId, A));
  // keep earlier leads out of this check
  await db.update(schema.leads).set({ nextMissCheckAt: null }).where(eq(schema.leads.sourceId, SRC));
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "M1", kind: "quote", name: "Miss", phone: "+13125550077" }), onShift);
  const m1 = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "M1")) }))!;
  const first = m1.assignedTo!;
  assert.ok(first);

  const t1 = new Date(onShift.getTime() + 16 * 60000);
  const r1 = await processDueLeads(db, t1);
  const moved = (await db.query.leads.findFirst({ where: eq(schema.leads.id, m1.id) }))!;
  assert.notEqual(moved.assignedTo, first);
  assert.equal(moved.replyDueAt!.getTime(), t1.getTime() + 15 * 60000); // a full 15 minutes for the new person
  assert.equal(moved.nextMissCheckAt!.getTime(), moved.replyDueAt!.getTime()); // and their limit is watched
  const notes1 = await db.select().from(schema.notifications).where(inArray(schema.notifications.id, r1.notifications));
  const assignedNote = notes1.find((n) => n.userId === moved.assignedTo && n.kind === "lead.assigned")!;
  assert.match(assignedNote.body ?? "", /reply by \d{1,2}:\d{2} (AM|PM) IST/);

  // the second person misses too: everyone in the rotation has had a turn → stays, admins alerted again
  const r2 = await processDueLeads(db, new Date(t1.getTime() + 16 * 60000));
  const stayed = (await db.query.leads.findFirst({ where: eq(schema.leads.id, m1.id) }))!;
  assert.equal(stayed.assignedTo, moved.assignedTo);
  assert.equal(stayed.missCount, 2);
  const notes2 = await db.select().from(schema.notifications).where(inArray(schema.notifications.id, r2.notifications));
  assert.ok(notes2.some((n) => n.kind === "lead.missed" && n.userId === owner));
  await db.update(schema.leads).set({ deletedAt: new Date() }).where(eq(schema.leads.id, m1.id));
});

test("round-robin: a repeat customer (same phone, same website) goes back to their agent — any age, even off shift", async () => {
  await db.update(schema.leadSources).set({ assignmentMode: "round_robin" }).where(eq(schema.leadSources.id, SRC));
  await db.delete(schema.memberStatus).where(and(eq(schema.memberStatus.organizationId, A), eq(schema.memberStatus.userId, karan))); // both on shift
  const get = async (id: string, source = SRC) => (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, source), eq(schema.leads.externalId, id)) }))!;
  const six = 42 * 864e5; // six weeks later: also a Monday, 9 PM IST (on shift)

  await handleSiteEvent(db, await src(), ev("lead.created", { id: "C1", kind: "quote", name: "Cust", phone: "(312) 555-7001" }), onShift);
  const agent = (await get("C1")).assignedTo!;
  assert.ok(agent);
  const other = agent === ravi ? karan : ravi;
  // a different customer: the rotation moves on
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "N1", kind: "quote", name: "New", phone: "+13125557002" }), onShift);
  assert.equal((await get("N1")).assignedTo, other);

  // same customer six weeks later, number typed differently → back to their agent, labelled, rotation untouched
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "C2", kind: "quote", name: "Cust", phone: "+1 312-555-7001" }), new Date(onShift.getTime() + six));
  const c2 = await get("C2");
  assert.equal(c2.assignedTo, agent);
  const assignedEv = await db.query.leadEvents.findFirst({ where: and(eq(schema.leadEvents.leadId, c2.id), eq(schema.leadEvents.type, "assigned")) });
  assert.equal((assignedEv!.data as { reason?: string }).reason, "repeat_customer");
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "N2", kind: "quote", name: "New 2", phone: "+13125557003" }), new Date(onShift.getTime() + six));
  assert.equal((await get("N2")).assignedTo, agent); // the rotation continued after `other`, as if C2 never happened

  // off shift: still their agent (a brand-new customer would get nobody)
  const offShift = ist("2026-11-24T12:00:00");
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "C3", kind: "quote", name: "Cust", phone: "+13125557001" }), offShift);
  assert.equal((await get("C3")).assignedTo, agent);

  // another website: not matched — its own rotation decides
  const SRC2 = `src2_${run}`;
  await db.insert(schema.leadSources).values({ id: SRC2, organizationId: A, name: "Tagore Fusion", short: "TF", domain: "tagorefusion.com", secret: "s3cret2", assignmentMode: "round_robin" });
  await db.insert(schema.leadSourceMembers).values({ organizationId: A, sourceId: SRC2, userId: other });
  const src2 = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, SRC2) }))!;
  await handleSiteEvent(db, src2, ev("lead.created", { id: "T1", kind: "quote", name: "Cust", phone: "+13125557001" }), onShift);
  assert.equal((await get("T1", SRC2)).assignedTo, other);

  // the agent was deactivated: the next lead from this customer goes to the rotation instead
  await db.update(schema.members).set({ deactivatedAt: new Date() }).where(and(eq(schema.members.organizationId, A), eq(schema.members.userId, agent)));
  await handleSiteEvent(db, await src(), ev("lead.created", { id: "C4", kind: "quote", name: "Cust", phone: "+13125557001" }), new Date(onShift.getTime() + 2 * six));
  assert.equal((await get("C4")).assignedTo, other);
  await db.update(schema.members).set({ deactivatedAt: null }).where(and(eq(schema.members.organizationId, A), eq(schema.members.userId, agent)));
});

test("an admin deletes a lead: it stays gone on retries and later updates, until the customer texts again", async () => {
  const get = async () => (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, SRC), eq(schema.leads.externalId, "DEL1")) }))!;
  const created = ev("lead.created", { id: "DEL1", kind: "quote", name: "TEST Please Ignore", phone: "+13125557099" });
  await handleSiteEvent(db, await src(), created, onShift);
  const follow = new Date(onShift.getTime() + 864e5);
  await db.update(schema.leads).set({ followUpAt: follow }).where(eq(schema.leads.id, (await get()).id));
  await syncFollowUpTask(db, newEffects(), (await get()).id, { id: owner, label: "Owner" });
  const lead = await get();
  await db.insert(schema.leadAiTexts).values({ organizationId: A, leadId: lead.id, reason: "no_tap" });
  const mine = and(eq(schema.notifications.organizationId, A), eq(schema.notifications.url, `/leads?id=${lead.id}`), isNull(schema.notifications.readAt));
  assert.ok((await db.select().from(schema.notifications).where(mine)).length > 0);

  const goneAt = new Date(onShift.getTime() + 60_000);
  const fx = newEffects();
  await withOrg(A, async (tx) => deleteLead(tx, fx, (await getLeadForUpdate(tx, lead.id))!, { userId: owner, label: "Owner" }, goneAt));
  assert.deepEqual(fx.sync, []); // the website is not told
  assert.equal((await db.select().from(schema.notifications).where(mine)).length, 0);
  assert.equal((await db.query.leadAiTexts.findFirst({ where: eq(schema.leadAiTexts.leadId, lead.id) }))!.status, "dropped");
  assert.ok((await db.query.tasks.findFirst({ where: eq(schema.tasks.leadId, lead.id) }))!.deletedAt);

  // the website retries, updates, replies, and delivers an older text late
  const later = new Date(goneAt.getTime() + 60_000);
  for (const e of [
    created,
    ev("lead.updated", { id: "DEL1", kind: "quote", status: "contacted", name: "Changed", followUpAt: follow.toISOString() }),
    ev("lead.replied", { id: "DEL1" }, { reply: { at: later.toISOString(), by: "Ravi", channel: "sms" } }),
    ev("lead.message", { id: "DEL1" }, { message: { id: "1", at: new Date(goneAt.getTime() - 1000).toISOString() } }),
  ]) {
    const r = await handleSiteEvent(db, await src(), e, later);
    assert.equal(r.status, 200); // so the website stops retrying
    assert.equal(r.fx.notifications.length + r.fx.sync.length + r.fx.changed.length, 0);
  }
  assert.equal((await get()).deletedAt!.getTime(), goneAt.getTime());
  assert.equal((await get()).name, "TEST Please Ignore");

  await handleSiteEvent(db, await src(), ev("lead.message", { id: "DEL1" }, { message: { id: "2", at: later.toISOString() } }), later);
  assert.equal((await get()).deletedAt, null);
  assert.equal((await get()).lastCustomerTextAt!.getTime(), later.getTime());
});
