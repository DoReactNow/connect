/**
 * AI texts (2026-12-30): who gets a text and when, what stops one, hand-offs, and that the websites stay apart.
 *   node --import tsx --test test/ai-texts.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, desc, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  answerCall, checkOwnText, claimTextFiles, customerFileNames, dropUnsentTextFiles, markFilesSent, withTextFiles, readPictureId, sitePicture, withCustomerPictures, customerTexted, escalateHandOffs, getLeadForUpdate, handleSiteEvent, newEffects, otherSiteIn, ownTextSent, pauseAi, queueAiTexts, runAiTexts,
  canTextAt, customerPlace, mustSayAi, queueFollowUps, sendOwnText, customersToText, readBacklog, siteThread, startCall, textsInfo, textsUrl, verify, lastMessageAt, leadScopeOf, leadsNeedingYou, markLeadRead, unreadText, type Lead, type LeadSource, type SitePost,
} from "../src/leads/index";

const db = getDb();
const run = Date.now().toString(36);
const ORG = `ai_${run}`;
const [owner, ravi] = [`ai_owner_${run}`, `ai_ravi_${run}`];
const PHONE = "+16145550187";
const JG = `ai_jg_${run}`, UET = `ai_uet_${run}`;
const t0 = new Date("2026-12-29T18:00:00Z"); // 1 PM in Ohio
const at = (sec: number) => new Date(t0.getTime() + sec * 1000);
const act = { userId: ravi, label: "Ravi" };
let n = 0;

/** Two websites that answer like the real ones and remember everything they were told. */
type Hit = { site: string; event: string; body: Record<string, any>; secretOk: boolean };
const hits: Hit[] = [];
let reply: (h: Hit) => { status?: number; json: unknown } | Promise<{ status?: number; json: unknown }> = () => ({ json: { ok: true, text: "Is yours the 4-speed or the 6-speed?" } });
const site: SitePost = async (url, init) => {
  const which = url.includes("junkyardgold") ? "JG" : "UET";
  const ok = verify(which === "JG" ? "secret-jg" : "secret-uet", init.headers["x-connect-timestamp"]!, init.headers["x-connect-signature"]!, init.body);
  const body = JSON.parse(init.body);
  const h: Hit = { site: which, event: body.event, body, secretOk: ok };
  hits.push(h);
  const r = body.event === "text.send" && reply === normal ? { json: { ok: true } } : await reply(h);
  return { status: r.status ?? 200, text: JSON.stringify(r.json) };
};
const normal = reply;

before(async () => {
  await db.insert(schema.organizations).values({ id: ORG, name: "A", slug: `ai-${run}` });
  await db.insert(schema.users).values([owner, ravi].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([[owner, "owner"], [ravi, "member"]].map(([userId, role]) => ({ id: `${userId}m`, organizationId: ORG, userId: userId!, role: role! })));
  await db.insert(schema.leadSources).values([
    { id: JG, organizationId: ORG, name: "Junkyard Gold", short: "JG", domain: "junkyardgold.com", secret: "secret-jg", syncUrl: "https://junkyardgold.com/api/connect/sync", aiMode: "on", aiName: "Mia" },
    { id: UET, organizationId: ORG, name: "Used Engine Transmission", short: "UET", domain: "usedenginetransmission.com", secret: "secret-uet", syncUrl: "https://www.usedenginetransmission.com/api/connect/sync", aiMode: "on", aiName: "Nora" },
  ]);
  await db.insert(schema.leadSettings).values({ organizationId: ORG, aiTextsSince: at(-3600), tapToCallSince: at(-3600) });
});
after(async () => {
  await db.update(schema.leads).set({ aiPaused: true }).where(eq(schema.leads.organizationId, ORG)); // the next run uses the same clock
  await closeDb();
});

async function newLead(over: Partial<typeof schema.leads.$inferInsert> = {}) {
  await db.update(schema.leads).set({ aiPaused: true }).where(eq(schema.leads.organizationId, ORG)); // earlier tests' leads stay quiet
  hits.length = 0;
  reply = normal;
  return addLead(over);
}
async function addLead(over: Partial<typeof schema.leads.$inferInsert> = {}) {
  n++;
  const [l] = await db.insert(schema.leads).values({ organizationId: ORG, sourceId: JG, externalId: `x${n}`, number: n, name: "Sarah", phone: PHONE, assignedTo: ravi, assignedAt: t0, receivedAt: t0, state: "OH", customerTimezone: "America/New_York", ...over }).returning();
  return l as Lead;
}
const fresh = async (id: string) => (await db.query.leads.findFirst({ where: eq(schema.leads.id, id) })) as Lead;
const texts = (id: string) => db.select().from(schema.leadAiTexts).where(eq(schema.leadAiTexts.leadId, id)).orderBy(schema.leadAiTexts.createdAt);
const tick = async (sec: number) => { await queueAiTexts(db, at(sec)); return runAiTexts(db, { now: () => at(sec), send: site }); };
const lock = <T>(id: string, fn: (tx: any, l: Lead) => Promise<T>) => withOrg(ORG, async (tx) => fn(tx, (await getLeadForUpdate(tx, id)) as Lead));
const alerts = async (id: string) => (await db.select().from(schema.notifications).where(and(eq(schema.notifications.url, `/leads?id=${id}`), eq(schema.notifications.kind, "lead.text")))).map((x) => [x.userId, x.title] as const);
const sends = () => hits.filter((h) => h.event === "text.send");

test("nobody taps Call within 30 seconds: she texts once, and it isn't a reply", async () => {
  const l = await newLead();
  await tick(29);
  assert.equal(hits.length, 0);
  assert.equal((await tick(31)).sent, 1);
  await tick(40);
  assert.deepEqual(hits.map((h) => h.event), ["text.write", "text.send"]);
  assert.deepEqual({ ...hits[0]!.body, occurredAt: 0 }, { event: "text.write", occurredAt: 0, lead: { id: l.externalId }, reason: "no_tap", name: "Mia", intro: "Mia" });
  const now = await fresh(l.id);
  assert.equal(now.firstReplyAt, null);
  assert.equal(now.status, "new");
});

test("tapping Call holds her; no answer lets her text; spoke keeps her quiet", async () => {
  const l = await newLead();
  await lock(l.id, (tx, x) => startCall(tx, newEffects(), x, act, { now: at(10) }));
  await tick(60);
  assert.equal(hits.length, 0);
  await lock(l.id, (tx, x) => answerCall(tx, newEffects(), x, "no_answer", act, at(70)));
  await tick(75);
  assert.equal(hits[0]!.body.reason, "no_answer");
  assert.equal(sends().length, 1);

  const s = await newLead();
  await lock(s.id, (tx, x) => startCall(tx, newEffects(), x, act, { now: at(10) }));
  await lock(s.id, (tx, x) => answerCall(tx, newEffects(), x, "spoke", act, at(70)));
  await tick(900);
  assert.equal(hits.length, 0);

  const w = await newLead();
  await lock(w.id, (tx, x) => startCall(tx, newEffects(), x, act, { now: at(10) }));
  await lock(w.id, (tx, x) => answerCall(tx, newEffects(), x, "wrong_number", act, at(70)));
  await tick(900);
  assert.equal(hits.length, 0, "never texts a wrong number");
});

test("call timer runs out with no answer: she texts once", async () => {
  const l = await newLead();
  await lock(l.id, (tx, x) => startCall(tx, newEffects(), x, act, { now: at(10) }));
  await tick(311);
  await tick(330);
  assert.equal(hits[0]!.body.reason, "ran_out");
  assert.equal(sends().length, 1);
});

test("an agent taps Call while she is writing: nothing is sent", async () => {
  const l = await newLead();
  reply = async (h) => {
    if (h.event === "text.write") await lock(l.id, (tx, x) => startCall(tx, newEffects(), x, act, { now: at(35) }));
    return { json: { ok: true, text: "Hello" } };
  };
  await tick(33);
  assert.equal(sends().length, 0);
  assert.equal((await texts(l.id))[0]!.status, "dropped");
});

test("switched to paused while she is writing: nothing is sent", async () => {
  const l = await newLead();
  reply = async (h) => {
    if (h.event === "text.write") await db.update(schema.leads).set({ aiPaused: true }).where(eq(schema.leads.id, l.id));
    return { json: { ok: true, text: "Hello" } };
  };
  await tick(33);
  assert.equal(sends().length, 0);
});

test("customer texts: answered at once; after a person has replied, only when that person hasn't answered in 2 minutes", async () => {
  const l = await newLead();
  await tick(31);
  await lock(l.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(100) }));
  await tick(102);
  assert.equal(sends().length, 2);
  assert.equal(hits.at(-2)!.body.reason, "customer_text");
  await lock(l.id, (tx, x) => ownTextSent(tx, newEffects(), x, act, at(200)));
  assert.equal((await fresh(l.id)).status, "contacted");
  await lock(l.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(300) }));
  await tick(400);
  assert.equal(sends().length, 2);
  await tick(421);
  assert.equal(sends().length, 3);
  await lock(l.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(500) }));
  await lock(l.id, (tx, x) => ownTextSent(tx, newEffects(), x, act, at(520)));
  await tick(800);
  assert.equal(sends().length, 3, "the person answered");
  assert.ok((await alerts(l.id)).some(([u, t]) => u === ravi && t.startsWith("Customer texted")));
});

test("a discount goes to the agent, then to the owner when nobody takes it", async () => {
  const l = await newLead();
  reply = (h) => ({ json: h.event === "text.write" ? { ok: true, text: "Let me get a specialist to look at that price.", handOff: "Asks for a discount: $850 for the 2.4L" } : { ok: true } });
  await tick(31);
  assert.deepEqual(await alerts(l.id), [[ravi, `Needs your answer · LD-${l.number}`]]);
  await escalateHandOffs(db, at(200));
  assert.equal((await alerts(l.id)).length, 1);
  await escalateHandOffs(db, at(400));
  await escalateHandOffs(db, at(700));
  assert.deepEqual((await alerts(l.id)).slice(1), [[owner, `Needs a person · LD-${l.number}`]]);
});

test("the website is down: tried again, never sent twice under a new id, and the agent is told in the end", async () => {
  const l = await newLead();
  reply = (h) => (h.event === "text.write" ? { json: { ok: true, text: "Hi" } } : { status: 502, json: {} });
  await tick(31);
  await tick(300);
  await tick(600);
  await tick(900);
  assert.equal(new Set(sends().map((h) => h.body.sendId)).size, 1);
  assert.equal(sends().length, 3);
  assert.equal((await texts(l.id)).length, 1);
  assert.equal((await alerts(l.id))[0]![1], `Customer waiting · LD-${l.number}`);
});

test("test mode texts only the listed numbers; off, orders, won and old leads get nothing", async () => {
  const set = (v: Partial<LeadSource>) => db.update(schema.leadSources).set(v).where(eq(schema.leadSources.id, JG));
  await set({ aiMode: "test" });
  await db.update(schema.leadSettings).set({ aiTestPhones: ["+16145550999"] }).where(eq(schema.leadSettings.organizationId, ORG));
  await newLead();
  await addLead({ phone: "+16145550999" });
  await tick(31);
  assert.equal(sends().length, 1);
  assert.equal(sends()[0]!.body.lead.id, `x${n}`);
  await set({ aiMode: "off" });
  await newLead();
  await tick(31);
  await set({ aiMode: "on" });
  await newLead({ kind: "checkout" });
  await addLead({ status: "won" });
  await addLead({ receivedAt: at(-90_000) });
  await addLead({ phone: null });
  await tick(31);
  await set({ aiSince: at(10) }); // switched to Everyone after this customer came: not texted
  await addLead();
  await tick(41);
  await set({ aiSince: null });
  assert.equal(hits.length, 0);
});

test("one customer, two websites: each AI hears only about her own lead, with her own name, number and secret", async () => {
  const jg = await newLead({ externalId: "jg-lead-1" });
  const uet = await addLead({ sourceId: UET, externalId: "uet-lead-1", duplicateOfId: jg.id });
  await tick(31);
  await lock(uet.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(60) }));
  await tick(62);
  assert.ok(hits.every((h) => h.secretOk), "each request is signed with that website's own secret");
  const JGH = hits.filter((h) => h.site === "JG"), UH = hits.filter((h) => h.site === "UET");
  assert.equal(JGH.length, 2);
  assert.equal(UH.length, 4);
  assert.ok(JGH.every((h) => h.body.lead.id === "jg-lead-1") && UH.every((h) => h.body.lead.id === "uet-lead-1"));
  assert.ok(!/nora|used\s*engine|uet|UET/.test(JSON.stringify(JGH.map((h) => h.body))));
  assert.ok(!/mia|junkyard|jg-/i.test(JSON.stringify(UH.map((h) => h.body))));
});

test("a text that names another website is never sent, by her or by an agent", async () => {
  const l = await newLead();
  for (const text of ["See www.UsedEngineTransmission.com/parts/1", "We are also Used Engine Transmission", "ask UsedEngineTransmission"]) {
    reply = () => ({ json: { ok: true, text } });
    await db.delete(schema.leadAiTexts).where(eq(schema.leadAiTexts.leadId, l.id));
    await tick(31);
    assert.equal(sends().length, 0, text);
    await assert.rejects(lock(l.id, (tx, x) => checkOwnText(tx, x, text, at(60))), /Take "Used Engine Transmission" out/);
  }
  const all = await db.select().from(schema.leadSources).where(eq(schema.leadSources.organizationId, ORG));
  const own = all.find((s) => s.id === JG)!;
  for (const ok of ["This is Mia, the AI assistant at Junkyard Gold.", "a used engine, transmission or both", "https://junkyardgold.com/parts/x"]) assert.equal(otherSiteIn(ok, own, all), null, ok);
});

test("an agent's own text goes to that website and an id is reused on a second try", async () => {
  const l = await newLead();
  const { text, source } = await lock(l.id, (tx, x) => checkOwnText(tx, x, " On my way to call you ", at(60)));
  assert.deepEqual(await sendOwnText(source, l, { text, sendId: "abc" }, act, site), { ok: true });
  assert.deepEqual({ ...hits[0]!.body, occurredAt: 0 }, { event: "text.send", occurredAt: 0, lead: { id: l.externalId }, sendId: "abc", text: "On my way to call you", as: "staff", by: "Ravi" });
});

test("pause and the website's own message event", async () => {
  const l = await newLead();
  await lock(l.id, (tx, x) => pauseAi(tx, newEffects(), x, true));
  await tick(31);
  assert.equal(hits.length, 0);
  const src = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, JG) }))!;
  const r = await handleSiteEvent(db, src, { event: "lead.message", occurredAt: at(90).toISOString(), lead: { id: l.externalId }, message: { at: at(90).toISOString() } }, at(91));
  assert.equal(r.status, 200);
  assert.equal((await fresh(l.id)).lastCustomerTextAt?.getTime(), at(90).getTime());
  assert.equal(textsUrl(src), "https://junkyardgold.com/api/connect/texts");
});

test("tap to call off: an agent may be on the phone, so their lead is theirs for the reply limit; a lead with nobody gets a text at once", async () => {
  await db.update(schema.leadSettings).set({ tapToCallSince: null }).where(eq(schema.leadSettings.organizationId, ORG));
  try {
    const l = await newLead();
    await tick(60);
    await tick(14 * 60);
    assert.equal(hits.length, 0, "Ravi may be talking to them");
    await tick(15 * 60 + 1);
    await tick(16 * 60);
    assert.deepEqual(hits.filter((h) => h.event === "text.write").map((h) => h.body.reason), ["ran_out"]);
    assert.equal(sends().length, 1);

    // The customer writes back: the agent is told at once, and she answers only if nobody has by the limit
    await lock(l.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(17 * 60) }));
    assert.ok((await alerts(l.id)).some(([who, title]) => who === ravi && title.startsWith("Customer texted")));
    await tick(31 * 60);
    assert.equal(sends().length, 1);
    await tick(32 * 60 + 1);
    assert.equal(sends().length, 2);
    assert.equal(hits.filter((h) => h.event === "text.write").at(-1)!.body.reason, "customer_text");

    const answered = await newLead();
    await db.update(schema.leads).set({ firstReplyAt: at(300), status: "contacted" }).where(eq(schema.leads.id, answered.id));
    await tick(20 * 60);
    assert.equal(hits.length, 0);

    const nobodys = await newLead({ assignedTo: null, assignedAt: null });
    await tick(31);
    assert.equal(hits[0]!.body.reason, "no_tap");
    assert.equal(sends().length, 1);
    await lock(nobodys.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(60) }));
    await tick(62);
    assert.equal(sends().length, 2);

    // Given to an agent while she was writing: dropped, and the agent still has the limit
    const taken = await newLead({ assignedTo: null, assignedAt: null });
    reply = async (h) => {
      if (h.event === "text.write" && !(await fresh(taken.id)).assignedTo) await db.update(schema.leads).set({ assignedTo: ravi }).where(eq(schema.leads.id, taken.id));
      return { json: { ok: true, text: "Hello" } };
    };
    await tick(31);
    assert.equal(sends().length, 0);
    await tick(15 * 60 + 1);
    assert.equal(sends().length, 1);

    // Day or night for the customer (Amit, 2026-12-30: no time window), also when they asked a while ago; one text, not more
    for (const assignedTo of [null, ravi]) for (const customerTimezone of ["Asia/Tokyo", "America/New_York", null]) {
      hits.length = 0;
      const night = await newLead({ assignedTo, receivedAt: at(-2400), customerTimezone });
      for (const s of [0, 5, 10, 15]) await tick(s);
      assert.equal(sends().length, 1, `${assignedTo} ${customerTimezone}`);
      assert.equal((await texts(night.id)).length, 1);
    }
  } finally {
    await db.update(schema.leadSettings).set({ tapToCallSince: at(-3600) }).where(eq(schema.leadSettings.organizationId, ORG));
  }
});

test("one answer to everything a customer asks, however long it waited for the agent, and then quiet", async () => {
  const set = (v: Partial<typeof schema.leadSettings.$inferInsert>) => db.update(schema.leadSettings).set(v).where(eq(schema.leadSettings.organizationId, ORG));
  const { replyLimitMinutes } = (await db.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, ORG) }))!;
  const run = async (...secs: number[]) => { for (const s of secs) await tick(s); };
  const H = 3600;
  try {
    // Answered in the morning; the agent's call in the evening isn't answered: no text out of the blue
    let l = await newLead();
    await run(31);
    assert.equal(sends().length, 1);
    await db.update(schema.leads).set({ callStartedAt: at(11 * H), callOutcome: "no_answer" }).where(eq(schema.leads.id, l.id));
    await run(11 * H + 60, 11 * H + 65);
    assert.equal(sends().length, 1);
    // Tapping Call while she writes drops her text, and the call isn't answered: their text still gets its answer
    await newLead({ lastCustomerTextAt: at(100), firstReplyAt: at(50), firstReplyChannel: "call", status: "contacted" });
    reply = async (h) => { if (h.event === "text.write") await db.update(schema.leads).set({ callStartedAt: at(221), callDueAt: at(400) }).where(eq(schema.leads.externalId, h.body.lead.id)); return { json: { ok: true, text: "Hi" } }; };
    await run(221);
    assert.equal(sends().length, 0);
    reply = normal;
    await run(300);
    assert.equal(sends().length, 0);
    await run(401, 410);
    assert.equal(sends().length, 1);
    l = await newLead();
    await run(31);
    // They write again at night: answered
    await db.update(schema.leads).set({ lastCustomerTextAt: at(12 * H) }).where(eq(schema.leads.id, l.id));
    await run(12 * H + 5, 12 * H + 10, 20 * H);
    assert.equal(sends().length, 2);

    // Tap to call off, 4 hour reply limit, the agent does nothing: she answers after 30 minutes, once
    await set({ tapToCallSince: null, replyLimitMinutes: 240 });
    await newLead();
    await run(29 * 60);
    assert.equal(sends().length, 0);
    await run(30 * 60 + 1, 31 * 60, 5 * H);
    assert.equal(sends().length, 1);

    // The agent only called: the text they sent is still answered. The same when a later text was missed.
    const called = { firstReplyAt: at(300), firstReplyChannel: "call", status: "contacted" } as const;
    for (const over of [{ kind: "inbound_text", ...called }, { kind: "quote", ...called, lastCustomerTextAt: at(200) }] as const) {
      await newLead(over);
      await run(29 * 60);
      assert.equal(sends().length, 0);
      await run(34 * 60, 35 * 60, 5 * H);
      assert.equal(sends().length, 1, over.kind);
      assert.equal(hits.find((h) => h.event === "text.write")!.body.reason, "customer_text");
    }
    // Not when the agent texted them, or spoke with someone who filled in a form
    await newLead({ kind: "inbound_text", ...called, firstReplyChannel: "sms", lastStaffTextAt: at(300) });
    await run(34 * 60, 5 * H);
    await addLead({ kind: "quote", ...called });
    await run(34 * 60, 5 * H);
    assert.equal(sends().length, 0);

    // We were down for hours: still answered. Three days: a person is told instead.
    for (const status of ["requested", "sending"] as const) for (const hours of [11, 73]) {
      const x = await newLead();
      await db.insert(schema.leadAiTexts).values({ organizationId: ORG, leadId: x.id, reason: "ran_out", status, text: "Hi", startedAt: at(0), createdAt: at(0) });
      await run(hours * H, hours * H + 5);
      assert.equal(sends().length, hours === 11 ? 1 : 0, `${status} ${hours}`);
      assert.equal((await texts(x.id))[0]!.status, hours === 11 ? "sent" : "failed");
    }
  } finally {
    await set({ tapToCallSince: at(-3600), replyLimitMinutes });
  }
});

test("a dead AI key: the owners hear it once per website, and each waiting customer still goes to a person", async () => {
  const told = async () => (await db.select().from(schema.notifications).where(eq(schema.notifications.title, "Mia has stopped · " + (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, JG) }))!.name)));
  try {
    for (const nth of [1, 2]) {
      const l = await newLead();
      reply = async () => ({ status: 503, json: { ok: false, error: "AI key out of credit" } });
      for (const s of [31, 36, 41, 46]) await tick(s);
      assert.equal((await texts(l.id))[0]!.status, "failed");
      assert.equal((await alerts(l.id)).length, 1, `customer ${nth}`);
      const all = await told();
      assert.equal(all.length, new Set(all.map((x) => x.userId)).size, "once each");
      assert.ok(all.length && all[0]!.body!.includes("out of credit"));
    }
  } finally { reply = normal; }
});

test("a customer keeps the AI's name when it changes for the website; new customers get the new one", async () => {
  const set = (aiName: string) => db.update(schema.leadSources).set({ aiName }).where(eq(schema.leadSources.id, JG));
  hits.length = 0;
  reply = normal;
  try {
    await set("Ava");
    const old = await newLead({ assignedTo: null, phone: "+16145550771", number: 9201, receivedAt: at(0) });
    await tick(31);
    await set("Mia");
    await addLead({ assignedTo: null, phone: "+16145550772", number: 9202, receivedAt: at(60) });
    await addLead({ assignedTo: null, phone: "+16145550771", number: 9203, receivedAt: at(60) });
    await tick(95);
    const names = hits.filter((h) => h.body.event === "text.write").map((h) => h.body.name).sort();
    assert.deepEqual(names, ["Ava", "Ava", "Mia"]);
    const src = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, JG) }))!;
    assert.equal((await textsInfo(db, await fresh(old.id), src))?.name, "Ava");
  } finally { await set("Mia"); }
});

test("the catch-up: one answer for whoever still waits from the last 48 hours, in the morning where they are", async () => {
  const H = 3600;
  const src = async () => (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, JG) }))!;
  const before = (await src()).aiSince;
  const set = (v: Partial<typeof schema.leadSources.$inferInsert>) => db.update(schema.leadSources).set(v).where(eq(schema.leadSources.id, JG));
  await db.update(schema.leadSettings).set({ aiTextsSince: at(-60 * H) }).where(eq(schema.leadSettings.organizationId, ORG));
  await set({ aiBacklogBefore: at(-1 * H), aiSince: at(-49 * H) }); // switched on at noon in Ohio
  try {
    const phone = (k: number) => `+1614447${1000 + k}`;
    const asked = { assignedTo: null, receivedAt: at(-30 * H) };
    await newLead({ ...asked, phone: phone(1), number: 9101 }); // still waits
    await addLead({ ...asked, phone: phone(2), number: 9102 }); // asked twice: only the newest
    const twice = await addLead({ ...asked, phone: phone(2), number: 9103, receivedAt: at(-20 * H) });
    await addLead({ ...asked, phone: phone(3), number: 9104, receivedAt: at(-50 * H) }); // too long ago
    await addLead({ ...asked, phone: phone(4), number: 9105, firstReplyAt: at(-29 * H), firstReplyChannel: "sms", lastStaffTextAt: at(-29 * H), status: "contacted" }); // answered
    await addLead({ ...asked, phone: phone(5), number: 9106, status: "lost" });
    await addLead({ ...asked, phone: phone(6), number: 9107, customerTimezone: null });
    const late = await addLead({ ...asked, phone: phone(7), number: 9108, receivedAt: at(-200 * H), firstReplyAt: at(-199 * H), firstReplyChannel: "sms", status: "quoted" }); // wrote again, Connect never heard
    const inApp = await addLead({ ...asked, phone: phone(8), number: 9109 }); // answered in the RingCentral app
    await db.update(schema.leadSources).set({ aiBacklogBefore: new Date() }).where(eq(schema.leadSources.id, JG)); // readBacklog uses the real clock
    await db.update(schema.leads).set({ receivedAt: new Date(Date.now() - 3 * H * 1000) }).where(eq(schema.leads.id, inApp.id));
    const chats: Record<string, unknown[]> = { [late.externalId]: [{ id: "1", at: at(-10 * H).toISOString(), from: "customer", text: "still have it?" }, { id: "2", at: at(-9 * H).toISOString(), from: "customer", text: "HELP" }], [inApp.externalId]: [{ id: "3", at: at(-5 * H).toISOString(), from: "staff", text: "$900" }] };
    reply = (h) => ({ json: { ok: true, canText: true, messages: chats[h.body.lead.id] ?? [] } });
    await readBacklog(db, site);
    assert.equal((await fresh(late.id)).lastCustomerTextAt?.getTime(), at(-10 * H).getTime());
    assert.equal((await fresh(inApp.id)).lastStaffTextAt?.getTime(), at(-5 * H).getTime());
    await set({ aiBacklogBefore: at(-1 * H) });
    await db.update(schema.leads).set({ receivedAt: at(-30 * H), firstReplyAt: at(-5 * H), firstReplyChannel: "sms" }).where(eq(schema.leads.id, inApp.id));
    const due = async (sec: number) => (await customersToText(db, at(sec))).filter((l) => l.sourceId === JG).map((l) => l.number).sort();
    assert.deepEqual(await due(0), [9101, 9103, 9107, 9108], "1 PM in Ohio, 10 AM in Los Angeles");
    assert.deepEqual(await due(-2 * H), [9101, 9103, 9108], "8 AM in Los Angeles: the one whose place we don't know waits");
    assert.deepEqual(await due(-6 * H), [], "7 AM in Ohio");
    hits.length = 0;
    reply = normal;
    for (const s of [0, 5, 10]) await tick(s);
    assert.equal(sends().length, 4);
    assert.equal((await texts(twice.id)).length, 1);
    // A new message at night is answered right away
    const now = await addLead({ assignedTo: null, phone: phone(9), number: 9110, receivedAt: at(12 * H) });
    await tick(12 * H + 31);
    assert.equal((await texts(now.id)).length, 1);
  } finally {
    await set({ aiBacklogBefore: null, aiSince: before });
    await db.update(schema.leadSettings).set({ aiTextsSince: at(-3600) }).where(eq(schema.leadSettings.organizationId, ORG));
  }
});

test("the customer's texts are always shown and the agent hears about them, also with AI texts off", async () => {
  const mode = (aiMode: "on" | "off") => db.update(schema.leadSources).set({ aiMode }).where(eq(schema.leadSources.id, JG));
  await mode("off");
  try {
    const l = await newLead();
    const src = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, JG) }))!;
    const info = await textsInfo(db, l, src);
    assert.equal(info?.canAuto, false);
    reply = () => ({ json: { ok: true, canText: true, messages: [{ id: "1", at: at(1).toISOString(), from: "customer", text: "What is the mileage?" }] } });
    const chat = await siteThread(src, l, site);
    assert.equal(chat.messages[0]!.text, "What is the mileage?");
    assert.equal(chat.canText, false);
    assert.match(chat.why!, /switched off for Junkyard Gold/);
    await handleSiteEvent(db, src, { event: "lead.message", occurredAt: at(90).toISOString(), lead: { id: l.externalId }, message: { at: at(90).toISOString() } }, at(91));
    assert.deepEqual(await alerts(l.id), [[ravi, `Customer texted · LD-${l.number}`]]);
    assert.equal(await textsInfo(db, { ...l, phone: null }, src), null);

  } finally {
    await mode("on");
  }
});

test("an agent sends files: tied to one text, renamed for the customer, never named after another website, shown in the chat", async () => {
  const l = await newLead();
  const add = async (name: string, mime: string, over = {}) => (await db.insert(schema.leadTextFiles).values({ organizationId: ORG, leadId: l.id, name, mime, size: 3, storageKey: `x/${name}`, ...over }).returning())[0]!;
  const a = await add("Used_Engine_Transmission_4411.jpg", "image/jpeg");
  const b = await add("Quote #12 [final].pdf", "application/pdf");
  assert.deepEqual(customerFileNames([a, b, a]), ["photo-1.jpg", "Quote 12 final.pdf", "photo-2.jpg"]);
  await assert.rejects(lock(l.id, (tx, x) => checkOwnText(tx, x, "", at(60))), /Write a text first/);
  await assert.rejects(lock(l.id, (tx, x) => checkOwnText(tx, x, "", at(60), ["Used_Engine_Transmission_quote.pdf"])), /named after Used Engine Transmission/);
  const { text, source } = await lock(l.id, (tx, x) => checkOwnText(tx, x, "", at(60), [b.name]));
  assert.equal((await claimTextFiles(db, l, [b.id, a.id], "s1"))!.map((f) => f.id).join(), [b.id, a.id].join(), "in the order the agent added them");
  assert.ok(await claimTextFiles(db, l, [b.id, a.id], "s2"), "the first try failed, so they may go with another text");
  await markFilesSent(db, "s2", l.id);
  assert.ok(await claimTextFiles(db, l, [a.id], "s2"), "the same text again");
  assert.equal(await claimTextFiles(db, l, [a.id], "s3"), null, "already sent");
  const other = await addLead({ phone: "+16145550199" });
  assert.equal(await claimTextFiles(db, other, [b.id], "s2"), null, "another customer's file");
  assert.deepEqual(await sendOwnText(source, l, { text, sendId: "s2", files: [{ name: "Quote 12 final.pdf", mime: b.mime, data: "eHh4" }] }, act, site), { ok: true });
  assert.deepEqual(hits[0]!.body.files, [{ name: "Quote 12 final.pdf", mime: "application/pdf", data: "eHh4" }]);
  reply = () => ({ json: { ok: true, canText: true, canAttach: true, messages: [
    { id: "1", at: at(1).toISOString(), from: "staff", text: "Yours\n[Attached: Quote 12 final.pdf, photo-1.jpg]", sendId: "s2" },
    { id: "2", at: at(2).toISOString(), from: "customer", text: "[Attached: hi.jpg]" },
  ] } });
  const chat = await siteThread(source, l, site);
  assert.equal(chat.canAttach, true);
  const shown = await withTextFiles(db, l.id, chat.messages);
  assert.deepEqual([shown[0]!.text, shown[0]!.files!.length, shown[1]!.text, shown[1]!.files], ["Yours", 2, "[Attached: hi.jpg]", undefined]);
  await add("old.pdf", "application/pdf", { createdAt: new Date(Date.now() - 2 * 86_400_000) });
  assert.deepEqual(await dropUnsentTextFiles(db, l.id), ["x/old.pdf"]);
});

// ───────────── follow-ups ─────────────

const DAY = 86400;
/** Every minute of the worker is too many for a test: look at each given moment (seconds after t0). */
const chase = async (sec: number) => { const q = await queueFollowUps(db, at(sec)); await runAiTexts(db, { now: () => at(sec), send: site }); return q.queued; };
/** The row is dated by the clock of the test, not of the database. */
const quiet = { firstReplyAt: at(60), firstReplyChannel: "sms", lastStaffTextAt: at(60), status: "contacted" as const };
const followOn = async () => {
  await db.update(schema.leadSources).set({ aiMode: "on", aiBacklogBefore: null, aiSince: null }).where(eq(schema.leadSources.organizationId, ORG));
  await db.update(schema.leadSettings).set({ aiFollowUpsSince: at(-DAY), aiTextsSince: at(-40 * DAY) }).where(eq(schema.leadSettings.organizationId, ORG));
};
/** Alone in the organisation: what a customer did on another lead counts here. */
const only = async (over: Partial<typeof schema.leads.$inferInsert> = {}) => { await followOn(); await db.delete(schema.leads).where(eq(schema.leads.organizationId, ORG)); return newLead(over); };

test("after an agent's quote she follows up at 1, 3, 7 … days, further and further apart, and ends after 80", async () => {
  const l = await only(quiet);
  const days: number[] = [];
  for (let h = 1; h < 100 * 24; h += 1) if (await chase(h * 3600)) days.push(Math.round(h / 24));
  assert.deepEqual(days, [1, 3, 7, 14, 21, 31, 45, 59, 80]);
  const asked = hits.filter((h) => h.event === "text.write").map((h) => h.body);
  assert.deepEqual(asked.map((b) => b.attempt), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual([asked[0]!.reason, asked[0]!.intro, asked[0]!.spokenTo], ["follow_up", "Mia", false]);
  assert.equal(sends().length, 9);
  assert.equal((await fresh(l.id)).status, "contacted");
});

test("a new text or an agent's text starts the wait again; an agent's planned follow-up comes first", async () => {
  await only({ ...quiet, lastStaffTextAt: at(DAY) });
  assert.equal(await chase(1.5 * DAY), 0);
  assert.equal(await chase(2.05 * DAY), 1);
  await only({ ...quiet, lastCustomerTextAt: at(5 * DAY), lastStaffTextAt: at(5 * DAY + 60) });
  assert.equal(await chase(5.9 * DAY), 0);
  assert.equal(await chase(6.05 * DAY), 1);
  await only({ ...quiet, followUpAt: at(3 * DAY) });
  assert.equal(await chase(2 * DAY), 0);
  assert.equal(await chase(4.05 * DAY), 1);
});

test("no follow-up after a purchase, a stop, a no, Won, Lost, a wrong number, or with her off", async () => {
  for (const over of [{ status: "won" }, { status: "lost" }, { aiPaused: true }, { kind: "checkout" }, { kind: "abandoned_checkout" }, { callOutcome: "wrong_number" }, { phone: null }, { test: true }] as Partial<Lead>[]) {
    await only({ ...quiet, ...over });
    assert.equal(await chase(1.05 * DAY), 0, JSON.stringify(over));
  }
  // bought: an order on any of the websites, or a sale in JD CRM
  await only(quiet);
  const order = await addLead({ kind: "checkout", sourceId: UET, receivedAt: at(3600), aiPaused: true });
  assert.equal(await chase(1.05 * DAY), 0);
  await db.update(schema.leads).set({ kind: "quote", deletedAt: at(0) }).where(eq(schema.leads.id, order.id));
  assert.equal(await chase(1.05 * DAY), 1);
  const sold = await only(quiet);
  await db.delete(schema.leads).where(eq(schema.leads.id, order.id));
  await db.insert(schema.leadSales).values({ organizationId: ORG, externalId: `s${run}`, leadId: sold.id, matchedBy: "phone", amount: "100", orderDay: "2026-12-29", soldAt: at(100) });
  assert.equal(await chase(1.05 * DAY), 0);
  await db.delete(schema.leadSales).where(eq(schema.leadSales.leadId, sold.id));

  // she reads in the chat that they said stop: quiet, until they write again
  const l = await only(quiet);
  reply = () => ({ json: { ok: true, text: "", handOff: null, done: "stop" } });
  assert.equal(await chase(1.05 * DAY), 1);
  assert.equal(sends().length, 0);
  assert.equal((await fresh(l.id)).aiDoneWhy, "stop");
  assert.equal(await chase(9 * DAY), 0);
  await addLead({ ...quiet, sourceId: UET, receivedAt: t0 });
  assert.equal(await chase(9 * DAY), 0, "a stop counts for the customer's other requests too");
  reply = normal;
  await db.update(schema.leads).set({ lastCustomerTextAt: at(10 * DAY), lastStaffTextAt: at(10 * DAY + 60) }).where(eq(schema.leads.id, l.id));
  assert.equal(await chase(11.05 * DAY), 1);
});

test("follow-ups keep to the daytime where the customer is, one per website at a time, and one per customer", async () => {
  assert.equal(canTextAt(customerPlace("+13105550123", "90001"), new Date("2026-12-29T16:00:00Z")), false, "8 AM in Los Angeles");
  assert.equal(canTextAt(customerPlace("+13105550123", "90001"), new Date("2026-12-29T18:30:00Z")), true);
  assert.equal(canTextAt(customerPlace("+17175550123", "17331", "PA"), new Date("2027-01-03T18:00:00Z")), false, "no Sundays in Pennsylvania");
  await only(quiet);
  assert.equal(await chase(DAY + 10 * 3600), 0, "11 PM in Ohio");
  assert.equal(await chase(DAY + 23 * 3600), 1);
  // two customers on one website: three minutes apart
  await only(quiet);
  await addLead({ ...quiet, phone: "+16145550199" });
  assert.equal(await chase(1.02 * DAY), 1);
  assert.equal(await chase(1.02 * DAY + 60), 0);
  assert.equal(await chase(1.02 * DAY + 240), 1);
  // one customer on two websites: only where they asked last
  await only(quiet);
  await addLead({ ...quiet, sourceId: UET, receivedAt: at(30) });
  assert.equal(await chase(1.02 * DAY), 1);
  assert.equal(hits[0]!.site, "UET");
});

test("the website may put a follow-up off; an empty one isn't asked for every minute", async () => {
  await only(quiet);
  reply = () => ({ json: { ok: true, text: "", handOff: null, later: at(1.2 * DAY).toISOString() } });
  assert.equal(await chase(1.02 * DAY), 1);
  assert.equal(await chase(1.1 * DAY), 0);
  reply = () => ({ json: { ok: true, text: "", handOff: null } });
  assert.equal(await chase(1.21 * DAY), 1);
  assert.equal(await chase(1.3 * DAY), 0);
  reply = normal;
  assert.equal(await chase(4.25 * DAY), 1);
});

test("she says she is an AI first only where the law wants it", async () => {
  assert.deepEqual(["+12075550123", "+12015550123", "+13105550123", "+18005550123", "+16145550187"].map((p) => mustSayAi(p)), [true, true, true, false, false]);
  assert.equal(mustSayAi(PHONE, "04101"), true, "an Ohio number with a Maine ZIP");
  assert.equal(mustSayAi("+13105550123", "43004"), false, "a California number, living in Ohio");
  await only({ zip: "04101", state: "ME" });
  await tick(31);
  assert.equal(hits[0]!.body.intro, "Mia, the AI assistant");
});

test("someone who left checkout gets one text after 45 minutes, unless they ordered", async () => {
  await only({ kind: "abandoned_checkout" });
  await tick(40 * 60);
  assert.equal(hits.length, 0);
  await tick(46 * 60);
  await tick(60 * 60);
  assert.deepEqual(hits.map((h) => h.body.reason ?? h.event), ["left_checkout", "text.send"]);
  await only({ kind: "abandoned_checkout" });
  await addLead({ kind: "checkout", receivedAt: at(600) });
  await tick(46 * 60);
  assert.equal(hits.length, 0);
  // Two tries at the checkout: one text, about the last one
  await only({ kind: "abandoned_checkout" });
  await addLead({ kind: "abandoned_checkout", receivedAt: at(1) });
  await tick(50 * 60);
  await addLead({ kind: "abandoned_checkout", receivedAt: at(3 * 3600) });
  await tick(4 * 3600);
  assert.equal(hits.filter((h) => h.event === "text.send").length, 1);
});

test("a customer's picture: a person is alerted even when she answers, and it is read from that lead's own website", async () => {
  const l = await newLead();
  const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, JG) })) as LeadSource;
  await lock(l.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(100), pictures: 1 }));
  await lock(l.id, (tx, x) => customerTexted(tx, newEffects(), x, { at: at(100), pictures: 2 })); // listed later than its words
  assert.deepEqual((await alerts(l.id)).map(([u, t]) => [u, t.split(" · ")[0]]).sort(), [[ravi, "Picture from a customer"], [ravi, "Pictures from a customer"]]);
  await tick(102);
  assert.equal(sends().length, 1, "she still answers");

  const m = (id: string, text: string, pictures?: number, from = "customer") => ({ id, at: at(1).toISOString(), from, text, ...(pictures ? { pictures } : {}) }) as Parameters<typeof withCustomerPictures>[0][number];
  const shown = withCustomerPictures([m("7", "This one\n[2 pictures from the customer]", 2), m("8", "[File from the customer]", 1), m("9", "[Picture from the customer]"), m("10", "[Picture from the customer]", 1, "staff")]);
  assert.deepEqual(shown.map((x) => [x.text, x.files?.map((f) => `${f.id} ${f.mime}`)]), [
    ["This one", ["in-7-0 image/jpeg", "in-7-1 image/jpeg"]], ["", ["in-8-0 application/octet-stream"]], ["[Picture from the customer]", undefined], ["[Picture from the customer]", undefined],
  ]);
  assert.deepEqual(readPictureId("in-cm-x_1-3"), { message: "cm-x_1", n: 3 });
  for (const bad of ["in-../x-1", "in-7", "7-1", "in-7-10"]) assert.equal(readPictureId(bad), null);

  hits.length = 0;
  reply = () => ({ json: { ok: true, mime: "image/jpeg", data: "/9j/" } });
  assert.deepEqual([...(await sitePicture(source, l, "7", 1, site))], [0xff, 0xd8, 0xff]);
  assert.deepEqual([hits[0]!.site, hits[0]!.secretOk, hits[0]!.event, hits[0]!.body.lead.id, hits[0]!.body.message, hits[0]!.body.n], ["JG", true, "text.picture", l.externalId, "7", 1]);
  reply = () => ({ status: 404, json: { ok: false, error: "no such picture" } });
  await assert.rejects(sitePicture(source, l, "7", 1, site), /no such picture/);
});

test("a customer's text is unread until a person opens the lead or answers, and the list follows the newest message", async () => {
  const list = async (userId: string) => {
    const scope = await leadScopeOf(db, ORG, userId);
    const rows = await db.select({ id: schema.leads.id, unread: unreadText(userId).mapWith(Boolean), needs: leadsNeedingYou(userId, scope).mapWith(Boolean), last: lastMessageAt() })
      .from(schema.leads).innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId)).where(eq(schema.leads.aiPaused, false)).orderBy(desc(lastMessageAt()));
    return rows.filter((r) => mine.includes(r.id));
  };
  const mine: string[] = [];
  const old = await newLead({ status: "contacted", firstReplyAt: at(10), firstReplyChannel: "call" });
  const young = await addLead({ receivedAt: at(50), phone: "+16145550188" });
  const first = await addLead({ receivedAt: at(40), phone: "+16145550189", kind: "inbound_text" });
  mine.push(old.id, young.id, first.id);
  const see = async (id: string, userId = ravi) => { const r = (await list(userId)).find((x) => x.id === id)!; return [r.unread, r.needs]; };
  assert.deepEqual((await list(ravi)).map((r) => r.id), [young.id, first.id, old.id]);
  assert.deepEqual([await see(old.id), await see(young.id), await see(first.id)], [[false, false], [false, true], [true, true]]);

  // Opened a moment before Connect hears of a text sent earlier: still unread
  await markLeadRead(db, ORG, old.id, ravi);
  await lock(old.id, (tx, l) => customerTexted(tx, newEffects(), l, { at: at(100) }, new Date(Date.now() + 5)));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal((await list(ravi))[0]!.id, old.id);
  assert.deepEqual((await list(ravi))[0]!.last, at(100));
  assert.deepEqual([await see(old.id), await see(old.id, owner)], [[true, true], [true, false]]);

  // The AI's answer moves a lead up but nobody has read the text yet
  await db.insert(schema.leadAiTexts).values({ organizationId: ORG, leadId: first.id, reason: "customer_text", status: "sent", text: "Hi", createdAt: at(200), startedAt: at(210) });
  await db.insert(schema.leadAiTexts).values({ organizationId: ORG, leadId: young.id, reason: "no_tap", status: "dropped", text: "Hi", createdAt: at(300) });
  assert.deepEqual((await list(ravi)).map((r) => r.id), [first.id, old.id, young.id]);
  assert.deepEqual(await see(first.id), [true, true]);

  // Opening it counts for that person only; a person's own answer counts for everybody
  await markLeadRead(db, ORG, old.id, ravi);
  assert.deepEqual([await see(old.id), await see(old.id, owner)], [[false, false], [true, false]]);
  await lock(old.id, (tx, l) => ownTextSent(tx, newEffects(), l, act));
  assert.deepEqual(await see(old.id, owner), [false, false]);
  assert.equal((await list(ravi))[0]!.id, old.id);
});
