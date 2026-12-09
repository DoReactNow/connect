"use client";

import { useEffect, useState, useTransition } from "react";
import { TIMEZONES } from "@connect/shared";
import { createTaskAction, saveTemplateAction } from "@/app/(app)/tasks/actions";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { loadTaskMeta, type TaskMeta } from "./task-meta";
import { useT } from "@/lib/i18n/client";

/** Create a task — prefilled from a chat message when `from` is given (design TaskFromMessage). */
export function CreateTaskModal({ onClose, from, onCreated, projectId: initialProject, assigneeId }: { onClose: () => void; projectId?: string; assigneeId?: string; from?: { messageId: string; text: string; authorId: string | null; where: string; authorName: string }; onCreated?: (key: string) => void }) {
  const [meta, setMeta] = useState<TaskMeta | null>(null);
  const [title, setTitle] = useState(from ? from.text.replace(/\s+/g, " ").slice(0, 120) : "");
  const [description, setDescription] = useState(from ? from.text : "");
  // "" until the task info loads, then my own id for "Me" (an empty value made an unassigned task — QA P0-13)
  const [assignee, setAssignee] = useState(assigneeId ?? from?.authorId ?? "");
  const [due, setDue] = useState("");
  const [allDay, setAllDay] = useState(true);
  const [tz, setTz] = useState("Asia/Kolkata");
  const [projectId, setProjectId] = useState(initialProject ?? "");
  const [priority, setPriority] = useState("none");
  const [review, setReview] = useState(false);
  const [post, setPost] = useState(true);
  const [saveTpl, setSaveTpl] = useState(false);
  const [checklist, setChecklist] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tr = useT();
  useEffect(() => {
    void loadTaskMeta().then((m) => {
      setMeta(m);
      if (m) {
        setTz(m.tz);
        setAssignee((a) => a || m.me.id);
      }
    });
  }, []);
  const applyTemplate = (id: string) => {
    const t = meta?.templates.find((x) => x.id === id)?.data;
    if (!t) return;
    setTitle(t.title);
    setDescription(t.description ?? "");
    setPriority(t.priority ?? "none");
    setReview(Boolean(t.requiresReview));
    setChecklist(t.checklist ?? []);
    if (t.dueInDays != null) {
      // Today + N days on the calendar of the task's time zone (toISOString is UTC: a day early before 05:30 IST)
      const d = new Date(Date.now() + t.dueInDays * 86400000);
      setDue(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d));
      setAllDay(true);
    }
  };
  return (
    <Modal title={from ? tr("tasks.createFromMessage") : tr("tasks.newTask")} onClose={onClose} wide>
      {from && (
        <blockquote className="mb-3 rounded-md border-l-4 border-brand-200 bg-well p-2 text-[13px]">
          <div className="text-[12px] text-muted">{from.authorName} · {from.where}</div>
          <div className="line-clamp-3">{from.text}</div>
        </blockquote>
      )}
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await createTaskAction({
              title, description, projectId: projectId || null, assigneeIds: assignee && assignee !== "__none" ? [assignee] : meta && assignee !== "__none" ? [meta.me.id] : [], priority: priority as never,
              due: due ? (allDay ? due.slice(0, 10) : due) : null, dueTz: tz, requiresReview: review, checklist,
              fromMessageId: from?.messageId ?? null, postCard: post,
            });
            if (!r.ok) return setError(r.error);
            if (saveTpl) await saveTemplateAction({ name: title, projectId: projectId || null, data: { title, description, priority: priority as never, requiresReview: review, checklist } });
            onCreated?.(r.data.key);
            onClose();
          });
        }}
      >
        {meta && meta.templates.length > 0 && (
          <select aria-label={tr("tasks.startFromTemplate")} defaultValue="" onChange={(e) => applyTemplate(e.target.value)} className={`${field} h-9 text-[13px]`}>
            <option value="">{tr("tasks.startFromTemplateOpt")}</option>
            {meta.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <label className="text-[13px] font-semibold" htmlFor="ct-title">{tr("tasks.fieldTitle")}</label>
        <input id="ct-title" value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} h-10 text-[14px]`} />
        <label className="text-[13px] font-semibold" htmlFor="ct-desc">{tr("tasks.description")}</label>
        <textarea id="ct-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={`${field} py-2 text-[14px]`} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[13px] font-semibold">{tr("tasks.assignee")}
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={`${field} mt-1 h-9 text-[14px] font-normal`}>
              <option value={meta?.me.id ?? ""}>{tr("tasks.meOption")}</option>
              <option value="__none">{tr("tasks.unassigned")}</option>
              {meta?.people.filter((p) => p.id !== meta.me.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-semibold">{tr("tasks.project")}
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={`${field} mt-1 h-9 text-[14px] font-normal`}>
              <option value="">{tr("tasks.noProject")}</option>
              {meta?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-semibold">{tr("tasks.due")}
            <div className="mt-1 flex gap-2">
              <input type={allDay ? "date" : "datetime-local"} value={allDay ? due.slice(0, 10) : due} onChange={(e) => setDue(e.target.value)} className={`${field} h-9 text-[14px] font-normal`} />
              <label className="flex items-center gap-1 text-[12px] font-normal"><input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />{tr("tasks.allDay")}</label>
            </div>
          </label>
          <label className="text-[13px] font-semibold">{tr("tasks.dueTzLong")}
            <select value={tz} onChange={(e) => setTz(e.target.value)} className={`${field} mt-1 h-9 text-[14px] font-normal`}>
              {TIMEZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-semibold">{tr("tasks.priorityLabel")}
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`${field} mt-1 h-9 text-[14px] font-normal`}>
              <option value="none">{tr("tasks.priority.none")}</option><option value="urgent">{tr("tasks.priority.urgent")}</option><option value="high">{tr("tasks.priority.high")}</option><option value="medium">{tr("tasks.priority.medium")}</option><option value="low">{tr("tasks.priority.low")}</option>
            </select>
          </label>
        </div>
        {checklist.length > 0 && <p className="text-[12px] text-text2">{tr("tasks.checklistFromTemplate", { items: checklist.join(" · ") })}</p>}
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />{tr("tasks.requiresReview")}</label>
        {from && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={post} onChange={(e) => setPost(e.target.checked)} />{tr("tasks.postCardIn", { where: from.where })}</label>}
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={saveTpl} onChange={(e) => setSaveTpl(e.target.checked)} />{tr("tasks.saveAsTemplate")}</label>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn.ghost} h-10 px-4 text-sm`}>{tr("common.cancel")}</button>
          <button type="submit" disabled={pending || !title.trim()} className={`${btn.primary} h-10 px-4 text-sm`}>{pending ? tr("tasks.creating") : tr("tasks.createTask")}</button>
        </div>
      </form>
    </Modal>
  );
}
