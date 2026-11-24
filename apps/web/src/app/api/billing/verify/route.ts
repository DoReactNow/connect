import { getDb } from "@connect/db";
import { markInvoicePaid, razorpayConfig, verifyPaymentSignature } from "@connect/db/billing";
import { invoiceForViewer } from "@/lib/billing";

export const dynamic = "force-dynamic";

/** Razorpay Checkout success callback → check the payment signature → invoice paid. */
export async function POST(req: Request) {
  const cfg = razorpayConfig();
  if (!cfg) return Response.json({ ok: false, error: "Billing not set up" }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { invoiceId?: string; razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string };
  const v = await invoiceForViewer(String(b.invoiceId ?? ""), { ownerOnly: true });
  if (!v) return Response.json({ ok: false, error: "Invoice not found" }, { status: 404 });
  if (!v.inv.razorpayOrderId || v.inv.razorpayOrderId !== b.razorpay_order_id) return Response.json({ ok: false, error: "Order doesn't match this invoice" }, { status: 400 });
  if (!verifyPaymentSignature(cfg.keySecret, b.razorpay_order_id!, String(b.razorpay_payment_id ?? ""), b.razorpay_signature)) return Response.json({ ok: false, error: "Payment signature didn't match" }, { status: 400 });
  await markInvoicePaid(getDb(), v.inv.id, { orderId: b.razorpay_order_id!, paymentId: b.razorpay_payment_id! });
  return Response.json({ ok: true });
}
