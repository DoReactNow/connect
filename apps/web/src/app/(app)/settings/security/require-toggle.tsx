"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Switch } from "@/components/switch";
import { remindTwoFactorAction, setRequire2fa, setSessionTimeout } from "../people-actions";
import { confirmDialog } from "@/components/dialog";

export function RequireTwoFactorToggle({ on, missing, meReady }: { on: boolean; missing: number; meReady: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const toggle = async () => {
    const next = !on;
    if (next && !(await confirmDialog({ title: "Require two-step sign-in for everyone?", body: `${missing} ${missing === 1 ? "person hasn’t" : "people haven’t"} set it up yet — they’ll be asked to before they can continue.`, confirmLabel: "Require it" }))) return;
    start(async () => {
      const r = await setRequire2fa(next);
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : r.error });
      if (r.ok) router.refresh();
    });
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-4 border-b border-border py-3.5">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold">Require 2FA for everyone</div>
          <div className="text-[13px] text-text2">
            {missing === 0 ? "Everyone has set it up." : `${missing} ${missing === 1 ? "person hasn’t" : "people haven’t"} set it up yet. `}
            {missing > 0 && (
              <button
                type="button"
                disabled={pending}
                onClick={async () => {
                  if (!(await confirmDialog({ title: "Send a reminder?", body: `To the ${missing} ${missing === 1 ? "person" : "people"} without two-step sign-in. They get it in JD Connect and by email.`, confirmLabel: "Send reminder" }))) return;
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
        <Switch checked={on} label="Require two-step sign-in for everyone" disabled={pending || (!on && !meReady)} onChange={toggle} title={!on && !meReady ? "Set up two-step sign-in for yourself first" : undefined} />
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
      <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
        <div className="min-w-0 flex-1">
          <label htmlFor="session-timeout" className="text-[14px] font-semibold">Session timeout</label>
          <div className="text-[13px] text-text2">Sign out of a browser or phone after this long unused. People sign in again with their email code or password.</div>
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
