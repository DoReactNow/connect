/** Integration tests — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { cleanSale, leadRevenueSql, leadWonSql, matchSale, saleMoment, saveCrmSales, soldMoment } from "../src/leads/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `org_sa_${run}`, B = `org_sb_${run}`, JG = `src_jg_${run}`, TF = `src_tf_${run}`;
const SINCE = "2026-07-01";
let n = 100;

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `sa-${run}` }, { id: B, name: "B", slug: `sb-${run}` }]);
  await db.insert(schema.leadSources).values([
    { id: JG, organizationId: A, name: "Junkyard Gold", short: "JG", domain: "jg.test", secret: "x" },
    { id: TF, organizationId: A, name: "Tagore Fusion", short: "TF", domain: "tf.test", secret: "x" },
  ]);
});
after(() => closeDb());

async function lead(at: string, o: { phone?: string; email?: string; status?: "new" | "won"; source?: string } = {}) {
  const number = n++;
  const [l] = await db.insert(schema.leads).values({ organizationId: A, sourceId: o.source ?? JG, externalId: `s${number}`, number, phone: o.phone, email: o.email, status: o.status ?? "new", receivedAt: new Date(at) }).returning();
  return l!;
}
const order = (id: string, o: Record<string, unknown> = {}) => ({ id, phones: [], email: null, amount: 1000, orderDate: "2026-12-10", enteredAt: "2026-12-10T18:00:00Z", ...o });
/** The CRM always sends its whole list. */
const send = (list: unknown[]) => withOrg(A, (tx) => saveCrmSales(tx, A, SINCE, list));
const sale = async (id: string) => (await db.query.leadSales.findFirst({ where: and(eq(schema.leadSales.organizationId, A), eq(schema.leadSales.externalId, id)) }));
const result = async (id: string) => {
  const [r] = await db.select({ won: sql<boolean>`${leadWonSql()}`, revenue: sql`${leadRevenueSql()}`.mapWith(Number) }).from(schema.leads).where(eq(schema.leads.id, id));
  return [r!.won, r!.revenue];
};

test("phone formats, filler numbers and bad rows; nothing else is read", () => {
  const c = cleanSale(order("1", { phones: ["614-555-0123", "(614) 555 0123", "000-000-0000", null], cardNumber: "4111111111111111", customerName: "Mike" }))!;
  assert.deepEqual(c.phones, ["+16145550123"]);
  assert.deepEqual(Object.keys(c).sort(), ["amount", "email", "id", "orderDay", "phones", "saleAt", "soldAt"]);
  assert.equal(cleanSale(order("1", { amount: null }))!.amount, 0);
  assert.equal(cleanSale(order("")), null);
  assert.equal(cleanSale(order("1", { enteredAt: "never" })), null);
});

test("an order typed in days later still counts from its order date", () => {
  assert.equal(saleMoment("2026-12-01", new Date("2026-12-09T18:00:00Z")).toISOString(), "2026-12-02T08:00:00.000Z");
  assert.equal(saleMoment("2026-12-09", new Date("2026-12-09T18:00:00Z")).toISOString(), "2026-12-09T18:00:00.000Z");
  // the day the customer bought, not the day it was typed in
  assert.equal(soldMoment("2026-12-01", new Date("2026-12-09T18:00:00Z")).toISOString(), "2026-12-01T18:00:00.000Z");
  assert.equal(soldMoment("2026-12-09", new Date("2026-12-10T01:00:00Z")).toISOString(), "2026-12-10T01:00:00.000Z");
});

test("newest lead before the sale; phone beats email; later leads don't count, old ones do", () => {
  const L = (id: string, at: string, phone: string | null, email: string | null = null) => ({ id, phone, email, receivedAt: new Date(at) });
  const s = { phones: ["+16145550123", "+16145550999"], email: "a@b.co", saleAt: new Date("2026-12-10T18:00:00Z") };
  const leads = [L("old", "2026-12-01T00:00:00Z", "+16145550123"), L("newer", "2026-12-05T00:00:00Z", "+16145550999"), L("mail", "2026-12-09T00:00:00Z", null, "a@b.co"), L("after", "2026-12-11T00:00:00Z", "+16145550123")];
  assert.deepEqual(matchSale(s, leads), { leadId: "newer", matchedBy: "phone" });
  assert.deepEqual(matchSale({ ...s, phones: [] }, leads), { leadId: "mail", matchedBy: "email" });
  assert.equal(matchSale({ ...s, phones: [] }, leads, new Set(["a@b.co"])), null);
  assert.equal(matchSale(s, [leads[3]!]), null);
  assert.equal(matchSale(s, [L("ancient", "2026-01-01T00:00:00Z", "+16145550123")])!.leadId, "ancient");
});

test("the newest website lead converts, with revenue, and its status is not touched", async () => {
  const jg = await lead("2026-12-08T00:00:00Z", { phone: "+16145550123" });
  const tf = await lead("2026-12-09T00:00:00Z", { phone: "+16145550123", source: TF });
  const base = order("10", { phones: ["614-555-0123"], amount: 1450.5 });
  const other = order("11", { phones: ["713-555-0000"] });
  assert.deepEqual(await send([base, other]), { received: 2, matched: 1, removed: 0, skipped: 0 });
  assert.equal(await sale("11"), undefined); // no website lead: nothing is kept
  assert.deepEqual(await result(tf.id), [true, 1450.5]);
  assert.deepEqual(await result(jg.id), [false, 0]);
  assert.equal((await db.query.leads.findFirst({ where: eq(schema.leads.id, tf.id) }))!.status, "new");

  await send([base, order("12", { phones: ["614-555-0123"], amount: 200 }), other]); // bought twice: one conversion
  assert.deepEqual(await result(tf.id), [true, 1650.5]);
  await send([{ ...base, amount: 1500 }, other]); // edited, and order 12 deleted in the CRM
  assert.deepEqual(await result(tf.id), [true, 1500]);

  await send([]); // a fault, not a clean-up
  await send([other, { id: "broken" }]);
  assert.ok(await sale("10"));
  await send([{ ...base, phones: ["909-555-0000"] }, other]); // phone corrected: no longer this lead's sale
  assert.deepEqual(await result(tf.id), [false, 0]);
});

test("won by hand with no CRM sale stays won", async () => {
  assert.deepEqual(await result((await lead("2026-12-09T00:00:00Z", { status: "won" })).id), [true, 0]);
});

test("an email shared by three customers never matches", async () => {
  await lead("2026-12-09T00:00:00Z", { email: "none@none.com" });
  const r = await send(["301", "302", "303"].map((p, i) => order(`2${i}`, { phones: [`${p}-555-1000`], email: "none@none.com" })));
  assert.equal(r.matched, 0);
});

test("another organisation sees none of it", async () => {
  await lead("2026-12-09T00:00:00Z", { phone: "+14045550001" });
  await send([order("30", { phones: ["404-555-0001"] })]);
  assert.equal((await withOrg(A, (tx) => tx.select().from(schema.leadSales))).length, 1);
  assert.equal((await withOrg(B, (tx) => tx.select().from(schema.leadSales))).length, 0);
});
