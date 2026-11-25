"use client";

import { useMemo, useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { QuickAdd } from "./quick-add";
import { TaskGroup, TaskTableHead } from "./task-list";
import { Icon } from "../icons";
import { NewTaskButton } from "./new-task-button";
import { TasksMobileTabs } from "./tasks-nav";
import { useT } from "@/lib/i18n/client";
import { useTimePrefs } from "@/components/time-prefs";
import { MenuItem, PRIORITY, Popover, STATUS, STATUS_DOT, STATUS_ORDER, dayKey, useTaskList, useTasks } from "./task-ui";

const TITLES = { my: "tasks.myTasks", assigned_by_me: "tasks.assignedByMe", review: "tasks.waitingReview" } as const;
type Group = "due" | "project" | "priority" | "status";
const GROUPS: Record<Group, true> = { due: true, project: true, priority: true, status: true };
const PRI_ORDER = ["urgent", "high", "medium", "low", "none"];

/** My tasks: tabs Today (overdue, due today, coming up) / Upcoming / Overdue / Completed, in your time zone. */
export function MyTasks({ scope }: { scope: keyof typeof TITLES }) {
  const { tz, projects } = useTasks();
  const t = useT();
  const { locale } = useTimePrefs();
  const gl = (g: Group) => t(`tasks.group.${g}`);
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
      className={`inline-flex h-10 items-center gap-1.5 whitespace-nowrap border-b-2 px-0.5 text-[14px] font-semibold ${tab === k ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`}>
      {label}
      {k !== "done" && counts[k] > 0 && <span className={`tnum rounded-full px-[7px] py-px text-[11px] font-bold ${k === "overdue" ? "bg-danger-tint text-danger" : tab === k ? "bg-tint text-brand-text" : "bg-hover text-text2"}`}>{counts[k]}</span>}
    </button>
  );
  const todayLabel = new Date().toLocaleDateString(locale, { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
  const inTab = tab === "today" ? [...groups.overdue, ...groups.today, ...groups.soon] : tab === "upcoming" ? [...groups.soon, ...groups.later, ...groups.nodate] : tab === "overdue" ? groups.overdue : groups.done;
  const filters = (fPriority ? 1 : 0) + (fProject ? 1 : 0);
  const sBtn = (on = false) => `inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"}`;

  // Grouped by something other than the due date: one group per project / priority / status
  const otherGroups = (): { key: string; title: string; dot?: string; color?: string; tasks: TaskRow[] }[] => {
    if (group === "project") {
      const keys = [...new Set(inTab.map((t) => t.projectId ?? ""))];
      return keys.map((k) => ({ key: k || "none", title: k ? (projects.find((p) => p.id === k)?.name ?? inTab.find((t) => t.projectId === k)?.projectName ?? t("tasks.project")) : t("tasks.noProject"), tasks: inTab.filter((t) => (t.projectId ?? "") === k) })).sort((a, b) => (a.key === "none" ? 1 : b.key === "none" ? -1 : a.title.localeCompare(b.title)));
    }
    if (group === "priority") return PRI_ORDER.map((p) => ({ key: p, title: p === "none" ? t("tasks.priority.none") : PRIORITY[p]!.label, tasks: inTab.filter((t) => t.priority === p) }));
    return STATUS_ORDER.map((s) => ({ key: s, title: STATUS[s]!.label, dot: STATUS_DOT[s], tasks: inTab.filter((t) => t.status === s) }));
  };

  return (
    // Design board "My Tasks": title + Filter / Group / New task, tabs, dashed quick add, then a table grouped by due date
    <div>
      <TasksMobileTabs />
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="mr-auto text-[22px] leading-7 font-bold">{t(TITLES[scope])}</h1>
        <label className="relative">
          <span className="sr-only">{t("tasks.searchTasks")}</span>
          <Icon name="search" size={15} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("tasks.searchPlaceholder")} className="h-9 w-[190px] rounded-[10px] border border-border2 bg-surface pr-2 pl-8 text-[13px] outline-none focus:border-brand" />
        </label>
        <Popover label={t("tasks.filterTasks")} width={230} align="right" button={() => <span className={sBtn(filters > 0)}><Icon name="settings" size={15} />{t("tasks.filter")}{filters ? <span className="tnum">· {filters}</span> : null}</span>}>
          {(close) => (
            <>
              <span className="px-2 pt-1 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{t("tasks.colPriority")}</span>
              <MenuItem on={!fPriority} onClick={() => setFPriority("")}>{t("tasks.anyPriority")}</MenuItem>
              {PRI_ORDER.filter((p) => p !== "none").map((p) => (
                <MenuItem key={p} on={fPriority === p} onClick={() => setFPriority(p)}><span className={`inline-flex items-center gap-1 font-semibold ${PRIORITY[p]!.cls}`}><Icon name="flag" size={13} strokeWidth={2} />{PRIORITY[p]!.label}</span></MenuItem>
              ))}
              <span className="px-2 pt-2.5 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{t("tasks.project")}</span>
              <MenuItem on={!fProject} onClick={() => setFProject("")}>{t("tasks.anyProject")}</MenuItem>
              <MenuItem on={fProject === "none"} onClick={() => setFProject("none")}>{t("tasks.noProject")}</MenuItem>
              {projects.filter((p) => !p.archived).map((p) => (
                <MenuItem key={p.id} on={fProject === p.id} onClick={() => setFProject(p.id)}><span className="h-2 w-2 flex-none rounded-[3px]" style={{ background: p.color }} /><span className="truncate">{p.name}</span></MenuItem>
              ))}
              {filters > 0 && <button type="button" onClick={() => { setFPriority(""); setFProject(""); close(); }} className="mt-1 h-8 rounded-lg text-[13px] font-semibold text-brand-text hover:bg-hover">{t("tasks.clearFilters")}</button>}
            </>
          )}
        </Popover>
        <Popover label={t("tasks.groupTasks")} width={200} align="right" button={() => <span className={`${sBtn()} whitespace-nowrap`}>{t("tasks.groupBy", { group: gl(group) })}<Icon name="down" size={14} className="text-muted" /></span>}>
          {(close) => (Object.keys(GROUPS) as Group[]).map((g) => <MenuItem key={g} on={group === g} onClick={() => { setGroup(g); close(); }}>{gl(g)}</MenuItem>)}
        </Popover>
        <NewTaskButton />
      </div>
      <div role="tablist" aria-label={t("tasks.taskViews")} className="mt-2.5 flex gap-6 overflow-x-auto border-b border-border">
        {tabBtn("today", t("tasks.tabToday"))}{tabBtn("upcoming", t("tasks.tabUpcoming"))}{tabBtn("overdue", t("tasks.tabOverdue"))}{tabBtn("done", t("tasks.tabCompleted"))}
      </div>
      {scope === "my" && <div className="mt-[18px]"><QuickAdd variant="dashed" placeholder={t("tasks.quickAddMine")} /></div>}
      {!all ? (
        <p className="mt-4 text-[13px] text-muted">{t("common.loading")}</p>
      ) : (
        <>
          <TaskTableHead />
          {group === "due" ? (
            <div>
              {(tab === "today" || tab === "overdue") && <TaskGroup title={t("tasks.overdue")} tasks={groups.overdue} tone="text-danger" empty={tab === "overdue" ? t("tasks.nothingOverdue") : undefined} />}
              {tab === "today" && <TaskGroup title={t("tasks.dueTodayOn", { date: todayLabel })} tasks={groups.today} empty={scope === "my" && !groups.overdue.length ? t("tasks.nothingDueToday") : undefined} />}
              {(tab === "today" || tab === "upcoming") && <TaskGroup title={tab === "today" ? t("tasks.comingUp") : t("tasks.next7")} tasks={groups.soon} empty={tab === "upcoming" && !groups.later.length && !groups.nodate.length ? t("tasks.nothingComingUp") : undefined} />}
              {tab === "upcoming" && <TaskGroup title={t("tasks.later")} tasks={groups.later} />}
              {tab === "upcoming" && <TaskGroup title={t("tasks.noDate")} tasks={groups.nodate} />}
              {tab === "done" && <TaskGroup title={t("tasks.completed7")} tasks={groups.done} empty={t("tasks.nothingCompleted7")} />}
            </div>
          ) : (
            <div>
              {otherGroups().map((g) => <TaskGroup key={g.key} title={g.title} dot={g.dot} tasks={g.tasks} />)}
              {!inTab.length && <p className="p-6 text-center text-[13px] text-muted">{t("tasks.nothingHere")}</p>}
            </div>
          )}
          {!tasks.length && <p className="p-8 text-center text-[14px] text-muted">{filters ? t("tasks.noMatch") : scope === "review" ? t("tasks.nothingToReview") : t("tasks.noTasksYet")}</p>}
        </>
      )}
    </div>
  );
}
