"use client";

import { useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { moveTaskAction } from "@/app/(app)/tasks/actions";
import { QuickAdd } from "./quick-add";
import { Faces, PRIORITY, STATUS, STATUS_ORDER, fmtDue, useTasks } from "./task-ui";

/** Columns by status; drag a card to move it (with review on, "Done" goes to "In review" first). */
export function TaskBoard({ tasks, setTasks, projectId }: { tasks: TaskRow[]; setTasks: (t: TaskRow[]) => void; projectId?: string }) {
  const { tz, openTask } = useTasks();
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cols = STATUS_ORDER.map((s) => ({ s, items: tasks.filter((t) => t.status === s).sort((a, b) => a.position - b.position) }));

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

  return (
    <div>
      {error && <p role="alert" className="mb-2 text-[13px] text-danger">{error}</p>}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {cols.map((c) => (
          <section
            key={c.s}
            onDragOver={(e) => { e.preventDefault(); setOver(c.s); }}
            onDragLeave={() => setOver((o) => (o === c.s ? null : o))}
            onDrop={(e) => { e.preventDefault(); void drop(c.s, null, e.dataTransfer.getData("text/task")); }}
            className={`flex w-[272px] shrink-0 flex-col rounded-xl border bg-well p-2 ${over === c.s ? "border-brand" : "border-border"}`}
            aria-label={STATUS[c.s]!.label}
          >
            <h3 className="flex items-center gap-2 px-1 pb-2 text-[13px] font-bold">
              <span className={`rounded-full px-2 py-0.5 text-[12px] ${STATUS[c.s]!.cls}`}>{STATUS[c.s]!.label}</span>
              <span className="tnum text-muted">{c.items.length}</span>
            </h3>
            <ul className="flex min-h-[40px] flex-col gap-2">
              {c.items.map((t) => {
                const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt));
                return (
                  <li
                    key={t.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/task", t.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void drop(c.s, t.id, e.dataTransfer.getData("text/task")); }}
                    className="cursor-grab rounded-lg border border-border bg-surface p-2.5 shadow-sm active:cursor-grabbing"
                  >
                    <button type="button" onClick={() => openTask(t.key)} className="w-full text-left">
                      {t.labels.length > 0 && <div className="mb-1 flex flex-wrap gap-1">{t.labels.map((l) => <span key={l} className="rounded bg-well px-1.5 text-[11px] text-text2">{l}</span>)}</div>}
                      <div className="text-[14px] font-semibold">{t.title}</div>
                      <div className="mt-1.5 flex items-center gap-2 text-[12px] text-text2">
                        <span className="font-mono text-muted">{t.key}</span>
                        {due.text && <span className={due.late ? "font-semibold text-danger" : ""}>{due.text}</span>}
                        {t.checklistTotal > 0 && <span>☑ {t.checklistDone}/{t.checklistTotal}</span>}
                        {t.comments > 0 && <span>💬 {t.comments}</span>}
                        {t.priority !== "none" && <span className={`font-semibold ${PRIORITY[t.priority]!.cls}`}>{PRIORITY[t.priority]!.label}</span>}
                        <span className="ml-auto"><Faces ids={t.assigneeIds} size={20} /></span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            {c.s === "todo" && <div className="mt-2"><QuickAdd projectId={projectId} placeholder="Add task" /></div>}
          </section>
        ))}
      </div>
      <p className="text-[12px] text-muted">Drag cards between columns. Keyboard: open a task and change its status there.</p>
    </div>
  );
}
