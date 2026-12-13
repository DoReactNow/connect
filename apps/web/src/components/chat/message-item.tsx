"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import type { ChatMessagePayload } from "@connect/shared";
import { cancelReminderAction, reportAction, deleteMessageAction, editMessageAction, markUnreadAction, myRemindersAction, pinAction, reactAction, setReminderAction } from "@/app/(app)/chat/actions";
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
import { tNow, langNow, useT } from "@/lib/i18n/client";
import { dateLocale, type TFn } from "@/lib/i18n/core";
import { toast } from "../toast";
import { QUICK_REACTIONS } from "@connect/shared/reactions";
import { GIPHY_MEDIA_RE, isVoiceAttachment } from "@connect/shared";
import { translateMessageAction } from "@/app/(app)/chat/actions";
import { EmojiGlyph, useChatExtras } from "./extras";
import { PollCard } from "./poll";
import { EditHistory } from "./edit-history";
import { VoicePlayer } from "./voice";
import { canPreview, FilePreview } from "./file-preview";
import { canQuoteWebMessage, clampContextMenuPosition, quotePreviewForWeb, shouldOpenMenuUpward, toolbarPlacement } from "./message-actions-helper";

const QUICK = QUICK_REACTIONS.slice(0, 4); // shared with the phone: packages/shared/src/reactions.ts

const bodyZoom = () => (typeof document === "undefined" ? 1 : parseFloat(getComputedStyle(document.body).zoom || "1") || 1);
const viewportSize = () => ({
  w: document.documentElement.clientWidth || window.innerWidth,
  h: document.documentElement.clientHeight || window.innerHeight,
});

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
    .replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${names.get(id) ?? tNow("message.someoneLower")}`)
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "3:05 PM" or "15:05" (Settings → Appearance → Clock). */
export function timeOf(iso: string, clock: Clock = "12h", tz?: string, locale?: string) {
  return fmtTime(iso, clock, tz, locale ?? dateLocale(langNow()));
}
export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return tNow("time.justNow");
  if (m < 60) return tNow("time.minutesAgo", { count: m });
  if (m < 1440) return tNow("time.hoursAgo", { count: Math.round(m / 60) });
  return new Date(iso).toLocaleDateString(dateLocale(langNow()), { day: "numeric", month: "short" });
}
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function systemText(m: ChatMessagePayload, names: Map<string, string>, t: TFn) {
  const d = (m.data ?? {}) as Record<string, unknown>;
  const who = names.get(m.authorId ?? "") ?? t("message.someone");
  const list = (ids: unknown) => (Array.isArray(ids) ? ids.map((i) => names.get(String(i)) ?? t("message.someoneLower")).join(", ") : "");
  switch (d.event) {
    case "created": return t("message.system.created", { who });
    case "joined": return t("message.system.joined", { who });
    case "left": return t("message.system.left", { who });
    case "added": return t("message.system.added", { who, list: list(d.userIds) });
    case "removed": return t("message.system.removed", { who, list: list(d.userIds) });
    case "renamed": return t("message.system.renamed", { who, to: String(d.to) });
    case "topic": return d.topic ? t("message.system.topic", { who, topic: String(d.topic) }) : t("message.system.topicCleared", { who });
    case "archived": return t("message.system.archived", { who });
    case "unarchived": return t("message.system.unarchived", { who });
    default: return t("message.system.updated", { who });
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
  const { me, people, names, isOrgAdmin, can, blockedIds, toggleBlocked, savedIds, toggleSaved } = useChat();
  const [forwarding, setForwarding] = useState(false);
  const { clock, locale, tz } = useTimePrefs();
  const t = useT();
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
  const [menuMax, setMenuMax] = useState<number | null>(null); // room in the chosen direction, so the menu never runs off-screen
  const [nearTop, setNearTop] = useState(false);
  const [besideFits, setBesideFits] = useState(true);
  const [pickerUp, setPickerUp] = useState(false);
  const [contextPos, setContextPos] = useState<{ x: number; y: number; left: number; top: number; maxHeight: number } | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const contextRef = useRef<HTMLDivElement>(null);
  const syncPlacement = () => {
    const row = rowRef.current;
    if (!row) return;
    const zoom = bodyZoom();
    const rect = row.getBoundingClientRect();
    const scroller = row.closest(".overflow-y-auto");
    const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
    setNearTop(rect.top - scrollerTop < 28);
    const box = document.querySelector("[data-composer]")?.getBoundingClientRect();
    const floor = box ? box.top : viewportSize().h;
    setPickerUp(floor - rect.bottom < 340);
    const up = shouldOpenMenuUpward(floor - rect.bottom, rect.top - scrollerTop, 480);
    setMoreUp(up);
    setMenuMax(Math.max(160, Math.floor((up ? rect.top - 12 : floor - rect.bottom - 12) / zoom)));
    const bubble = bubbleRef.current?.getBoundingClientRect();
    if (bubble) {
      const free = m.authorId === me.id ? bubble.left - rect.left : rect.right - bubble.right;
      setBesideFits(free >= 220);
    }
  };
  // "Remind me" in the More menu: the choices, plus my pending reminder for this message (loaded when it opens)
  const [remindView, setRemindView] = useState(false);
  // "Report message" (store rules): a reason list in the same menu
  const [reportView, setReportView] = useState(false);
  const [myReminder, setMyReminder] = useState<{ id: string; label: string } | null | undefined>(undefined);
  useLayoutEffect(() => {
    if (!contextPos || !contextRef.current) return;
    const zoom = bodyZoom();
    const { w, h } = viewportSize();
    const rect = contextRef.current.getBoundingClientRect();
    const clamped = clampContextMenuPosition(contextPos.x, contextPos.y, w, h, rect.width, rect.height, 12, zoom);
    const maxHeight = Math.max(120, Math.floor((h - 24) / zoom));
    if (clamped.left !== contextPos.left || clamped.top !== contextPos.top || maxHeight !== contextPos.maxHeight) {
      setContextPos((prev) => (prev ? { ...prev, ...clamped, maxHeight } : prev));
    }
  }, [contextPos, remindView, reportView, myReminder]);
  const [custom, setCustom] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!more && !contextPos) { setRemindView(false); setReportView(false); return; }
    let live = true;
    void myRemindersAction(m.id).then((r) => live && setMyReminder(r.ok ? (r.data[0] ? { id: r.data[0].id, label: r.data[0].label } : null) : null));
    return () => { live = false; };
  }, [more, contextPos, m.id]);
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
  useEffect(() => {
    if (!contextPos) return;
    const close = (e: MouseEvent) => !contextRef.current?.contains(e.target as Node) && setContextPos(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setContextPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [contextPos]);
  const [error, setError] = useState<string | null>(null);
  const [savingEdit, start] = useTransition();
  // Round 2: edit history, file preview, translation (only for me, never saved)
  const { features } = useChatExtras();
  const [history, setHistory] = useState(false);
  const [previewAt, setPreviewAt] = useState<number | null>(null);
  const [translation, setTranslation] = useState<{ lang: string; text: string | null; error?: string } | null>(null);
  const translate = (lang: "en" | "hi") => {
    setTranslation({ lang, text: null });
    void translateMessageAction(m.id, lang).then((r) => setTranslation(r.ok ? { lang, text: r.data.text } : { lang, text: null, error: r.error }));
  };
  const author = people.get(m.authorId ?? "");
  const bot = !m.authorId ? (m.data as { bot?: { name?: string } } | null)?.bot?.name : undefined; // incoming webhook / API key
  const compact = compactIn && !bot;
  const mine = m.authorId === me.id;
  const pending = m.id.startsWith("pending-");

  if (m.kind === "system")
    return (
      <div id={`m-${m.id}`} className="my-2 flex items-center justify-center gap-2 px-4 text-[13px] text-text2">
        <Icon name="userplus" size={15} className="text-muted" />
        <span>{systemText(m, names, t)}</span>
        <span className="tnum text-[12px] text-muted">{timeOf(m.createdAt, clock, tz, locale)}</span>
      </div>
    );

  // Someone I blocked: the text, files and reactions are never drawn (several in a row show one line)
  if (m.authorId && blockedIds.has(m.authorId))
    return compact ? null : (
      <div id={`m-${m.id}`} className="my-1.5 flex items-center gap-2 px-4 text-[13px] text-muted italic">
        <Icon name="slash" size={15} />
        {onProfile ? <button type="button" onClick={() => onProfile(m.authorId!)} className="italic hover:underline">{t("message.fromBlocked")}</button> : <span>{t("message.fromBlocked")}</span>}
      </div>
    );
  const hideBlocked = <T extends { authorId: string | null; text: string }>(x: T | null): T | null => (x?.authorId && blockedIds.has(x.authorId) ? { ...x, text: t("message.fromBlocked"), files: undefined } : x);

  const saveEdit = () => {
    const { picked } = toComposer(m.body, names);
    start(async () => {
      const r = await editMessageAction(m.id, toStorage(draft, picked));
      if (!r.ok) setError(r.error);
      else setEditing(false);
    });
  };

  const react = (emoji: string) => start(async () => { setPicker(false); const r = await reactAction(m.id, emoji); if (!r.ok) setError(r.error); });

  const isCard = m.kind === "card" && m.data?.type === "task" && !m.deletedAt;
  const isPoll = m.kind === "card" && m.data?.type === "poll" && !m.deletedAt;
  // A GIF message: its whole text is one Giphy media address
  const gif = !m.deletedAt && m.kind === "text" && GIPHY_MEDIA_RE.test(m.body.trim()) ? m.body.trim() : null;
  const name = bot ?? author?.name ?? t("message.formerMember");
  const quoteData = !m.deletedAt ? hideBlocked((m.data as { quote?: { id: string; authorId: string | null; text: string } } | null)?.quote ?? null) : null;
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
        <span className={`text-[12px] font-bold ${mine ? "text-on-brand" : "text-text"}`}>{names.get(quoteData.authorId ?? "") ?? t("message.someone")}</span>
        <span className={`truncate text-[12px] leading-4 ${mine ? "text-on-brand/85" : "text-text2"}`}>{plainLine(quoteData.text, names)}</span>
      </span>
    </button>
  );

  // Forwarded copy: "Forwarded from #sales" + who wrote it and when, then the original text and file names
  const fwd = !m.deletedAt ? hideBlocked((m.data as { forwarded?: { conversationId: string; id: string; from: string; authorId: string | null; text: string; createdAt: string; files?: { name: string }[] } } | null)?.forwarded ?? null) : null;
  const forwarded = fwd && (
    // Not an <a>: my own bubbles underline every link inside them, and the forwarded text can contain links
    <div role="link" tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) location.href = `/chat/${fwd.conversationId}?m=${fwd.id}`; }}
      onKeyDown={(e) => { if (e.key === "Enter") location.href = `/chat/${fwd.conversationId}?m=${fwd.id}`; }} title={t("message.openOriginal")} className={`mb-1.5 cursor-pointer flex max-w-[480px] flex-col items-start gap-1 rounded-lg border-l-[3px] py-1.5 pr-2.5 pl-2.5 text-left ${mine ? "border-on-brand/70 bg-on-brand/15 text-on-brand" : "border-border2 bg-hover text-text"}`}>
      <span className={`text-[11px] font-semibold ${mine ? "text-on-brand/85" : "text-text2"}`}>{t("message.forwardedFrom", { from: fwd.from })}</span>
      <span className="text-[12px] font-bold">{names.get(fwd.authorId ?? "") ?? t("message.someone")} <span className={`font-normal ${mine ? "text-on-brand/80" : "text-muted"}`}>· {new Date(fwd.createdAt).toLocaleDateString(locale, { timeZone: tz, day: "numeric", month: "short" })}</span></span>
      {fwd.text && <span className="text-[13px] leading-5"><MessageText body={fwd.text} names={names} me={me.id} /></span>}
      {fwd.files?.length ? <span className={`text-[12px] ${mine ? "text-on-brand/85" : "text-text2"}`}>📎 {fwd.files.map((f) => f.name).join(", ")}</span> : null}
    </div>
  );

  // Body: bubble (design: incoming = surface + border, 4/14/14/14 radius; mine = brand, 14/14/4/14)
  const edited = m.editedAt && (
    <button type="button" onClick={() => setHistory(true)} title={t("message.seeWhatChanged")} className={`ml-1 text-[11px] hover:underline ${mine ? "opacity-80" : "text-muted"}`}>{t("message.edited")}</button>
  );
  const body = isCard ? (
    <>
      <p className="mb-1 text-[13px] text-text2">{t(mine ? "message.youCreatedTask" : "message.createdTask")}</p>
      <TaskCard taskId={String(m.data!.taskId)} taskKey={String(m.data!.key ?? "")} names={names} />
    </>
  ) : isPoll ? (
    <PollCard m={m} />
  ) : gif && !quote && !forwarded && !editing ? (
    <div className="inline-flex flex-col items-end gap-0.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={gif} alt="GIF" loading="lazy" referrerPolicy="no-referrer" className="max-h-[240px] max-w-[min(320px,70vw)] rounded-xl border border-border object-contain" />
      <span className="text-[10px] font-semibold tracking-wide text-muted">GIPHY{m.editedAt ? " · " : ""}{edited}</span>
    </div>
  ) : m.deletedAt ? (
    <p className="text-[14px] text-muted italic">{t("message.deleted")}</p>
  ) : editing ? (
    <div className="mt-1 w-full max-w-[560px]">
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            setEditing(false);
          }
          // Not while an Indian-language keyboard is still composing a word (Enter picks the word there)
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            saveEdit();
          }
        }}
        rows={Math.min(8, draft.split("\n").length + 1)}
        className="w-full rounded-[10px] border border-brand bg-surface p-2 text-[14px] text-text outline-none"
        aria-label={t("message.editMessage")}
      />
      <div className="mt-1 flex items-center gap-2">
        <p className="flex-1 text-[12px] text-muted [@media(pointer:coarse)]:hidden">{t("message.editHint")}</p>
        <span className="flex-1 [@media(pointer:fine)]:hidden" />
        <button type="button" onClick={() => setEditing(false)} className="inline-flex h-8 items-center rounded-[10px] px-3 text-[13px] font-semibold text-text2 hover:bg-hover hover:text-text">{t("common.cancel")}</button>
        <button type="button" onClick={saveEdit} disabled={savingEdit} className="inline-flex h-8 items-center rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50">{t("common.save")}</button>
      </div>
    </div>
  ) : m.body || forwarded ? (
    <div
      className={`inline-block max-w-[560px] px-3.5 py-2.5 text-[14px] leading-5 break-words ${mine ? "rounded-[14px_14px_4px_14px] bg-brand text-on-brand [&_a]:text-on-brand [&_a]:underline" : "rounded-[4px_14px_14px_14px] border border-border bg-surface text-text dark:bg-raised"
        }`}
    >
      {quote}
      {forwarded}
      {m.body && <MessageText body={m.body} names={names} me={me.id} />}
      {edited}
    </div>
  ) : null;

  const attachments = !m.deletedAt && m.attachments.length > 0 && (
    <div className={`mt-1 flex flex-wrap gap-2 ${mine ? "justify-end" : ""}`}>
      {m.attachments.map((a, ai) =>
        isVoiceAttachment(a) ? (
          <VoicePlayer key={a.id} id={a.id} duration={a.width} mine={mine} />
        ) : a.mime.startsWith("image/") ? (
          <figure key={a.id} className="m-0 inline-flex flex-col gap-1.5">
            <a href={`/api/chat/files/${a.id}`} target="_blank" rel="noreferrer" onClick={(e) => { if (canPreview(a) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setPreviewAt(ai); } }} className="block overflow-hidden rounded-xl border border-border">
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
            {canPreview(a) ? (
              <button type="button" onClick={() => setPreviewAt(ai)} title={t("message.preview")} className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                <span className="truncate text-[14px] font-semibold text-text hover:underline">{a.name}</span>
                <span className="tnum text-[12px] text-muted">{kb(a.size)} · {t("message.preview")}</span>
              </button>
            ) : (
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[14px] font-semibold text-text">{a.name}</span>
                <span className="tnum text-[12px] text-muted">{kb(a.size)}</span>
              </span>
            )}
            <a href={`/api/chat/files/${a.id}?download=1`} aria-label={t("message.download", { name: a.name })} className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text">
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
            <span className="text-[14px]"><EmojiGlyph value={r.emoji} size={16} /></span><span className="tnum">{r.userIds.length}</span>
          </button>
        );
      })}
      <button type="button" onClick={() => setPicker((p) => !p)} aria-label={t("message.addReaction")} className="inline-flex h-[26px] w-8 items-center justify-center rounded-full bg-surface text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover">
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
      <span className="text-[13px] font-bold text-brand-text">{t("message.replies", { count: m.replyCount })}</span>
      {m.lastReplyAt && <span className="tnum text-[12px] text-muted">{t("message.lastReply", { ago: ago(m.lastReplyAt) })}</span>}
      <Icon name="right" size={14} className="text-muted" />
    </button>
  );

  const alsoLine = alsoFrom && (
    <button type="button" onClick={() => onOpenThread?.(alsoFrom.rootId)} className={`mb-1 inline-flex items-center gap-1 text-[12px] text-muted hover:text-brand-text ${mine ? "self-end" : ""}`}>
      <Icon name="thread" size={12} />{t("message.repliedToThread")}{onOpenThread ? t("message.viewThread") : ""}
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
    <button type="button" role="menuitem" onClick={() => { setMore(false); setContextPos(null); onClick(); }} className={`flex h-9 w-full items-center truncate whitespace-nowrap rounded-lg px-2.5 text-left text-[13px] font-semibold hover:bg-hover ${danger ? "text-danger" : "text-text"}`}>{label}</button>
  );
  const remind = (when: string) =>
    start(async () => {
      const r = await setReminderAction(m.id, when);
      if (!r.ok) return setError(r.error);
      setError(null);
      setMore(false);
      setNotice(t("message.reminderSet", { label: r.data.label }));
    });
  const cancelReminder = (id: string) =>
    start(async () => {
      const r = await cancelReminderAction(id);
      if (!r.ok) return setError(r.error);
      setMore(false);
      setNotice(t("message.reminderCancelled"));
    });
  const quoteIt = () =>
    window.dispatchEvent(new CustomEvent<QuoteDetail>(QUOTE_EVENT, {
      detail: {
        conversationId: m.conversationId,
        threadRootId: inThread ? (m.threadRootId ?? m.id) : null,
        id: m.id,
        authorId: m.authorId,
        text: m.body.trim() ? m.body : quotePreviewForWeb(m, names),
      },
    }));

  const report = (reason: string) =>
    start(async () => {
      const r = await reportAction({ messageId: m.id, reason });
      setMore(false);
      setContextPos(null);
      if (!r.ok) return toast.error(r.error, t("message.couldntReport"));
      toast(t("message.reportSent"), { tone: "success" });
    });

  const menuContent = (withQuickRow: boolean) => (
    reportView ? (
      <>
        <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{t("message.reportWhy")}</div>
        {(["spam", "harassment", "inappropriate", "other"] as const).map((k) => (
          <button key={k} type="button" role="menuitem" onClick={() => report(k)} className="flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">{t(`message.reportReason.${k}`)}</button>
        ))}
      </>
    ) : remindView ? (
      <>
        <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{t("message.remindMe")}</div>
        {([["20m", t("message.remind20m")], ["1h", t("message.remind1h")], ["3h", t("message.remind3h")], ["tomorrow", t("message.remindTomorrow", { time: clock === "24h" ? "09:00" : "9:00 AM" })]] as const).map(([k, l]) => (
          <button key={k} type="button" role="menuitem" onClick={() => remind(k)} className="flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">{l}</button>
        ))}
        <form className="flex items-center gap-1.5 px-1.5 py-1.5" onSubmit={(e) => { e.preventDefault(); const ts = Date.parse(custom); if (!Number.isNaN(ts)) remind(new Date(ts).toISOString()); }}>
          <input type="datetime-local" aria-label={t("message.remindMeAt")} value={custom} onChange={(e) => setCustom(e.target.value)} className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-[12px] text-text" />
          <button type="submit" disabled={!custom} className="h-8 rounded-lg bg-brand px-2.5 text-[12px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50">{t("message.set")}</button>
        </form>
        {myReminder && (
          <div className="mt-1 flex items-center gap-2 border-t border-border px-2.5 pt-2 pb-1.5 text-[12px] text-text2">
            <span className="min-w-0 flex-1">{t("message.setFor", { label: myReminder.label })}</span>
            <button type="button" onClick={() => cancelReminder(myReminder.id)} className="font-semibold text-danger hover:underline">{t("common.cancel")}</button>
          </div>
        )}
      </>
    ) : (
      <>
        {withQuickRow && (
          <div className="mb-1 flex items-center justify-between gap-1 border-b border-border px-1 pb-1">
            {QUICK.map((e) => (
              <button key={e} type="button" onClick={() => { setMore(false); setContextPos(null); void react(e); }} className="flex h-8 w-8 items-center justify-center rounded-lg text-[17px] hover:bg-hover">{e}</button>
            ))}
            <button type="button" aria-label={t("message.react")} onClick={() => { setMore(false); setContextPos(null); syncPlacement(); setPicker(true); }} className="flex h-8 w-8 items-center justify-center rounded-lg text-text2 hover:bg-hover hover:text-text">
              <Icon name="smile" size={16} />
            </button>
          </div>
        )}
        {canQuoteWebMessage(m) && menuItem(t("message.quoteReply"), quoteIt)}
        {!inThread && onReply && menuItem(t("message.replyInThread"), () => onReply(m))}
        {withQuickRow && can.tasks && m.kind === "text" && menuItem(t("message.createTask"), createTask)}
        {menuItem(savedIds.has(m.id) ? t("message.removeFromSaved") : t("message.saveForLater"), () => { toggleSaved(m.id); setNotice(savedIds.has(m.id) ? t("message.removedFromSaved") : t("message.savedNotice")); })}
        {menuItem(t("message.forward"), () => setForwarding(true))}
        {!mine && menuItem(t("message.markUnread"), () => start(async () => {
          const r = await markUnreadAction(m.id);
          if (!r.ok) setError(r.error);
          // tell the open conversation to stop marking it read until I come back to it
          else window.dispatchEvent(new CustomEvent("connect:mark-unread", { detail: r.data }));
        }))}
        <button type="button" role="menuitem" onClick={() => setRemindView(true)} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
          <span className="flex-1 truncate whitespace-nowrap">{t("message.remindMe")}</span>
          {myReminder && <span className="truncate text-[11px] font-medium text-text2">{t("message.setForLower", { label: myReminder.label })}</span>}
          <Icon name="right" size={14} className="text-muted" />
        </button>
        {can.pin && menuItem(m.pinned ? t("message.unpin") : t("message.pin"), () => start(async () => { const r = await pinAction(m.id, !m.pinned); if (!r.ok) toast.error(r.error, m.pinned ? t("message.couldntUnpin") : t("message.couldntPin")); }))}
        {menuItem(t("message.copyLink"), () => void navigator.clipboard.writeText(`${location.origin}/chat/${m.conversationId}?m=${m.id}`).then(() => toast(t("message.linkCopied"), { tone: "success" }), () => toast(t("message.couldntCopyLink"), { tone: "error" })))}
        {m.kind === "text" && m.body && menuItem(t("message.copyText"), () => void navigator.clipboard.writeText(toComposer(m.body, names).text))}
        {features.translate && m.kind === "text" && m.body && !gif && menuItem(t("message.translateEn"), () => translate("en"))}
        {features.translate && m.kind === "text" && m.body && !gif && menuItem(t("message.translateHi"), () => translate("hi"))}
        {mine && m.kind === "text" && menuItem(t("message.editMessage"), () => { setDraft(toComposer(m.body, names).text); setEditing(true); })}
        {!mine && m.authorId && m.kind !== "system" && (
          <button type="button" role="menuitem" onClick={() => setReportView(true)} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-semibold text-danger hover:bg-hover">
            <span className="flex-1 truncate whitespace-nowrap">{t("message.report")}</span>
            <Icon name="right" size={14} className="text-muted" />
          </button>
        )}
        {!mine && m.authorId && m.kind !== "system" && menuItem(t("chat.profile.blockName", { name }), () => void toggleBlocked(m.authorId!), true)}
        {(mine || isOrgAdmin || can.deleteAny) && menuItem(t("message.deleteMessage"), async () => { if (await confirmDialog({ title: t("message.deleteTitle"), body: t("message.deleteBody"), confirmLabel: t("common.delete"), danger: true })) start(async () => { const r = await deleteMessageAction(m.id); if (!r.ok) setError(r.error); }); }, true)}
      </>
    )
  );

  return (
    <div
      ref={rowRef}
      id={`m-${m.id}`}
      data-own-msg={m.authorId === me.id && m.kind === "text" && !m.deletedAt ? `${m.conversationId}:${inThread ? (m.threadRootId ?? m.id) : "main"}` : undefined}
      onMouseEnter={() => { hoveredMessage.current = m; syncPlacement(); }}
      onMouseLeave={() => { if (hoveredMessage.current?.id === m.id) hoveredMessage.current = null; }}
      onFocus={() => { hoveredMessage.current = m; syncPlacement(); }}
      // My own messages have no name / avatar button to Tab to: the row itself takes focus so the action bar
      // (react, reply, More → edit / delete) is reachable from the keyboard and by screen readers
      tabIndex={mine && !m.deletedAt && !pending && !editing ? 0 : undefined}
      onContextMenu={(e) => {
        if (m.deletedAt || pending || editing) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("a, input, textarea, select") || window.getSelection()?.toString()) return;
        e.preventDefault();
        syncPlacement();
        setMore(false);
        setPicker(false);
        const zoom = bodyZoom();
        const { w, h } = viewportSize();
        setContextPos({
          x: e.clientX,
          y: e.clientY,
          maxHeight: Math.max(120, Math.floor((h - 24) / zoom)),
          ...clampContextMenuPosition(e.clientX, e.clientY, w, h, 240 * zoom, 520 * zoom, 12, zoom),
        });
      }}
      className={`group relative mx-[-8px] flex gap-3 rounded-xl px-2 outline-none focus-visible:ring-2 focus-visible:ring-brand ${compact ? "py-0.5" : "pt-1.5 pb-0.5"} ${highlight ? "bg-warn-tint/60" : ""}`}
    >
      {mine ? null : (
        <div className="w-9 flex-none">
          {!compact && (bot ? <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-surface font-mono text-[12px] font-bold text-text2 ring-1 ring-border">{"{ }"}</span> : (
            <button type="button" onClick={profile(m.authorId)} disabled={!onProfile || !m.authorId} aria-label={t("message.profileOf", { name })} className="rounded-full disabled:cursor-default">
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
            {bot && <span className="rounded bg-surface px-1 text-[10px] font-bold tracking-wide text-muted ring-1 ring-border">{t("message.bot")}</span>}
            <span className="tnum text-[12px] text-muted">{timeOf(m.createdAt, clock, tz, locale)}</span>
            {m.pinned && <span className="inline-flex items-center gap-1 text-[12px] text-warning"><Icon name="pin" size={12} />{t("message.pinned")}</span>}
          </div>
        )}
        {alsoLine}
        <div ref={bubbleRef} className={`relative flex max-w-full flex-col ${editing ? "w-full" : "w-fit"} ${mine ? "items-end" : "items-start"}`}>
          {body}
          {translation && (
            <div className={`mt-1 max-w-[560px] rounded-lg border-l-[3px] border-brand bg-well px-2.5 py-1.5 text-[13px] leading-5 text-text ${mine ? "self-end text-left" : ""}`} aria-live="polite">
              <div className="mb-0.5 flex items-center gap-2 text-[11px] font-semibold text-text2">
                <span>{t("message.translation", { lang: translation.lang === "hi" ? t("message.langHindi") : t("message.langEnglish") })}</span>
                <button type="button" onClick={() => setTranslation(null)} className="text-brand-text hover:underline">{t("message.hide")}</button>
              </div>
              {translation.error ? <span className="text-danger">{translation.error}</span> : translation.text === null ? <span className="text-muted">{t("message.translating")}</span> : <span className="whitespace-pre-wrap break-words">{translation.text}</span>}
            </div>
          )}
          {attachments}
          {!m.deletedAt && m.data?.preview ? <LinkPreview p={m.data.preview as Record<string, string>} /> : null}
          {!m.deletedAt && !pending && !editing && (() => {
            const { positionClass, menuAlignClass } = toolbarPlacement({ mine, besideFits, nearTop });
            return (
              <div ref={moreRef} role="toolbar" aria-label={t("message.actions")} className={`absolute ${positionClass} ${more ? "z-30 flex" : "z-10 hidden"} items-center gap-0.5 rounded-[10px] border border-border bg-surface p-[3px] shadow-overlay group-focus-within:flex group-hover:flex dark:bg-raised ${picker ? "flex" : ""}`}>
                {toolBtn("smile", t("message.react"), () => { syncPlacement(); setContextPos(null); setPicker((p) => !p); })}
                {canQuoteWebMessage(m) && toolBtn("reply", t("message.quoteReply"), quoteIt)}
                {!inThread && onReply && toolBtn("thread", t("message.replyInThread"), () => onReply(m))}
                {can.tasks && m.kind === "text" && toolBtn("newtask", t("message.createTask"), createTask, (
                  <span role="tooltip" className="pointer-events-none absolute -top-9 left-1/2 hidden -translate-x-1/2 items-center gap-1.5 rounded-lg bg-text px-2 py-1 text-[12px] font-semibold whitespace-nowrap text-surface group-hover/tb:flex">
                    {t("message.createTask")} <kbd className="rounded border border-surface/40 px-1 font-sans text-[11px]">T</kbd>
                  </span>
                ))}
                {toolBtn("more", t("message.more"), () => {
                  if (!more) syncPlacement();
                  setContextPos(null);
                  setMore((o) => !o);
                })}
                {more && (
                  <div role="menu" className={`absolute ${menuAlignClass} ${moreUp ? "bottom-full mb-1" : "top-full mt-1"} z-30 max-h-[calc(100vh-140px)] overflow-y-auto ${remindView ? "w-[260px]" : "w-[230px]"} rounded-xl border border-border bg-raised p-1 shadow-overlay`} style={menuMax ? { maxHeight: menuMax } : undefined}>
                    {menuContent(true)}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
        {reactions}
        {threadLink}
        {mine && pending && (
          <div className="mt-1 flex items-center justify-end gap-1 text-[12px] text-muted" role="status"><Icon name="clock" size={13} strokeWidth={2} />{t("message.sending")}</div>
        )}
        {mine && !compact && !pending && (
          <div className="mt-1 flex items-center justify-end gap-1.5 text-[12px] text-muted">
            {m.pinned && <span className="inline-flex items-center gap-1 text-warning"><Icon name="pin" size={12} />{t("message.pinned")}</span>}
            <span className="tnum">{timeOf(m.createdAt, clock, tz, locale)}</span>
            {readLabel && (
              <>
                <span aria-hidden>·</span>
                <span className={`inline-flex items-center gap-1 ${readLabel !== t("chat.conv.sent") ? "text-brand-text" : ""}`}>
                  <Icon name={readLabel !== t("chat.conv.sent") ? "checks" : "check"} size={14} strokeWidth={2} />{readLabel}
                </span>
              </>
            )}
          </div>
        )}
        {mine && compact && readLabel && <div className="mt-1 text-[12px] text-muted">{readLabel}</div>}
        {!mine && readLabel && <div className="mt-0.5 text-[11px] text-muted">{readLabel}</div>}
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
        {notice && <p role="status" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-text2"><Icon name="bell" size={12} />{notice}</p>}
        {picker && <EmojiPicker className={`absolute ${pickerUp ? "bottom-full mb-1" : "mt-1"} ${mine ? "right-4" : "left-14"}`} onClose={() => setPicker(false)} onPick={(e) => react(e)} />}
      </div>

      {!m.deletedAt && !pending && !editing && (
        <button
          type="button"
          onClick={() => { syncPlacement(); setContextPos(null); setMore((o) => !o); }}
          aria-label={t("message.actions")}
          className="hidden h-7 w-7 shrink-0 items-center justify-center self-start rounded-lg text-muted hover:bg-hover hover:text-text [@media(hover:none)]:inline-flex"
        >
          <Icon name="more" size={16} />
        </button>
      )}
      {contextPos && !m.deletedAt && !pending && !editing && typeof document !== "undefined" && createPortal(
        <div
          ref={contextRef}
          role="menu"
          style={{ left: contextPos.left, top: contextPos.top, maxHeight: contextPos.maxHeight }}
          className={`fixed z-50 overflow-y-auto ${remindView ? "w-[260px]" : "w-[240px]"} rounded-xl border border-border bg-raised p-1 shadow-overlay`}
        >
          {menuContent(true)}
        </div>,
        document.body,
      )}
      {history && <EditHistory messageId={m.id} onClose={() => setHistory(false)} />}
      {previewAt !== null && <FilePreview files={m.attachments} start={previewAt} onClose={() => setPreviewAt(null)} />}
      {forwarding && <ForwardModal m={m} onClose={() => setForwarding(false)} onDone={(n) => { setForwarding(false); setNotice(n === 1 ? t("message.forwarded") : t("message.forwardedTo", { count: n })); }} />}
      {taskModal && (
        <CreateTaskModal
          onClose={() => setTaskModal(false)}
          from={{ messageId: m.id, text: m.body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${names.get(id) ?? t("message.someoneLower")}`), authorId: m.authorId, authorName: author?.name ?? t("message.someone"), where: t("message.thisConversation") }}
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
