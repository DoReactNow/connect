import { getDb } from "@connect/db";
import { orderForInvoice, razorpayConfig } from "@connect/db/billing";
import { logError } from "@connect/shared";
import { invoiceForViewer } from "@/lib/billing";

export const dynamic = "force-dynamic";

/** Start Razorpay Checkout for one unpaid invoice (organisation owner). */
export async function POST(req: Request) {
  const cfg = razorpayConfig();
  if (!cfg) return Response.json({ ok: false, error: "Billing not set up" }, { status: 503 });
  const { invoiceId } = (await req.json().catch(() => ({}))) as { invoiceId?: string };
  const v = await invoiceForViewer(String(invoiceId ?? ""), { ownerOnly: true });
  if (!v) return Response.json({ ok: false, error: "Invoice not found" }, { status: 404 });
  if (v.inv.status !== "issued") return Response.json({ ok: false, error: "This invoice is already paid" }, { status: 409 });
  try {
    const o = await orderForInvoice(getDb(), cfg, v.inv);
    return Response.json({
      ok: true, keyId: cfg.keyId, orderId: o.orderId, amount: o.amount, currency: o.currency,
      name: "JD Connect", description: `Invoice ${v.inv.number}`, prefill: { name: v.user.name ?? "", email: v.inv.buyer.email ?? v.user.email },
    });
  } catch (err) {
    logError("web", "razorpay order failed", err, { invoiceId: v.inv.id });
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "Razorpay error" }, { status: 502 });
  }
}
