"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { btn } from "./ui";
import { confirmDialog, splitQuestion } from "./dialog";
import { tNow } from "@/lib/i18n/client";

/** A form that posts to a server action and shows its result. */
export function ActionForm({ action, submitLabel, children, className }: { action: (f: FormData) => Promise<{ ok: boolean; message?: string; error?: string }>; submitLabel: string; children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          try {
            const r = await action(fd);
            setMsg({ ok: r.ok, text: r.ok ? (r.message ?? tNow("settings.form.saved")) : (r.error ?? tNow("settings.form.failed")) });
            if (r.ok) router.refresh();
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : tNow("settings.form.failed") });
          }
        });
      }}
    >
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${btn.primary} h-10 px-4 text-sm`}>{pending ? tNow("settings.form.saving") : submitLabel}</button>
        {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      </div>
    </form>
  );
}

export function ActionButton({ action, label, confirm, className }: { action: () => Promise<{ ok: boolean; message?: string; error?: string }>; label: string; confirm?: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className={className ?? `${btn.secondary} h-9 px-3 text-[13px]`}
        onClick={async () => {
          if (confirm && !(await confirmDialog({ ...splitQuestion(confirm), confirmLabel: label }))) return;
          start(async () => {
            const r = await action();
            setMsg({ ok: r.ok, text: r.ok ? (r.message ?? tNow("settings.form.done")) : (r.error ?? tNow("settings.form.failed")) });
            if (r.ok) router.refresh();
          });
        }}
      >
        {pending ? tNow("settings.form.working") : label}
      </button>
      {msg && <span role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
    </span>
  );
}
