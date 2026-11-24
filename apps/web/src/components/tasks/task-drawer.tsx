"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { TIMEZONES, tzLabel } from "@connect/shared";
import type { TaskDetail } from "@connect/db/tasks";
import {
  blockedByAction,
  checklistAction,
  commentAction,
  deleteTaskAction,
  setStatusAction,
  updateTaskAction,
  watchAction,
  type TaskPatch,
} from "@/app/(app)/tasks/actions";
import { fieldBase } from "../ui";
import { QuickAdd } from "./quick-add";
import { Icon } from "../icons";
import { Faces, PRIORITY, STATUS, STATUS_ORDER, fmtDue, toLocalInput, useTasks } from "./task-ui";
import { TaskRowView } from "./task-list";

const ACTIVITY: Record<string, (d: Record<string, unknown>, n: (id: string) => string) => string> = {
  created: () => "created the task",
  status: (d) => `moved it to ${STATUS[String(d.to)]?.label ?? d.to}`,
  review_requested: () => "sent it for review",
  sent_back: (d) => `sent it back${d.reason ? `: “${d.reason}”` : ""}`,
  approved: () => "approved it",
  assignees: (d, n) => [((d.added as string[]) ?? []).length ? `assigned ${(d.added as string[]).map(n).join(", ")}` : "", ((d.removed as string[]) ?? []).length ? `removed ${(d.removed as string[]).map(n).join(", ")}` : ""].filter(Boolean).join(" · "),
  due: (d) => (d.to ? "changed the due date" : "removed the due date"),
  priority: (d) => `set priority to ${PRIORITY[String(d.to)]?.label ?? d.to}`,
  title: () => "renamed the task",
  description: () => "edited the description",
  reviewer: (d, n) => (d.to ? `made ${n(String(d.to))} the reviewer` : "removed the reviewer"),
  repeat: (d) => (d.to ? `set it to repeat ${d.to}` : "stopped repeating"),
  checklist: (d) => `${d.done ? "ticked" : "unticked"} “${d.text}”`,
  comment: () => "commented",
  file: (d) => `attached ${d.name}`,
  blocked_by: (d) => `marked it blocked by #${d.number}`,
  unblocked_by: (d) => `removed blocker #${d.number}`,
  automation: (d) => `ran automation “${d.name}”`,
  deleted: () => "deleted the task",
  project: () => "moved it to another project",
};

export function TaskDrawer() {
  const sp = useSearchParams();
  const key = sp.get("t");
  const { openTask, version } = useTasks();
  const [d, setD] = useState<TaskDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    if (!key) return;
    const r = await fetch(`/api/tasks/${encodeURIComponent(key)}`, { cache: "no-store" });
    if (r.ok) {
      setD(await r.json());
      setMissing(false);
    } else setMissing(true);
  }, [key]);
  useEffect(() => {
    setD(null);
    void load();
  }, [load]);
  useEffect(() => {
    if (key) void load();
  }, [version, key, load]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && key && openTask(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [key, openTask]);
  if (!key) return null;
  return (
    <>
    {/* Design board "Task drawer": the page dims behind the drawer; click outside to close */}
    <div aria-hidden onClick={() => openTask(null)} className="fixed inset-0 z-20 hidden bg-black/20 sm:block" />
    <aside className="fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col border-l border-border bg-surface shadow-overlay sm:left-auto sm:w-[560px] md:top-0" aria-label="Task">
      {!d ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-[14px] text-muted">
          {missing ? "Task not found, or you don’t have access." : "Loading…"}
          <button type="button" onClick={() => openTask(null)} className="text-brand-text">Close</button>
        </div>
      ) : (
        <DrawerBody d={d} reload={load} />
      )}
    </aside>
    </>
  );
}

function DrawerBody({ d, reload }: { d: TaskDetail; reload: () => Promise<void> }) {
  const { me, people, projects, tz, openTask, role } = useTasks();
  const t = d.task;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState(t.title);
  const [desc, setDesc] = useState(d.description ?? "");
  const [comment, setComment] = useState("");
  const [sendBack, setSendBack] = useState<string | null>(null);
  const [blockKey, setBlockKey] = useState("");
  const [newItem, setNewItem] = useState("");
  const [showActivity, setShowActivity] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dueTz = t.dueTz ?? tz;
  useEffect(() => {
    setTitle(t.title);
    setDesc(d.description ?? "");
  }, [t.title, d.description]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Failed");
      await reload();
    });
  const patch = (p: TaskPatch) => run(() => updateTaskAction(t.id, p));
  const name = (id: string) => people.get(id)?.name ?? "Someone";
  const isReviewer = t.reviewerId === me.id || (!t.reviewerId && ["owner", "admin"].includes(role));
  const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt));
  const project = projects.find((p) => p.id === t.projectId);
  const watching = d.watcherIds.includes(me.id);
  const label = "text-[13px] text-text2";
  const sel = `${fieldBase} h-8 rounded-[10px] text-[13px]`;

  async function upload(files: FileList) {
    for (const f of Array.from(files)) {
      if (f.size > 2 * 1024 * 1024) {
        setError(`${f.name} is over 2 MB`);
        continue;
      }
      const fd = new FormData();
      fd.set("file", f);
      fd.set("taskId", t.id);
      const r = await fetch("/api/tasks/files", { method: "POST", body: fd });
      if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Upload failed");
    }
    await reload();
  }

  return (
    <>
      <header className="flex items-center gap-1.5 px-5 pt-3.5 pb-1">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[12px] text-text2">
          {project && <span className="inline-flex min-w-0 items-center gap-1.5"><span className="h-2 w-2 flex-none rounded-full" style={{ background: project.color }} /><span className="truncate">{project.name}</span></span>}
          {project && <Icon name="right" size={12} className="text-muted" />}
          {d.parent && <><button type="button" onClick={() => openTask(d.parent!.key)} className="font-mono text-brand-text hover:underline">{d.parent.key}</button><Icon name="right" size={12} className="text-muted" /></>}
          <span className="font-mono text-muted">{t.key}</span>
        </nav>
        <div className="ml-auto flex items-center gap-0.5">
          <button type="button" onClick={() => run(() => watchAction(t.id, !watching))} aria-pressed={watching} className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ${watching ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`}><Icon name="bell" size={14} strokeWidth={2} />{watching ? "Following" : "Follow"}</button>
          <button type="button" onClick={() => void navigator.clipboard.writeText(`${location.origin}/tasks?t=${t.key}`)} aria-label="Copy link" title="Copy link" className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="link" size={17} /></button>
          <button type="button" onClick={() => openTask(null)} aria-label="Close task" className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 pt-1 pb-4">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== t.title && patch({ title })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          aria-label="Title"
          className="-mx-1.5 w-[calc(100%+12px)] rounded-[10px] bg-transparent px-1.5 py-1 text-[22px] leading-7 font-bold outline-none hover:bg-hover focus:bg-well"
        />

        {/* Status + review */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select aria-label="Status" value={t.status} disabled={pending} onChange={(e) => run(() => setStatusAction(t.id, e.target.value as never))} className={`h-8 rounded-[10px] px-2.5 text-[13px] font-semibold ${STATUS[t.status]?.cls}`}>
            {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS[s]!.label}</option>)}
          </select>
          {t.status !== "done" && t.status !== "in_review" && (
            <button type="button" disabled={pending} onClick={() => run(() => setStatusAction(t.id, "done"))} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand hover:bg-brand-hover">
              <Icon name="check" size={14} strokeWidth={2.4} />{t.requiresReview && !isReviewer ? "Send for review" : "Mark done"}
            </button>
          )}
          {t.status === "in_review" && isReviewer && (
            <>
              <button type="button" disabled={pending} onClick={() => run(() => setStatusAction(t.id, "done"))} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand hover:bg-brand-hover"><Icon name="check" size={14} strokeWidth={2.4} />Approve</button>
              <button type="button" disabled={pending} onClick={() => setSendBack("")} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"><Icon name="reply" size={14} />Send back</button>
            </>
          )}
          {t.status === "in_review" && !isReviewer && <span className="text-[12px] text-muted">Waiting for {t.reviewerId ? name(t.reviewerId) : "a reviewer"}</span>}
          {t.blockedBy > 0 && <span className="rounded bg-danger-tint px-2 py-0.5 text-[12px] font-semibold text-danger">Blocked by {t.blockedBy} open task{t.blockedBy > 1 ? "s" : ""}</span>}
        </div>
        {sendBack !== null && (
          <div className="mt-2 rounded-md border border-danger/40 bg-danger-tint/40 p-2">
            <label className="text-[12px] font-semibold" htmlFor="sb">What needs changing?</label>
            <textarea id="sb" autoFocus value={sendBack} onChange={(e) => setSendBack(e.target.value)} rows={2} className={`${fieldBase} mt-1 w-full py-1.5 text-[13px]`} />
            <div className="mt-1 flex gap-2">
              <button type="button" disabled={!sendBack.trim()} onClick={() => { const reason = sendBack; setSendBack(null); run(() => setStatusAction(t.id, "in_progress", reason)); }} className="rounded-md bg-danger px-3 py-1 text-[13px] font-semibold text-white">Send back</button>
              <button type="button" onClick={() => setSendBack(null)} className="rounded-md px-3 py-1 text-[13px]">Cancel</button>
            </div>
          </div>
        )}

        {/* Fields */}
        <dl className="mt-4 grid grid-cols-[110px_1fr] items-center gap-x-3 gap-y-3 border-b border-border pb-4 text-[13px]">
          <dt className={label}>Assignees</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            {t.assigneeIds.map((id) => (
              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-tint px-2 py-0.5 text-[12px] font-semibold text-brand-text">
                {name(id)}
                <button type="button" aria-label={`Remove ${name(id)}`} onClick={() => patch({ assigneeIds: t.assigneeIds.filter((x) => x !== id) })}>✕</button>
              </span>
            ))}
            <select aria-label="Add assignee" value="" onChange={(e) => e.target.value && patch({ assigneeIds: [...t.assigneeIds, e.target.value] })} className={`${sel} w-[150px]`}>
              <option value="">+ Add person</option>
              {[...people.values()].filter((p) => !t.assigneeIds.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === me.id ? " (me)" : ""}</option>)}
            </select>
          </dd>

          <dt className={label}>Due date</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            <input
              type={t.dueAllDay ? "date" : "datetime-local"}
              aria-label="Due date"
              defaultValue={toLocalInput(t.dueAt, dueTz, t.dueAllDay)}
              key={`${t.dueAt}-${t.dueAllDay}-${dueTz}`}
              onBlur={(e) => e.target.value !== toLocalInput(t.dueAt, dueTz, t.dueAllDay) && patch({ due: e.target.value || null, dueTz })}
              className={`${sel} w-[190px]`}
            />
            <label className="flex items-center gap-1 text-[12px]">
              <input type="checkbox" checked={t.dueAllDay} onChange={(e) => t.dueAt && patch({ due: toLocalInput(t.dueAt, dueTz, e.target.checked), dueTz })} className="h-4 w-4 accent-[var(--c-brand)]" />
              all day
            </label>
            <select aria-label="Due time zone" value={dueTz} onChange={(e) => t.dueAt ? patch({ due: toLocalInput(t.dueAt, dueTz, t.dueAllDay), dueTz: e.target.value }) : patch({ dueTz: e.target.value })} className={`${sel} w-[170px]`} title="The due time is in this time zone">
              {TIMEZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
            </select>
            {t.dueAt && <button type="button" onClick={() => patch({ due: null })} className="text-[12px] text-text2">Clear</button>}
            {due.text && <span className={`w-full text-[12px] ${due.late ? "font-semibold text-danger" : "text-text2"}`}>{due.text} your time{dueTz !== tz ? ` · set in ${tzLabel(dueTz)}` : ""}</span>}
          </dd>

          <dt className={label}>Priority</dt>
          <dd>
            <select aria-label="Priority" value={t.priority} onChange={(e) => patch({ priority: e.target.value as never })} className={`${sel} w-[150px] ${PRIORITY[t.priority]?.cls}`}>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{k === "none" ? "No priority" : v.label}</option>)}
            </select>
          </dd>

          <dt className={label}>Project</dt>
          <dd>
            <select aria-label="Project" value={t.projectId ?? ""} onChange={(e) => patch({ projectId: e.target.value || null })} className={`${sel} w-[220px]`}>
              <option value="">No project</option>
              {projects.filter((p) => !p.archived || p.id === t.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </dd>

          <dt className={label}>Review</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <button type="button" role="switch" aria-checked={t.requiresReview} onClick={() => patch({ requiresReview: !t.requiresReview })} className="flex items-center gap-2 text-[13px]">
              <span className={`flex h-5 w-9 rounded-full p-0.5 ${t.requiresReview ? "justify-end bg-brand" : "justify-start bg-border2"}`}><span className="h-4 w-4 rounded-full bg-white shadow-sm" /></span>Requires review
            </button>
            {t.requiresReview && (
              <select aria-label="Reviewer" value={t.reviewerId ?? ""} onChange={(e) => patch({ reviewerId: e.target.value || null })} className={`${sel} w-[170px]`}>
                <option value="">Any admin</option>
                {[...people.values()].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </dd>

          <dt className={label}>Repeat</dt>
          <dd>
            <select aria-label="Repeat" value={d.recurrence?.freq ?? ""} onChange={(e) => patch({ recurrence: e.target.value ? { freq: e.target.value as never } : null })} className={`${sel} w-[150px]`} disabled={!t.dueAt} title={t.dueAt ? "" : "Set a due date first"}>
              <option value="">Doesn’t repeat</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Every weekday</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month</option>
            </select>
          </dd>

          <dt className={label}>Labels</dt>
          <dd>
            <input
              aria-label="Labels"
              defaultValue={t.labels.join(", ")}
              key={t.labels.join(",")}
              placeholder="e.g. billing, urgent"
              onBlur={(e) => patch({ labels: e.target.value.split(",") })}
              className={`${sel} w-full`}
            />
          </dd>

          {d.fields.map((f) => (
            <FieldRow key={f.id} f={f} value={d.customValues[f.id]} onSave={(v) => patch({ customValues: { [f.id]: v } })} />
          ))}
        </dl>

        {/* Description */}
        <h4 className="mt-4 text-[14px] font-bold">Description</h4>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          onBlur={() => desc !== (d.description ?? "") && patch({ description: desc })}
          rows={Math.min(10, Math.max(3, desc.split("\n").length + 1))}
          placeholder="Add details, links, steps…"
          aria-label="Description"
          className={`${fieldBase} mt-1 w-full py-2 text-[14px]`}
        />
        {d.source && <Link href={`/chat/${d.source.conversationId}?m=${d.source.messageId}`} className="mt-1 inline-block text-[12px] font-semibold text-brand-text">↩ From a chat message</Link>}
        {d.leadId && <Link href={`/leads?id=${d.leadId}`} className="mt-1 ml-3 inline-block text-[12px] font-semibold text-brand-text">📋 Open the lead</Link>}

        {/* Checklist */}
        <h4 className="mt-5 flex items-center text-[14px] font-bold"><span className="flex-1">Checklist</span>{d.checklist.length > 0 && <span className="tnum text-[13px] font-semibold text-text2">{d.checklist.filter((c) => c.done).length}/{d.checklist.length}</span>}</h4>
        {d.checklist.length > 0 && <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-hover"><span className="block h-full rounded-full bg-success" style={{ width: `${Math.round((d.checklist.filter((c) => c.done).length / d.checklist.length) * 100)}%` }} /></div>}
        <ul className="mt-1">
          {d.checklist.map((c) => (
            <li key={c.id} className="group flex items-center gap-2 py-1 text-[14px]">
              <input type="checkbox" checked={c.done} onChange={() => run(() => checklistAction(t.id, { toggle: c.id }))} className="h-4 w-4 accent-[var(--c-brand)]" aria-label={c.text} />
              <span className={`flex-1 ${c.done ? "text-muted line-through" : ""}`}>{c.text}</span>
              <button type="button" onClick={() => run(() => checklistAction(t.id, { remove: c.id }))} className="invisible text-[12px] text-muted group-hover:visible" aria-label={`Remove ${c.text}`}>✕</button>
            </li>
          ))}
        </ul>
        <input value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newItem.trim()) { const v = newItem; setNewItem(""); run(() => checklistAction(t.id, { add: v })); } }} placeholder="+ Add an item" aria-label="Add checklist item" className={`${fieldBase} mt-1 h-8 w-full text-[13px]`} />

        {/* Subtasks */}
        <h4 className="mt-5 text-[14px] font-bold">Subtasks {d.subtasks.length > 0 && <span className="text-muted">{d.subtasks.filter((s) => s.completedAt).length}/{d.subtasks.length}</span>}</h4>
        <ul className="mt-1">{d.subtasks.map((s) => <TaskRowView key={s.id} t={s} showProject={false} />)}</ul>
        <div className="mt-1"><QuickAdd parentId={t.id} projectId={t.projectId} placeholder="Add a subtask" /></div>

        {/* Dependencies */}
        <h4 className="mt-5 text-[14px] font-bold">Blocked by</h4>
        <ul className="mt-1 text-[13px]">
          {d.blockers.map((b) => (
            <li key={b.id} className="flex items-center gap-2 py-0.5">
              <button type="button" onClick={() => openTask(b.key)} className={`font-mono ${b.done ? "text-muted line-through" : "text-brand-text"}`}>{b.key}</button>
              <span className={b.done ? "text-muted line-through" : ""}>{b.title}</span>
              <button type="button" onClick={() => run(() => blockedByAction(t.id, b.key, false))} className="ml-auto text-[12px] text-muted">Remove</button>
            </li>
          ))}
          {d.blocking.length > 0 && <li className="pt-1 text-[12px] text-muted">Blocking: {d.blocking.map((b) => b.key).join(", ")}</li>}
        </ul>
        <div className="mt-1 flex gap-1">
          <input value={blockKey} onChange={(e) => setBlockKey(e.target.value)} placeholder={`Task number, e.g. ${t.key.split("-")[0]}-12`} aria-label="Blocked by task number" className={`${fieldBase} h-8 w-[200px] text-[13px]`} />
          <button type="button" disabled={!blockKey.trim()} onClick={() => { const k = blockKey; setBlockKey(""); run(() => blockedByAction(t.id, k, true)); }} className="rounded-md px-2 text-[13px] font-semibold text-brand-text">Add</button>
        </div>

        {/* Files */}
        <h4 className="mt-5 flex items-center gap-2 text-[13px] font-bold">Files <button type="button" onClick={() => fileRef.current?.click()} className="text-[12px] font-semibold text-brand-text">+ Attach (≤ 2 MB)</button></h4>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
        <ul className="mt-1 text-[13px]">
          {d.attachments.map((a) => (
            <li key={a.id}><a href={`/api/tasks/files/${a.id}`} target="_blank" rel="noreferrer" className="text-brand-text hover:underline">{a.name}</a> <span className="text-muted">{Math.max(1, Math.round(a.size / 1024))} KB</span></li>
          ))}
        </ul>

        {/* Comments */}
        <h4 className="mt-5 text-[14px] font-bold">Comments</h4>
        <ul className="mt-1 flex flex-col gap-2">
          {d.comments.map((c) => (
            <li key={c.id} className="rounded-md bg-well p-2 text-[14px]">
              <div className="text-[12px]"><span className="font-semibold">{name(c.authorId ?? "")}</span> <span className="text-muted">{new Date(c.createdAt).toLocaleString("en-IN", { timeZone: tz, dateStyle: "medium", timeStyle: "short" })}</span></div>
              <div className="whitespace-pre-wrap">{c.body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`)}</div>
            </li>
          ))}
        </ul>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder="Write a comment — @Name to mention" aria-label="Comment" className={`${fieldBase} mt-2 w-full py-2 text-[14px]`} />
        <button
          type="button"
          disabled={!comment.trim() || pending}
          onClick={() => {
            let body = comment;
            for (const p of [...people.values()].sort((a, b) => b.name.length - a.name.length)) body = body.split(`@${p.name}`).join(`<@${p.id}>`);
            setComment("");
            run(() => commentAction(t.id, body));
          }}
          className="mt-1 rounded-md bg-brand px-3 py-1.5 text-[13px] font-semibold text-on-brand disabled:opacity-50"
        >
          Comment
        </button>

        {/* History */}
        <button type="button" onClick={() => setShowActivity((s) => !s)} className="mt-5 block text-[13px] font-bold">History {showActivity ? "▾" : "▸"}</button>
        {showActivity && (
          <ol className="mt-1 border-l-2 border-border pl-3 text-[12px] text-text2">
            {d.activity.map((a) => (
              <li key={a.id} className="py-0.5">
                <span className="text-muted">{new Date(a.createdAt).toLocaleString("en-IN", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>{" "}
                <strong>{a.actorId ? name(a.actorId) : a.actorLabel}</strong> {(ACTIVITY[a.type] ?? (() => a.type))(a.data ?? {}, name)}
              </li>
            ))}
          </ol>
        )}
        <div className="mt-6 flex items-center justify-between border-t border-border pt-3 text-[12px] text-muted">
          <span>Created {new Date(t.createdAt).toLocaleDateString("en-IN", { timeZone: tz })}{t.creatorId ? ` by ${name(t.creatorId)}` : ""}</span>
          {(t.creatorId === me.id || ["owner", "admin"].includes(role)) && (
            <button type="button" onClick={() => { if (confirm(`Delete ${t.key}?`)) run(async () => { const r = await deleteTaskAction(t.id); if (r.ok) openTask(null); return r; }); }} className="font-semibold text-danger">Delete task</button>
          )}
        </div>
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        <span className="sr-only"><Faces ids={[]} /></span>
      </div>
    </>
  );
}

function FieldRow({ f, value, onSave }: { f: { id: string; name: string; type: string; options?: string[] }; value: unknown; onSave: (v: unknown) => void }) {
  const sel = `${fieldBase} h-8 text-[13px]`;
  return (
    <>
      <dt className="truncate text-[12px] font-semibold text-muted" title={f.name}>{f.name}</dt>
      <dd>
        {f.type === "select" ? (
          <select aria-label={f.name} value={String(value ?? "")} onChange={(e) => onSave(e.target.value || null)} className={`${sel} w-[200px]`}>
            <option value="">—</option>
            {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : (
          <input aria-label={f.name} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} defaultValue={String(value ?? "")} key={String(value ?? "")} onBlur={(e) => e.target.value !== String(value ?? "") && onSave(f.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value || null)} className={`${sel} w-[200px]`} />
        )}
      </dd>
    </>
  );
}
