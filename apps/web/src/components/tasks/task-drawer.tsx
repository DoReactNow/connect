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
  resolveChangeAction,
  setStatusAction,
  updateTaskAction,
  watchAction,
  type TaskPatch,
} from "@/app/(app)/tasks/actions";
import { fieldBase } from "../ui";
import { QuickAdd } from "./quick-add";
import { Icon, type IconName } from "../icons";
import { Face, LabelChip, MenuItem, PRIORITY, Popover, STATUS, STATUS_ORDER, StatusPill, fmtDue, fmtMinutes, parseMinutes, toLocalInput, useTasks } from "./task-ui";
import { TaskRowView } from "./task-list";
import { REQUEST_TYPES, SendBackDialog } from "./send-back-dialog";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtDateTime } from "@/lib/time-format";
import { shrinkImage } from "@/lib/shrink-image";
import { confirmDialog } from "@/components/dialog";

const ACTIVITY: Record<string, (d: Record<string, unknown>, n: (id: string) => string) => string> = {
  created: () => "created the task",
  status: (d) => `changed status ${STATUS[String(d.from)]?.label ?? d.from} → ${STATUS[String(d.to)]?.label ?? d.to}`,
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
  file: (d) => `attached ${d.name}`,
  blocked_by: (d) => `marked it blocked by #${d.number}`,
  unblocked_by: (d) => `removed blocker #${d.number}`,
  automation: (d) => `ran automation “${d.name}”`,
  deleted: () => "deleted the task",
  project: () => "moved it to another project",
  estimate: (d) => (d.to == null ? "removed the estimate" : `set the estimate to ${fmtMinutes(Number(d.to))}`),
  logged: (d) => `logged time (${fmtMinutes(Number(d.to))} in total)`,
  change_requested: (d, n) => `sent it back to ${n(String(d.to))} — ${REQUEST_TYPES[d.type as keyof typeof REQUEST_TYPES] ?? "a request"}${d.reason ? `: “${d.reason}”` : ""}`,
  change_accepted: (d) => (d.proposedDueAt ? "accepted the new due date" : "accepted the request"),
  change_declined: () => "kept the original plan",
};
const ACT_ICON = (type: string): IconName =>
  type === "created" ? "edit" : type === "status" ? "play" : type === "approved" || type === "change_accepted" ? "check" : type === "sent_back" || type === "change_requested" ? "reply"
  : type === "due" ? "calendar" : type === "assignees" || type === "reviewer" ? "users" : type === "file" ? "link" : type === "automation" ? "zap" : type === "logged" || type === "estimate" ? "clock" : "edit";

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
    {/* Design board "Task drawer": 520px from the right; the page dims behind it; click outside to close */}
    <div aria-hidden onClick={() => openTask(null)} className="fixed inset-0 z-20 hidden bg-black/20 sm:block" />
    <aside className="fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col border-l border-border bg-surface shadow-overlay sm:left-auto sm:w-[520px] md:top-0" aria-label={`Task ${key}`}>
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

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-border py-4">
      <div className="mb-2 flex items-center gap-2"><h3 className="flex-1 text-[13px] font-bold">{title}</h3>{right}</div>
      {children}
    </section>
  );
}

const iconBtn = "inline-flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[8px] text-text2 hover:bg-hover hover:text-text";

function DrawerBody({ d, reload }: { d: TaskDetail; reload: () => Promise<void> }) {
  const { me, people, projects, tz, openTask, role } = useTasks();
  const { clock } = useTimePrefs();
  const t = d.task;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState(t.title);
  const [desc, setDesc] = useState(d.description ?? "");
  const [comment, setComment] = useState("");
  const [sendBack, setSendBack] = useState<"assignee" | "reviewer" | null>(null);
  const [blockKey, setBlockKey] = useState("");
  const [newItem, setNewItem] = useState("");
  const [addSub, setAddSub] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [copied, setCopied] = useState(false);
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
  const isAdmin = ["owner", "admin"].includes(role);
  const isReviewer = t.reviewerId === me.id || (!t.reviewerId && isAdmin);
  const due = fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt), clock);
  const project = projects.find((p) => p.id === t.projectId);
  const watching = d.watcherIds.includes(me.id);
  const label = "text-[13px] text-text2";
  const sel = `${fieldBase} h-8 rounded-[10px] text-[13px]`;
  const req = d.changeRequest;
  const sendBackTo = t.reviewerId ?? t.creatorId;
  // An assignee can send it back to the reviewer (or creator) while it's open
  const canRequest = !t.completedAt && t.status !== "in_review" && !req && Boolean(sendBackTo) && sendBackTo !== me.id && t.assigneeIds.includes(me.id);
  const link = () => `${location.origin}/tasks?t=${t.key}`;
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  async function upload(files: FileList) {
    for (const original of Array.from(files)) {
      const f = await shrinkImage(original, 2 * 1024 * 1024); // big photos are made smaller first (like the phone app)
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
  const sendComment = () => {
    let body = comment.trim();
    if (!body) return;
    for (const p of [...people.values()].sort((a, b) => b.name.length - a.name.length)) body = body.split(`@${p.name}`).join(`<@${p.id}>`);
    setComment("");
    run(() => commentAction(t.id, body));
  };
  const when = (iso: string) => {
    const dt = new Date(iso);
    const same = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(dt) === new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    return fmtDateTime(dt, clock, same ? {} : { day: "numeric", month: "short" }, tz);
  };
  // "Activity & comments": history lines and comment bubbles, oldest first
  const timeline = [
    ...d.activity.filter((a) => a.type !== "comment").map((a) => ({ kind: "act" as const, at: a.createdAt, a })),
    ...d.comments.map((c) => ({ kind: "comment" as const, at: c.createdAt, c })),
  ].sort((x, y) => x.at.localeCompare(y.at));
  const ext = (n: string) => (n.includes(".") ? n.split(".").pop()!.slice(0, 4).toUpperCase() : "FILE");

  return (
    <>
      <header className="flex items-center gap-2 border-b border-border py-3.5 pr-4 pl-6">
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-text2">
          {project && <Link href={`/tasks/p/${project.id}`} className="inline-flex min-w-0 items-center gap-1.5 hover:text-text"><span className="h-2 w-2 flex-none rounded-[3px]" style={{ background: project.color }} /><span className="truncate">{project.name}</span></Link>}
          {project && <Icon name="right" size={13} className="text-muted" />}
          {d.parent && <><button type="button" onClick={() => openTask(d.parent!.key)} className="font-mono text-brand-text hover:underline">{d.parent.key}</button><Icon name="right" size={13} className="text-muted" /></>}
          <span className="tnum font-mono text-text2">{t.key}</span>
          {watching && <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-tint px-2 py-px text-[11px] font-semibold text-brand-text"><Icon name="bell" size={11} strokeWidth={2} />Following</span>}
        </nav>
        <button type="button" onClick={() => copy(link())} aria-label="Copy link" title={copied ? "Copied" : "Copy link"} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover">{copied ? <Icon name="check" size={16} strokeWidth={2} className="text-success" /> : <Icon name="link" size={17} />}</button>
        <Popover label="More" align="right" width={210} button={() => <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="more" size={18} /></span>}>
          {(close) => (
            <>
              <MenuItem onClick={() => { close(); run(() => watchAction(t.id, !watching)); }}><Icon name="bell" size={15} />{watching ? "Stop following" : "Follow"}</MenuItem>
              <MenuItem onClick={() => { close(); copy(link()); }}><Icon name="link" size={15} />Copy link</MenuItem>
              <MenuItem onClick={() => { close(); copy(t.key); }}><Icon name="tasks" size={15} />Copy task number</MenuItem>
              {d.source && <Link href={`/chat/${d.source.conversationId}?m=${d.source.messageId}`} className="flex min-h-8 items-center gap-2 rounded-lg px-2 text-[13px] hover:bg-hover"><Icon name="chat" size={15} />View source message</Link>}
              {(t.creatorId === me.id || isAdmin) && (
                <MenuItem danger onClick={async () => { close(); if (await confirmDialog({ title: `Delete ${t.key}?`, body: "This can’t be undone.", confirmLabel: "Delete task", danger: true })) run(async () => { const r = await deleteTaskAction(t.id); if (r.ok) openTask(null); return r; }); }}><Icon name="x" size={15} />Delete task</MenuItem>
              )}
            </>
          )}
        </Popover>
        <button type="button" onClick={() => openTask(null)} aria-label="Close task" className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
      </header>

      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-4">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== t.title && patch({ title })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          aria-label="Title"
          className="-mx-1.5 w-[calc(100%+12px)] rounded-[10px] bg-transparent px-1.5 py-0.5 text-[22px] leading-7 font-bold outline-none hover:bg-hover focus:bg-well"
        />

        {/* Status pill button + the next step */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Popover label="Status" width={200} button={(o) => (
            <span className={`inline-flex h-[34px] items-center gap-2 rounded-[10px] px-2.5 shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover ${o ? "bg-hover" : ""}`}><StatusPill status={t.status} /><Icon name="down" size={14} className="text-text2" /></span>
          )}>
            {(close) => STATUS_ORDER.map((s) => (
              <MenuItem key={s} on={t.status === s} onClick={() => { close(); if (s !== t.status) run(() => setStatusAction(t.id, s)); }}><StatusPill status={s} /></MenuItem>
            ))}
          </Popover>
          {t.status !== "done" && t.status !== "in_review" && (
            <button type="button" disabled={pending} onClick={() => run(() => setStatusAction(t.id, "done"))} className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand hover:bg-brand-hover">
              <Icon name="check" size={15} strokeWidth={2.4} />{t.requiresReview && !isReviewer ? "Send for review" : "Mark done"}
            </button>
          )}
          {t.status === "in_review" && isReviewer && (
            <>
              <button type="button" disabled={pending} onClick={() => run(() => setStatusAction(t.id, "done"))} className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand hover:bg-brand-hover"><Icon name="check" size={15} strokeWidth={2.4} />Approve</button>
              <button type="button" disabled={pending} onClick={() => setSendBack("reviewer")} className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"><Icon name="reply" size={15} />Send back</button>
            </>
          )}
          {canRequest && (
            <button type="button" disabled={pending} onClick={() => setSendBack("assignee")} title={`Ask ${name(sendBackTo!)} for more time or information`} className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"><Icon name="reply" size={15} />Send back</button>
          )}
          {t.status === "in_review" && !isReviewer && <span className="text-[12px] text-muted">Waiting for {t.reviewerId ? name(t.reviewerId) : "a reviewer"}</span>}
          {t.blockedBy > 0 && <span className="rounded-md bg-danger-tint px-2 py-0.5 text-[12px] font-semibold text-danger">Blocked by {t.blockedBy} open task{t.blockedBy > 1 ? "s" : ""}</span>}
        </div>

        {/* A send-back waiting on the reviewer */}
        {req && (
          <div className="mt-3 rounded-xl border border-border bg-warn-tint/60 p-3 text-[13px]">
            <div className="flex items-center gap-2 font-semibold text-text"><Icon name="reply" size={15} className="text-warning" />{req.byUserId === me.id ? `You sent this back to ${name(req.toUserId ?? "")}` : `${name(req.byUserId)} sent this back`} · {REQUEST_TYPES[req.type as keyof typeof REQUEST_TYPES]}</div>
            <p className="mt-1 text-text2">“{req.reason}”</p>
            {req.proposedDueAt && <p className="mt-1 text-text2">New date asked for: <strong className="text-text">{fmtDateTime(req.proposedDueAt, clock, { weekday: "short", day: "numeric", month: "short" }, tz)}</strong></p>}
            {(req.toUserId === me.id || isAdmin) && req.byUserId !== me.id ? (
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={pending} onClick={() => run(() => resolveChangeAction(t.id, true))} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[12px] font-semibold text-on-brand hover:bg-brand-hover"><Icon name="check" size={14} strokeWidth={2.4} />{req.proposedDueAt ? "Accept new date" : "Accept"}</button>
                <button type="button" disabled={pending} onClick={() => run(() => resolveChangeAction(t.id, false))} className="inline-flex h-8 items-center rounded-[10px] bg-surface px-3 text-[12px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover">Keep the original</button>
              </div>
            ) : (
              <p className="mt-1 text-[12px] text-muted">Waiting for {name(req.toUserId ?? "")} to answer.</p>
            )}
          </div>
        )}

        {/* Fields (design: 120px labels) */}
        <dl className="mt-[18px] grid grid-cols-[120px_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-[13px]">
          <dt className={label}>Assignees</dt>
          <dd className="flex min-h-8 flex-wrap items-center gap-1.5">
            {t.assigneeIds.map((id) => (
              <span key={id} className="group/p inline-flex h-7 items-center gap-1.5 rounded-full py-0.5 pr-2 pl-0.5 hover:bg-hover">
                <Face id={id} name={name(id)} size={24} /><span className="text-[13px] font-medium">{name(id)}</span>
                <button type="button" aria-label={`Remove ${name(id)}`} onClick={() => patch({ assigneeIds: t.assigneeIds.filter((x) => x !== id) })} className="hidden text-[11px] text-muted group-hover/p:inline group-focus-within/p:inline">✕</button>
              </span>
            ))}
            <Popover label="Add assignee" width={230} button={() => <span className={iconBtn}><Icon name="plus" size={14} /></span>}>
              {() => [...people.values()].map((p) => {
                const on = t.assigneeIds.includes(p.id);
                return <MenuItem key={p.id} on={on} onClick={() => patch({ assigneeIds: on ? t.assigneeIds.filter((x) => x !== p.id) : [...t.assigneeIds, p.id] })}><Face id={p.id} name={p.name} size={20} /><span className="truncate">{p.name}{p.id === me.id ? " (me)" : ""}</span></MenuItem>;
              })}
            </Popover>
          </dd>

          <dt className={label}>Reviewer</dt>
          <dd className="flex min-h-8 items-center">
            <Popover label="Reviewer" width={230} button={() => (
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full py-0.5 pr-2 pl-0.5 hover:bg-hover">
                {t.reviewerId ? <><Face id={t.reviewerId} name={name(t.reviewerId)} size={24} /><span className="text-[13px] font-medium">{name(t.reviewerId)}</span></> : <span className="pl-1.5 text-[13px] text-muted">{t.requiresReview ? "Any admin" : "No reviewer"}</span>}
                <Icon name="down" size={13} className="text-muted" />
              </span>
            )}>
              {(close) => (
                <>
                  <MenuItem on={!t.reviewerId} onClick={() => { close(); patch({ reviewerId: null }); }}>{t.requiresReview ? "Any admin" : "No reviewer"}</MenuItem>
                  {[...people.values()].map((p) => <MenuItem key={p.id} on={t.reviewerId === p.id} onClick={() => { close(); patch({ reviewerId: p.id }); }}><Face id={p.id} name={p.name} size={20} /><span className="truncate">{p.name}</span></MenuItem>)}
                </>
              )}
            </Popover>
          </dd>

          <dt className={label}>Due date</dt>
          <dd className="flex min-h-8 flex-wrap items-center gap-1.5 py-0.5">
            <input
              type={t.dueAllDay ? "date" : "datetime-local"}
              aria-label="Due date"
              defaultValue={toLocalInput(t.dueAt, dueTz, t.dueAllDay)}
              key={`${t.dueAt}-${t.dueAllDay}-${dueTz}`}
              onBlur={(e) => e.target.value !== toLocalInput(t.dueAt, dueTz, t.dueAllDay) && patch({ due: e.target.value || null, dueTz })}
              className={`${sel} w-[190px] ${due.late ? "border-danger text-danger" : due.today ? "text-warning" : ""}`}
            />
            <label className="flex items-center gap-1 text-[12px] text-text2">
              <input type="checkbox" checked={t.dueAllDay} onChange={(e) => t.dueAt && patch({ due: toLocalInput(t.dueAt, dueTz, e.target.checked), dueTz })} className="h-4 w-4 accent-[var(--c-brand)]" />
              all day
            </label>
            <select aria-label="Due time zone" value={dueTz} onChange={(e) => t.dueAt ? patch({ due: toLocalInput(t.dueAt, dueTz, t.dueAllDay), dueTz: e.target.value }) : patch({ dueTz: e.target.value })} className={`${sel} w-[150px]`} title="The due time is in this time zone">
              {TIMEZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
            </select>
            {t.dueAt && <button type="button" onClick={() => patch({ due: null })} className="text-[12px] text-text2 hover:text-text">Clear</button>}
            {due.text && <span className={`w-full text-[12px] ${due.late ? "font-semibold text-danger" : "text-text2"}`}>{due.text} your time{dueTz !== tz ? ` · set in ${tzLabel(dueTz)}` : ""}</span>}
          </dd>

          <dt className={label}>Start date</dt>
          <dd className="flex min-h-8 items-center gap-1.5">
            <input type="date" aria-label="Start date" defaultValue={toLocalInput(t.startAt, dueTz, true)} key={`s-${t.startAt}`} onBlur={(e) => e.target.value !== toLocalInput(t.startAt, dueTz, true) && patch({ startDate: e.target.value || null, dueTz })} className={`${sel} w-[150px]`} />
            {t.startAt && <button type="button" onClick={() => patch({ startDate: null })} className="text-[12px] text-text2 hover:text-text">Clear</button>}
          </dd>

          <dt className={label}>Priority</dt>
          <dd className="flex min-h-8 items-center">
            <Popover label="Priority" width={170} button={() => (
              <span className="inline-flex h-7 items-center gap-1.5 rounded-[8px] px-1.5 hover:bg-hover">
                {t.priority !== "none" ? <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${PRIORITY[t.priority]?.cls}`}><Icon name="flag" size={13} strokeWidth={2} />{PRIORITY[t.priority]?.label}</span> : <span className="text-[13px] text-muted">No priority</span>}
                <Icon name="down" size={13} className="text-muted" />
              </span>
            )}>
              {(close) => Object.entries(PRIORITY).map(([k, v]) => <MenuItem key={k} on={t.priority === k} onClick={() => { close(); patch({ priority: k as never }); }}><span className={`inline-flex items-center gap-1 font-semibold ${v.cls}`}>{k !== "none" && <Icon name="flag" size={13} strokeWidth={2} />}{k === "none" ? "No priority" : v.label}</span></MenuItem>)}
            </Popover>
          </dd>

          <dt className={label}>Labels</dt>
          <dd className="flex min-h-8 flex-wrap items-center gap-1.5">
            {t.labels.map((l) => <LabelChip key={l} label={l} onRemove={() => patch({ labels: t.labels.filter((x) => x !== l) })} />)}
            <Popover label="Add label" width={220} button={() => <span className={iconBtn}><Icon name="plus" size={14} /></span>}>
              {(close) => (
                <span className="flex flex-col gap-1.5 p-0.5">
                  <input autoFocus value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="New label, then Enter" aria-label="New label"
                    onKeyDown={(e) => { if (e.key === "Enter" && newLabel.trim()) { e.preventDefault(); patch({ labels: [...t.labels, newLabel.trim()] }); setNewLabel(""); close(); } }}
                    className={`${fieldBase} h-8 w-full text-[13px]`} />
                  <span className="px-1 text-[11px] text-muted">Letters, numbers and dashes · up to 10 labels</span>
                </span>
              )}
            </Popover>
          </dd>

          <dt className={label}>Estimate</dt>
          <dd className="flex min-h-8 flex-wrap items-center gap-1.5">
            <input aria-label="Estimate" placeholder="e.g. 4h" defaultValue={fmtMinutes(d.estimateMinutes)} key={`e-${d.estimateMinutes}`} onBlur={(e) => { const m = parseMinutes(e.target.value); if (m !== d.estimateMinutes && (m !== null || !e.target.value.trim())) patch({ estimateMinutes: m }); }} className={`${sel} tnum w-[84px]`} />
            <span className="text-text2">·</span>
            <input aria-label="Time logged" placeholder="0m" defaultValue={d.loggedMinutes ? fmtMinutes(d.loggedMinutes) : ""} key={`l-${d.loggedMinutes}`} onBlur={(e) => { const m = parseMinutes(e.target.value) ?? 0; if (m !== d.loggedMinutes && (parseMinutes(e.target.value) !== null || !e.target.value.trim())) patch({ loggedMinutes: m }); }} className={`${sel} tnum w-[84px]`} />
            <span className="text-text2">logged</span>
            <button type="button" onClick={() => patch({ loggedMinutes: (d.loggedMinutes ?? 0) + 30 })} className="rounded-md px-1.5 text-[12px] font-semibold text-brand-text hover:bg-hover" title="Log 30 minutes">+30m</button>
            {d.estimateMinutes ? <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-hover"><span className={`block h-full ${d.loggedMinutes > d.estimateMinutes ? "bg-danger" : "bg-online"}`} style={{ width: `${Math.min(100, Math.round((d.loggedMinutes / d.estimateMinutes) * 100))}%` }} /></span> : null}
          </dd>

          <dt className={label}>Recurrence</dt>
          <dd className="flex min-h-8 items-center">
            <select aria-label="Repeat" value={d.recurrence?.freq ?? ""} onChange={(e) => patch({ recurrence: e.target.value ? { freq: e.target.value as never } : null })} className={`${sel} w-[170px]`} disabled={!t.dueAt} title={t.dueAt ? "" : "Set a due date first"}>
              <option value="">Does not repeat</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Every weekday</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month</option>
            </select>
          </dd>

          <dt className={label}>Project</dt>
          <dd className="flex min-h-8 items-center">
            <select aria-label="Project" value={t.projectId ?? ""} onChange={(e) => patch({ projectId: e.target.value || null })} className={`${sel} w-[220px]`}>
              <option value="">No project</option>
              {projects.filter((p) => !p.archived || p.id === t.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </dd>

          <dt className={label}>Requires review</dt>
          <dd className="flex min-h-8 items-center">
            <button type="button" role="switch" aria-checked={t.requiresReview} aria-label="Requires review" onClick={() => patch({ requiresReview: !t.requiresReview })} className={`flex h-5 w-9 rounded-full p-0.5 ${t.requiresReview ? "justify-end bg-brand" : "justify-start bg-border2"}`}>
              <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
            </button>
          </dd>

          {d.fields.map((f) => (
            <FieldRow key={f.id} f={f} value={d.customValues[f.id]} onSave={(v) => patch({ customValues: { [f.id]: v } })} />
          ))}
        </dl>

        <div className="mt-4">
          <Section title="Description">
            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              onBlur={() => desc !== (d.description ?? "") && patch({ description: desc })}
              rows={Math.min(10, Math.max(3, desc.split("\n").length + 1))}
              placeholder="Add details, links, steps…"
              aria-label="Description"
              className="-mx-2 w-[calc(100%+16px)] resize-y rounded-[10px] bg-transparent px-2 py-1.5 text-[14px] leading-[21px] outline-none hover:bg-hover focus:bg-well focus:ring-[3px] focus:ring-tint"
            />
            {d.leadId && <Link href={`/leads?id=${d.leadId}`} className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-brand-text"><Icon name="target" size={13} />Open the lead</Link>}
          </Section>

          <Section title="Checklist" right={d.checklist.length > 0 && <span className="tnum text-[12px] text-text2">{d.checklist.filter((c) => c.done).length}/{d.checklist.length}</span>}>
            {d.checklist.length > 0 && <div aria-hidden className="mb-2 h-1.5 overflow-hidden rounded-full bg-hover"><span className="block h-full rounded-full bg-online" style={{ width: `${Math.round((d.checklist.filter((c) => c.done).length / d.checklist.length) * 100)}%` }} /></div>}
            <ul>
              {d.checklist.map((c) => (
                <li key={c.id} className="group flex items-center gap-2.5 py-[5px] text-[14px]">
                  <input type="checkbox" checked={c.done} onChange={() => run(() => checklistAction(t.id, { toggle: c.id }))} className="h-4 w-4 accent-[var(--c-brand)]" aria-label={c.text} />
                  <span className={`flex-1 ${c.done ? "text-text2 line-through" : ""}`}>{c.text}</span>
                  <button type="button" onClick={() => run(() => checklistAction(t.id, { remove: c.id }))} className="invisible text-[12px] text-muted group-hover:visible group-focus-within:visible" aria-label={`Remove ${c.text}`}>✕</button>
                </li>
              ))}
            </ul>
            <input value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newItem.trim()) { const v = newItem; setNewItem(""); run(() => checklistAction(t.id, { add: v })); } }} placeholder="+ Add an item" aria-label="Add checklist item" className="mt-1 h-8 w-full rounded-[8px] bg-transparent px-1 text-[13px] outline-none placeholder:text-muted hover:bg-hover focus:bg-well" />
          </Section>

          <Section title="Subtasks" right={<>{d.subtasks.length > 0 && <span className="tnum text-[12px] text-text2">{d.subtasks.filter((s) => s.completedAt).length}/{d.subtasks.length}</span>}<button type="button" onClick={() => setAddSub((s) => !s)} aria-label="Add subtask" className={iconBtn}><Icon name="plus" size={14} /></button></>}>
            <ul className="-mx-3">{d.subtasks.map((s) => <TaskRowView key={s.id} t={s} showProject={false} />)}</ul>
            {(addSub || !d.subtasks.length) && <div className="mt-1"><QuickAdd parentId={t.id} projectId={t.projectId} placeholder="Add a subtask" autoFocus={addSub} /></div>}
          </Section>

          <Section title="Blocked by">
            <ul className="text-[13px]">
              {d.blockers.map((b) => (
                <li key={b.id} className="flex items-center gap-2 py-0.5">
                  <button type="button" onClick={() => openTask(b.key)} className={`font-mono ${b.done ? "text-muted line-through" : "text-brand-text"}`}>{b.key}</button>
                  <span className={`min-w-0 flex-1 truncate ${b.done ? "text-muted line-through" : ""}`}>{b.title}</span>
                  <button type="button" onClick={() => run(() => blockedByAction(t.id, b.key, false))} className="text-[12px] text-muted hover:text-text">Remove</button>
                </li>
              ))}
              {d.blocking.length > 0 && <li className="pt-1 text-[12px] text-muted">Blocking: {d.blocking.map((b) => b.key).join(", ")}</li>}
            </ul>
            <div className="mt-1 flex gap-1">
              <input value={blockKey} onChange={(e) => setBlockKey(e.target.value)} placeholder={`Task number, e.g. ${t.key.split("-")[0]}-12`} aria-label="Blocked by task number" className={`${fieldBase} h-8 w-[200px] text-[13px]`} />
              <button type="button" disabled={!blockKey.trim()} onClick={() => { const k = blockKey; setBlockKey(""); run(() => blockedByAction(t.id, k, true)); }} className="rounded-md px-2 text-[13px] font-semibold text-brand-text">Add</button>
            </div>
          </Section>

          <Section title="Attachments" right={<button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-[26px] items-center gap-1 rounded-[8px] px-2 text-[12px] font-semibold text-brand-text hover:bg-hover"><Icon name="plus" size={13} />Attach (≤ 2 MB)</button>}>
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
            <ul className="flex flex-col gap-2">
              {d.attachments.map((a) => (
                <li key={a.id}>
                  <a href={`/api/tasks/files/${a.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border bg-surface p-2.5 hover:border-border2 hover:bg-hover">
                    <span aria-hidden className="inline-flex h-10 w-10 flex-none items-center justify-center rounded-[10px] bg-tint text-[10px] font-bold text-brand-text">{a.mime.startsWith("image/") ? <Icon name="image" size={18} /> : ext(a.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">{a.name}</span>
                      <span className="tnum block text-[12px] text-text2">{ext(a.name)} · {a.size < 1024 * 1024 ? `${Math.max(1, Math.round(a.size / 1024))} KB` : `${(a.size / 1024 / 1024).toFixed(1)} MB`}</span>
                    </span>
                    <Icon name="download" size={16} className="text-text2" />
                  </a>
                </li>
              ))}
              {!d.attachments.length && <li className="text-[13px] text-muted">No files yet.</li>}
            </ul>
          </Section>

          {d.source && (
            <Section title="Source">
              <Link href={`/chat/${d.source.conversationId}?m=${d.source.messageId}`} className="flex gap-2.5 rounded-xl border border-border bg-well p-3 hover:border-border2">
                <Icon name="chat" size={18} className="mt-0.5 text-brand-text" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] text-text2">Created from message in {d.source.conversationName}</span>
                  <span className="mt-0.5 block border-l-2 border-border2 pl-2 text-[13px] leading-[19px]"><strong>{d.source.authorName}:</strong> <span className="line-clamp-2">{d.source.snippet || "(attachment)"}</span></span>
                  <span className="mt-1.5 block text-[12px] font-semibold text-brand-text">View in conversation</span>
                </span>
                <Icon name="right" size={15} className="mt-0.5 text-muted" />
              </Link>
            </Section>
          )}

          <Section title="Activity & comments">
            <ol className="flex flex-col gap-3">
              {timeline.map((x) =>
                x.kind === "act" ? (
                  <li key={x.a.id} className="flex items-start gap-2 text-[12px] text-text2">
                    <Icon name={ACT_ICON(x.a.type)} size={13} className="mt-[2px] text-muted" />
                    <span className="min-w-0 flex-1"><strong className="font-semibold text-text">{x.a.actorId ? name(x.a.actorId).split(" ")[0] : x.a.actorLabel}</strong> {(ACTIVITY[x.a.type] ?? (() => x.a.type))(x.a.data ?? {}, name)} · <span className="tnum">{when(x.a.createdAt)}</span></span>
                  </li>
                ) : (
                  <li key={x.c.id} className={`flex gap-2.5 ${x.c.authorId === me.id ? "flex-row-reverse" : ""}`}>
                    <Face id={x.c.authorId ?? "x"} name={name(x.c.authorId ?? "")} size={30} />
                    <div className={`flex min-w-0 max-w-[85%] flex-col ${x.c.authorId === me.id ? "items-end" : "items-start"}`}>
                      <div className="mb-1 flex items-baseline gap-2 text-[12px]"><span className="font-bold text-text">{name(x.c.authorId ?? "")}</span><span className="tnum text-muted">{when(x.c.createdAt)}</span></div>
                      <div className={`px-3 py-2 text-[14px] leading-5 break-words whitespace-pre-wrap ${x.c.authorId === me.id ? "rounded-[14px_4px_14px_14px] bg-tint text-text" : "rounded-[4px_14px_14px_14px] border border-border bg-surface"}`}>
                        {x.c.body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`)}
                      </div>
                    </div>
                  </li>
                ),
              )}
            </ol>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-border2 py-1 pr-1 pl-3 focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint">
              <label htmlFor="cmt" className="sr-only">Comment</label>
              <input id="cmt" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendComment(); } }} placeholder="Write a comment… @ to mention" className="h-[34px] min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted focus-visible:outline-none" />
              <button type="button" aria-label="Send comment" disabled={!comment.trim() || pending} onClick={sendComment} className="inline-flex h-8 w-[34px] flex-none items-center justify-center rounded-[10px] bg-brand text-on-brand hover:bg-brand-hover disabled:opacity-50"><Icon name="send" size={14} strokeWidth={2} /></button>
            </div>
          </Section>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-[12px] text-muted">
          <span>Created {new Date(t.createdAt).toLocaleDateString("en-IN", { timeZone: tz })}{t.creatorId ? ` by ${name(t.creatorId)}` : ""}</span>
        </div>
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      </div>
      {sendBack && <SendBackDialog d={d} mode={sendBack} onClose={() => setSendBack(null)} onDone={() => { setSendBack(null); void reload(); }} />}
    </>
  );
}

function FieldRow({ f, value, onSave }: { f: { id: string; name: string; type: string; options?: string[] }; value: unknown; onSave: (v: unknown) => void }) {
  const sel = `${fieldBase} h-8 text-[13px]`;
  return (
    <>
      <dt className="truncate text-[13px] text-text2" title={f.name}>{f.name}</dt>
      <dd className="flex min-h-8 items-center">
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
