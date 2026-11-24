"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { catchUpAction, dismissCatchUpAction, markThreadReadAction, setDigestAction, snoozeAction, weekAction } from "@/app/(app)/home-actions";
import { Icon } from "../icons";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { btn } from "../ui";
import { useTimePrefs } from "../time-prefs";
import { fmtTime } from "@/lib/time-format";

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

/**
 * "AI summary": asks Claude for a catch-up of the unread messages and shows it in place. With `auto` (AI switched on
 * and set up) it runs by itself, like the design board; the result is kept for the browser tab so Home doesn't ask
 * again on every visit until there are new messages (`version`).
 */
export function CatchUpSummary({ conversationId, threadRootId, enabled, auto = false, version = "" }: { conversationId: string; threadRootId?: string; enabled: boolean; auto?: boolean; version?: string }) {
  const cacheKey = `catchup:${conversationId}:${threadRootId ?? ""}:${version}`;
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(false);
  const ask = () =>
    start(async () => {
      const r = await catchUpAction(conversationId, threadRootId);
      const v = r.ok ? { ok: true, text: r.text } : { ok: false, text: r.message };
      setRes(v);
      if (r.ok) try { sessionStorage.setItem(cacheKey, r.text); } catch { /* private mode */ }
    });
  useEffect(() => {
    if (!enabled || !auto || asked.current) return;
    asked.current = true;
    let cached: string | null = null;
    try { cached = sessionStorage.getItem(cacheKey); } catch { /* private mode */ }
    if (cached) setRes({ ok: true, text: cached });
    else ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, auto, cacheKey]);
  if (!enabled) return null;
  if (auto && !res) return <p className="text-[13px] text-muted" aria-live="polite">{pending ? "Summarising…" : ""}</p>;
  if (auto && res?.ok)
    return (
      <div className="flex flex-col gap-2" aria-live="polite">
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-brand-text"><Icon name="star" size={11} strokeWidth={2} />AI summary</span>
        <p title={res.text} className="line-clamp-2 text-[13px] leading-[19px] text-text">{res.text}</p>
      </div>
    );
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
          onClick={ask}
          className={`${btn.secondary} ${sm}`}
        >
          <Icon name="star" size={13} strokeWidth={2} />{pending ? "Summarising…" : "AI summary"}
        </button>
      )}
    </div>
  );
}

/** Catch up card ✕ — hides it until the channel has newer messages. */
export function DismissCatchUp({ conversationId, name, lastMessageAt }: { conversationId: string; name: string; lastMessageAt: number }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => dismissCatchUpAction(conversationId, lastMessageAt))} aria-label={`Dismiss summary for ${name}`} title="Dismiss"
      className="inline-flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[7px] text-text2 hover:bg-hover hover:text-text">
      <Icon name="x" size={14} />
    </button>
  );
}

/** "Decline" on an approval (a task waiting for my review): send it back with what needs changing. */
export function DeclineButton({ taskId, title }: { taskId: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await setStatusAction(taskId, "in_progress", reason.trim());
      if (!r.ok) return setErr(r.error);
      setOpen(false);
      router.refresh();
    });
  return (
    <span className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${btn.secondary} ${sm}`}>Decline</button>
      {open && (
        <span className="absolute left-0 z-20 mt-1 flex w-[300px] flex-col gap-2 rounded-xl border border-border bg-raised p-3 shadow-overlay">
          <label htmlFor={`dec-${taskId}`} className="text-[12px] font-semibold">What needs changing on “{title}”?</label>
          <textarea id={`dec-${taskId}`} autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            className="rounded-md border border-border2 bg-surface px-2.5 py-2 text-[13px] text-text outline-none focus:border-brand focus:ring-[3px] focus:ring-tint" />
          {err && <span role="alert" className="text-[12px] text-danger">{err}</span>}
          <span className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setOpen(false)} className={`${btn.ghost} ${sm}`}>Cancel</button>
            <button type="button" disabled={!reason.trim() || pending} onClick={send} className={`${btn.primary} ${sm}`}><Icon name="reply" size={14} strokeWidth={2} />Send back</button>
          </span>
        </span>
      )}
    </span>
  );
}

type Day = Awaited<ReturnType<typeof weekAction>>[number];

/** Home → This week: 7 days from the person's week start (Mon or Sun) with ‹ › to move a week, dots for tasks due; click a day to list its tasks. */
export function WeekStrip({ initial, tz, overdue = [] }: { initial: Day[]; tz: string; overdue?: Day["tasks"] }) {
  const { clock } = useTimePrefs();
  const [offset, setOffset] = useState(0);
  const [days, setDays] = useState(initial);
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const keyOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
  const [sel, setSel] = useState<string>(() => (initial.some((d) => keyOf(d.start) === todayKey) ? todayKey : keyOf(initial[0]?.start ?? new Date().toISOString())));
  const [pending, start] = useTransition();
  const go = (n: number) =>
    start(async () => {
      const next = offset + n;
      const d = await weekAction(next);
      setOffset(next);
      setDays(d);
      setSel(d.some((x) => keyOf(x.start) === todayKey) ? todayKey : keyOf(d[0]?.start ?? new Date().toISOString()));
    });
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, ...o }).format(new Date(iso));
  const day = days.find((d) => keyOf(d.start) === sel);
  const now = Date.now();
  // Today also lists what's overdue from before (design: "Overdue · Fix mobile nav overflow")
  const extra = offset === 0 && sel === todayKey ? overdue.filter((o) => !(day?.tasks ?? []).some((t) => t.id === o.id)) : [];
  const list = [...extra, ...(day?.tasks ?? [])].sort((a, b) => Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)) || (a.dueAt ?? "").localeCompare(b.dueAt ?? ""));
  const open = list.filter((t) => !t.completedAt).length;
  return (
    <section className="rounded-2xl border border-border bg-surface p-[18px] pb-3.5" aria-labelledby="wk-h">
      <div className="mb-3 flex items-center">
        <h2 id="wk-h" className="flex-1 text-[15px] leading-[22px] font-bold">{offset === 0 ? "This week" : offset === 1 ? "Next week" : offset === -1 ? "Last week" : `Week of ${f(days[0]!.start, { day: "numeric", month: "short" })}`}</h2>
        <button type="button" disabled={pending} onClick={() => go(-1)} aria-label="Previous week" className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-text2 hover:bg-hover"><Icon name="right" size={15} className="rotate-180" /></button>
        <button type="button" disabled={pending} onClick={() => go(1)} aria-label="Next week" className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-text2 hover:bg-hover"><Icon name="right" size={15} /></button>
      </div>
      <div className={`mb-3.5 grid grid-cols-7 gap-0.5 text-center ${pending ? "opacity-60" : ""}`}>
        {days.map((d) => {
          const k = keyOf(d.start);
          const on = k === sel;
          const isToday = k === todayKey;
          return (
            <button key={d.start} type="button" onClick={() => setSel(k)} aria-pressed={on} aria-label={`${f(d.start, { weekday: "long", day: "numeric" })}, ${d.count} tasks due`}
              className={`flex flex-col items-center gap-1 rounded-[10px] py-2 ${on ? "bg-brand text-on-brand" : isToday ? "text-brand-text shadow-[inset_0_0_0_1px_var(--c-brand)] hover:bg-hover" : "text-text hover:bg-hover"}`}>
              <span className={`text-[11px] font-semibold ${on ? "text-on-brand" : "text-text2"}`}>{f(d.start, { weekday: "short" })}</span>
              <span className="tnum text-[15px] font-bold">{f(d.start, { day: "numeric" })}</span>
              <span className="flex h-[5px] gap-0.5">{Array.from({ length: Math.min(d.count, 3) }).map((_, i) => <span key={i} className={`h-[5px] w-[5px] rounded-full ${on ? "bg-on-brand" : "bg-brand"}`} />)}</span>
            </button>
          );
        })}
      </div>
      <div className="mb-1 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{sel === todayKey ? "Today" : day ? f(day.start, { weekday: "short", day: "numeric", month: "short" }) : ""} · {open} due</div>
      {list.slice(0, 6).map((t) => {
        const late = !t.completedAt && t.dueAt && Date.parse(t.dueAt) < now;
        const label = t.completedAt ? "Done" : late ? "Overdue" : t.dueAllDay || !t.dueAt ? "All day" : fmtTime(t.dueAt, clock, tz);
        return (
          <Link key={t.id} href={`/tasks?t=${t.key}`} className="flex items-center gap-2.5 border-t border-border py-[7px] hover:text-brand-text">
            <span className={`tnum w-[60px] flex-none text-[12px] font-semibold ${late ? "text-danger" : t.completedAt ? "text-success" : "text-text2"}`}>{label}</span>
            <span className={`min-w-0 flex-1 truncate text-[13px] font-semibold ${t.completedAt ? "text-text2 line-through" : ""}`}>{t.title}</span>
          </Link>
        );
      })}
      {!list.length && <p className="border-t border-border py-2 text-[13px] text-muted">Nothing due{sel === todayKey ? " today" : ""}.</p>}
    </section>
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
