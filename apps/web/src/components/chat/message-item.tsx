"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { cancelReminderAction, deleteMessageAction, editMessageAction, markUnreadAction, myRemindersAction, pinAction, reactAction, setReminderAction } from "@/app/(app)/chat/actions";
import { ForwardModal } from "./forward-modal";
import { Avatar, useChat, usePresenceOf } from "./chat-shell";
import { EmojiPicker } from "./emoji-picker";
import { MessageText, toComposer, toStorage } from "./message-text";
import { Icon, type IconName } from "../icons";
import { TaskCard } from "../tasks/task-card";
import { CreateTaskModal } from "../tasks/create-task-modal";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtTime, type Clock } from "@/lib/time-format";
import { confirmDialog } from "../dialog";
import { toast } from "../toast";
import { QUICK_REACTIONS } from "@connect/shared/reactions";

const QUICK = QUICK_REACTIONS.slice(0, 4); // shared with the phone: packages/shared/src/reactions.ts

/** The message under the mouse / keyboard focus — the conversation's **T** shortcut creates a task from it. */
export const hoveredMessage: { current: ChatMessagePayload | null } = { current: null };

/** Composer quote: "Quote reply" in a message's More menu fills the right message box. */
export interface QuoteDetail {
  conversationId: string;
  threadRootId: string | null;
  id: string;
  authorId: string | null;
  text: string;
}
export const QUOTE_EVENT = "connect:quote";

/** Plain one-line version of a stored body (mentions as @Name, no markdown). */
export function plainLine(body: string, names: Map<string, string>) {
  return body
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${names.get(id) ?? "someone"}`)
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "3:05 PM" or "15:05" (Settings → Appearance → Clock). */
export function timeOf(iso: string, clock: Clock = "12h") {
  return fmtTime(iso, clock);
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
  onOpenThread,
  onProfile,
  onCreateTask,
  inThread,
  highlight,
  readLabel,
}: {
  m: ChatMessagePayload;
  compact: boolean;
  onReply?: (m: ChatMessagePayload) => void;
  /** Open a thread by its root id (the "replied to a thread" line on channel copies). */
  onOpenThread?: (rootId: string) => void;
  /** Click a name or avatar: the person's profile in the right panel. */
  onProfile?: (userId: string) => void;
  /** Create a task from this message (the conversation owns the modal so the T shortcut can open it too). */
  onCreateTask?: (m: ChatMessagePayload) => void;
  inThread?: boolean;
  highlight?: boolean;
  readLabel?: string | null;
}) {
  const { me, people, names, isOrgAdmin, savedIds, toggleSaved } = useChat();
  const [forwarding, setForwarding] = useState(false);
  const { clock } = useTimePrefs();
  const presenceOf = usePresenceOf();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // ↑ in an empty message box edits your last message (composer.tsx dispatches connect:edit-message)
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== m.id || m.authorId !== me.id || m.kind !== "text" || m.deletedAt) return;
      setDraft(toComposer(m.body, names).text);
      setEditing(true);
    };
    window.addEventListener("connect:edit-message", on);
    return () => window.removeEventListener("connect:edit-message", on);
  }, [m, me.id, names]);
  const [picker, setPicker] = useState(false);
  const [taskModal, setTaskModal] = useState(false);
  const [more, setMore] = useState(false);
  // Open the More menu upward when there isn't room below (messages near the message box).
  const [moreUp, setMoreUp] = useState(false);
  const moreAnchor = useRef<HTMLSpanElement | null>(null);
  // "Remind me" in the More menu: the choices, plus my pending reminder for this message (loaded when it opens)
  const [remindView, setRemindView] = useState(false);
  const [myReminder, setMyReminder] = useState<{ id: string; label: string } | null | undefined>(undefined);
  const [custom, setCustom] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!more) { setRemindView(false); return; }
    let live = true;
    void myRemindersAction(m.id).then((r) => live && setMyReminder(r.ok ? (r.data[0] ? { id: r.data[0].id, label: r.data[0].label } : null) : null));
    return () => { live = false; };
  }, [more, m.id]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent) => !moreRef.current?.contains(e.target as Node) && setMore(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [more]);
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
        <span className="tnum text-[12px] text-muted">{timeOf(m.createdAt, clock)}</span>
      </div>
    );

  const react = (emoji: string) => start(async () => { setPicker(false); const r = await reactAction(m.id, emoji); if (!r.ok) setError(r.error); });

  const isCard = m.kind === "card" && m.data?.type === "task" && !m.deletedAt;
  const name = bot ?? author?.name ?? "Former member";
  const quoteData = !m.deletedAt ? ((m.data as { quote?: { id: string; authorId: string | null; text: string } } | null)?.quote ?? null) : null;
  const alsoFrom = !m.deletedAt ? ((m.data as { alsoFrom?: { rootId: string } } | null)?.alsoFrom ?? null) : null;
  const createTask = () => (onCreateTask ? onCreateTask(m) : setTaskModal(true));
  const profile = (id: string | null) => (id && onProfile ? () => onProfile(id) : undefined);
  // Design parts.py → quote: bar + author + one line, inside the bubble
  const quote = quoteData && (
    <button
      type="button"
      onClick={() => {
        const el = document.getElementById(`m-${quoteData.id}`);
        if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
        else location.href = `/chat/${m.conversationId}?m=${quoteData.id}`;
      }}
      className={`mb-1.5 flex w-full max-w-[380px] gap-2 rounded-lg py-1.5 pr-2.5 pl-2 text-left ${mine ? "bg-on-brand/15" : "bg-hover"}`}
    >
      <span aria-hidden className={`w-[3px] flex-none rounded-[3px] ${mine ? "bg-on-brand/70" : "bg-brand"}`} />
      <span className="flex min-w-0 flex-col gap-px">
        <span className={`text-[12px] font-bold ${mine ? "text-on-brand" : "text-text"}`}>{names.get(quoteData.authorId ?? "") ?? "Someone"}</span>
        <span className={`truncate text-[12px] leading-4 ${mine ? "text-on-brand/85" : "text-text2"}`}>{plainLine(quoteData.text, names)}</span>
      </span>
    </button>
  );

  // Forwarded copy: "Forwarded from #sales" + who wrote it and when, then the original text and file names
  const fwd = !m.deletedAt ? ((m.data as { forwarded?: { conversationId: string; id: string; from: string; authorId: string | null; text: string; createdAt: string; files?: { name: string }[] } } | null)?.forwarded ?? null) : null;
  const forwarded = fwd && (
    // Not an <a>: my own bubbles underline every link inside them, and the forwarded text can contain links
    <div role="link" tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) location.href = `/chat/${fwd.conversationId}?m=${fwd.id}`; }}
      onKeyDown={(e) => { if (e.key === "Enter") location.href = `/chat/${fwd.conversationId}?m=${fwd.id}`; }} title="Open the original" className={`mb-1.5 cursor-pointer flex max-w-[480px] flex-col items-start gap-1 rounded-lg border-l-[3px] py-1.5 pr-2.5 pl-2.5 text-left ${mine ? "border-on-brand/70 bg-on-brand/15 text-on-brand" : "border-border2 bg-hover text-text"}`}>
      <span className={`text-[11px] font-semibold ${mine ? "text-on-brand/85" : "text-text2"}`}>↪ Forwarded from {fwd.from}</span>
      <span className="text-[12px] font-bold">{names.get(fwd.authorId ?? "") ?? "Someone"} <span className={`font-normal ${mine ? "text-on-brand/80" : "text-muted"}`}>· {new Date(fwd.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></span>
      {fwd.text && <span className="text-[13px] leading-5"><MessageText body={fwd.text} names={names} me={me.id} /></span>}
      {fwd.files?.length ? <span className={`text-[12px] ${mine ? "text-on-brand/85" : "text-text2"}`}>📎 {fwd.files.map((f) => f.name).join(", ")}</span> : null}
    </div>
  );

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
  ) : m.body || forwarded ? (
    <div
      className={`inline-block max-w-[560px] px-3.5 py-2.5 text-[14px] leading-5 break-words ${
        mine ? "rounded-[14px_14px_4px_14px] bg-brand text-on-brand [&_a]:text-on-brand [&_a]:underline" : "rounded-[4px_14px_14px_14px] border border-border bg-surface text-text dark:bg-raised"
      }`}
    >
      {quote}
      {forwarded}
      {m.body && <MessageText body={m.body} names={names} me={me.id} />}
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

  // Design parts.py → thread_summary: replier avatars, "4 replies", last reply time
  const threadLink = !inThread && m.replyCount > 0 && onReply && (
    <button type="button" onClick={() => onReply(m)} className="mt-1.5 -ml-1 inline-flex items-center gap-2 rounded-[10px] py-1 pr-2 pl-1 hover:bg-hover">
      {m.replierIds?.length ? (
        <span className="flex -space-x-1.5">{m.replierIds.map((u) => <span key={u} className="rounded-full ring-2 ring-well"><Avatar person={people.get(u) ?? { id: u, name: names.get(u) ?? "?" }} size={20} /></span>)}</span>
      ) : (
        <Icon name="thread" size={16} className="text-brand-text" />
      )}
      <span className="text-[13px] font-bold text-brand-text">{m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}</span>
      {m.lastReplyAt && <span className="tnum text-[12px] text-muted">Last reply {ago(m.lastReplyAt)}</span>}
      <Icon name="right" size={14} className="text-muted" />
    </button>
  );

  const alsoLine = alsoFrom && (
    <button type="button" onClick={() => onOpenThread?.(alsoFrom.rootId)} className={`mb-1 inline-flex items-center gap-1 text-[12px] text-muted hover:text-brand-text ${mine ? "self-end" : ""}`}>
      <Icon name="thread" size={12} />replied to a thread{onOpenThread ? " · View thread" : ""}
    </button>
  );

  // Design p3.py → create_from_msg: React, Reply in thread, Create task (T), More
  const toolBtn = (icon: IconName, label: string, onClick: () => void, extra?: React.ReactNode) => (
    <button type="button" onClick={onClick} aria-label={label} title={extra ? undefined : label} className="group/tb relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-text2 hover:bg-hover hover:text-text">
      <Icon name={icon} size={17} />
      {extra}
    </button>
  );
  const menuItem = (label: string, onClick: () => void, danger = false) => (
    <button type="button" role="menuitem" onClick={() => { setMore(false); onClick(); }} className={`flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold hover:bg-hover ${danger ? "text-danger" : "text-text"}`}>{label}</button>
  );
  const remind = (when: string) =>
    start(async () => {
      const r = await setReminderAction(m.id, when);
      if (!r.ok) return setError(r.error);
      setError(null);
      setMore(false);
      setNotice(`Reminder set for ${r.data.label}`);
    });
  const cancelReminder = (id: string) =>
    start(async () => {
      const r = await cancelReminderAction(id);
      if (!r.ok) return setError(r.error);
      setMore(false);
      setNotice("Reminder cancelled");
    });
  const quoteIt = () =>
    window.dispatchEvent(new CustomEvent<QuoteDetail>(QUOTE_EVENT, { detail: { conversationId: m.conversationId, threadRootId: inThread ? (m.threadRootId ?? m.id) : null, id: m.id, authorId: m.authorId, text: m.body } }));

  return (
    <div
      id={`m-${m.id}`}
      data-own-msg={m.authorId === me.id && m.kind === "text" && !m.deletedAt ? `${m.conversationId}:${inThread ? (m.threadRootId ?? m.id) : "main"}` : undefined}
      onMouseEnter={() => (hoveredMessage.current = m)}
      onMouseLeave={() => { if (hoveredMessage.current?.id === m.id) hoveredMessage.current = null; }}
      onFocus={() => (hoveredMessage.current = m)}
      className={`group relative mx-[-8px] flex gap-3 rounded-xl px-2 ${compact ? "py-0.5" : "pt-1.5 pb-0.5"} ${highlight ? "bg-warn-tint/60" : ""}`}
    >
      {mine ? null : (
        <div className="w-9 flex-none">
          {!compact && (bot ? <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-surface font-mono text-[12px] font-bold text-text2 ring-1 ring-border">{"{ }"}</span> : (
            <button type="button" onClick={profile(m.authorId)} disabled={!onProfile || !m.authorId} aria-label={`${name}: profile`} className="rounded-full disabled:cursor-default">
              <Avatar person={author} size={36} presence={m.authorId ? presenceOf(m.authorId) : undefined} />
            </button>
          ))}
        </div>
      )}
      <div className={`min-w-0 flex-1 ${mine ? "flex flex-col items-end" : ""} ${pending ? "opacity-70" : ""}`}>
        {!compact && !mine && (
          <div className="mb-1 flex items-baseline gap-2">
            {onProfile && m.authorId && !bot ? (
              <button type="button" onClick={profile(m.authorId)} className="text-[14px] font-bold text-text hover:underline">{name}</button>
            ) : (
              <span className="text-[14px] font-bold text-text">{name}</span>
            )}
            {bot && <span className="rounded bg-surface px-1 text-[10px] font-bold tracking-wide text-muted ring-1 ring-border">BOT</span>}
            <span className="tnum text-[12px] text-muted">{timeOf(m.createdAt, clock)}</span>
            {m.pinned && <span className="inline-flex items-center gap-1 text-[12px] text-warning"><Icon name="pin" size={12} />Pinned</span>}
          </div>
        )}
        {alsoLine}
        {body}
        {attachments}
        {!m.deletedAt && m.data?.preview ? <LinkPreview p={m.data.preview as Record<string, string>} /> : null}
        {reactions}
        {threadLink}
        {mine && pending && (
          <div className="mt-1 flex items-center justify-end gap-1 text-[12px] text-muted" role="status"><Icon name="clock" size={13} strokeWidth={2} />Sending…</div>
        )}
        {mine && !compact && !pending && (
          <div className="mt-1 flex items-center justify-end gap-1.5 text-[12px] text-muted">
            {m.pinned && <span className="inline-flex items-center gap-1 text-warning"><Icon name="pin" size={12} />Pinned</span>}
            <span className="tnum">{timeOf(m.createdAt, clock)}</span>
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
        {notice && <p role="status" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-text2"><Icon name="bell" size={12} />{notice}</p>}
        {picker && <EmojiPicker className={`absolute mt-1 ${mine ? "right-4" : "left-14"}`} onClose={() => setPicker(false)} onPick={(e) => react(e)} />}
      </div>

      {!m.deletedAt && !pending && !editing && (
        <div ref={moreRef} role="toolbar" aria-label="Message actions" className={`absolute -top-[18px] items-center gap-0.5 rounded-[10px] border border-border bg-surface p-[3px] shadow-overlay group-focus-within:flex group-hover:flex dark:bg-raised ${more ? "flex" : "hidden"} ${mine ? "left-3" : "right-3"}`}>
          {toolBtn("smile", "React", () => setPicker((p) => !p))}
          {!inThread && onReply && toolBtn("reply", "Reply in thread", () => onReply(m))}
          {m.kind === "text" && toolBtn("newtask", "Create task", createTask, (
            <span role="tooltip" className="pointer-events-none absolute -top-9 left-1/2 hidden -translate-x-1/2 items-center gap-1.5 rounded-lg bg-text px-2 py-1 text-[12px] font-semibold whitespace-nowrap text-surface group-hover/tb:flex">
              Create task <kbd className="rounded border border-surface/40 px-1 font-sans text-[11px]">T</kbd>
            </span>
          ))}
          {toolBtn("more", "More", () => {
            if (!more) {
              const bar = moreAnchor.current?.parentElement?.getBoundingClientRect();
              const box = document.querySelector("[data-composer]")?.getBoundingClientRect();
              const floor = box ? box.top : window.innerHeight;
              setMoreUp(Boolean(bar) && floor - bar!.bottom < 300);
            }
            setMore((o) => !o);
          })}
          <span ref={moreAnchor} hidden />
          {more && (
            <div role="menu" className={`absolute ${moreUp ? "bottom-full mb-1" : "top-full mt-1"} z-30 ${remindView ? "w-[240px]" : "w-[200px]"} rounded-xl border border-border bg-raised p-1 shadow-overlay ${mine ? "left-0" : "right-0"}`}>
              {remindView ? (
                <>
                  <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">Remind me</div>
                  {([["20m", "In 20 minutes"], ["1h", "In 1 hour"], ["3h", "In 3 hours"], ["tomorrow", "Tomorrow 9:00 AM"]] as const).map(([k, l]) => (
                    <button key={k} type="button" role="menuitem" onClick={() => remind(k)} className="flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">{l}</button>
                  ))}
                  <form className="flex items-center gap-1.5 px-1.5 py-1.5" onSubmit={(e) => { e.preventDefault(); const t = Date.parse(custom); if (!Number.isNaN(t)) remind(new Date(t).toISOString()); }}>
                    <input type="datetime-local" aria-label="Remind me at" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-[12px] text-text" />
                    <button type="submit" disabled={!custom} className="h-8 rounded-lg bg-brand px-2.5 text-[12px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50">Set</button>
                  </form>
                  {myReminder && (
                    <div className="mt-1 flex items-center gap-2 border-t border-border px-2.5 pt-2 pb-1.5 text-[12px] text-text2">
                      <span className="min-w-0 flex-1">Set for {myReminder.label}</span>
                      <button type="button" onClick={() => cancelReminder(myReminder.id)} className="font-semibold text-danger hover:underline">Cancel</button>
                    </div>
                  )}
                </>
              ) : (
              <>
              {m.kind === "text" && menuItem("Quote reply", quoteIt)}
              {menuItem(savedIds.has(m.id) ? "Remove from saved" : "Save for later", () => { toggleSaved(m.id); setNotice(savedIds.has(m.id) ? "Removed from saved" : "Saved — find it under Saved in the chat list"); })}
              {menuItem("Forward…", () => setForwarding(true))}
              {!mine && menuItem("Mark as unread", () => start(async () => {
                const r = await markUnreadAction(m.id);
                if (!r.ok) setError(r.error);
                // tell the open conversation to stop marking it read until I come back to it
                else window.dispatchEvent(new CustomEvent("connect:mark-unread", { detail: r.data }));
              }))}
              <button type="button" role="menuitem" onClick={() => setRemindView(true)} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
                <span className="flex-1">Remind me</span>
                {myReminder && <span className="truncate text-[11px] font-medium text-text2">set for {myReminder.label}</span>}
                <Icon name="right" size={14} className="text-muted" />
              </button>
              {menuItem(m.pinned ? "Unpin from conversation" : "Pin to conversation", () => start(async () => { const r = await pinAction(m.id, !m.pinned); if (!r.ok) toast.error(r.error, m.pinned ? "Couldn’t unpin — try again" : "Couldn’t pin — try again"); }))}
              {menuItem("Copy link", () => void navigator.clipboard.writeText(`${location.origin}/chat/${m.conversationId}?m=${m.id}`).then(() => toast("Link copied", { tone: "success" }), () => toast("Couldn’t copy the link", { tone: "error" })))}
              {m.kind === "text" && m.body && menuItem("Copy text", () => void navigator.clipboard.writeText(toComposer(m.body, names).text))}
              {mine && m.kind === "text" && menuItem("Edit message", () => { setDraft(toComposer(m.body, names).text); setEditing(true); })}
              {(mine || isOrgAdmin) && menuItem("Delete message", async () => { if (await confirmDialog({ title: "Delete this message?", body: "It’s removed for everyone. This can’t be undone.", confirmLabel: "Delete", danger: true })) start(async () => { const r = await deleteMessageAction(m.id); if (!r.ok) setError(r.error); }); }, true)}
              </>
              )}
            </div>
          )}
        </div>
      )}
      {forwarding && <ForwardModal m={m} onClose={() => setForwarding(false)} onDone={(n) => { setForwarding(false); setNotice(n === 1 ? "Forwarded" : `Forwarded to ${n} conversations`); }} />}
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
