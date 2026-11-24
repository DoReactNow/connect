"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { catchUpAction, markThreadReadAction, snoozeAction } from "@/app/(app)/home-actions";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { btn } from "../ui";

/** "Search or jump to… ⌘K" — opens the command palette. */
export function PaletteButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("connect:palette"))}
      className={`${btn.secondary} h-9 w-full justify-between px-3 text-[13px] font-medium text-text2 sm:w-64`}
    >
      <span>Search or jump to…</span>
      <kbd className="rounded bg-well px-1.5 text-[11px] font-semibold text-muted">⌘K</kbd>
    </button>
  );
}

const sm = "h-7 px-2.5 text-[12px]";

export function SnoozeMenu({ itemKey }: { itemKey: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const pick = (v: "1h" | "3h" | "tomorrow") => start(async () => { setOpen(false); await snoozeAction(itemKey, v); });
  return (
    <span className="relative">
      <button type="button" disabled={pending} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${btn.ghost} ${sm} text-text2`}>
        ⏰ Snooze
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
        ✓ {approve ? "Approve" : label}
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
    <input
      type="checkbox"
      aria-label={`${on ? "Reopen" : "Complete"} ${title}`}
      checked={on}
      disabled={pending}
      onChange={() => start(async () => { const next = !on; setOn(next); const r = await setStatusAction(taskId, next ? "done" : "todo"); if (!r.ok) setOn(!next); router.refresh(); })}
      className="h-4 w-4 shrink-0 accent-[var(--c-brand)]"
    />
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
          {res.ok && <span className="mb-0.5 block text-[11px] font-bold tracking-wide text-brand-text uppercase">✦ AI summary · check the messages for details</span>}
          {res.text}
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { const r = await catchUpAction(conversationId, threadRootId); setRes(r.ok ? { ok: true, text: r.text } : { ok: false, text: r.message }); })}
          className={`${btn.secondary} ${sm}`}
        >
          {pending ? "Summarising…" : "✦ AI summary"}
        </button>
      )}
    </div>
  );
}
