/** Integrations + billing against a real database (DATABASE_URL → a migrated, disposable database). */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { ChatError, createChannel, newChatEffects, postBotMessage, sendMessage } from "../src/chat/index";
import { createTask, newTaskEffects, setStatus } from "../src/tasks/index";
import { authenticateApiKey, createApiKey, deliverDue, hasScope, revokeApiKey } from "../src/integrations/index";
import { activeUserIds, billingMonth, getOrgBilling, handleRazorpayEvent, issueInvoice, quoteMonth, touchActivity } from "../src/billing/index";
import { sign } from "../src/leads/signing";

const db = getDb();
const run = Date.now().toString(36);
const A = `iorg_a_${run}`, B = `iorg_b_${run}`;
const amit = `iu_amit_${run}`, ravi = `iu_ravi_${run}`, neha = `iu_neha_${run}`, other = `iu_other_${run}`, outsider = `iu_out_${run}`;
let chanA = "", chanB = "";

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `ia-${run}` }, { id: B, name: "B", slug: `ib-${run}` }]);
  await db.insert(schema.users).values([amit, ravi, neha, other, outsider].map((id) => ({ id, name: id.split("_")[1], email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `im1${run}`, organizationId: A, userId: amit, role: "owner" },
    { id: `im2${run}`, organizationId: A, userId: ravi, role: "member" },
    { id: `im3${run}`, organizationId: A, userId: neha, role: "guest" },
    { id: `im4${run}`, organizationId: B, userId: other, role: "owner" },
  ]);
  chanA = (await withOrg(A, (tx) => createChannel(tx, newChatEffects(), { organizationId: A, createdBy: amit, creatorRole: "owner", name: "releases", kind: "channel", isDefault: true }))).id;
  chanB = (await withOrg(B, (tx) => createChannel(tx, newChatEffects(), { organizationId: B, createdBy: other, creatorRole: "owner", name: "secret", kind: "channel" }))).id;
});
after(() => closeDb());

test("API keys: shown once, only the hash stored, revoked keys refused", async () => {
  const { key, row } = await createApiKey(db, { organizationId: A, name: "ci-bot", scopes: ["messages:write", "bogus"], createdBy: amit });
  assert.match(key, /^cnk_[0-9A-Za-z]{40}$/);
  assert.deepEqual(row.scopes, ["messages:write"]);
  assert.notEqual(row.keyHash, key);
  assert.equal(row.keyHash, createHash("sha256").update(key).digest("hex"));
  assert.equal(row.prefix, key.slice(0, 12));
  const stored = await db.query.apiKeys.findFirst({ where: eq(schema.apiKeys.id, row.id) });
  assert.ok(!JSON.stringify(stored).includes(key.slice(4)), "the key itself is not in the database");

  const ok = await authenticateApiKey(db, `Bearer ${key}`, "203.0.113.7");
  assert.equal(ok?.id, row.id);
  assert.equal(ok?.organizationId, A);
  assert.ok(hasScope(ok!, "messages:write"));
  assert.ok(!hasScope(ok!, "tasks:write"));
  const wrongKey = `${key.slice(0, -1)}${key.endsWith("x") ? "y" : "x"}`;
  assert.equal(await authenticateApiKey(db, `Bearer ${wrongKey}`), null); // wrong key
  assert.equal(await authenticateApiKey(db, key), null); // no "Bearer"
  assert.equal(await authenticateApiKey(db, null), null);
  assert.equal(await authenticateApiKey(db, "Bearer cnk_short"), null);

  assert.equal(await revokeApiKey(db, B, row.id), false, "another org cannot revoke it");
  assert.equal(await revokeApiKey(db, A, row.id), true);
  assert.equal(await authenticateApiKey(db, `Bearer ${key}`), null);
  await assert.rejects(createApiKey(db, { organizationId: A, name: "x", scopes: ["admin"], createdBy: amit }));
});

test("bot messages: post as a bot into the channel; never into another org's channel or a DM", async () => {
  const fx = newChatEffects();
  const p = await withOrg(A, (tx) => postBotMessage(tx, fx, { conversationId: chanA, text: `Deploy done <@${ravi}>`, bot: { name: "Deploy alerts", via: "webhook", id: "w1" } }));
  assert.equal(p.authorId, null);
  assert.deepEqual(p.data, { bot: { name: "Deploy alerts", via: "webhook", id: "w1" } });
  assert.equal(fx.notifications.length, 1, "Ravi was mentioned");
  const n = await db.query.notifications.findFirst({ where: eq(schema.notifications.id, fx.notifications[0]!) });
  assert.match(n!.title, /^Deploy alerts mentioned you/);
  assert.ok(fx.emits[0]!.rooms.length >= 2);

  // Org scoping: org A's key/webhook can't reach org B's channel (row-level security hides it)
  await assert.rejects(withOrg(A, (tx) => postBotMessage(tx, newChatEffects(), { conversationId: chanB, text: "hi", bot: { name: "x", via: "api", id: "k" } })), (e) => e instanceof ChatError && e.status === 404);
  await assert.rejects(withOrg(A, (tx) => postBotMessage(tx, newChatEffects(), { conversationId: chanA, text: "  ", bot: { name: "x", via: "api", id: "k" } })), ChatError);
});

test("outgoing webhooks: queued with the change, signed, retried, then ok", async () => {
  const secret = "whsec_test";
  const [hook] = await db.insert(schema.outgoingWebhooks).values({ organizationId: A, name: "CRM", url: "https://crm.example.com/hook", secret, events: ["task.created", "task.completed", "message.posted"], conversationId: chanA }).returning();
  await db.insert(schema.outgoingWebhooks).values({ organizationId: B, name: "B hook", url: "https://b.example.com/hook", secret, events: ["task.created"] });

  const fx = newTaskEffects();
  const task = await withOrg(A, (tx) => createTask(tx, fx, A, { id: amit, label: "Amit" }, { title: "Ship it", assigneeIds: [ravi] }));
  await withOrg(A, (tx) => setStatus(tx, newTaskEffects(), task, "done", { id: amit, label: "Amit" }, { isAdmin: true }));
  await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: chanA, authorId: amit, body: "hello hooks" }));

  const queued = await db.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.webhookId, hook!.id));
  assert.deepEqual(queued.map((q) => q.event).sort(), ["message.posted", "task.completed", "task.created"]);
  const bQueued = await db.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.organizationId, B));
  assert.equal(bQueued.length, 0, "org B's hook never sees org A's events");

  // First run: the receiver fails → pending with a retry time
  const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
  let fail = true;
  const fakeFetch = async (url: string, init: { headers: Record<string, string>; body: string }) => {
    calls.push({ url, headers: init.headers, body: init.body });
    return { ok: !fail, status: fail ? 503 : 200 };
  };
  const now = new Date(Date.now() + 1000);
  assert.ok((await deliverDue(db, { fetch: fakeFetch, now, limit: 500 })) >= 3);
  const mine = calls.filter((c) => c.url === "https://crm.example.com/hook");
  assert.equal(mine.length, 3);
  for (const c of mine) assert.equal(c.headers["x-connect-signature"], sign(secret, c.headers["x-connect-timestamp"]!, c.body));
  const created = JSON.parse(mine.find((c) => c.headers["x-connect-event"] === "task.created")!.body);
  assert.equal(created.data.task.title, "Ship it");
  assert.match(created.data.task.key, /^T-\d+$/);
  let rows = await db.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.webhookId, hook!.id));
  assert.ok(rows.every((r) => r.status === "pending" && r.attempts === 1 && r.nextAttemptAt > now));

  // Second run, after the retry delay: ok
  fail = false;
  await deliverDue(db, { fetch: fakeFetch, now: new Date(now.getTime() + 61_000), limit: 500 });
  rows = await db.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.webhookId, hook!.id));
  assert.ok(rows.every((r) => r.status === "ok" && r.attempts === 2));
  const h = await db.query.outgoingWebhooks.findFirst({ where: eq(schema.outgoingWebhooks.id, hook!.id) });
  assert.ok(h!.lastOkAt && h!.lastErrorAt);
});

test("active people: signed in or posted this month, members only", async () => {
  const month = billingMonth(new Date());
  // amit posted (earlier tests) · neha (guest) signs in · outsider signs in but isn't a member · ravi does nothing
  await touchActivity(db, A, neha);
  await touchActivity(db, A, neha); // twice = once
  await touchActivity(db, A, outsider);
  const ids = await activeUserIds(db, A, month);
  assert.deepEqual(ids, [amit, neha].sort());
  assert.deepEqual(await activeUserIds(db, A, "2001-01"), []);
  assert.deepEqual(await activeUserIds(db, B, month), []);
});

test("invoices: exempt never billed; numbered per FY; one per month; GST from states", async () => {
  const month = billingMonth(new Date());
  process.env.BILLING_STATE = "09";
  await getOrgBilling(db, A);
  await db.update(schema.orgBilling).set({ plan: "business", exempt: true, stateCode: "27" }).where(eq(schema.orgBilling.organizationId, A));
  assert.equal(await issueInvoice(db, A, month), null, "exempt (e.g. JD Fusion)");
  assert.equal((await quoteMonth(db, A, month)).subtotalPaise, 0);

  await db.update(schema.orgBilling).set({ exempt: false }).where(eq(schema.orgBilling.organizationId, A));
  const inv = (await issueInvoice(db, A, month, { test: true }))!;
  assert.equal(inv.activeUsers, 2);
  assert.equal(inv.subtotalPaise, 2 * 149_00);
  assert.equal(inv.igstPaise, 5_364); // Maharashtra buyer, UP seller → IGST
  assert.equal(inv.cgstPaise, 0);
  assert.equal(inv.totalPaise, 29_800 + 5_364);
  assert.match(inv.number, /^CN\/\d{4}-\d{2}\/\d{4,}$/);
  const again = await issueInvoice(db, A, month);
  assert.equal(again!.id, inv.id, "same month → same invoice");

  await getOrgBilling(db, B);
  await db.update(schema.orgBilling).set({ plan: "standard", stateCode: "09" }).where(eq(schema.orgBilling.organizationId, B));
  await withOrg(B, (tx) => sendMessage(tx, newChatEffects(), { conversationId: chanB, authorId: other, body: "hi" }));
  const invB = (await issueInvoice(db, B, month, { test: true }))!;
  assert.equal(invB.seq, inv.seq + 1, "numbers continue across organisations within the FY");
  assert.equal(invB.cgstPaise, 711);
  assert.equal(invB.sgstPaise, 711);
  assert.equal(invB.totalPaise, 7_900 + 1_422);

  // RLS: org B can't read A's invoices
  const seen = await withOrg(B, (tx) => tx.select().from(schema.invoices).where(eq(schema.invoices.id, inv.id)));
  assert.equal(seen.length, 0);

  // Razorpay webhook marks it paid; amount must match; same event id twice = duplicate
  const evId = `evt_${run}`;
  const wrong = await handleRazorpayEvent(db, `${evId}_x`, { event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "order_1", amount: 1, notes: { invoice_id: inv.id } } } } });
  assert.equal(wrong.status, "ignored");
  const paid = await handleRazorpayEvent(db, evId, { event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "order_1", amount: inv.totalPaise, notes: { invoice_id: inv.id } } } } });
  assert.deepEqual(paid, { status: "paid", invoiceId: inv.id });
  assert.equal((await handleRazorpayEvent(db, evId, {})).status, "duplicate");
  const after = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, inv.id)) });
  assert.equal(after!.status, "paid");
  assert.equal(after!.razorpayPaymentId, "pay_1");
  assert.equal((await handleRazorpayEvent(db, `${evId}_2`, { event: "refund.created" })).status, "ignored");
});
