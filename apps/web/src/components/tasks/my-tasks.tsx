"use client";

import { useMemo, useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { QuickAdd } from "./quick-add";
import { TaskGroup } from "./task-list";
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
  return (
    <div className="mx-auto max-w-4xl">
      <TasksMobileTabs />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="text-[22px] font-bold">{TITLES[scope]}</h1>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks or JD-12" aria-label="Search tasks" className="ml-auto h-8 w-[200px] rounded-md border border-border2 bg-surface px-2 text-[13px]" />
        <NewTaskButton />
      </div>
      {scope === "my" && <div className="mb-4"><QuickAdd /></div>}
      {!tasks ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <>
          <TaskGroup title="Overdue" tasks={groups.overdue} tone="text-danger" />
          <TaskGroup title="Today" tasks={groups.today} empty={scope === "my" ? "Nothing due today 🎉" : undefined} />
          <TaskGroup title="Upcoming" tasks={groups.upcoming} />
          <TaskGroup title="No date" tasks={groups.nodate} />
          <TaskGroup title="Completed (last 7 days)" tasks={groups.done} />
          {!tasks.length && <p className="rounded-xl border border-border bg-surface p-8 text-center text-[14px] text-muted">{scope === "review" ? "Nothing waiting for your review." : "No tasks here yet."}</p>}
        </>
      )}
    </div>
  );
}
