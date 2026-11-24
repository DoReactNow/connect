"use client";

import { useMemo, useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { QuickAdd } from "./quick-add";
import { TaskGroup, TaskTableHead } from "./task-list";
import { Icon } from "../icons";
import { NewTaskButton } from "./new-task-button";
import { TasksMobileTabs } from "./tasks-nav";
import { dayKey, useTaskList, useTasks } from "./task-ui";

const TITLES = { my: "My tasks", assigned_by_me: "Assigned by me", review: "Waiting for my review" } as const;

/** My tasks grouped Overdue / Today / Upcoming / No date / Completed (in your time zone). */
export function MyTasks({ scope }: { scope: keyof typeof TITLES }) {
  const { tz } = useTasks();
  const [q, setQ] = useState("");
  const { tasks } = useTaskList(`scope=${scope}&doneDays=7${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const groups = useMemo(() => {
    const g = { overdue: [] as TaskRow[], today: [] as TaskRow[], upcoming: [] as TaskRow[], nodate: [] as TaskRow[], done: [] as TaskRow[] };
    const now = Date.now();
    const today = dayKey(new Date(), tz);
    for (const t of tasks ?? []) {
      if (t.completedAt) g.done.push(t);
      else if (!t.dueAt) g.nodate.push(t);
      else if (new Date(t.dueAt).getTime() < now && !(t.dueAllDay && dayKey(new Date(t.dueAt), tz) === today)) g.overdue.push(t);
      else if (dayKey(new Date(t.dueAt), tz) === today) g.today.push(t);
      else g.upcoming.push(t);
    }
    return g;
  }, [tasks, tz]);
  type Tab = "today" | "upcoming" | "overdue" | "done";
  const [tab, setTab] = useState<Tab>("today");
  const counts = { today: groups.overdue.length + groups.today.length, upcoming: groups.upcoming.length + groups.nodate.length, overdue: groups.overdue.length, done: groups.done.length };
  const tabBtn = (k: Tab, label: string, danger = false) => (
    <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
      className={`inline-flex h-10 items-center gap-1.5 border-b-2 px-0.5 text-[13px] font-semibold ${tab === k ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`}>
      {label}
      {k !== "done" && counts[k] > 0 && <span className={`tnum rounded-full px-[7px] py-px text-[11px] font-bold ${danger ? "bg-danger-tint text-danger" : "bg-hover text-text2"}`}>{counts[k]}</span>}
    </button>
  );
  const todayLabel = new Date().toLocaleDateString("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
  return (
    // Design board "My Tasks": title + actions, tabs, quick add, then a table grouped by due date
    <div>
      <TasksMobileTabs />
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-[22px] leading-7 font-bold">{TITLES[scope]}</h1>
        <label className="relative">
          <span className="sr-only">Search tasks</span>
          <Icon name="search" size={15} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks or task number" className="h-9 w-[200px] rounded-[10px] border border-border2 bg-surface pr-2 pl-8 text-[13px] outline-none focus:border-brand" />
        </label>
        <NewTaskButton />
      </div>
      <div role="tablist" aria-label="Task views" className="mb-4 flex gap-[22px] border-b border-border">
        {tabBtn("today", "Today")}{tabBtn("upcoming", "Upcoming")}{tabBtn("overdue", "Overdue", true)}{tabBtn("done", "Completed")}
      </div>
      {scope === "my" && <div className="mb-4"><QuickAdd /></div>}
      {!tasks ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <>
          <TaskTableHead />
          <div className="pt-1">
            {(tab === "today" || tab === "overdue") && <TaskGroup title="Overdue" tasks={groups.overdue} tone="text-danger" empty={tab === "overdue" ? "Nothing overdue 🎉" : undefined} />}
            {tab === "today" && <TaskGroup title={`Due today · ${todayLabel}`} tasks={groups.today} empty={scope === "my" && !groups.overdue.length ? "Nothing due today 🎉" : undefined} />}
            {tab === "upcoming" && <TaskGroup title="Coming up" tasks={groups.upcoming} empty={!groups.nodate.length ? "Nothing coming up." : undefined} />}
            {tab === "upcoming" && <TaskGroup title="No date" tasks={groups.nodate} />}
            {tab === "done" && <TaskGroup title="Completed (last 7 days)" tasks={groups.done} empty="Nothing completed in the last 7 days." />}
          </div>
          {!tasks.length && <p className="p-8 text-center text-[14px] text-muted">{scope === "review" ? "Nothing waiting for your review." : "No tasks here yet."}</p>}
        </>
      )}
    </div>
  );
}
