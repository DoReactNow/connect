"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn } from "@/components/ui";

type RazorpayCtor = new (o: Record<string, unknown>) => { open: () => void; on: (e: string, f: (r: unknown) => void) => void };

function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay didn't load")));
    s.onerror = () => reject(new Error("Couldn't load Razorpay Checkout"));
    document.body.appendChild(s);
  });
}

/** "Pay now": Razorpay Checkout (UPI, cards, netbanking) for one invoice. The server verifies the payment. */
export function PayButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy: boolean; msg?: string; ok?: boolean }>({ busy: false });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={state.busy}
        className={`${btn.primary} h-8 px-3 text-[13px]`}
        onClick={async () => {
          setState({ busy: true });
          try {
            const r = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invoiceId }) });
            const o = (await r.json()) as { ok: boolean; error?: string; keyId: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> };
            if (!o.ok) throw new Error(o.error ?? "Couldn't start the payment");
            const Razorpay = await loadCheckout();
            const rz = new Razorpay({
              key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: o.prefill,
              theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--c-brand").trim() || undefined },
              handler: async (resp: Record<string, string>) => {
                const v = await fetch("/api/billing/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invoiceId, ...resp }) });
                const vo = (await v.json()) as { ok: boolean; error?: string };
                setState({ busy: false, ok: vo.ok, msg: vo.ok ? "Paid — thank you." : (vo.error ?? "We couldn't confirm the payment yet; it will update when Razorpay tells us.") });
                router.refresh();
              },
              modal: { ondismiss: () => setState({ busy: false }) },
            });
            rz.on("payment.failed", () => setState({ busy: false, ok: false, msg: "Payment failed — nothing was charged. Try again." }));
            rz.open();
          } catch (err) {
            setState({ busy: false, ok: false, msg: err instanceof Error ? err.message : "Failed" });
          }
        }}
      >
        {state.busy ? "Opening…" : "Pay now"}
      </button>
      {state.msg && <span role="status" className={`text-[13px] ${state.ok ? "text-success" : "text-danger"}`}>{state.msg}</span>}
    </span>
  );
}
