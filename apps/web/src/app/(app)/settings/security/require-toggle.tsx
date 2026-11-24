"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { remindTwoFactorAction, setRequire2fa, setSessionTimeout } from "../people-actions";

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
            {missing === 0 ? "Everyone has set it up." : `${missing} ${missing === 1 ? "person hasn’t" : "people haven’t"} set it up yet. `}
            {missing > 0 && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(`Send a reminder to the ${missing} ${missing === 1 ? "person" : "people"} without two-step sign-in? They get it in Connect and by email.`)) return;
                  start(async () => {
                    const r = await remindTwoFactorAction();
                    setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Sent.") : r.error });
                  });
                }}
                className="font-semibold text-brand-text hover:underline disabled:opacity-50"
              >
                Remind them
              </button>
            )}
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

const TIMEOUTS = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
  { days: 30, label: "30 days (default)" },
];

/** Security → Sessions: sign people out of a device they haven't used for this long. */
export function SessionTimeout({ days }: { days: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <div>
          <label htmlFor="session-timeout" className="font-semibold">Session timeout</label>
          <div className="text-[13px] text-text2">Sign people out of a browser or phone they haven’t used for this long. They sign in again with their email code or password.</div>
        </div>
        <select
          id="session-timeout"
          value={days}
          disabled={pending}
          onChange={(e) => {
            const next = Number(e.target.value);
            start(async () => {
              const r = await setSessionTimeout(next);
              setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : r.error });
              if (r.ok) router.refresh();
            });
          }}
          className="h-9 rounded-[10px] border border-border2 bg-surface px-2 text-[13px]"
        >
          {TIMEOUTS.map((t) => <option key={t.days} value={t.days}>{t.label}</option>)}
        </select>
      </div>
      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
