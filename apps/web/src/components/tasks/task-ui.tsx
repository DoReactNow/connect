"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { RealtimeEvent } from "@connect/shared";
import type { TaskRow } from "@connect/db/tasks";
import { useRealtime } from "../realtime-provider";
import { fmtTime, type Clock } from "@/lib/time-format";
import { langNow, tNow, useT } from "@/lib/i18n/client";
import { dateLocale, type TKey } from "@/lib/i18n/core";

// `label` follows the interface language (Settings → Appearance → Language) each time it's read.
const lbl = (key: string, cls: string) => ({ get label() { return tNow(key as TKey); }, cls });
export const STATUS: Record<string, { label: string; cls: string }> = {
  todo: lbl("tasks.status.todo", "bg-hover text-text2"),
  in_progress: lbl("tasks.status.in_progress", "bg-info-tint text-info"),
  in_review: lbl("tasks.status.in_review", "bg-warn-tint text-warning"),
  done: lbl("tasks.status.done", "bg-success-tint text-success"),
  blocked: lbl("tasks.status.blocked", "bg-danger-tint text-danger"),
};
export const STATUS_ORDER = ["todo", "in_progress", "in_review", "blocked", "done"] as const;
export const PRIORITY: Record<string, { label: string; cls: string }> = {
  urgent: lbl("tasks.priority.urgent", "text-danger"),
  high: lbl("tasks.priority.high", "text-danger"),
  medium: lbl("tasks.priority.medium", "text-warning"),
  low: lbl("tasks.priority.low", "text-muted"),
  none: { label: "—", cls: "text-muted" },
};

export interface TPerson {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
}
export interface TProject {
  id: string;
  name: string;
  color: string;
  visibility: string;
  teamId: string | null;
  archived: boolean;
  channelId: string | null;
}
interface Ctx {
  me: TPerson;
  tz: string;
  prefix: string;
  role: string;
  people: Map<string, TPerson>;
  projects: TProject[];
  teams: { id: string; name: string }[];
  openTask: (key: string | null) => void;
  version: number; // bumps when any task changes (views refetch)
  refresh: () => void; // refetch now (after an inline edit; realtime also bumps `version`)
}
const TaskCtx = createContext<Ctx | null>(null);
export function useTasks() {
  const c = useContext(TaskCtx);
  if (!c) throw new Error("useTasks outside TaskProvider");
  return c;
}

export function TaskProvider(props: { me: TPerson; tz: string; prefix: string; role: string; people: TPerson[]; projects: TProject[]; teams: { id: string; name: string }[]; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { socket } = useRealtime();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!socket) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const on = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => setVersion((v) => v + 1), 400);
    };
    socket.on(RealtimeEvent.TaskChanged, on);
    socket.on("connect", on);
    return () => {
      socket.off(RealtimeEvent.TaskChanged, on);
      socket.off("connect", on);
    };
  }, [socket]);
  const people = useMemo(() => new Map(props.people.map((p) => [p.id, p])), [props.people]);
  const openTask = (key: string | null) => {
    const p = new URLSearchParams(sp.toString());
    if (key) p.set("t", key);
    else p.delete("t");
    const qs = p.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  };
  return <TaskCtx.Provider value={{ ...props, people, openTask, version, refresh: () => setVersion((v) => v + 1) }}>{props.children}</TaskCtx.Provider>;
}

/** Fetch a task list; refetches when tasks change. */
export function useTaskList(query: string) {
  const { version } = useTasks();
  const [tasks, setTasks] = useState<TaskRow[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void fetch(`/api/tasks?${query}`, { cache: "no-store" }).then(async (r) => {
      if (r.ok && live) setTasks(((await r.json()) as { tasks: TaskRow[] }).tasks);
    });
    return () => {
      live = false;
    };
  }, [query, version, tick]);
  return { tasks, reload: () => setTick((t) => t + 1), setTasks };
}

/** Day boundaries in the viewer's time zone. */
export function dayKey(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function fmtDue(iso: string | null, allDay: boolean, tz: string, done = false, clock: Clock = "12h") {
  if (!iso) return { text: "", late: false, today: false };
  const d = new Date(iso);
  const now = new Date();
  const dk = dayKey(d, tz);
  const today = dayKey(now, tz);
  const tomorrow = dayKey(new Date(now.getTime() + 86400000), tz);
  const locale = dateLocale(langNow());
  const time = allDay ? "" : ` ${fmtTime(d, clock, tz, locale)}`;
  const late = !done && d.getTime() < now.getTime();
  if (late) {
    const days = Math.floor((Date.parse(today) - Date.parse(dk)) / 86400000);
    return { text: days >= 1 ? tNow("tasks.dueOverdueDays", { count: days }) : tNow("tasks.dueOverdue", { time }), late: true, today: dk === today };
  }
  if (dk === today) return { text: tNow("tasks.dueToday", { time }), late: false, today: true };
  if (dk === tomorrow) return { text: tNow("tasks.dueTomorrow", { time }), late: false, today: false };
  return { text: `${d.toLocaleDateString(locale, { timeZone: tz, weekday: "short", day: "numeric", month: "short" })}${time}`, late: false, today: false };
}

/** "YYYY-MM-DDTHH:mm" of an instant in `tz` (for <input type="datetime-local">). */
export function toLocalInput(iso: string | null, tz: string, allDay = false) {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)?.value;
  return allDay ? `${g("year")}-${g("month")}-${g("day")}` : `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.todo!;
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold ${s.cls}`}>{s.label}</span>;
}

/** Avatar colours (token tints) — same hash as components/home/avatar.tsx, so a person looks the same everywhere. */
const FACE_TONES = ["bg-brand-100 text-brand-800", "bg-success-tint text-success", "bg-warn-tint text-warning", "bg-info-tint text-info", "bg-danger-tint text-danger"];
const hash = (s: string) => s.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
export const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

export function Face({ id, name, size = 22, ring = false }: { id: string; name: string; size?: number; ring?: boolean }) {
  // Photo when the person has one (people come from the task screens' context; outside it, initials)
  const image = useContext(TaskCtx)?.people.get(id)?.image;
  if (image) {
    // eslint-disable-next-line @next/next/no-img-element -- signed-in avatar route, already small
    return <img src={image} alt="" title={name} loading="lazy" referrerPolicy="no-referrer" draggable={false} className={`flex-none rounded-full bg-well object-cover ${ring ? "ring-2 ring-surface" : ""}`} style={{ width: size, height: size }} />;
  }
  return (
    <span title={name} aria-hidden className={`inline-flex flex-none items-center justify-center rounded-full font-bold ${FACE_TONES[hash(id) % FACE_TONES.length]} ${ring ? "ring-2 ring-surface" : ""}`} style={{ width: size, height: size, fontSize: Math.max(9, size * 0.4) }}>
      {initials(name)}
    </span>
  );
}

export function Faces({ ids, size = 22 }: { ids: string[]; size?: number }) {
  const { people } = useTasks();
  return (
    <span className="inline-flex -space-x-1.5">
      {ids.slice(0, 3).map((id) => <Face key={id} id={id} name={people.get(id)?.name ?? "?"} size={size} ring />)}
      {ids.length > 3 && <span className="pl-2 text-[11px] text-muted">+{ids.length - 3}</span>}
    </span>
  );
}

/** Avatar + first name (+N) — the design's "person" cell. */
export function PersonCell({ ids, size = 22 }: { ids: string[]; size?: number }) {
  const { people } = useTasks();
  const t = useT();
  if (!ids.length) return <span className="text-[13px] text-muted">{t("tasks.unassigned")}</span>;
  const p = people.get(ids[0]!);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Face id={ids[0]!} name={p?.name ?? "?"} size={size} />
      <span className="truncate text-[13px] font-medium text-text">{p?.name ?? t("tasks.someone")}</span>
      {ids.length > 1 && <span className="tnum flex-none text-[12px] text-muted">+{ids.length - 1}</span>}
    </span>
  );
}

/** Label chip colour: a stable hash of the name onto the token tints (design: bug = red, copy = amber…). */
const LABEL_TONES = ["bg-tint text-brand-text", "bg-info-tint text-info", "bg-warn-tint text-warning", "bg-danger-tint text-danger", "bg-success-tint text-success", "bg-hover text-text2"];
const KNOWN_LABELS: Record<string, number> = { bug: 3, frontend: 1, copy: 2, design: 0, billing: 4, gtm: 0, legal: 5, mobile: 5, urgent: 3 };
export const labelTone = (l: string) => LABEL_TONES[KNOWN_LABELS[l] ?? hash(l) % LABEL_TONES.length]!;
export function LabelChip({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <span className={`inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold whitespace-nowrap ${labelTone(label)}`}>
      {label}
      {onRemove && <button type="button" onClick={onRemove} aria-label={tNow("tasks.removeLabel", { label })} className="opacity-70 hover:opacity-100">✕</button>}
    </span>
  );
}

/** Status dot colour (board columns, list groups, calendar). */
export const STATUS_DOT: Record<string, string> = { todo: "bg-offline", in_progress: "bg-info", in_review: "bg-away", blocked: "bg-danger", done: "bg-online" };

/** A button that opens a small menu/listbox below it; closes on outside click or Escape. */
export function Popover({ button, label, children, align = "left", width = 200, className = "" }: { button: (open: boolean) => React.ReactNode; label: string; children: (close: () => void) => React.ReactNode; align?: "left" | "right"; width?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return (
    <span ref={ref} className={`relative inline-flex ${className}`}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)} className="inline-flex w-full min-w-0 items-center">
        {button(open)}
      </button>
      {open && (
        <span role="listbox" aria-label={label} className={`absolute top-full z-30 mt-1 flex max-h-[320px] flex-col overflow-y-auto rounded-xl border border-border bg-raised p-1.5 shadow-overlay ${align === "right" ? "right-0" : "left-0"}`} style={{ width }}>
          {children(() => setOpen(false))}
        </span>
      )}
    </span>
  );
}

/** One option row in a Popover. */
export function MenuItem({ on, onClick, children, danger }: { on?: boolean; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button type="button" role="option" aria-selected={Boolean(on)} onClick={onClick} className={`flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${danger ? "text-danger" : "text-text"} ${on ? "bg-hover" : "hover:bg-hover"}`}>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {on && <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-none text-brand-text"><path d="M20 6 9 17l-5-5" /></svg>}
    </button>
  );
}

/** "4h 30m" from minutes. */
export function fmtMinutes(m: number | null | undefined) {
  if (m == null) return "";
  const h = Math.floor(m / 60), r = m % 60;
  return h && r ? `${h}h ${r}m` : h ? `${h}h` : `${r}m`;
}
/** "4h 30m", "4.5h", "90m", "2" (hours) → minutes. */
export function parseMinutes(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60);
  const h = t.match(/(\d+(?:\.\d+)?)\s*h/), m = t.match(/(\d+)\s*m/);
  if (!h && !m) return null;
  return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
}
