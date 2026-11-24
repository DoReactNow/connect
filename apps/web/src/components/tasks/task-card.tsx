"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { RealtimeEvent } from "@connect/shared";
import type { TaskDetail } from "@connect/db/tasks";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { useRealtime } from "../realtime-provider";
import { STATUS } from "./task-ui";

/** Live task card inside a chat message (status, people and due date update in place). */
export function TaskCard({ taskId, taskKey, names }: { taskId: string; taskKey: string; names: Map<string, string> }) {
  const { socket } = useRealtime();
  const [d, setD] = useState<TaskDetail | null | false>(null);
  const [pending, start] = useTransition();
  const load = () => void fetch(`/api/tasks/${taskId}`, { cache: "no-store" }).then(async (r) => setD(r.ok ? await r.json() : false));
  useEffect(load, [taskId]);
  useEffect(() => {
    if (!socket) return;
    const on = (p: { id: string }) => p.id === taskId && load();
    socket.on(RealtimeEvent.TaskChanged, on);
    return () => {
      socket.off(RealtimeEvent.TaskChanged, on);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, taskId]);
  if (d === false) return <div className="mt-1 rounded-md border border-border bg-well p-2.5 text-[13px] text-muted">Task {taskKey} — you don’t have access, or it was deleted.</div>;
  if (!d) return <div className="mt-1 h-[68px] w-full max-w-[420px] animate-pulse rounded-md bg-well" />;
  const t = d.task;
  const done = t.status === "done";
  const due = t.dueAt ? new Date(t.dueAt) : null;
  const late = due && !done && due.getTime() < Date.now();
  return (
    <div className="mt-1 max-w-[440px] rounded-lg border border-border bg-surface p-3 shadow-sm">
      <div className="flex items-center gap-2 text-[12px]">
        <span className="font-mono text-muted">{t.key}</span>
        <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS[t.status]?.cls}`}>{STATUS[t.status]?.label}</span>
        {t.projectName && <span className="truncate text-text2">{t.projectName}</span>}
      </div>
      <div className={`mt-1 text-[15px] font-semibold ${done ? "text-muted line-through" : ""}`}>{t.title}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[12px] text-text2">
        <span>{t.assigneeIds.length ? t.assigneeIds.map((a) => names.get(a) ?? "someone").join(", ") : "Unassigned"}</span>
        {due && <span className={late ? "font-semibold text-danger" : ""}>Due {due.toLocaleString("en-IN", { day: "numeric", month: "short", ...(t.dueAllDay ? {} : { hour: "numeric", minute: "2-digit" }) })}</span>}
        {t.checklistTotal > 0 && <span>☑ {t.checklistDone}/{t.checklistTotal}</span>}
      </div>
      <div className="mt-2 flex gap-2">
        <Link href={`/tasks?t=${t.key}`} className="rounded-md px-2.5 py-1 text-[13px] font-semibold text-brand-text shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover">Open</Link>
        {!done && t.status !== "in_review" && (
          <button type="button" disabled={pending} onClick={() => start(async () => void (await setStatusAction(t.id, "done")))} className="rounded-md px-2.5 py-1 text-[13px] font-semibold text-success shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover">
            {t.requiresReview ? "Send for review" : "Mark done"}
          </button>
        )}
      </div>
    </div>
  );
}
