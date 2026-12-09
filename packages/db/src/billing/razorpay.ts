/**
 * Razorpay (test mode). Keys from env: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET.
 * Flow: invoice issued → "Pay now" creates a Razorpay Order for the invoice total → Razorpay Checkout (UPI, cards,
 * netbanking) → browser callback is verified with the payment signature → the `order.paid` / `payment.captured`
 * webhook (verified with the webhook secret) marks the invoice paid even if the browser closed.
 * Live keys (rzp_live_…) are refused unless RAZORPAY_ALLOW_LIVE=1 — Amit switches that on at launch.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "../index";
import * as schema from "../schema/index";
import { markInvoicePaid, type Invoice } from "./core";

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string | null;
  live: boolean;
}

/** null = "Billing not set up" (the app keeps working; nothing can be paid online). */
export function razorpayConfig(env: Record<string, string | undefined> = process.env): RazorpayConfig | null {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  const live = keyId.startsWith("rzp_live_");
  if (live && env.RAZORPAY_ALLOW_LIVE !== "1") return null;
  return { keyId, keySecret, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET?.trim() || null, live };
}

const hmacHex = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");
function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checkout callback: signature = HMAC-SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyPaymentSignature(keySecret: string, orderId: string, paymentId: string, signature: string | null | undefined) {
  if (!signature || !orderId || !paymentId) return false;
  return safeEqualHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/** Webhook: X-Razorpay-Signature = HMAC-SHA256(raw body, webhook secret). */
export function verifyWebhookSignature(webhookSecret: string, rawBody: string, signature: string | null | undefined) {
  if (!signature) return false;
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

type FetchLike = typeof fetch;

/** Create (or reuse) the Razorpay Order for an unpaid invoice. */
export async function orderForInvoice(db: Db, cfg: RazorpayConfig, invoice: Invoice, f: FetchLike = fetch): Promise<{ orderId: string; amount: number; currency: "INR" }> {
  if (invoice.status !== "issued") throw new Error("This invoice is already paid");
  if (invoice.razorpayOrderId) return { orderId: invoice.razorpayOrderId, amount: invoice.totalPaise, currency: "INR" };
  const res = await f("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64") },
    body: JSON.stringify({ amount: invoice.totalPaise, currency: "INR", receipt: invoice.number, notes: { invoice_id: invoice.id, organization_id: invoice.organizationId } }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!res.ok || !body.id) throw new Error(body.error?.description ?? `Razorpay error ${res.status}`);
  await db.update(schema.invoices).set({ razorpayOrderId: body.id }).where(eq(schema.invoices.id, invoice.id));
  return { orderId: body.id, amount: invoice.totalPaise, currency: "INR" };
}

/** Verified webhook body → invoice paid. Returns what happened (for logs and tests). */
export async function handleRazorpayEvent(db: Db, eventId: string | null, payload: unknown): Promise<{ status: "paid" | "ignored" | "duplicate" | "unknown_invoice"; invoiceId?: string }> {
  const p = (payload ?? {}) as { event?: string; payload?: { payment?: { entity?: Record<string, unknown> }; order?: { entity?: Record<string, unknown> } } };
  const type = String(p.event ?? "");
  const key = eventId?.slice(0, 100) ?? null;
  if (key) {
    const inserted = await db.insert(schema.billingEvents).values({ eventId: key, type }).onConflictDoNothing().returning();
    if (!inserted.length) return { status: "duplicate" };
  }
  try {
    return await applyRazorpayEvent(db, type, p, eventId);
  } catch (err) {
    // Processing failed (we answer 500): forget the event id so Razorpay's retry isn't skipped as a duplicate
    if (key) await db.delete(schema.billingEvents).where(eq(schema.billingEvents.eventId, key)).catch(() => {});
    throw err;
  }
}

async function applyRazorpayEvent(
  db: Db,
  type: string,
  p: { payload?: { payment?: { entity?: Record<string, unknown> }; order?: { entity?: Record<string, unknown> } } },
  eventId: string | null,
): Promise<{ status: "paid" | "ignored" | "duplicate" | "unknown_invoice"; invoiceId?: string }> {
  if (type !== "payment.captured" && type !== "order.paid") return { status: "ignored" };
  const payment = p.payload?.payment?.entity ?? {};
  const order = p.payload?.order?.entity ?? {};
  const notes = (payment.notes ?? order.notes ?? {}) as Record<string, unknown>;
  const orderId = String(payment.order_id ?? order.id ?? "") || null;
  let invoice = typeof notes.invoice_id === "string" && /^[0-9a-f-]{36}$/i.test(notes.invoice_id) ? await db.query.invoices.findFirst({ where: eq(schema.invoices.id, notes.invoice_id) }) : undefined;
  if (!invoice && orderId) invoice = await db.query.invoices.findFirst({ where: eq(schema.invoices.razorpayOrderId, orderId) });
  if (!invoice) return { status: "unknown_invoice" };
  if (typeof payment.amount === "number" && payment.amount !== invoice.totalPaise) return { status: "ignored", invoiceId: invoice.id }; // amount mismatch: never mark paid
  await markInvoicePaid(db, invoice.id, { orderId, paymentId: String(payment.id ?? order.id ?? eventId ?? "webhook") });
  if (eventId) await db.update(schema.billingEvents).set({ organizationId: invoice.organizationId }).where(eq(schema.billingEvents.eventId, eventId.slice(0, 100)));
  return { status: "paid", invoiceId: invoice.id };
}
