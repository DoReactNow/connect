"use client";

import { useEffect, useState, useTransition } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { setStatusAction, updateTaskAction } from "@/app/(app)/tasks/actions";
import { Icon } from "../icons";
import { toast } from "../toast";
import { Faces, Face, LabelChip, MenuItem, PRIORITY, PersonCell, Popover, STATUS_ORDER, StatusPill, fmtDue, toLocalInput, useTasks } from "./task-ui";
import { useTimePrefs } from "@/components/time-prefs";
import { tNow, useT } from "@/lib/i18n/client";

/*
 * Columns hide by the width of the list itself (container queries), not the window — so a task list in a narrow
 * place (the chat channel's Tasks tab, a small window, the drawer's subtasks) always keeps the title readable.
 * Each row and the heading row are their own @container; the same breakpoints are used for both.
 */

function DoneCheck({ t }: { t: TaskRow }) {
  const { refresh } = useTasks();
  const [pending, start] = useTransition();
  // Ticks straight away; goes back (with a toast) if the server says no.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  useEffect(() => setOptimistic(null), [t.status]);
  const done = optimistic ?? t.status === "done";
  const tr = useT();
  return (
    <button
      type="button"
      aria-label={done ? tr("tasks.reopenKey", { key: t.key }) : tr("tasks.completeKey", { key: t.key })}
      disabled={pending}
      onClick={() => {
        const next = !done;
        setOptimistic(next);
        start(async () => {
          const r = await setStatusAction(t.id, next ? "done" : "todo");
          if (!r.ok) {
            setOptimistic(null);
            toast.error(r.error, tNow(next ? "tasks.completeFailed" : "tasks.reopenFailed", { key: t.key }));
          }
          refresh();
        });
      }}
      className={`flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full ${done ? "bg-success text-white" : t.status === "in_review" ? "shadow-[inset_0_0_0_1.5px_var(--c-warning)]" : "shadow-[inset_0_0_0_1.5px_var(--c-border2)] hover:shadow-[inset_0_0_0_1.5px_var(--c-brand)]"}`}
    >
      {done && <Icon name="check" size={12} strokeWidth={3} />}
    </button>
  );
}

function DueChip({ t, soft = false }: { t: TaskRow; soft?: boolean }) {
  const { tz } = useTasks();
  const { clock } = useTimePrefs();
  const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt), clock);
  if (!due.text) return null;
  return (
    <span className={`tnum inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${due.late ? "bg-danger-tint text-danger" : due.today ? "bg-warn-tint text-warning" : soft ? "bg-hover text-text2" : "text-text2"}`}>
      <Icon name="calendar" size={12} strokeWidth={2} />{due.text}
    </span>
  );
}

/**
 * One task as a table row (design board "My Tasks"): check · ID · title + labels · project · priority · who · due ·
 * comments · status.
 */
export function TaskRowView({ t, showProject = true }: { t: TaskRow; showProject?: boolean }) {
  const { openTask } = useTasks();
  const tr = useT();
  const done = t.status === "done";
  const prio = PRIORITY[t.priority];
  return (
    <li className="@container">
      <div className="group flex items-center gap-3 rounded-[10px] px-3 py-2 hover:bg-hover">
        <DoneCheck t={t} />
        <span className="tnum hidden w-[54px] flex-none font-mono text-[11px] text-muted @md:inline">{t.key}</span>
        <button type="button" onClick={() => openTask(t.key)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <span className="tnum flex-none font-mono text-[11px] text-muted @md:hidden">{t.key}</span>
          <span className={`min-w-0 truncate text-[14px] font-semibold ${done ? "text-text2 line-through" : "text-text"}`}>{t.title}</span>
          {t.recurring && <span title={tr("tasks.repeats")} className="flex-none text-[12px] text-muted">↻</span>}
          {t.blockedBy > 0 && <span className="flex-none rounded-md bg-danger-tint px-1.5 text-[11px] font-semibold text-danger">{tr("tasks.blockedTag")}</span>}
          <span className="hidden flex-none gap-1.5 @5xl:inline-flex">{t.labels.slice(0, 2).map((l) => <LabelChip key={l} label={l} />)}</span>
        </button>
        {showProject && (
          <span className="hidden w-[140px] flex-none @3xl:block">
            {t.projectName && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-hover px-2 py-0.5 text-[12px] font-medium text-text2">
                <span className="h-2 w-2 flex-none rounded-[3px]" style={{ background: t.projectColor ?? undefined }} />
                <span className="truncate">{t.projectName}</span>
              </span>
            )}
          </span>
        )}
        <span className={`hidden w-[74px] flex-none items-center gap-1 text-[12px] font-semibold @4xl:inline-flex ${prio?.cls ?? ""}`}>
          {t.priority !== "none" && <><Icon name="flag" size={13} strokeWidth={2} />{prio?.label}</>}
        </span>
        <span className="hidden w-[56px] flex-none @2xl:block"><Faces ids={t.assigneeIds} size={24} /></span>
        <span className="flex w-[96px] flex-none justify-end @md:w-[124px] @md:justify-start"><DueChip t={t} /></span>
        <span className="hidden w-[40px] flex-none items-center gap-1 text-[12px] text-muted @5xl:inline-flex">{t.comments > 0 && <><Icon name="chat" size={13} />{t.comments}</>}</span>
        <span className="hidden w-[92px] flex-none justify-end @xl:flex"><StatusPill status={t.status} /></span>
      </div>
    </li>
  );
}

/** Column headings over a task table (design: ID · Task · Project · Priority · Who · Due · Status). */
export function TaskTableHead({ showProject = true }: { showProject?: boolean }) {
  const t = useT();
  const h = "truncate text-[11px] font-bold tracking-[.04em] text-text2 uppercase";
  return (
    <div aria-hidden className="@container">
      <div className="flex items-center gap-3 border-b border-border px-3 pt-3.5 pb-2">
        <span className="w-[18px] flex-none" />
        <span className={`hidden w-[54px] flex-none @md:inline ${h}`}>{t("tasks.colId")}</span>
        <span className={`flex-1 ${h}`}>{t("tasks.colTask")}</span>
        {showProject && <span className={`hidden w-[140px] flex-none @3xl:inline ${h}`}>{t("tasks.colProject")}</span>}
        <span className={`hidden w-[74px] flex-none @4xl:inline ${h}`}>{t("tasks.colPriority")}</span>
        <span className={`hidden w-[56px] flex-none @2xl:inline ${h}`}>{t("tasks.colWho")}</span>
        <span className={`w-[96px] flex-none text-right @md:w-[124px] @md:text-left ${h}`}>{t("tasks.colDue")}</span>
        <span className="hidden w-[40px] flex-none @5xl:inline" />
        <span className={`hidden w-[92px] flex-none text-right @xl:inline ${h}`}>{t("tasks.colStatus")}</span>
      </div>
    </div>
  );
}

/** A collapsible group of task rows ("Overdue 2", "Due today · Mon 23 Nov 3", project "● In progress 5"…). */
export function TaskGroup({ title, tasks, tone, dot, showProject, empty, defaultOpen = true, project = false }: { title: string; tasks: TaskRow[]; tone?: string; dot?: string; showProject?: boolean; empty?: string; defaultOpen?: boolean; project?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (!tasks.length && !empty) return null;
  return (
    <section className="mt-3">
      <h3>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-bold hover:bg-hover ${tone ?? "text-text"}`}>
          <Icon name={open ? "down" : "right"} size={15} strokeWidth={2} className={tone ?? "text-text2"} />
          {dot && <span aria-hidden className={`ml-0.5 h-2 w-2 rounded-full ${dot}`} />}
          {title} <span className="tnum font-semibold text-muted">{tasks.length}</span>
        </button>
      </h3>
      {open && (
        <ul className="mt-1 border-t border-border">
          {tasks.map((t) => (project ? <ProjectTaskRow key={t.id} t={t} /> : <TaskRowView key={t.id} t={t} showProject={showProject} />))}
          {!tasks.length && empty && <li className="px-3 py-4 text-center text-[13px] text-muted">{empty}</li>}
        </ul>
      )}
    </section>
  );
}

// ───────────── Project list (design board "Project · List (inline edit)") ─────────────

const cellCls = (on: boolean) => `flex h-8 w-full items-center gap-1.5 rounded-lg px-2 text-left ${on ? "bg-surface shadow-[inset_0_0_0_1.5px_var(--c-brand)]" : "group-hover/row:shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-surface"}`;

/** A project task row with editable cells: assignee, due, priority and status (click a cell to change it). */
export function ProjectTaskRow({ t }: { t: TaskRow }) {
  const { openTask, people, me, tz, refresh } = useTasks();
  const tr = useT();
  const [, start] = useTransition();
  const [editDue, setEditDue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = t.status === "done";
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? tNow("tasks.couldntSave"));
      refresh();
    });
  const dueTz = t.dueTz ?? tz;
  const allDay = !t.dueAt || t.dueAllDay;
  return (
    <li className="@container">
      <div className="group/row relative flex items-center gap-2.5 rounded-[10px] px-3 py-1 hover:bg-hover">
        <DoneCheck t={t} />
        <span className="tnum hidden w-[54px] flex-none font-mono text-[11px] text-muted @xl:inline">{t.key}</span>
        <button type="button" onClick={() => openTask(t.key)} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left">
          <span className="tnum flex-none font-mono text-[11px] text-muted @xl:hidden">{t.key}</span>
          <span className={`min-w-0 truncate text-[14px] font-semibold ${done ? "text-text2 line-through" : "text-text"}`}>{t.title}</span>
          {t.blockedBy > 0 && <span className="flex-none rounded-md bg-danger-tint px-1.5 text-[11px] font-semibold text-danger">{tr("tasks.blockedTag")}</span>}
        </button>

        <span className="hidden w-[170px] flex-none @3xl:block">
          <Popover label={tr("tasks.assigneesOf", { key: t.key })} className="w-full" width={220} button={(o) => <span className={cellCls(o)}><PersonCell ids={t.assigneeIds} /></span>}>
            {() => [...people.values()].map((p) => {
              const on = t.assigneeIds.includes(p.id);
              return (
                <MenuItem key={p.id} on={on} onClick={() => run(() => updateTaskAction(t.id, { assigneeIds: on ? t.assigneeIds.filter((x) => x !== p.id) : [...t.assigneeIds, p.id] }))}>
                  <Face id={p.id} name={p.name} size={20} /><span className="truncate">{p.name}{p.id === me.id ? tr("tasks.me") : ""}</span>
                </MenuItem>
              );
            })}
          </Popover>
        </span>

        <span className="hidden w-[140px] flex-none @md:block">
          {editDue ? (
            <input
              autoFocus
              type={allDay ? "date" : "datetime-local"}
              aria-label={tr("tasks.dueDateOf", { key: t.key })}
              defaultValue={toLocalInput(t.dueAt, dueTz, allDay)}
              onBlur={(e) => { setEditDue(false); if (e.target.value !== toLocalInput(t.dueAt, dueTz, allDay)) run(() => updateTaskAction(t.id, { due: e.target.value || null, dueTz })); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditDue(false); }}
              className="h-8 w-full rounded-lg border border-brand bg-surface px-1.5 text-[12px] outline-none"
            />
          ) : (
            <button type="button" aria-label={tr("tasks.changeDueOf", { key: t.key })} onClick={() => setEditDue(true)} className={cellCls(false)}>
              {t.dueAt ? <DueChip t={t} soft /> : <span className="text-[13px] text-muted">{tr("tasks.noDate")}</span>}
            </button>
          )}
        </span>

        <span className="hidden w-[110px] flex-none @4xl:block">
          <Popover label={tr("tasks.priorityOfKey", { key: t.key })} className="w-full" width={170} button={(o) => (
            <span className={cellCls(o)}>
              {t.priority !== "none" ? <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${PRIORITY[t.priority]?.cls}`}><Icon name="flag" size={13} strokeWidth={2} />{PRIORITY[t.priority]?.label}</span> : <span className="truncate text-[13px] text-muted">{tr("tasks.priority.none")}</span>}
            </span>
          )}>
            {(close) => Object.entries(PRIORITY).map(([k, v]) => (
              <MenuItem key={k} on={t.priority === k} onClick={() => { close(); run(() => updateTaskAction(t.id, { priority: k as TaskRow["priority"] })); }}>
                <span className={`inline-flex items-center gap-1 font-semibold ${v.cls}`}>{k !== "none" && <Icon name="flag" size={13} strokeWidth={2} />}{k === "none" ? tr("tasks.priority.none") : v.label}</span>
              </MenuItem>
            ))}
          </Popover>
        </span>

        <span className="w-[118px] flex-none @md:w-[150px]">
          <Popover label={tr("tasks.statusOfKey", { key: t.key })} className="w-full" width={200} align="right" button={(o) => (
            <span className={cellCls(o)}><StatusPill status={t.status} /><span className="flex-1" /><Icon name="down" size={14} className="text-muted" /></span>
          )}>
            {(close) => STATUS_ORDER.map((s) => (
              <MenuItem key={s} on={t.status === s} onClick={() => { close(); if (s !== t.status) run(() => setStatusAction(t.id, s)); }}>
                <StatusPill status={s} />
              </MenuItem>
            ))}
          </Popover>
        </span>
        {error && <span role="alert" className="absolute right-3 -bottom-3 z-10 rounded-md bg-danger-tint px-2 py-0.5 text-[11px] font-semibold text-danger">{error}</span>}
      </div>
    </li>
  );
}

export function ProjectTableHead() {
  const t = useT();
  const h = "truncate text-[11px] font-bold tracking-[.04em] text-text2 uppercase";
  return (
    <div aria-hidden className="@container">
      <div className="flex items-center gap-2.5 border-b border-border px-3 pb-2">
        <span className="w-[18px] flex-none" />
        <span className={`hidden w-[54px] flex-none @xl:inline ${h}`}>{t("tasks.colId")}</span>
        <span className={`flex-1 ${h}`}>{t("tasks.colTask")}</span>
        <span className={`hidden w-[170px] flex-none pl-2 @3xl:inline ${h}`}>{t("tasks.colAssignee")}</span>
        <span className={`hidden w-[140px] flex-none pl-2 @md:inline ${h}`}>{t("tasks.colDue")}</span>
        <span className={`hidden w-[110px] flex-none pl-2 @4xl:inline ${h}`}>{t("tasks.colPriority")}</span>
        <span className={`w-[118px] flex-none pl-2 @md:w-[150px] ${h}`}>{t("tasks.colStatus")}</span>
      </div>
    </div>
  );
}
