"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { RealtimeEvent } from "@connect/shared";
import type { TaskRow } from "@connect/db/tasks";
import { useRealtime } from "../realtime-provider";

export const STATUS: Record<string, { label: string; cls: string }> = {
  todo: { label: "To do", cls: "bg-hover text-text2" },
  in_progress: { label: "In progress", cls: "bg-info-tint text-info" },
  in_review: { label: "In review", cls: "bg-warn-tint text-warning" },
  done: { label: "Done", cls: "bg-success-tint text-success" },
  blocked: { label: "Blocked", cls: "bg-danger-tint text-danger" },
};
export const STATUS_ORDER = ["todo", "in_progress", "in_review", "blocked", "done"] as const;
export const PRIORITY: Record<string, { label: string; cls: string }> = {
  urgent: { label: "Urgent", cls: "text-danger" },
  high: { label: "High", cls: "text-danger" },
  medium: { label: "Medium", cls: "text-warning" },
  low: { label: "Low", cls: "text-muted" },
  none: { label: "—", cls: "text-muted" },
};

export interface TPerson {
  id: string;
  name: string;
  email: string;
  role: string;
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
  return <TaskCtx.Provider value={{ ...props, people, openTask, version }}>{props.children}</TaskCtx.Provider>;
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

export function fmtDue(iso: string | null, allDay: boolean, tz: string, done = false) {
  if (!iso) return { text: "", late: false, today: false };
  const d = new Date(iso);
  const now = new Date();
  const dk = dayKey(d, tz);
  const today = dayKey(now, tz);
  const tomorrow = dayKey(new Date(now.getTime() + 86400000), tz);
  const time = allDay ? "" : ` ${d.toLocaleTimeString("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" })}`;
  const late = !done && d.getTime() < now.getTime();
  if (late) {
    const days = Math.floor((Date.parse(today) - Date.parse(dk)) / 86400000);
    return { text: days >= 1 ? `Overdue ${days}d` : `Overdue${time}`, late: true, today: dk === today };
  }
  if (dk === today) return { text: `Today${time}`, late: false, today: true };
  if (dk === tomorrow) return { text: `Tomorrow${time}`, late: false, today: false };
  return { text: `${d.toLocaleDateString("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" })}${time}`, late: false, today: false };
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

export function Faces({ ids, size = 22 }: { ids: string[]; size?: number }) {
  const { people } = useTasks();
  return (
    <span className="inline-flex -space-x-1.5">
      {ids.slice(0, 3).map((id) => {
        const n = people.get(id)?.name ?? "?";
        return (
          <span key={id} title={n} className="inline-flex items-center justify-center rounded-full border-2 border-surface bg-tint font-bold text-brand-text" style={{ width: size, height: size, fontSize: size * 0.4 }}>
            {n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
          </span>
        );
      })}
      {ids.length > 3 && <span className="pl-2 text-[11px] text-muted">+{ids.length - 3}</span>}
    </span>
  );
}
