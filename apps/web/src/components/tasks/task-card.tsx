"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { RealtimeEvent } from "@connect/shared";
import type { TaskDetail } from "@connect/db/tasks";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { useRealtime } from "../realtime-provider";
import { Icon } from "../icons";
import { btn } from "../ui";
import { Avatar } from "../chat/chat-shell";
import { STATUS } from "./task-ui";
import { langNow, tNow, useT } from "@/lib/i18n/client";
import { dateLocale } from "@/lib/i18n/core";

/** Due-date chip used in chat (design parts.py → task_card / details): red when overdue, amber within 48 hours. */
export function dueChip(dueAt: string | null, done: boolean, now = Date.now()) {
  if (!dueAt) return null;
  const d = new Date(dueAt);
  const ms = d.getTime() - now;
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(d) - day(new Date(now))) / 86400000);
  const locale = dateLocale(langNow());
  const short = days === 0 ? tNow("tasks.dueWhenToday") : days === 1 ? tNow("tasks.dueWhenTomorrow") : days > 1 && days < 7 ? d.toLocaleDateString(locale, { weekday: "short" }) : d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  const label = tNow("tasks.dueOn", { when: short });
  if (done) return { label, cls: "bg-success-tint text-success" };
  if (ms < 0) {
    const late = Math.floor(-ms / 86400000);
    return { label: late >= 1 ? tNow("tasks.dueOverdueDays", { count: late }) : tNow("tasks.overdue"), cls: "bg-danger-tint text-danger" };
  }
  if (ms < 48 * 3600000) return { label, cls: "bg-warn-tint text-warning" };
  return { label, cls: "bg-hover text-text2" };
}

const BAR: Record<string, string> = { todo: "bg-offline", in_progress: "bg-info", in_review: "bg-away", done: "bg-online", blocked: "bg-danger" };
const PRIO: Record<string, { cls: string }> = {
  urgent: { cls: "text-danger" },
  high: { cls: "text-danger" },
  medium: { cls: "text-warning" },
  low: { cls: "text-muted" },
};

/** Live task card inside a chat message (design parts.py → task_card): status bar, priority, assignee, due; Start / Mark done / Reopen. */
export function TaskCard({ taskId, taskKey, names }: { taskId: string; taskKey: string; names: Map<string, string> }) {
  const { socket } = useRealtime();
  const [d, setD] = useState<TaskDetail | null | false>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tr = useT();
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
  if (d === false) return <div className="mt-1 rounded-xl border border-border bg-well p-2.5 text-[13px] text-muted">{tr("tasks.noAccess", { key: taskKey })}</div>;
  if (!d) return <div className="mt-1 h-[104px] w-[440px] max-w-full animate-pulse rounded-xl bg-well" />;
  const t = d.task;
  const done = t.status === "done";
  const due = dueChip(t.dueAt, done);
  const prio = PRIO[t.priority];
  const who = t.assigneeIds[0];
  const set = (status: "todo" | "in_progress" | "done") =>
    start(async () => {
      setError(null);
      const r = await setStatusAction(t.id, status);
      if (r && "ok" in r && !r.ok) setError((r as { error?: string }).error ?? tr("tasks.couldntUpdate"));
    });
  const small = "h-8 px-3 text-[13px]";
  return (
    <article aria-label={tr("tasks.taskKey", { key: t.key })} className="mt-1 flex w-[440px] max-w-full overflow-hidden rounded-xl border border-border bg-surface dark:bg-raised">
      <span aria-hidden className={`w-1 flex-none ${BAR[t.status] ?? "bg-offline"}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 px-3.5 py-3">
        <div className="flex items-center gap-2">
          <span className="tnum font-mono text-[12px] font-medium text-muted">{t.key}</span>
          {t.projectName && <span className="truncate text-[12px] text-text2">{t.projectName}</span>}
          <span className="flex-1" />
          {prio && <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${prio.cls}`}><Icon name="flag" size={13} strokeWidth={2} />{tr(`tasks.priority.${t.priority as "urgent"}`)}</span>}
          <span className={`inline-flex h-5 items-center rounded-full px-[7px] text-[12px] font-bold whitespace-nowrap ${STATUS[t.status]?.cls ?? ""}`}>{STATUS[t.status]?.label ?? t.status}</span>
        </div>
        <Link href={`/tasks?t=${t.key}`} className={`text-[15px] leading-5 font-bold hover:underline ${done ? "text-text2 line-through" : "text-text"}`}>{t.title}</Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-[13px] text-text2">
            {who ? <Avatar person={{ id: who, name: names.get(who) ?? "?" }} size={20} /> : null}
            {who ? `${names.get(who) ?? tr("tasks.someone")}${t.assigneeIds.length > 1 ? ` +${t.assigneeIds.length - 1}` : ""}` : tr("tasks.unassigned")}
          </span>
          {due && <span className={`tnum inline-flex h-5 items-center gap-1 rounded-full px-[7px] text-[12px] font-bold whitespace-nowrap ${due.cls}`}><Icon name="calendar" size={12} strokeWidth={2} />{due.label}</span>}
          {t.checklistTotal > 0 && <span className="tnum text-[12px] text-muted">☑ {t.checklistDone}/{t.checklistTotal}</span>}
          <span className="flex-1" />
          <span className="flex gap-1.5">
            {t.status === "todo" && (
              <button type="button" disabled={pending} onClick={() => set("in_progress")} className={`${btn.secondary} ${small}`}><Icon name="play" size={13} />{tr("tasks.start")}</button>
            )}
            {!done && t.status !== "in_review" && (
              <button type="button" disabled={pending} onClick={() => set("done")} className={`${btn.primary} ${small}`}><Icon name="check" size={14} strokeWidth={2} />{t.requiresReview ? tr("tasks.sendForReview") : tr("tasks.markDone")}</button>
            )}
            {done && <button type="button" disabled={pending} onClick={() => set("todo")} className={`${btn.secondary} ${small}`}>{tr("tasks.reopen")}</button>}
            <Link href={`/tasks?t=${t.key}`} className={`${btn.ghost} h-8 px-2.5 text-[13px]`}>{tr("tasks.open")}</Link>
          </span>
        </div>
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
      </div>
    </article>
  );
}
