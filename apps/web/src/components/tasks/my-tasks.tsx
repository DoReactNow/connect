"use client";

import { useMemo, useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { QuickAdd } from "./quick-add";
import { TaskGroup, TaskTableHead } from "./task-list";
import { Icon } from "../icons";
import { NewTaskButton } from "./new-task-button";
import { TasksMobileTabs } from "./tasks-nav";
import { MenuItem, PRIORITY, Popover, STATUS, STATUS_DOT, STATUS_ORDER, dayKey, useTaskList, useTasks } from "./task-ui";

const TITLES = { my: "My Tasks", assigned_by_me: "Assigned by me", review: "Waiting for my review" } as const;
type Group = "due" | "project" | "priority" | "status";
const GROUPS: Record<Group, string> = { due: "Due date", project: "Project", priority: "Priority", status: "Status" };
const PRI_ORDER = ["urgent", "high", "medium", "low", "none"];

/** My tasks: tabs Today (overdue, due today, coming up) / Upcoming / Overdue / Completed, in your time zone. */
export function MyTasks({ scope }: { scope: keyof typeof TITLES }) {
  const { tz, projects } = useTasks();
  const [q, setQ] = useState("");
  const [fPriority, setFPriority] = useState("");
  const [fProject, setFProject] = useState("");
  const [group, setGroup] = useState<Group>("due");
  const { tasks: all } = useTaskList(`scope=${scope}&doneDays=7${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const tasks = useMemo(() => (all ?? []).filter((t) => (!fPriority || t.priority === fPriority) && (!fProject || (fProject === "none" ? !t.projectId : t.projectId === fProject))), [all, fPriority, fProject]);
  const groups = useMemo(() => {
    const g = { overdue: [] as TaskRow[], today: [] as TaskRow[], soon: [] as TaskRow[], later: [] as TaskRow[], nodate: [] as TaskRow[], done: [] as TaskRow[] };
    const now = Date.now();
    const today = dayKey(new Date(), tz);
    const weekOut = dayKey(new Date(now + 7 * 86400000), tz);
    for (const t of tasks) {
      if (t.completedAt) g.done.push(t);
      else if (!t.dueAt) g.nodate.push(t);
      else if (new Date(t.dueAt).getTime() < now && !(t.dueAllDay && dayKey(new Date(t.dueAt), tz) === today)) g.overdue.push(t);
      else if (dayKey(new Date(t.dueAt), tz) === today) g.today.push(t);
      else if (dayKey(new Date(t.dueAt), tz) <= weekOut) g.soon.push(t);
      else g.later.push(t);
    }
    return g;
  }, [tasks, tz]);
  type Tab = "today" | "upcoming" | "overdue" | "done";
  const [tab, setTab] = useState<Tab>("today");
  const counts = { today: groups.overdue.length + groups.today.length, upcoming: groups.soon.length + groups.later.length + groups.nodate.length, overdue: groups.overdue.length, done: groups.done.length };
  const tabBtn = (k: Tab, label: string) => (
    <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
      className={`inline-flex h-10 items-center gap-1.5 border-b-2 px-0.5 text-[14px] font-semibold ${tab === k ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`}>
      {label}
      {k !== "done" && counts[k] > 0 && <span className={`tnum rounded-full px-[7px] py-px text-[11px] font-bold ${k === "overdue" ? "bg-danger-tint text-danger" : tab === k ? "bg-tint text-brand-text" : "bg-hover text-text2"}`}>{counts[k]}</span>}
    </button>
  );
  const todayLabel = new Date().toLocaleDateString("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
  const inTab = tab === "today" ? [...groups.overdue, ...groups.today, ...groups.soon] : tab === "upcoming" ? [...groups.soon, ...groups.later, ...groups.nodate] : tab === "overdue" ? groups.overdue : groups.done;
  const filters = (fPriority ? 1 : 0) + (fProject ? 1 : 0);
  const sBtn = (on = false) => `inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"}`;

  // Grouped by something other than the due date: one group per project / priority / status
  const otherGroups = (): { key: string; title: string; dot?: string; color?: string; tasks: TaskRow[] }[] => {
    if (group === "project") {
      const keys = [...new Set(inTab.map((t) => t.projectId ?? ""))];
      return keys.map((k) => ({ key: k || "none", title: k ? (projects.find((p) => p.id === k)?.name ?? inTab.find((t) => t.projectId === k)?.projectName ?? "Project") : "No project", tasks: inTab.filter((t) => (t.projectId ?? "") === k) })).sort((a, b) => (a.key === "none" ? 1 : b.key === "none" ? -1 : a.title.localeCompare(b.title)));
    }
    if (group === "priority") return PRI_ORDER.map((p) => ({ key: p, title: p === "none" ? "No priority" : PRIORITY[p]!.label, tasks: inTab.filter((t) => t.priority === p) }));
    return STATUS_ORDER.map((s) => ({ key: s, title: STATUS[s]!.label, dot: STATUS_DOT[s], tasks: inTab.filter((t) => t.status === s) }));
  };

  return (
    // Design board "My Tasks": title + Filter / Group / New task, tabs, dashed quick add, then a table grouped by due date
    <div>
      <TasksMobileTabs />
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="mr-auto text-[22px] leading-7 font-bold">{TITLES[scope]}</h1>
        <label className="relative">
          <span className="sr-only">Search tasks</span>
          <Icon name="search" size={15} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks or number" className="h-9 w-[190px] rounded-[10px] border border-border2 bg-surface pr-2 pl-8 text-[13px] outline-none focus:border-brand" />
        </label>
        <Popover label="Filter tasks" width={230} align="right" button={() => <span className={sBtn(filters > 0)}><Icon name="settings" size={15} />Filter{filters ? <span className="tnum">· {filters}</span> : null}</span>}>
          {(close) => (
            <>
              <span className="px-2 pt-1 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">Priority</span>
              <MenuItem on={!fPriority} onClick={() => setFPriority("")}>Any priority</MenuItem>
              {PRI_ORDER.filter((p) => p !== "none").map((p) => (
                <MenuItem key={p} on={fPriority === p} onClick={() => setFPriority(p)}><span className={`inline-flex items-center gap-1 font-semibold ${PRIORITY[p]!.cls}`}><Icon name="flag" size={13} strokeWidth={2} />{PRIORITY[p]!.label}</span></MenuItem>
              ))}
              <span className="px-2 pt-2.5 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">Project</span>
              <MenuItem on={!fProject} onClick={() => setFProject("")}>Any project</MenuItem>
              <MenuItem on={fProject === "none"} onClick={() => setFProject("none")}>No project</MenuItem>
              {projects.filter((p) => !p.archived).map((p) => (
                <MenuItem key={p.id} on={fProject === p.id} onClick={() => setFProject(p.id)}><span className="h-2 w-2 flex-none rounded-[3px]" style={{ background: p.color }} /><span className="truncate">{p.name}</span></MenuItem>
              ))}
              {filters > 0 && <button type="button" onClick={() => { setFPriority(""); setFProject(""); close(); }} className="mt-1 h-8 rounded-lg text-[13px] font-semibold text-brand-text hover:bg-hover">Clear filters</button>}
            </>
          )}
        </Popover>
        <Popover label="Group tasks" width={180} align="right" button={() => <span className={sBtn()}>Group: {GROUPS[group]}<Icon name="down" size={14} className="text-muted" /></span>}>
          {(close) => (Object.keys(GROUPS) as Group[]).map((g) => <MenuItem key={g} on={group === g} onClick={() => { setGroup(g); close(); }}>{GROUPS[g]}</MenuItem>)}
        </Popover>
        <NewTaskButton />
      </div>
      <div role="tablist" aria-label="Task views" className="mt-2.5 flex gap-6 border-b border-border">
        {tabBtn("today", "Today")}{tabBtn("upcoming", "Upcoming")}{tabBtn("overdue", "Overdue")}{tabBtn("done", "Completed")}
      </div>
      {scope === "my" && <div className="mt-[18px]"><QuickAdd variant="dashed" placeholder="Add a task… type @ to assign, # for project, a date like ‘Fri 5pm’" /></div>}
      {!all ? (
        <p className="mt-4 text-[13px] text-muted">Loading…</p>
      ) : (
        <>
          <TaskTableHead />
          {group === "due" ? (
            <div>
              {(tab === "today" || tab === "overdue") && <TaskGroup title="Overdue" tasks={groups.overdue} tone="text-danger" empty={tab === "overdue" ? "Nothing overdue 🎉" : undefined} />}
              {tab === "today" && <TaskGroup title={`Due today · ${todayLabel}`} tasks={groups.today} empty={scope === "my" && !groups.overdue.length ? "Nothing due today 🎉" : undefined} />}
              {(tab === "today" || tab === "upcoming") && <TaskGroup title={tab === "today" ? "Coming up" : "Next 7 days"} tasks={groups.soon} empty={tab === "upcoming" && !groups.later.length && !groups.nodate.length ? "Nothing coming up." : undefined} />}
              {tab === "upcoming" && <TaskGroup title="Later" tasks={groups.later} />}
              {tab === "upcoming" && <TaskGroup title="No date" tasks={groups.nodate} />}
              {tab === "done" && <TaskGroup title="Completed (last 7 days)" tasks={groups.done} empty="Nothing completed in the last 7 days." />}
            </div>
          ) : (
            <div>
              {otherGroups().map((g) => <TaskGroup key={g.key} title={g.title} dot={g.dot} tasks={g.tasks} />)}
              {!inTab.length && <p className="p-6 text-center text-[13px] text-muted">Nothing here.</p>}
            </div>
          )}
          {!tasks.length && <p className="p-8 text-center text-[14px] text-muted">{filters ? "No tasks match the filter." : scope === "review" ? "Nothing waiting for your review." : "No tasks here yet."}</p>}
        </>
      )}
    </div>
  );
}
