"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { catchUpAction, markThreadReadAction, setDigestAction, snoozeAction } from "@/app/(app)/home-actions";
import { Icon } from "../icons";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { btn } from "../ui";

/** "Search or jump to… ⌘K" — opens the command palette. */
export function PaletteButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("connect:palette"))}
      className={`${btn.secondary} h-[38px] w-full justify-start gap-2 px-3.5 text-[13px] font-medium text-muted sm:min-w-[240px] sm:w-auto`}
    >
      <Icon name="search" size={16} />
      <span>Search or jump to…</span>
      <span className="flex-1" />
      <kbd className="font-sans text-[11px] font-semibold text-text2">⌘K</kbd>
    </button>
  );
}

const sm = "h-[30px] gap-1.5 px-2.5 text-[12px]";

export function SnoozeMenu({ itemKey }: { itemKey: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const pick = (v: "1h" | "3h" | "tomorrow") => start(async () => { setOpen(false); await snoozeAction(itemKey, v); });
  return (
    <span className="relative">
      <button type="button" disabled={pending} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${btn.ghost} ${sm}`}>
        <Icon name="clock" size={14} strokeWidth={2} /> Snooze
      </button>
      {open && (
        <span role="menu" className="absolute left-0 z-20 mt-1 flex w-40 flex-col rounded-md border border-border bg-raised py-1 shadow-overlay">
          {([["1h", "For 1 hour"], ["3h", "For 3 hours"], ["tomorrow", "Until tomorrow"]] as const).map(([v, label]) => (
            <button key={v} role="menuitem" type="button" onClick={() => pick(v)} className="px-3 py-1.5 text-left text-[13px] hover:bg-hover">{label}</button>
          ))}
        </span>
      )}
    </span>
  );
}

export function MarkDoneButton({ taskId, label = "Mark done", approve = false }: { taskId: string; label?: string; approve?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => { const r = await setStatusAction(taskId, "done"); if (!r.ok) setErr(r.error); else router.refresh(); })}
        className={`${btn.primary} ${sm}`}
      >
        <Icon name="check" size={14} strokeWidth={2} /> {approve ? "Approve" : label}
      </button>
      {err && <span role="alert" className="text-[12px] text-danger">{err}</span>}
    </>
  );
}

export function TaskCheck({ taskId, done, title }: { taskId: string; done: boolean; title: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(done);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={`${on ? "Reopen" : "Complete"} ${title}`}
      disabled={pending}
      onClick={() => start(async () => { const next = !on; setOn(next); const r = await setStatusAction(taskId, next ? "done" : "todo"); if (!r.ok) setOn(!next); router.refresh(); })}
      className={`flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full ${on ? "bg-success text-white" : "shadow-[inset_0_0_0_1.5px_var(--c-border2)] hover:shadow-[inset_0_0_0_1.5px_var(--c-brand)]"}`}
    >
      {on && <Icon name="check" size={12} strokeWidth={3} />}
    </button>
  );
}

export function ThreadReadButton({ rootId }: { rootId: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => markThreadReadAction(rootId))} className="text-[12px] font-semibold text-text2 hover:text-text">
      Mark read
    </button>
  );
}

/** "AI summary" button: asks Claude for a catch-up of the unread messages, shows it in place. */
export function CatchUpSummary({ conversationId, threadRootId, enabled }: { conversationId: string; threadRootId?: string; enabled: boolean }) {
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!enabled) return null;
  return (
    <div className="mt-2">
      {res ? (
        <div className={`rounded-md p-2.5 text-[13px] leading-5 ${res.ok ? "bg-tint text-text" : "bg-warn-tint text-warning"}`} aria-live="polite">
          {res.ok && <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-brand-text"><Icon name="star" size={11} strokeWidth={2} />AI summary · check the messages for details</span>}
          {res.text}
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { const r = await catchUpAction(conversationId, threadRootId); setRes(r.ok ? { ok: true, text: r.text } : { ok: false, text: r.message }); })}
          className={`${btn.secondary} ${sm}`}
        >
          <Icon name="star" size={13} strokeWidth={2} />{pending ? "Summarising…" : "AI summary"}
        </button>
      )}
    </div>
  );
}

/** Home → Daily digest card (design board Home): switch + In app / Email chips. */
export function DigestCard({ prefs }: { prefs: { dailyDigest: boolean; digestInApp: boolean; digestEmail: boolean } }) {
  const [p, setP] = useState(prefs);
  const [pending, start] = useTransition();
  const save = (patch: Partial<typeof prefs>) => {
    const next = { ...p, ...patch };
    if (!next.digestInApp && !next.digestEmail) return; // keep at least one way to get it
    setP(next);
    start(() => setDigestAction(patch));
  };
  const chip = (on: boolean, label: string, key: "digestInApp" | "digestEmail") => (
    <button type="button" aria-pressed={on} disabled={!p.dailyDigest || pending} onClick={() => save({ [key]: !on })}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold disabled:opacity-50 ${on ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
      {on && <Icon name="check" size={12} strokeWidth={2.4} />}{label}
    </button>
  );
  return (
    <section className="rounded-2xl border border-border bg-surface p-[18px]">
      <label className="flex cursor-pointer items-start gap-3">
        <span className="flex-1">
          <span className="block text-[15px] font-bold">Daily digest</span>
          <span className="mt-0.5 block text-[13px] text-text2">A summary of what needs you, tasks due and unread channels, every weekday at 9:00 AM your time.</span>
        </span>
        <button type="button" role="switch" aria-checked={p.dailyDigest} aria-label="Daily digest" disabled={pending} onClick={() => save({ dailyDigest: !p.dailyDigest })}
          className={`flex h-5 w-9 flex-none rounded-full p-0.5 transition-colors ${p.dailyDigest ? "justify-end bg-brand" : "justify-start bg-border2"}`}>
          <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
        </button>
      </label>
      <div className="mt-3.5 flex gap-1.5">{chip(p.digestInApp, "In app", "digestInApp")}{chip(p.digestEmail, "Email", "digestEmail")}</div>
    </section>
  );
}
