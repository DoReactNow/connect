/** Billing maths — no database: GST, financial years, invoice numbers, Razorpay signatures, plans config. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  amountInWords, billingMonth, computeGst, financialYear, invoiceNumber, monthBoundsUtc, monthRange, pct, previousMonth, PLANS, planByKey,
  razorpayConfig, stateCode, verifyPaymentSignature, verifyWebhookSignature,
} from "../src/billing/index";

test("GST: same state → CGST + SGST at 9% each", () => {
  const g = computeGst(625_800, "09", "09"); // ₹6,258 (42 × ₹149)
  assert.deepEqual(g, { subtotalPaise: 625_800, cgstPaise: 56_322, sgstPaise: 56_322, igstPaise: 0, totalPaise: 738_444, intraState: true });
});

test("GST: different state → IGST 18%", () => {
  const g = computeGst(625_800, "Uttar Pradesh", "27");
  assert.equal(g.intraState, false);
  assert.equal(g.igstPaise, 112_644);
  assert.equal(g.cgstPaise + g.sgstPaise, 0);
  assert.equal(g.totalPaise, 738_444);
});

test("GST: buyer GSTIN decides the state; unknown buyer = seller's state", () => {
  assert.equal(stateCode("27AAPFU0939F1ZV"), "27");
  assert.equal(stateCode("9"), "09");
  assert.equal(stateCode("delhi"), "07");
  assert.equal(stateCode("XX"), null);
  assert.equal(computeGst(10_000, "09", stateCode("27AAPFU0939F1ZV")).intraState, false);
  assert.equal(computeGst(10_000, "09", null).intraState, true);
});

test("GST rounding: half a paisa rounds up, per component", () => {
  assert.equal(pct(50, 9), 5); // 4.5 → 5
  assert.equal(pct(49, 9), 4); // 4.41 → 4
  assert.equal(pct(7_900, 9), 711); // ₹79 → ₹7.11
  const odd = computeGst(7_950, "09", "09"); // 715.5 → 716 each half
  assert.equal(odd.cgstPaise, 716);
  assert.equal(odd.totalPaise, 7_950 + 1_432);
  const inter = computeGst(7_950, "09", "07"); // 1431 exactly
  assert.equal(inter.igstPaise, 1_431);
  assert.throws(() => computeGst(10.5, "09", "09"));
});

test("financial year runs April–March in India time", () => {
  assert.equal(financialYear(new Date("2026-11-24T10:00:00Z")), "2026-27");
  assert.equal(financialYear(new Date("2027-03-31T18:00:00Z")), "2026-27"); // 23:30 IST, 31 March
  assert.equal(financialYear(new Date("2027-03-31T18:31:00Z")), "2027-28"); // 00:01 IST, 1 April
  assert.equal(financialYear(new Date("2099-06-01T00:00:00Z")), "2099-00");
});

test("invoice numbers: PREFIX/FY/0001, at most 16 characters", () => {
  assert.equal(invoiceNumber("CN", "2026-27", 1), "CN/2026-27/0001");
  assert.equal(invoiceNumber("CN", "2026-27", 12345), "CN/2026-27/12345");
  assert.throws(() => invoiceNumber("CONNECT", "2026-27", 1));
});

test("billing months in India time", () => {
  assert.equal(billingMonth(new Date("2026-11-30T19:00:00Z")), "2026-12"); // 00:30 IST on 1 Dec
  assert.equal(previousMonth("2026-01"), "2025-12");
  assert.deepEqual(monthRange("2028-02"), { start: "2028-02-01", end: "2028-02-29" });
  const b = monthBoundsUtc("2026-11");
  assert.equal(b.from.toISOString(), "2026-10-31T18:30:00.000Z");
  assert.equal(b.to.toISOString(), "2026-11-30T18:30:00.000Z");
});

test("amount in words (Indian numbering)", () => {
  assert.equal(amountInWords(738_400), "Rupees Seven Thousand Three Hundred Eighty-Four Only");
  assert.equal(amountInWords(12_345_678_90), "Rupees One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight and Ninety Paise Only");
});

test("plans config: free first, prices in whole paise", () => {
  assert.equal(PLANS[0]!.key, "free");
  for (const p of PLANS) assert.ok(p.pricePaise === null || Number.isInteger(p.pricePaise));
  assert.equal(planByKey("nope").key, "free");
});

test("Razorpay: missing keys = not set up; live keys refused unless allowed", () => {
  assert.equal(razorpayConfig({}), null);
  assert.equal(razorpayConfig({ RAZORPAY_KEY_ID: "rzp_live_x", RAZORPAY_KEY_SECRET: "s" }), null);
  assert.ok(razorpayConfig({ RAZORPAY_KEY_ID: "rzp_live_x", RAZORPAY_KEY_SECRET: "s", RAZORPAY_ALLOW_LIVE: "1" })?.live);
  assert.equal(razorpayConfig({ RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "s" })?.live, false);
});

test("Razorpay: payment + webhook signatures", () => {
  const sig = createHmac("sha256", "key_secret").update("order_1|pay_1").digest("hex");
  assert.ok(verifyPaymentSignature("key_secret", "order_1", "pay_1", sig));
  assert.ok(!verifyPaymentSignature("key_secret", "order_1", "pay_2", sig));
  assert.ok(!verifyPaymentSignature("other", "order_1", "pay_1", sig));
  assert.ok(!verifyPaymentSignature("key_secret", "order_1", "pay_1", null));

  const body = JSON.stringify({ event: "order.paid", payload: {} });
  const wsig = createHmac("sha256", "whsec").update(body).digest("hex");
  assert.ok(verifyWebhookSignature("whsec", body, wsig));
  assert.ok(!verifyWebhookSignature("whsec", body + " ", wsig));
  assert.ok(!verifyWebhookSignature("whsec", body, wsig.slice(0, 10)));
  assert.ok(!verifyWebhookSignature("whsec", body, undefined));
});
