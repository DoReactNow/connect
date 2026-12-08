import { priorityLabel, taskStatusLabel } from "@/components/kit";
import { dayKey } from "@/lib/dates";
import type { TFn } from "@/lib/i18n";

/**
 * Tasks tab lists — phone parity B2/B3 (2026-12-09): the same buckets and groups as the website's My tasks
 * (apps/web/src/components/tasks/my-tasks.tsx), in the person's time zone.
 */
export type TaskRow = { id: string; key: string; title: string; status: string; priority: string; projectId?: string | null; dueAt: string | null; dueAllDay: boolean; projectName: string | null; projectColor?: string | null; completedAt: string | null; checklistDone: number; checklistTotal: number; comments: number; blockedBy: number };

export type Scope = "my" | "assigned_by_me" | "review";
export type Tab = "today" | "upcoming" | "overdue" | "done";
export type GroupBy = "due" | "project" | "priority" | "status";
export const GROUPS: GroupBy[] = ["due", "project", "priority", "status"];
export type Section = { key: string; title: string; danger?: boolean; data: TaskRow[] };

const PRI_ORDER = ["urgent", "high", "medium", "low", "none"];
const STATUS_ORDER = ["todo", "in_progress", "in_review", "blocked", "done"];

/** Late = due before now, except an all-day task due today (it's "today" until midnight). */
export function isOverdue(t: TaskRow, tz: string, now: number) {
  return !t.completedAt && !!t.dueAt && new Date(t.dueAt).getTime() < now && !(t.dueAllDay && dayKey(new Date(t.dueAt), tz) === dayKey(new Date(now), tz));
}

export type Buckets = Record<"overdue" | "today" | "soon" | "later" | "nodate" | "done", TaskRow[]>;
export function bucket(tasks: TaskRow[], tz: string, now: number): Buckets {
  const g: Buckets = { overdue: [], today: [], soon: [], later: [], nodate: [], done: [] };
  const today = dayKey(new Date(now), tz);
  const weekOut = dayKey(new Date(now + 7 * 86400_000), tz);
  for (const t of tasks) {
    if (t.completedAt) g.done.push(t);
    else if (!t.dueAt) g.nodate.push(t);
    else if (isOverdue(t, tz, now)) g.overdue.push(t);
    else if (dayKey(new Date(t.dueAt), tz) === today) g.today.push(t);
    else if (dayKey(new Date(t.dueAt), tz) <= weekOut) g.soon.push(t);
    else g.later.push(t);
  }
  // Done: newest first
  g.done.sort((a, b) => Date.parse(b.completedAt!) - Date.parse(a.completedAt!));
  return g;
}

/** The tasks a tab shows, in order (Today = overdue + today + coming up, like the website). */
export function inTab(b: Buckets, tab: Tab) {
  return tab === "today" ? [...b.overdue, ...b.today, ...b.soon] : tab === "upcoming" ? [...b.soon, ...b.later, ...b.nodate] : tab === "overdue" ? b.overdue : b.done;
}

/** Sections for the list: by due date (fixed headings per tab) or one per project / priority / status (empty ones left out). */
export function sectionsFor(b: Buckets, tab: Tab, group: GroupBy, tr: TFn): Section[] {
  const keep = (xs: Section[]) => xs.filter((s) => s.data.length);
  if (group === "due") {
    if (tab === "today") return keep([{ key: "overdue", title: tr("tasks.overdue"), danger: true, data: b.overdue }, { key: "today", title: tr("tasks.today"), data: b.today }, { key: "soon", title: tr("taskViews.comingUp"), data: b.soon }]);
    if (tab === "upcoming") return keep([{ key: "soon", title: tr("taskViews.next7"), data: b.soon }, { key: "later", title: tr("taskViews.later"), data: b.later }, { key: "nodate", title: tr("tasks.noDate"), data: b.nodate }]);
    if (tab === "overdue") return keep([{ key: "overdue", title: tr("tasks.overdue"), danger: true, data: b.overdue }]);
    return keep([{ key: "done", title: tr("taskViews.completed7"), data: b.done }]);
  }
  const list = inTab(b, tab);
  if (group === "project") {
    const keys = [...new Set(list.map((t) => t.projectId ?? ""))];
    return keep(
      keys
        .map((k) => ({ key: k || "none", title: k ? (list.find((t) => t.projectId === k)?.projectName ?? tr("taskViews.project")) : tr("taskViews.noProject"), data: list.filter((t) => (t.projectId ?? "") === k) }))
        .sort((x, y) => (x.key === "none" ? 1 : y.key === "none" ? -1 : x.title.localeCompare(y.title))),
    );
  }
  if (group === "priority") return keep(PRI_ORDER.map((p) => ({ key: p, title: priorityLabel(p) ?? tr("tasks.priority.none"), data: list.filter((t) => (t.priority || "none") === p) })));
  return keep(STATUS_ORDER.map((s) => ({ key: s, title: taskStatusLabel(s), data: list.filter((t) => t.status === s) })));
}
