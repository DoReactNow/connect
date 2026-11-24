"use client";

import { useState, useTransition } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { deleteMessageAction, editMessageAction, pinAction, reactAction } from "@/app/(app)/chat/actions";
import { Avatar, useChat, usePresenceOf } from "./chat-shell";
import { EMOJI } from "./composer";
import { MessageText, toComposer, toStorage } from "./message-text";
import { Icon, type IconName } from "../icons";
import { TaskCard } from "../tasks/task-card";
import { CreateTaskModal } from "../tasks/create-task-modal";

const QUICK = ["👍", "✅", "😂", "🙏"];

export function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}
export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function systemText(m: ChatMessagePayload, names: Map<string, string>) {
  const d = (m.data ?? {}) as Record<string, unknown>;
  const who = names.get(m.authorId ?? "") ?? "Someone";
  const list = (ids: unknown) => (Array.isArray(ids) ? ids.map((i) => names.get(String(i)) ?? "someone").join(", ") : "");
  switch (d.event) {
    case "created": return `${who} created this conversation`;
    case "joined": return `${who} joined`;
    case "left": return `${who} left`;
    case "added": return `${who} added ${list(d.userIds)}`;
    case "removed": return `${who} removed ${list(d.userIds)}`;
    case "renamed": return `${who} renamed the channel to #${d.to}`;
    case "topic": return d.topic ? `${who} set the topic: ${d.topic}` : `${who} cleared the topic`;
    case "archived": return `${who} archived this channel`;
    case "unarchived": return `${who} unarchived this channel`;
    default: return `${who} updated the conversation`;
  }
}

export function MessageItem({
  m,
  compact: compactIn,
  onReply,
  inThread,
  highlight,
  readLabel,
}: {
  m: ChatMessagePayload;
  compact: boolean;
  onReply?: (m: ChatMessagePayload) => void;
  inThread?: boolean;
  highlight?: boolean;
  readLabel?: string | null;
}) {
  const { me, people, names, isOrgAdmin } = useChat();
  const presenceOf = usePresenceOf();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [picker, setPicker] = useState(false);
  const [taskModal, setTaskModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const author = people.get(m.authorId ?? "");
  const bot = !m.authorId ? (m.data as { bot?: { name?: string } } | null)?.bot?.name : undefined; // incoming webhook / API key
  const compact = compactIn && !bot;
  const mine = m.authorId === me.id;
  const pending = m.id.startsWith("pending-");

  if (m.kind === "system")
    return (
      <div id={`m-${m.id}`} className="my-2 flex items-center justify-center gap-2 px-4 text-[13px] text-text2">
        <Icon name="userplus" size={15} className="text-muted" />
        <span>{systemText(m, names)}</span>
        <span className="tnum text-[12px] text-muted">{timeOf(m.createdAt)}</span>
      </div>
    );

  const react = (emoji: string) => start(async () => { setPicker(false); const r = await reactAction(m.id, emoji); if (!r.ok) setError(r.error); });

  const isCard = m.kind === "card" && m.data?.type === "task" && !m.deletedAt;
  const name = bot ?? author?.name ?? "Former member";

  // Body: bubble (design: incoming = surface + border, 4/14/14/14 radius; mine = brand, 14/14/4/14)
  const body = isCard ? (
    <>
      <p className="mb-1 text-[13px] text-text2">created a task</p>
      <TaskCard taskId={String(m.data!.taskId)} taskKey={String(m.data!.key ?? "")} names={names} />
    </>
  ) : m.deletedAt ? (
    <p className="text-[14px] text-muted italic">This message was deleted.</p>
  ) : editing ? (
    <div className="mt-1 w-full max-w-[560px]">
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            const { picked } = toComposer(m.body, names);
            start(async () => {
              const r = await editMessageAction(m.id, toStorage(draft, picked));
              if (!r.ok) setError(r.error);
              else setEditing(false);
            });
          }
        }}
        rows={Math.min(8, draft.split("\n").length + 1)}
        className="w-full rounded-[10px] border border-brand bg-surface p-2 text-[14px] text-text outline-none"
        aria-label="Edit message"
      />
      <p className="text-[12px] text-muted">Enter to save · Esc to cancel</p>
    </div>
  ) : m.body ? (
    <div
      className={`inline-block max-w-[560px] px-3.5 py-2.5 text-[14px] leading-5 break-words ${
        mine ? "rounded-[14px_14px_4px_14px] bg-brand text-on-brand [&_a]:text-on-brand [&_a]:underline" : "rounded-[4px_14px_14px_14px] border border-border bg-surface text-text dark:bg-raised"
      }`}
    >
      <MessageText body={m.body} names={names} me={me.id} />
      {m.editedAt && <span className={`ml-1 text-[11px] ${mine ? "opacity-80" : "text-muted"}`}>(edited)</span>}
    </div>
  ) : null;

  const attachments = !m.deletedAt && m.attachments.length > 0 && (
    <div className={`mt-1 flex flex-wrap gap-2 ${mine ? "justify-end" : ""}`}>
      {m.attachments.map((a) =>
        a.mime.startsWith("image/") ? (
          <figure key={a.id} className="m-0 inline-flex flex-col gap-1.5">
            <a href={`/api/chat/files/${a.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/chat/files/${a.id}`} alt={a.name} loading="lazy" className="max-h-[280px] max-w-[min(360px,70vw)] object-contain" width={a.width ?? undefined} height={a.height ?? undefined} />
            </a>
            <figcaption className="flex items-center gap-1.5 text-[12px] text-muted"><Icon name="image" size={13} />{a.name}{a.size ? ` · ${kb(a.size)}` : ""}</figcaption>
          </figure>
        ) : (
          <div key={a.id} className="flex w-[340px] max-w-full items-center gap-3 rounded-xl border border-border bg-surface py-2.5 pr-2.5 pl-3 dark:bg-raised">
            <span aria-hidden className="flex h-10 w-10 flex-none flex-col items-center justify-center rounded-[10px] bg-danger-tint text-[9px] font-extrabold text-danger uppercase">
              <Icon name="file" size={16} />{a.name.split(".").pop()?.slice(0, 4) ?? "file"}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[14px] font-semibold text-text">{a.name}</span>
              <span className="tnum text-[12px] text-muted">{kb(a.size)}</span>
            </span>
            <a href={`/api/chat/files/${a.id}?download=1`} aria-label={`Download ${a.name}`} className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text">
              <Icon name="download" size={17} />
            </a>
          </div>
        ),
      )}
    </div>
  );

  const reactions = m.reactions.length > 0 && (
    <div className={`mt-1.5 flex flex-wrap gap-1.5 ${mine ? "justify-end" : ""}`}>
      {m.reactions.map((r) => {
        const on = r.userIds.includes(me.id);
        return (
          <button key={r.emoji} type="button" onClick={() => react(r.emoji)} aria-pressed={on} title={r.userIds.map((u) => names.get(u) ?? "?").join(", ")}
            className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-[9px] text-[12px] font-semibold ${on ? "bg-tint text-brand-text shadow-[inset_0_0_0_1px_var(--c-brand-text)]" : "bg-surface text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
            <span className="text-[14px]">{r.emoji}</span><span className="tnum">{r.userIds.length}</span>
          </button>
        );
      })}
      <button type="button" onClick={() => setPicker((p) => !p)} aria-label="Add reaction" className="inline-flex h-[26px] w-8 items-center justify-center rounded-full bg-surface text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover">
        <Icon name="smile" size={15} />
      </button>
    </div>
  );

  const threadLink = !inThread && m.replyCount > 0 && onReply && (
    <button type="button" onClick={() => onReply(m)} className="mt-1.5 -ml-1 inline-flex items-center gap-2 rounded-[10px] py-1 pr-2 pl-1 hover:bg-hover">
      <Icon name="thread" size={16} className="text-brand-text" />
      <span className="text-[13px] font-bold text-brand-text">{m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}</span>
      {m.lastReplyAt && <span className="tnum text-[12px] text-muted">Last reply {ago(m.lastReplyAt)}</span>}
      <Icon name="right" size={14} className="text-muted" />
    </button>
  );

  const toolBtn = (icon: IconName, label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text2 hover:bg-hover hover:text-text">
      <Icon name={icon} size={16} />
    </button>
  );

  return (
    <div id={`m-${m.id}`} className={`group relative mx-[-8px] flex gap-3 rounded-xl px-2 ${compact ? "py-0.5" : "pt-1.5 pb-0.5"} ${highlight ? "bg-warn-tint/60" : ""} ${pending ? "opacity-60" : ""}`}>
      {mine ? null : (
        <div className="w-9 flex-none">
          {!compact && (bot ? <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-surface font-mono text-[12px] font-bold text-text2 ring-1 ring-border">{"{ }"}</span> : <Avatar person={author} size={36} presence={m.authorId ? presenceOf(m.authorId) : undefined} />)}
        </div>
      )}
      <div className={`min-w-0 flex-1 ${mine ? "flex flex-col items-end" : ""}`}>
        {!compact && !mine && (
          <div className="mb-1 flex items-baseline gap-2">
            <span className="text-[14px] font-bold text-text">{name}</span>
            {bot && <span className="rounded bg-surface px-1 text-[10px] font-bold tracking-wide text-muted ring-1 ring-border">BOT</span>}
            <span className="tnum text-[12px] text-muted">{timeOf(m.createdAt)}</span>
            {m.pinned && <span className="inline-flex items-center gap-1 text-[12px] text-warning"><Icon name="pin" size={12} />Pinned</span>}
          </div>
        )}
        {body}
        {attachments}
        {!m.deletedAt && m.data?.preview ? <LinkPreview p={m.data.preview as Record<string, string>} /> : null}
        {reactions}
        {threadLink}
        {mine && !compact && (
          <div className="mt-1 flex items-center justify-end gap-1.5 text-[12px] text-muted">
            {m.pinned && <span className="inline-flex items-center gap-1 text-warning"><Icon name="pin" size={12} />Pinned</span>}
            <span className="tnum">{timeOf(m.createdAt)}</span>
            {readLabel && (
              <>
                <span aria-hidden>·</span>
                <span className={`inline-flex items-center gap-1 ${readLabel.startsWith("Seen") ? "text-brand-text" : ""}`}>
                  <Icon name={readLabel.startsWith("Seen") ? "checks" : "check"} size={14} strokeWidth={2} />{readLabel.replace("Seen", "Read")}
                </span>
              </>
            )}
          </div>
        )}
        {mine && compact && readLabel && <div className="mt-1 text-[12px] text-muted">{readLabel.replace("Seen", "Read")}</div>}
        {!mine && readLabel && <div className="mt-0.5 text-[11px] text-muted">{readLabel}</div>}
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
        {picker && (
          <div className={`absolute z-20 mt-1 grid w-[248px] grid-cols-8 gap-0.5 rounded-lg border border-border bg-raised p-2 shadow-overlay ${mine ? "right-4" : "left-14"}`}>
            {EMOJI.map((e) => <button key={e} type="button" onClick={() => react(e)} className="rounded p-1 text-[18px] hover:bg-hover">{e}</button>)}
          </div>
        )}
      </div>

      {!m.deletedAt && !pending && !editing && (
        <div className={`absolute -top-3 hidden items-center gap-0.5 rounded-[10px] border border-border bg-raised p-0.5 shadow-overlay group-focus-within:flex group-hover:flex ${mine ? "left-4" : "right-4"}`}>
          {QUICK.map((e) => (
            <button key={e} type="button" onClick={() => react(e)} className="rounded-md px-1.5 py-0.5 text-[15px] hover:bg-hover" aria-label={`React ${e}`}>{e}</button>
          ))}
          {toolBtn("smile", "More reactions", () => setPicker((p) => !p))}
          {!inThread && onReply && toolBtn("thread", "Reply in thread", () => onReply(m))}
          {m.kind === "text" && toolBtn("newtask", "Create task from this message", () => setTaskModal(true))}
          {toolBtn("pin", m.pinned ? "Unpin" : "Pin", () => start(async () => { await pinAction(m.id, !m.pinned); }))}
          {toolBtn("link", "Copy link", () => void navigator.clipboard.writeText(`${location.origin}/chat/${m.conversationId}?m=${m.id}`))}
          {mine && m.kind === "text" && toolBtn("edit", "Edit", () => { setDraft(toComposer(m.body, names).text); setEditing(true); })}
          {(mine || isOrgAdmin) && toolBtn("x", "Delete", () => { if (confirm("Delete this message for everyone?")) start(async () => { const r = await deleteMessageAction(m.id); if (!r.ok) setError(r.error); }); })}
        </div>
      )}
      {taskModal && (
        <CreateTaskModal
          onClose={() => setTaskModal(false)}
          from={{ messageId: m.id, text: m.body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${names.get(id) ?? "someone"}`), authorId: m.authorId, authorName: author?.name ?? "Someone", where: "this conversation" }}
        />
      )}
    </div>
  );
}

function LinkPreview({ p }: { p: Record<string, string> }) {
  if (!p.title && !p.description) return null;
  return (
    <a href={p.url} target="_blank" rel="noreferrer noopener" className="mt-1.5 flex max-w-[440px] gap-3 rounded-xl border border-border bg-surface p-3 text-text no-underline hover:bg-hover dark:bg-raised">
      <div className="min-w-0 flex-1">
        {p.site && <div className="text-[12px] text-muted">{p.site}</div>}
        {p.title && <div className="truncate text-[14px] font-semibold text-brand-text">{p.title}</div>}
        {p.description && <div className="line-clamp-2 text-[13px] text-text2">{p.description}</div>}
      </div>
      {p.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-[72px] w-[72px] shrink-0 rounded-[10px] object-cover" />
      )}
    </a>
  );
}
