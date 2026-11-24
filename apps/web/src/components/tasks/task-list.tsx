"use client";

import { useState, useTransition } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { Icon } from "../icons";
import { Faces, PRIORITY, STATUS, fmtDue, useTasks } from "./task-ui";

/**
 * One task as a table row (design board "My Tasks"): check · ID · title + labels · project · priority · who · due ·
 * comments · status. Columns hide on narrow screens; the title always stays.
 */
export function TaskRowView({ t, showProject = true }: { t: TaskRow; showProject?: boolean }) {
  const { tz, openTask } = useTasks();
  const [pending, start] = useTransition();
  const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt));
  const done = t.status === "done";
  const prio = PRIORITY[t.priority];
  return (
    <li className="group flex items-center gap-3 rounded-[10px] px-3 py-2 hover:bg-hover">
      <button
        type="button"
        aria-label={done ? `Reopen ${t.key}` : `Complete ${t.key}`}
        disabled={pending}
        onClick={() => start(async () => void (await setStatusAction(t.id, done ? "todo" : "done")))}
        className={`flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full ${done ? "bg-success text-white" : t.status === "in_review" ? "shadow-[inset_0_0_0_1.5px_var(--c-warning)]" : "shadow-[inset_0_0_0_1.5px_var(--c-border2)] hover:shadow-[inset_0_0_0_1.5px_var(--c-brand)]"}`}
      >
        {done && <Icon name="check" size={12} strokeWidth={3} />}
      </button>
      <span className="tnum hidden w-[60px] flex-none font-mono text-[11px] text-muted sm:inline">{t.key}</span>
      <button type="button" onClick={() => openTask(t.key)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
        <span className="tnum font-mono text-[11px] text-muted sm:hidden">{t.key}</span>
        <span className={`truncate text-[14px] font-semibold ${done ? "text-text2 line-through" : "text-text"}`}>{t.title}</span>
        {t.recurring && <span title="Repeats" className="text-[12px] text-muted">↻</span>}
        {t.blockedBy > 0 && <span className="rounded-md bg-danger-tint px-1.5 text-[11px] font-semibold text-danger">blocked</span>}
        {t.labels.slice(0, 3).map((l) => <span key={l} className="hidden rounded-md bg-hover px-1.5 text-[11px] font-semibold text-text2 lg:inline">{l}</span>)}
      </button>
      {showProject && (
        <span className="hidden w-[140px] flex-none md:block">
          {t.projectName && (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-hover px-2 py-0.5 text-[12px] font-medium text-text2">
              <span className="h-2 w-2 flex-none rounded-full" style={{ background: t.projectColor ?? undefined }} />
              <span className="truncate">{t.projectName}</span>
            </span>
          )}
        </span>
      )}
      <span className={`hidden w-[84px] flex-none items-center gap-1 text-[12px] font-semibold lg:inline-flex ${prio?.cls ?? ""}`}>
        {t.priority !== "none" && <><Icon name="flag" size={13} strokeWidth={2} />{prio?.label}</>}
      </span>
      <span className="hidden w-[56px] flex-none sm:block"><Faces ids={t.assigneeIds} /></span>
      <span className="flex w-[150px] flex-none justify-end sm:justify-start">
        {due.text && (
          <span className={`tnum inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${due.late ? "bg-danger-tint text-danger" : due.today ? "bg-warn-tint text-warning" : "text-text2"}`}>
            <Icon name="calendar" size={12} strokeWidth={2} />{due.text}
          </span>
        )}
      </span>
      <span className="hidden w-[40px] flex-none items-center gap-1 text-[12px] text-text2 xl:inline-flex">{t.comments > 0 && <><Icon name="chat" size={13} />{t.comments}</>}</span>
      <span className="hidden w-[92px] flex-none justify-end md:flex"><span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap ${STATUS[t.status]?.cls}`}>{STATUS[t.status]?.label}</span></span>
    </li>
  );
}

/** Column headings over a task table (design: ID · Task · Project · Priority · Who · Due · Status). */
export function TaskTableHead({ showProject = true }: { showProject?: boolean }) {
  const h = "text-[11px] font-bold tracking-[.04em] text-muted uppercase";
  return (
    <div aria-hidden className="flex items-center gap-3 border-b border-border px-3 pb-2">
      <span className="w-[18px] flex-none" />
      <span className={`hidden w-[60px] flex-none sm:inline ${h}`}>ID</span>
      <span className={`flex-1 ${h}`}>Task</span>
      {showProject && <span className={`hidden w-[140px] flex-none md:inline ${h}`}>Project</span>}
      <span className={`hidden w-[84px] flex-none lg:inline ${h}`}>Priority</span>
      <span className={`hidden w-[56px] flex-none sm:inline ${h}`}>Who</span>
      <span className={`w-[150px] flex-none text-right sm:text-left ${h}`}>Due</span>
      <span className="hidden w-[40px] flex-none xl:inline" />
      <span className={`hidden w-[92px] flex-none text-right md:inline ${h}`}>Status</span>
    </div>
  );
}

/** A collapsible group of task rows ("Overdue 2", "Due today · Mon 23 Nov 3"…). */
export function TaskGroup({ title, tasks, tone, showProject, empty }: { title: string; tasks: TaskRow[]; tone?: string; showProject?: boolean; empty?: string }) {
  const [open, setOpen] = useState(true);
  if (!tasks.length && !empty) return null;
  return (
    <section className="mb-3">
      <h3>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`flex items-center gap-1.5 px-1.5 pt-2 pb-1 text-[13px] font-bold ${tone ?? "text-text"}`}>
          <Icon name={open ? "down" : "right"} size={14} strokeWidth={2} />
          {title} <span className="tnum font-semibold text-muted">{tasks.length}</span>
        </button>
      </h3>
      {open && (
        <ul>
          {tasks.map((t) => <TaskRowView key={t.id} t={t} showProject={showProject} />)}
          {!tasks.length && empty && <li className="px-3 py-4 text-center text-[13px] text-muted">{empty}</li>}
        </ul>
      )}
    </section>
  );
}
