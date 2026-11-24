"use client";

import { useTransition } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { Faces, PRIORITY, STATUS, fmtDue, useTasks } from "./task-ui";

export function TaskRowView({ t, showProject = true }: { t: TaskRow; showProject?: boolean }) {
  const { tz, openTask } = useTasks();
  const [pending, start] = useTransition();
  const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt));
  const done = t.status === "done";
  return (
    <li className="group flex items-center gap-3 border-b border-border px-3 py-2 hover:bg-hover">
      <button
        type="button"
        aria-label={done ? "Mark not done" : "Mark done"}
        disabled={pending}
        onClick={() => start(async () => void (await setStatusAction(t.id, done ? "todo" : "done")))}
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[11px] ${done ? "border-success bg-success text-white" : t.status === "in_review" ? "border-warning" : "border-border2 hover:border-brand"}`}
      >
        {done ? "✓" : ""}
      </button>
      <button type="button" onClick={() => openTask(t.key)} className="min-w-0 flex-1 text-left">
        <div className="flex items-baseline gap-2">
          <span className="shrink-0 font-mono text-[12px] text-muted">{t.key}</span>
          <span className={`truncate text-[14px] ${done ? "text-muted line-through" : "font-semibold"}`}>{t.title}</span>
          {t.recurring && <span title="Repeats" className="text-[12px] text-muted">↻</span>}
          {t.blockedBy > 0 && <span className="rounded bg-danger-tint px-1 text-[11px] font-semibold text-danger">blocked</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-text2">
          {showProject && t.projectName && <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: t.projectColor ?? undefined }} />{t.projectName}</span>}
          {t.labels.map((l) => <span key={l} className="text-muted">+{l}</span>)}
          {t.checklistTotal > 0 && <span>☑ {t.checklistDone}/{t.checklistTotal}</span>}
          {t.subtasksTotal > 0 && <span>⤷ {t.subtasksDone}/{t.subtasksTotal}</span>}
          {t.comments > 0 && <span>💬 {t.comments}</span>}
        </div>
      </button>
      <span className={`hidden w-[64px] text-[12px] font-semibold sm:inline ${PRIORITY[t.priority]?.cls}`}>{PRIORITY[t.priority]?.label}</span>
      <Faces ids={t.assigneeIds} />
      <span className={`w-[104px] shrink-0 text-right text-[12px] tnum ${due.late ? "font-semibold text-danger" : due.today ? "font-semibold text-warning" : "text-text2"}`}>{due.text}</span>
      <span className={`hidden w-[88px] shrink-0 rounded-full px-2 py-0.5 text-center text-[12px] font-semibold md:inline ${STATUS[t.status]?.cls}`}>{STATUS[t.status]?.label}</span>
    </li>
  );
}

export function TaskGroup({ title, tasks, tone, showProject, empty }: { title: string; tasks: TaskRow[]; tone?: string; showProject?: boolean; empty?: string }) {
  if (!tasks.length && !empty) return null;
  return (
    <section className="mb-4 overflow-hidden rounded-xl border border-border bg-surface">
      <h3 className={`flex items-center gap-2 border-b border-border bg-well px-3 py-2 text-[13px] font-bold ${tone ?? ""}`}>
        {title} <span className="tnum text-muted">{tasks.length}</span>
      </h3>
      <ul>
        {tasks.map((t) => <TaskRowView key={t.id} t={t} showProject={showProject} />)}
        {!tasks.length && empty && <li className="px-3 py-4 text-center text-[13px] text-muted">{empty}</li>}
      </ul>
    </section>
  );
}
