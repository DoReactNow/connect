"use client";

import { useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { moveTaskAction } from "@/app/(app)/tasks/actions";
import { Icon } from "../icons";
import { QuickAdd } from "./quick-add";
import { Faces, PRIORITY, STATUS, STATUS_ORDER, fmtDue, useTasks } from "./task-ui";

/** Columns by status; drag a card to move it (with review on, "Done" goes to "In review" first). */
export function TaskBoard({ tasks, setTasks, projectId }: { tasks: TaskRow[]; setTasks: (t: TaskRow[]) => void; projectId?: string }) {
  const { tz, openTask } = useTasks();
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cols = STATUS_ORDER.map((s) => ({ s, items: tasks.filter((t) => t.status === s).sort((a, b) => a.position - b.position) }));
  const [adding, setAdding] = useState(false);
  const dot: Record<string, string> = { todo: "bg-offline", in_progress: "bg-info", in_review: "bg-away", blocked: "bg-danger", done: "bg-online" };

  async function drop(status: string, beforeId: string | null, id: string) {
    setOver(null);
    const col = cols.find((c) => c.s === status)!.items.filter((t) => t.id !== id);
    const idx = beforeId ? col.findIndex((t) => t.id === beforeId) : col.length;
    const prev = col[idx - 1]?.position ?? (col[0]?.position ?? Date.now()) - 1000;
    const next = col[idx]?.position ?? prev + 2000;
    const position = (prev + next) / 2;
    setTasks(tasks.map((t) => (t.id === id ? { ...t, status: status as TaskRow["status"], position } : t)));
    const r = await moveTaskAction(id, status as TaskRow["status"], position);
    if (!r.ok) setError(r.error);
    else if (r.data.status !== status) setTasks(tasks.map((t) => (t.id === id ? { ...t, status: r.data.status as TaskRow["status"], position } : t)));
  }

  // Design board "Project board": well-coloured columns with a dot, name, count and +; cards with labels, title,
  // checklist bar, due chip, priority flag, attachments/comments and the assignee
  return (
    <div>
      {error && <p role="alert" className="mb-2 text-[13px] text-danger">{error}</p>}
      <div className="flex items-start gap-3 overflow-x-auto pb-3">
        {cols.map((c) => (
          <section
            key={c.s}
            onDragOver={(e) => { e.preventDefault(); setOver(c.s); }}
            onDragLeave={() => setOver((o) => (o === c.s ? null : o))}
            onDrop={(e) => { e.preventDefault(); void drop(c.s, null, e.dataTransfer.getData("text/task")); }}
            className={`flex min-w-[240px] flex-1 flex-col gap-2.5 rounded-[14px] border bg-well p-3 ${over === c.s ? "border-brand" : "border-border"}`}
            aria-label={STATUS[c.s]!.label}
          >
            <h3 className="flex items-center gap-2 px-1 py-0.5">
              <span className={`h-2 w-2 rounded-full ${dot[c.s] ?? "bg-offline"}`} />
              <span className="text-[14px] font-bold">{STATUS[c.s]!.label}</span>
              <span className="tnum text-[12px] font-semibold text-muted">{c.items.length}</span>
              <span className="flex-1" />
              {c.s === "todo" && <button type="button" onClick={() => setAdding(true)} aria-label={`Add task to ${STATUS[c.s]!.label}`} className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-lg text-text2 hover:bg-hover"><Icon name="plus" size={15} /></button>}
            </h3>
            <ul className="flex min-h-[40px] flex-col gap-2.5">
              {c.items.map((t) => {
                const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt));
                const pct = t.checklistTotal ? Math.round((t.checklistDone / t.checklistTotal) * 100) : 0;
                return (
                  <li
                    key={t.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/task", t.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void drop(c.s, t.id, e.dataTransfer.getData("text/task")); }}
                    className="cursor-grab rounded-xl border border-border bg-surface p-3 hover:border-border2 active:cursor-grabbing dark:bg-raised"
                  >
                    <button type="button" onClick={() => openTask(t.key)} className="flex w-full flex-col gap-[9px] text-left">
                      {t.labels.length > 0 && <span className="flex flex-wrap gap-1.5">{t.labels.map((l) => <span key={l} className="rounded-md bg-tint px-1.5 py-px text-[11px] font-semibold text-brand-text">{l}</span>)}</span>}
                      <span className="text-[14px] leading-[19px] font-semibold">{t.title}</span>
                      {t.checklistTotal > 0 && <span aria-hidden className="block h-1 overflow-hidden rounded-full bg-hover"><span className="block h-full bg-online" style={{ width: `${pct}%` }} /></span>}
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {due.text && <span className={`tnum inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${due.late ? "bg-danger-tint text-danger" : due.today ? "bg-warn-tint text-warning" : "bg-hover text-text2"}`}><Icon name="calendar" size={12} strokeWidth={2} />{due.text}</span>}
                        {t.priority !== "none" && <span title={`${PRIORITY[t.priority]!.label} priority`} className={PRIORITY[t.priority]!.cls}><Icon name="flag" size={13} strokeWidth={2} /></span>}
                        {t.checklistTotal > 0 && <span className="tnum inline-flex items-center gap-1 text-[12px] text-text2"><Icon name="tasks" size={13} />{t.checklistDone}/{t.checklistTotal}</span>}
                        <span className="flex-1" />
                        {t.comments > 0 && <span className="inline-flex items-center gap-0.5 text-[12px] text-muted"><Icon name="chat" size={12} />{t.comments}</span>}
                        <Faces ids={t.assigneeIds} size={22} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {c.s === "todo" && (adding ? <QuickAdd projectId={projectId} placeholder="Add task" /> : (
              <button type="button" onClick={() => setAdding(true)} className="flex h-[34px] items-center gap-1.5 rounded-[10px] px-2 text-[13px] text-text2 hover:bg-hover"><Icon name="plus" size={14} />Add task</button>
            ))}
          </section>
        ))}
      </div>
      <p className="text-[12px] text-muted">Drag cards between columns. Keyboard: open a task and change its status there.</p>
    </div>
  );
}
