"use client";

import { useState, useTransition } from "react";
import { requestAccountDeletionAction } from "@/app/account-actions";

/** "Delete my account" button + confirm step (Settings → Profile and the public /delete-account page). */
export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 h-9 rounded-lg border border-danger px-3 text-[13px] font-semibold text-danger hover:bg-danger-tint">
        Delete my account…
      </button>
    );
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger-tint/40 p-4">
      <p className="text-[13px] text-text">
        You’ll be signed out everywhere and switched off in every organisation straight away. Your admin then removes your
        personal data (name, email, password, phones, profile) — or it happens automatically after 30 days. Messages and
        tasks you wrote stay with your company, shown as “Deleted user”.
      </p>
      <label className="text-[13px] font-semibold" htmlFor="del-reason">Why are you leaving? <span className="font-normal text-muted">(optional, shown to your admin)</span></label>
      <textarea id="del-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} className="rounded-lg border border-border bg-surface p-2 text-[14px] text-text" />
      <label className="text-[13px] font-semibold" htmlFor="del-confirm">Type your email to confirm: <span className="font-normal">{email}</span></label>
      <input id="del-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="h-9 rounded-lg border border-border bg-surface px-2 text-[14px] text-text" />
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending || typed.trim().toLowerCase() !== email.toLowerCase()}
          onClick={() => start(async () => {
            const r = await requestAccountDeletionAction(reason.trim() || undefined);
            if (r.ok) window.location.href = "/sign-in?deleted=1";
            else setError(r.error);
          })}
          className="h-9 rounded-lg bg-danger px-3 text-[13px] font-semibold text-white disabled:opacity-50">
          {pending ? "Deleting…" : "Delete my account"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg px-3 text-[13px] font-semibold text-text2 hover:bg-hover">Cancel</button>
      </div>
    </div>
  );
}
