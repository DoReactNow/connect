"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setRequire2fa } from "../people-actions";

export function RequireTwoFactorToggle({ on, missing, meReady }: { on: boolean; missing: number; meReady: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const toggle = () => {
    const next = !on;
    if (next && !window.confirm(`Require two-step sign-in for everyone? ${missing} ${missing === 1 ? "person hasn’t" : "people haven’t"} set it up yet — they’ll be asked to before they can continue.`)) return;
    start(async () => {
      const r = await setRequire2fa(next);
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : r.error });
      if (r.ok) router.refresh();
    });
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-4 py-2">
        <div>
          <div className="font-semibold">Require two-step sign-in for everyone</div>
          <div className="text-[13px] text-text2">
            {missing === 0 ? "Everyone has set it up." : `${missing} ${missing === 1 ? "person hasn’t" : "people haven’t"} set it up yet.`}
            {!meReady && !on && " Set it up for yourself first."}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Require two-step sign-in for everyone"
          disabled={pending || (!on && !meReady)}
          onClick={toggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-brand" : "bg-border2"}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>
      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
