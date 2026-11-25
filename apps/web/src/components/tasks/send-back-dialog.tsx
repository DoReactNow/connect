"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { TaskDetail } from "@connect/db/tasks";
import { requestChangeAction, setStatusAction } from "@/app/(app)/tasks/actions";
import { Icon } from "../icons";
import { fieldBase } from "../ui";
import { dayKey, toLocalInput, useTasks } from "./task-ui";
import { useT } from "@/lib/i18n/client";

export const REQUEST_TYPES = { more_time: "Request more time", need_info: "Need more information", blocked: "Blocked by something", cant_do: "Can’t do this — take it back" } as const;
type ReqType = keyof typeof REQUEST_TYPES;

/**
 * Design board "TaskSendBack": a dialog over the drawer.
 *  - assignee → the reviewer (or creator): reason, what they need, a proposed due date; the reviewer accepts or keeps
 *    the original.
 *  - reviewer, while the task is in review → back to the assignee with what needs changing (status → In progress).
 */
export function SendBackDialog({ d, mode, onClose, onDone }: { d: TaskDetail; mode: "assignee" | "reviewer"; onClose: () => void; onDone: () => void }) {
  const { people, tz } = useTasks();
  const t = d.task;
  const dueTz = t.dueTz ?? tz;
  const [reason, setReason] = useState("");
  const [type, setType] = useState<ReqType>("more_time");
  const [proposed, setProposed] = useState(() => toLocalInput(t.dueAt ? new Date(Date.parse(t.dueAt) + 2 * 86400000).toISOString() : new Date(Date.now() + 2 * 86400000).toISOString(), dueTz, false));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const tr = useT();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    document.addEventListener("keydown", esc, true);
    ref.current?.querySelector<HTMLElement>("textarea")?.focus();
    return () => document.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const name = (id: string | null | undefined) => (id ? (people.get(id)?.name ?? tr("tasks.someone")) : tr("tasks.someone"));
  const first = (id: string | null | undefined) => name(id).split(" ")[0];
  const to = mode === "assignee" ? (t.reviewerId ?? t.creatorId) : (t.assigneeIds[0] ?? t.creatorId);
  const many = mode === "reviewer" && t.assigneeIds.length > 1;
  const toLabel = many ? tr("tasks.theAssignees") : first(to);

  // Dependency warning: moving this task's date later can push the tasks waiting on it
  const openBlocking = d.blocking.filter((b) => !b.done);
  let slipDays = 0;
  if (mode === "assignee" && type === "more_time" && proposed && t.dueAt) {
    const a = dayKey(new Date(t.dueAt), dueTz), b = proposed.slice(0, 10);
    slipDays = Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  }

  const submit = () =>
    start(async () => {
      setError(null);
      const r = mode === "assignee"
        ? await requestChangeAction(t.id, { type, reason, proposedDue: type === "more_time" ? proposed || null : null })
        : await setStatusAction(t.id, "in_progress", reason.trim());
      if (!r.ok) return setError(r.error);
      onDone();
    });

  const label = "text-[13px] font-semibold text-text";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="sb-title" className="w-full max-w-[520px] rounded-2xl border border-border bg-raised shadow-overlay">
        <div className="flex items-start gap-3 px-6 pt-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] text-text2"><span className="tnum font-mono">{t.key}</span> · {t.title}</p>
            <h2 id="sb-title" className="mt-0.5 text-[18px] leading-6 font-bold">{tr("tasks.sendBackTitle", { name: toLabel })}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={tr("common.close")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
        </div>
        <div className="px-6 pt-3 pb-5">
          <p className="mb-3.5 text-[14px] text-text2">
            {mode === "assignee"
              ? tr(t.reviewerId ? (type === "more_time" ? "tasks.sbAssigneeReviewerDate" : "tasks.sbAssigneeReviewer") : type === "more_time" ? "tasks.sbAssigneeCreatorDate" : "tasks.sbAssigneeCreator", { name: first(to) })
              : many ? tr("tasks.sbReviewerMany") : tr("tasks.sbReviewerOne", { name: toLabel })}
          </p>
          <div className="mb-3.5 flex flex-col gap-1.5">
            <label htmlFor="sb-reason" className={label}>{mode === "assignee" ? tr("tasks.reason") : tr("tasks.whatChange")}</label>
            <textarea id="sb-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${fieldBase} w-full resize-none py-2.5 text-[14px] leading-5`} placeholder={mode === "assignee" ? tr("tasks.reasonPh") : tr("tasks.changePh")} />
          </div>
          {mode === "assignee" && (
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex flex-col gap-1.5 sm:w-1/2">
                <label htmlFor="sb-type" className={label}>{tr("tasks.type")}</label>
                <select id="sb-type" value={type} onChange={(e) => setType(e.target.value as ReqType)} className={`${fieldBase} h-10 text-[14px]`}>
                  {(Object.keys(REQUEST_TYPES) as ReqType[]).map((k) => <option key={k} value={k}>{tr(`tasks.request.${k}`)}</option>)}
                </select>
              </div>
              {type === "more_time" && (
                <div className="flex flex-col gap-1.5 sm:w-1/2">
                  <label htmlFor="sb-date" className={label}>{tr("tasks.proposedDue")}</label>
                  <input id="sb-date" type="datetime-local" value={proposed} onChange={(e) => setProposed(e.target.value)} className={`${fieldBase} h-10 text-[14px]`} />
                </div>
              )}
            </div>
          )}
          {mode === "assignee" && type === "more_time" && slipDays > 0 && openBlocking.length > 0 && (
            <div role="note" className="mt-3.5 flex gap-2 rounded-[10px] bg-warn-tint px-3 py-2.5 text-[13px] text-warning">
              <Icon name="info" size={16} strokeWidth={2} className="mt-px" />
              <span>{openBlocking.length === 1 ? tr("tasks.slipOne", { task: `${openBlocking[0]!.key} · ${openBlocking[0]!.title}`, count: slipDays }) : tr("tasks.slipMany", { n: openBlocking.length, keys: openBlocking.map((b) => b.key).join(", "), count: slipDays })}</span>
            </div>
          )}
          {mode === "assignee" && type === "more_time" && slipDays < 0 && <p className="mt-2 text-[12px] text-text2">{tr("tasks.earlierThanDue")}</p>}
          {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-6 py-3.5">
          <button type="button" onClick={onClose} className="inline-flex h-9 items-center rounded-[10px] px-3.5 text-[13px] font-semibold text-text hover:bg-hover">{tr("common.cancel")}</button>
          <button type="button" disabled={!reason.trim() || pending || (mode === "assignee" && type === "more_time" && !proposed)} onClick={submit} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3.5 text-[13px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60">
            <Icon name="reply" size={15} strokeWidth={2} />{pending ? tr("tasks.sending") : tr("tasks.sendBack")}
          </button>
        </div>
      </div>
    </div>
  );
}
