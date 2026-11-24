"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveProjectAction } from "@/app/(app)/tasks/actions";
import { NewTaskButton } from "./new-task-button";
import { NewProjectDialog } from "./project-dialog";
import { QuickAdd } from "./quick-add";
import { TaskBoard } from "./task-board";
import { TaskCalendar } from "./task-calendar";
import { TaskGroup, TaskTableHead } from "./task-list";
import { Icon, type IconName } from "../icons";
import { Faces, PRIORITY, STATUS, STATUS_ORDER, useTaskList, useTasks, type TProject } from "./task-ui";

type View = "list" | "board" | "calendar";

export function ProjectView({ project, memberIds, fields, canAdmin }: { project: TProject & { description: string | null }; memberIds: string[]; fields: { id: string; name: string; type: "text" | "number" | "select" | "date"; options?: string[] }[]; canAdmin: boolean }) {
  const router = useRouter();
  const { people } = useTasks();
  const [view, setView] = useState<View>("list");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [label, setLabel] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<"manual" | "due" | "priority" | "newest">("manual");
  const [settings, setSettings] = useState(false);
  const [, start] = useTransition();
  const q = `scope=project&projectId=${project.id}${assignee ? `&assignee=${assignee}` : ""}${priority ? `&priority=${priority}` : ""}${view !== "list" || showDone ? "&includeDone=1" : "&doneDays=3"}`;
  const { tasks, setTasks } = useTaskList(q);
  const loaded = tasks ?? [];
  const labels = [...new Set(loaded.flatMap((t) => t.labels))].sort();
  const PRI_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };
  const all = loaded
    .filter((t) => (!label || t.labels.includes(label)) && (!status || t.status === status))
    .sort((a, b) =>
      sort === "due" ? (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999")
      : sort === "priority" ? (PRI_RANK[a.priority] ?? 9) - (PRI_RANK[b.priority] ?? 9)
      : sort === "newest" ? b.number - a.number
      : a.position - b.position);
  const done = all.filter((t) => t.status === "done").length;
  const pct = all.length ? Math.round((done / all.length) * 100) : 0;
  const sel = "h-9 rounded-[10px] border border-border2 bg-surface px-2.5 text-[13px] font-semibold text-text";
  const segBtn = (v: View, label: string, icon: IconName) => (
    <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
      className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold ${view === v ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`}>
      <Icon name={icon} size={15} />{label}
    </button>
  );

  return (
    // Design board "Project board": project card with header (icon, name, channel, progress, people, List/Board/Calendar)
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-[11px] text-white" style={{ background: project.color }}><Icon name="tasks" size={19} strokeWidth={2} /></span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-[20px] leading-[27px] font-bold">{project.name}</h1>
            {project.archived && <span className="rounded-full bg-hover px-2 py-0.5 text-[12px] font-semibold text-muted">Archived</span>}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[12px] text-text2">
            {project.channelId && <a href={`/chat/${project.channelId}`} className="inline-flex h-[22px] items-center gap-1 rounded-full px-2 font-semibold text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"><Icon name="hash" size={12} strokeWidth={2} />channel</a>}
            <span className="tnum">{all.length} tasks · {pct}% done</span>
          </div>
        </div>
        <span className="flex-1" />
        <Faces ids={memberIds} size={28} />
        <div role="group" aria-label="View" className="inline-flex gap-0.5 rounded-[10px] bg-hover p-0.5">
          {segBtn("list", "List", "list")}{segBtn("board", "Board", "apps")}{segBtn("calendar", "Calendar", "calendar")}
        </div>
        {canAdmin && (
          <>
            <button type="button" onClick={() => setSettings(true)} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"><Icon name="settings" size={15} />Settings</button>
            <button type="button" onClick={() => { if (confirm(project.archived ? "Unarchive this project?" : "Archive this project? Its tasks stay, but it leaves the menu.")) start(async () => { await archiveProjectAction(project.id, !project.archived); router.refresh(); }); }} className="inline-flex h-9 items-center rounded-[10px] px-3 text-[13px] font-semibold text-text2 hover:bg-hover">{project.archived ? "Unarchive" : "Archive"}</button>
          </>
        )}
        {!project.archived && <NewTaskButton projectId={project.id} />}
      </div>
      {project.description && <p className="mt-1 text-[13px] text-text2">{project.description}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="settings" size={15} className="text-muted" /><span className="text-[13px] font-semibold text-text2">Filter</span>
          <select aria-label="Filter by person" value={assignee} onChange={(e) => setAssignee(e.target.value)} className={sel}>
            <option value="">Everyone</option>
            {[...people.values()].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select aria-label="Filter by priority" value={priority} onChange={(e) => setPriority(e.target.value)} className={sel}>
            <option value="">Any priority</option>
            {Object.entries(PRIORITY).filter(([k]) => k !== "none").map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          {labels.length > 0 && (
            <select aria-label="Filter by label" value={label} onChange={(e) => setLabel(e.target.value)} className={sel}>
              <option value="">Any label</option>
              {labels.map((l) => <option key={l} value={l}>+{l}</option>)}
            </select>
          )}
          {view !== "board" && (
            <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className={sel}>
              <option value="">Any status</option>
              {STATUS_ORDER.map((st) => <option key={st} value={st}>{STATUS[st]!.label}</option>)}
            </select>
          )}
          {view === "list" && (
            <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as never)} className={sel}>
              <option value="manual">Sort: manual</option>
              <option value="due">Sort: due date</option>
              <option value="priority">Sort: priority</option>
              <option value="newest">Sort: newest</option>
            </select>
          )}
          {view === "list" && <label className="flex items-center gap-1.5 text-[13px] text-text2"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="h-4 w-4 accent-[var(--c-brand)]" />Show all done</label>}
        </div>
      </div>
      <div className="mt-4">
        {!tasks ? (
          <p className="text-[13px] text-muted">Loading…</p>
        ) : view === "list" ? (
          <>
            <div className="mb-4"><QuickAdd projectId={project.id} placeholder={`Add a task to ${project.name}`} /></div>
            <TaskTableHead showProject={false} />
            <div className="pt-1">{STATUS_ORDER.map((s) => <TaskGroup key={s} title={STATUS[s]!.label} tasks={all.filter((t) => t.status === s)} showProject={false} />)}</div>
            {!all.length && <p className="rounded-xl border border-border bg-surface p-8 text-center text-[14px] text-muted">No tasks yet — add the first one above.</p>}
          </>
        ) : view === "board" ? (
          <TaskBoard tasks={all} setTasks={(t) => setTasks(t)} projectId={project.id} />
        ) : (
          <TaskCalendar tasks={all} />
        )}
      </div>
      {settings && <NewProjectDialog onClose={() => setSettings(false)} project={project} members={memberIds} fields={fields} />}
    </div>
  );
}
