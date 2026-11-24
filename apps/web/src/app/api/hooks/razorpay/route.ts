import { getDb } from "@connect/db";
import { handleRazorpayEvent, razorpayConfig, verifyWebhookSignature } from "@connect/db/billing";
import { logError } from "@connect/shared";

export const dynamic = "force-dynamic";

/**
 * Razorpay → Connect webhook (Dashboard → Settings → Webhooks → https://app.jdconnect.in/api/hooks/razorpay,
 * events: payment.captured, order.paid). Verified with RAZORPAY_WEBHOOK_SECRET over the raw body.
 */
export async function POST(req: Request) {
  const cfg = razorpayConfig();
  if (!cfg?.webhookSecret) return Response.json({ ok: false, error: "billing not set up" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 256 * 1024) return Response.json({ ok: false, error: "too large" }, { status: 413 });
  if (!verifyWebhookSignature(cfg.webhookSecret, raw, req.headers.get("x-razorpay-signature"))) return Response.json({ ok: false, error: "bad signature" }, { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  try {
    const r = await handleRazorpayEvent(getDb(), req.headers.get("x-razorpay-event-id"), payload);
    return Response.json({ ok: true, ...r });
  } catch (err) {
    logError("web", "razorpay webhook failed", err);
    return Response.json({ ok: false, error: "server error" }, { status: 500 });
  }
}
