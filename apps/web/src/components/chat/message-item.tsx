"use client";

import { useState, useTransition } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { deleteMessageAction, editMessageAction, pinAction, reactAction } from "@/app/(app)/chat/actions";
import { Avatar, useChat, usePresenceOf } from "./chat-shell";
import { EMOJI } from "./composer";
import { MessageText, toComposer, toStorage } from "./message-text";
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
      <div id={`m-${m.id}`} className="px-4 py-1 text-center text-[12px] text-muted">
        {systemText(m, names)} · {timeOf(m.createdAt)}
      </div>
    );

  const react = (emoji: string) => start(async () => { setPicker(false); const r = await reactAction(m.id, emoji); if (!r.ok) setError(r.error); });

  return (
    <div id={`m-${m.id}`} className={`group relative flex gap-3 px-4 ${compact ? "py-0.5" : "pt-2 pb-0.5"} hover:bg-hover/60 ${highlight ? "bg-warn-tint/60" : ""} ${pending ? "opacity-60" : ""}`}>
      <div className="w-9 shrink-0">
        {!compact ? (bot ? <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-md bg-well font-mono text-[12px] font-bold text-text2">{"{ }"}</span> : <Avatar person={author} size={36} presence={m.authorId ? presenceOf(m.authorId) : undefined} />) : (
          <span className="invisible block pt-0.5 text-right text-[11px] text-muted group-hover:visible tnum">{timeOf(m.createdAt)}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!compact && (
          <div className="flex items-baseline gap-2">
            <span className="font-bold">{bot ?? author?.name ?? "Former member"}</span>
            {bot && <span className="rounded bg-well px-1 text-[10px] font-bold tracking-wide text-muted">BOT</span>}
            <span className="text-[12px] text-muted tnum">{timeOf(m.createdAt)}</span>
            {m.pinned && <span className="text-[12px] text-warning">📌 pinned</span>}
          </div>
        )}
        {m.kind === "card" && m.data?.type === "task" && !m.deletedAt ? (
          <>
            <p className="text-[13px] text-text2">created a task</p>
            <TaskCard taskId={String(m.data.taskId)} taskKey={String(m.data.key ?? "")} names={names} />
          </>
        ) : m.deletedAt ? (
          <p className="text-[14px] text-muted italic">This message was deleted.</p>
        ) : editing ? (
          <div className="mt-1">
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
              className="w-full rounded-md border border-brand bg-surface p-2 text-[14px] outline-none"
              aria-label="Edit message"
            />
            <p className="text-[12px] text-muted">Enter to save · Esc to cancel</p>
          </div>
        ) : (
          <div className="text-[14px] leading-[21px] break-words">
            {m.body && <MessageText body={m.body} names={names} me={me.id} />}
            {m.editedAt && <span className="ml-1 text-[11px] text-muted">(edited)</span>}
          </div>
        )}

        {!m.deletedAt && m.attachments.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-2">
            {m.attachments.map((a) =>
              a.mime.startsWith("image/") ? (
                <a key={a.id} href={`/api/chat/files/${a.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/chat/files/${a.id}`} alt={a.name} loading="lazy" className="max-h-[280px] max-w-[min(360px,70vw)] object-contain" width={a.width ?? undefined} height={a.height ?? undefined} />
                </a>
              ) : (
                <a key={a.id} href={`/api/chat/files/${a.id}?download=1`} className="flex w-[260px] items-center gap-3 rounded-md border border-border bg-well p-2.5 hover:bg-hover">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-tint text-[11px] font-bold text-brand-text uppercase">{a.name.split(".").pop()?.slice(0, 4) ?? "file"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{a.name}</span>
                    <span className="text-[12px] text-muted">{kb(a.size)} · Download</span>
                  </span>
                </a>
              ),
            )}
          </div>
        )}

        {!m.deletedAt && m.data?.preview ? <LinkPreview p={m.data.preview as Record<string, string>} /> : null}

        {m.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.reactions.map((r) => {
              const on = r.userIds.includes(me.id);
              return (
                <button key={r.emoji} type="button" onClick={() => react(r.emoji)} title={r.userIds.map((u) => names.get(u) ?? "?").join(", ")}
                  className={`inline-flex h-6 items-center gap-1 rounded-full px-2 text-[12px] font-semibold ${on ? "bg-tint text-brand-text shadow-[inset_0_0_0_1px_var(--c-brand-text)]" : "bg-surface text-text2 shadow-[inset_0_0_0_1px_var(--c-border)]"}`}>
                  <span>{r.emoji}</span><span className="tnum">{r.userIds.length}</span>
                </button>
              );
            })}
          </div>
        )}

        {!inThread && m.replyCount > 0 && onReply && (
          <button type="button" onClick={() => onReply(m)} className="mt-1 flex items-center gap-2 rounded-md px-1 py-0.5 text-[13px] font-semibold text-brand-text hover:bg-tint">
            {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
            {m.lastReplyAt && <span className="font-normal text-muted">Last reply {ago(m.lastReplyAt)}</span>}
          </button>
        )}
        {readLabel && <div className="mt-0.5 text-right text-[11px] text-muted">{readLabel}</div>}
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
      </div>

      {!m.deletedAt && !pending && !editing && (
        <div className="absolute -top-3 right-4 hidden items-center gap-0.5 rounded-md border border-border bg-raised p-0.5 shadow-overlay group-focus-within:flex group-hover:flex">
          {QUICK.map((e) => (
            <button key={e} type="button" onClick={() => react(e)} className="rounded px-1.5 py-0.5 text-[15px] hover:bg-hover" aria-label={`React ${e}`}>{e}</button>
          ))}
          <div className="relative">
            <button type="button" onClick={() => setPicker((p) => !p)} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" aria-label="More reactions">＋</button>
            {picker && (
              <div className="absolute top-full right-0 z-20 mt-1 grid w-[248px] grid-cols-8 gap-0.5 rounded-lg border border-border bg-raised p-2 shadow-overlay">
                {EMOJI.map((e) => <button key={e} type="button" onClick={() => react(e)} className="rounded p-1 text-[18px] hover:bg-hover">{e}</button>)}
              </div>
            )}
          </div>
          {!inThread && onReply && <button type="button" onClick={() => onReply(m)} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" title="Reply in thread">💬</button>}
          {m.kind === "text" && <button type="button" onClick={() => setTaskModal(true)} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" title="Create task from this message">☑</button>}
          <button type="button" onClick={() => start(async () => { await pinAction(m.id, !m.pinned); })} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" title={m.pinned ? "Unpin" : "Pin"}>📌</button>
          <button type="button" onClick={() => void navigator.clipboard.writeText(`${location.origin}/chat/${m.conversationId}?m=${m.id}`)} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" title="Copy link">🔗</button>
          {mine && m.kind === "text" && (
            <button type="button" onClick={() => { setDraft(toComposer(m.body, names).text); setEditing(true); }} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" title="Edit">✏️</button>
          )}
          {(mine || isOrgAdmin) && (
            <button type="button" onClick={() => { if (confirm("Delete this message for everyone?")) start(async () => { const r = await deleteMessageAction(m.id); if (!r.ok) setError(r.error); }); }} className="rounded px-1.5 py-0.5 text-[13px] hover:bg-hover" title="Delete">🗑️</button>
          )}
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
    <a href={p.url} target="_blank" rel="noreferrer noopener" className="mt-1.5 flex max-w-[480px] gap-3 rounded-md border-l-4 border-brand-200 bg-well p-2.5 hover:bg-hover">
      <div className="min-w-0 flex-1">
        {p.site && <div className="text-[12px] text-muted">{p.site}</div>}
        {p.title && <div className="truncate text-[14px] font-semibold text-brand-text">{p.title}</div>}
        {p.description && <div className="line-clamp-2 text-[13px] text-text2">{p.description}</div>}
      </div>
      {p.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-16 w-16 shrink-0 rounded object-cover" />
      )}
    </a>
  );
}
