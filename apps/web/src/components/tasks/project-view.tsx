"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveProjectAction } from "@/app/(app)/tasks/actions";
import { NewTaskButton } from "./new-task-button";
import { NewProjectDialog } from "./project-dialog";
import { QuickAdd } from "./quick-add";
import { TaskBoard } from "./task-board";
import { TaskCalendar } from "./task-calendar";
import { ProjectTableHead, TaskGroup } from "./task-list";
import { useFavouriteProjects } from "./tasks-nav";
import { Icon, type IconName } from "../icons";
import { Faces, MenuItem, PRIORITY, Popover, STATUS, STATUS_DOT, STATUS_ORDER, useTaskList, useTasks, type TProject } from "./task-ui";
import { confirmDialog } from "@/components/dialog";
import { toast } from "@/components/toast";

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
  const { favs, toggle: toggleFav } = useFavouriteProjects();
  const fav = favs.includes(project.id);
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
  const sBtn = (on = false) => `inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"}`;
  const filters = (assignee ? 1 : 0) + (priority ? 1 : 0) + (label ? 1 : 0) + (status ? 1 : 0);
  const SORTS = { manual: "Manual", due: "Due date", priority: "Priority", newest: "Newest" } as const;
  const sectionHead = (t: string) => <span className="px-2 pt-2 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{t}</span>;
  // Board column order; "Blocked" only when something is blocked
  const statuses = STATUS_ORDER.filter((s) => s !== "blocked" || all.some((t) => t.status === "blocked"));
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
            <button type="button" onClick={() => toggleFav(project.id)} aria-pressed={fav} aria-label={fav ? "Remove from favourites" : "Add to favourites"} title={fav ? "Favourite (this device)" : "Add to favourites"}
              className={`inline-flex h-[26px] w-[26px] items-center justify-center rounded-[8px] hover:bg-hover ${fav ? "text-warning" : "text-text2"}`}>
              <Icon name="star" size={15} strokeWidth={fav ? 2.2 : 1.6} fill={fav ? "currentColor" : "none"} />
            </button>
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
        <Popover label="Filter tasks" width={240} align="right" button={() => <span className={sBtn(filters > 0)}><Icon name="settings" size={15} />Filter{filters ? <span className="tnum">· {filters}</span> : null}</span>}>
          {(close) => (
            <>
              {sectionHead("Person")}
              <MenuItem on={!assignee} onClick={() => setAssignee("")}>Everyone</MenuItem>
              {[...people.values()].map((p) => <MenuItem key={p.id} on={assignee === p.id} onClick={() => setAssignee(p.id)}><span className="truncate">{p.name}</span></MenuItem>)}
              {sectionHead("Priority")}
              <MenuItem on={!priority} onClick={() => setPriority("")}>Any priority</MenuItem>
              {Object.entries(PRIORITY).filter(([k]) => k !== "none").map(([k, v]) => <MenuItem key={k} on={priority === k} onClick={() => setPriority(k)}><span className={`font-semibold ${v.cls}`}>{v.label}</span></MenuItem>)}
              {labels.length > 0 && (
                <>
                  {sectionHead("Label")}
                  <MenuItem on={!label} onClick={() => setLabel("")}>Any label</MenuItem>
                  {labels.map((l) => <MenuItem key={l} on={label === l} onClick={() => setLabel(l)}>{l}</MenuItem>)}
                </>
              )}
              {view !== "board" && (
                <>
                  {sectionHead("Status")}
                  <MenuItem on={!status} onClick={() => setStatus("")}>Any status</MenuItem>
                  {STATUS_ORDER.map((st) => <MenuItem key={st} on={status === st} onClick={() => setStatus(st)}><span className={`h-2 w-2 rounded-full ${STATUS_DOT[st]}`} />{STATUS[st]!.label}</MenuItem>)}
                </>
              )}
              {view === "list" && (
                <label className="mt-1.5 flex h-8 items-center gap-2 border-t border-border px-2 pt-1.5 text-[13px] text-text">
                  <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="h-4 w-4 accent-[var(--c-brand)]" />Show all done (not just 3 days)
                </label>
              )}
              {filters > 0 && <button type="button" onClick={() => { setAssignee(""); setPriority(""); setLabel(""); setStatus(""); close(); }} className="mt-1 h-8 rounded-lg text-[13px] font-semibold text-brand-text hover:bg-hover">Clear filters</button>}
            </>
          )}
        </Popover>
        {view === "list" && (
          <Popover label="Sort tasks" width={170} align="right" button={() => <span className={sBtn(sort !== "manual")}><Icon name="list" size={15} />Sort{sort !== "manual" ? `: ${SORTS[sort]}` : ""}</span>}>
            {(close) => (Object.keys(SORTS) as (keyof typeof SORTS)[]).map((k) => <MenuItem key={k} on={sort === k} onClick={() => { setSort(k); close(); }}>{SORTS[k]}</MenuItem>)}
          </Popover>
        )}
        {canAdmin && (
          <>
            <button type="button" onClick={() => setSettings(true)} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"><Icon name="settings" size={15} />Settings</button>
            <button type="button" onClick={async () => { if (await confirmDialog(project.archived ? { title: "Unarchive this project?", confirmLabel: "Unarchive" } : { title: "Archive this project?", body: "Its tasks stay, but it leaves the menu.", confirmLabel: "Archive" })) start(async () => { const r = await archiveProjectAction(project.id, !project.archived); if (!r.ok) toast.error(r.error); router.refresh(); }); }} className="inline-flex h-9 items-center rounded-[10px] px-3 text-[13px] font-semibold text-text2 hover:bg-hover">{project.archived ? "Unarchive" : "Archive"}</button>
          </>
        )}
        {!project.archived && <NewTaskButton projectId={project.id} />}
      </div>
      {project.description && <p className="mt-1 text-[13px] text-text2">{project.description}</p>}
      <div className="mt-5">
        {!tasks ? (
          <p className="text-[13px] text-muted">Loading…</p>
        ) : view === "list" ? (
          <>
            {!project.archived && <div className="mb-4"><QuickAdd variant="dashed" projectId={project.id} placeholder={`Add a task to ${project.name}…`} /></div>}
            <ProjectTableHead />
            <div>{statuses.map((s) => <TaskGroup key={s} project title={STATUS[s]!.label} dot={STATUS_DOT[s]} tasks={all.filter((t) => t.status === s)} defaultOpen={s !== "done"} />)}</div>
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
