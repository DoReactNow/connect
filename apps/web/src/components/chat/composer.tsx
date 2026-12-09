"use client";

import { useEffect, useRef, useState } from "react";
import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { scheduleMessageAction, sendMessageAction } from "@/app/(app)/chat/actions";
import { quickAddAction } from "@/app/(app)/tasks/actions";
import { useRealtime } from "../realtime-provider";
import { Icon, type IconName } from "../icons";
import { Avatar, useChat } from "./chat-shell";
import { toComposer, toStorage } from "./message-text";
import { EmojiPicker } from "./emoji-picker";
import { plainLine, QUOTE_EVENT, type QuoteDetail } from "./message-item";
import { shrinkImage } from "@/lib/shrink-image";
import { promptDialog } from "../dialog";
import { toast } from "../toast";
import { useT } from "@/lib/i18n/client";
import { reloadScheduled, useChatExtras } from "./extras";
import { ScheduleMenu, ScheduledBar } from "./schedule";
import { PollModal } from "./poll";
import { GifPicker } from "./gif-picker";
import { MicIcon, VoiceRecorder, voiceSupported } from "./voice";

const MAX_BYTES = 2 * 1024 * 1024;
export const EMOJI = ["👍", "🙏", "😊", "😂", "🎉", "❤️", "✅", "👀", "🔥", "💯", "🤝", "👏", "😅", "🤔", "😮", "😢", "🚀", "⭐", "📞", "📦", "🚚", "💰", "📝", "⏰", "☕", "🙌", "👌", "❗", "❓", "➕"];

type Upload = { tempId: string; name: string; size: number; state: "uploading" | "done" | "error"; id?: string; error?: string };

export function Composer({
  conversationId,
  threadRootId = null,
  placeholder,
  memberIds,
  onOptimistic,
  onSent,
  autoFocus,
  variant = "full",
  alsoSendLabel,
}: {
  conversationId: string;
  threadRootId?: string | null;
  placeholder: string;
  memberIds: string[];
  onOptimistic: (m: ChatMessagePayload) => void;
  onSent: (m: ChatMessagePayload | null, clientId: string, error?: string) => void;
  autoFocus?: boolean;
  /** "compact" = the thread reply box (design p2.py → thread_panel): no formatting bar, icon send button. */
  variant?: "full" | "compact";
  /** Thread replies: show "Also send to #channel" under the box. */
  alsoSendLabel?: string;
}) {
  const { me, people, names, teams, drafts, saveDraft, can } = useChat();
  const t = useT();
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [alsoSend, setAlsoSend] = useState(false);
  const compact = variant === "compact";
  const { socket } = useRealtime();
  const draftKey = `connect.draft.${conversationId}.${threadRootId ?? "main"}`;
  // Draft: this browser's copy first (it's the newest here), else the one saved to the account from another device
  const target = threadRootId ? `${conversationId}:${threadRootId}` : conversationId;
  const [initial] = useState(() => {
    let local = "";
    try {
      local = localStorage.getItem(draftKey) ?? "";
    } catch {}
    if (local) return { text: local, picked: [] as { id: string; name: string }[] };
    const server = drafts.get(target);
    return server ? toComposer(server, names) : { text: "", picked: [] as { id: string; name: string }[] };
  });
  const [text, setText] = useState(initial.text);
  const [picked, setPicked] = useState<{ id: string; name: string }[]>(initial.picked);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [mention, setMention] = useState<{ q: string; start: number } | null>(null);
  const [sel, setSel] = useState(0);
  const [showEmoji, setShowEmoji] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Round 2: Schedule menu next to Send, "+" menu (file / poll), GIFs, voice messages
  const { features } = useChatExtras();
  const [showSchedule, setShowSchedule] = useState(false);
  const [showPlus, setShowPlus] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [recording, setRecording] = useState(false);
  const [canRecord, setCanRecord] = useState(false);
  useEffect(() => setCanRecord(voiceSupported()), []);
  const plusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showPlus) return;
    const close = (e: MouseEvent) => !plusRef.current?.contains(e.target as Node) && setShowPlus(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [showPlus]);
  const ta = useRef<HTMLTextAreaElement>(null);
  // Touch screens (pointer: coarse) have no Shift+Enter, so Enter adds a line there and the Send button sends
  const touch = useRef(false);
  useEffect(() => {
    touch.current = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);

  // Save the draft here at once, and to the account after a short pause (so it follows me to the phone / desktop)
  const lastSaved = useRef<string>(drafts.get(target) ?? "");
  useEffect(() => {
    try {
      if (text) localStorage.setItem(draftKey, text);
      else localStorage.removeItem(draftKey);
    } catch {}
    const body = text.trim() ? toStorage(text, picked) : "";
    if (body === lastSaved.current) return;
    const t = setTimeout(() => {
      lastSaved.current = body;
      saveDraft(conversationId, threadRootId ?? null, body);
    }, 1500);
    return () => clearTimeout(t);
  }, [text, draftKey, picked, conversationId, threadRootId, saveDraft]);
  // A draft written on another device shows up here if this box is still empty
  const remote = drafts.get(target);
  useEffect(() => {
    if (!remote || text || document.activeElement === ta.current) return;
    const c = toComposer(remote, names);
    lastSaved.current = remote;
    setText(c.text);
    setPicked(c.picked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote]);

  // Grow with the text (up to 200px). Re-measure when the box's width changes too: measured while the page was still
  // laying out (narrow), an empty box came out 200px tall.
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    const fit = () => {
      if (!el.value) {
        el.style.height = "";
        return;
      }
      el.style.height = "0px";
      el.style.height = `${Math.min(200, el.scrollHeight)}px`;
    };
    fit();
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== w) {
        w = el.clientWidth;
        fit();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);

  useEffect(() => {
    if (autoFocus) ta.current?.focus();
  }, [autoFocus, conversationId]);

  // "Quote reply" from a message's More menu
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<QuoteDetail>).detail;
      if (d.conversationId !== conversationId || (d.threadRootId ?? null) !== (threadRootId ?? null)) return;
      setQuote(d);
      requestAnimationFrame(() => ta.current?.focus());
    };
    window.addEventListener(QUOTE_EVENT, on);
    return () => window.removeEventListener(QUOTE_EVENT, on);
  }, [conversationId, threadRootId]);

  const candidates = mention
    ? [
        ...[...people.values()]
          .filter((p) => p.id !== me.id && !p.deactivated && p.name.toLowerCase().includes(mention.q.toLowerCase()))
          .sort((a, b) => Number(memberIds.includes(b.id)) - Number(memberIds.includes(a.id)))
          .slice(0, 6)
          .map((p) => ({ id: p.id, label: p.name, person: p })),
        // @groups: Teams (Settings → Teams); notifies the team's members who are in this conversation
        ...(teams.filter((t) => t.name.toLowerCase().includes(mention.q.toLowerCase())).slice(0, 4).map((t) => ({ id: `team:${t.id}`, label: t.name, person: null, team: t.members })) as { id: string; label: string; person: null; team?: number }[]),
        ...(["channel", "here"].filter((k) => k.startsWith(mention.q.toLowerCase())).map((k) => ({ id: `@${k}`, label: k, person: null })) as { id: string; label: string; person: null }[]),
      ]
    : [];

  function onChange(v: string) {
    setText(v);
    setError(null);
    const caret = ta.current?.selectionStart ?? v.length;
    const before = v.slice(0, caret);
    const m = before.match(/(^|\s)@([\p{L}\p{N}._-]{0,30})$/u);
    setMention(m ? { q: m[2]!, start: caret - m[2]!.length - 1 } : null);
    setSel(0);
    const now = Date.now();
    if (v && now - lastTyping.current > 3000) {
      lastTyping.current = now;
      socket?.emit(RealtimeEvent.ChatTyping, { conversationId, threadRootId });
    }
  }

  function choose(c: (typeof candidates)[number]) {
    if (!mention) return;
    const caret = ta.current?.selectionStart ?? text.length;
    const insert = c.person ? `@${c.label} ` : `@${c.label} `;
    const next = text.slice(0, mention.start) + insert + text.slice(caret);
    setText(next);
    if ((c.person || c.id.startsWith("team:")) && !picked.some((p) => p.id === c.id)) setPicked([...picked, { id: c.id, name: c.label }]);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + insert.length;
      ta.current?.setSelectionRange(pos, pos);
      ta.current?.focus();
    });
  }

  async function upload(files: FileList | File[]) {
    for (const original of Array.from(files)) {
      const tempId = crypto.randomUUID();
      const f = await shrinkImage(original, MAX_BYTES); // big photos are made smaller first (like the phone app)
      if (f.size > MAX_BYTES) {
        setUploads((u) => [...u, { tempId, name: f.name, size: f.size, state: "error", error: t("message.composer.tooBig", { size: (f.size / 1048576).toFixed(1) }) }]);
        continue;
      }
      setUploads((u) => [...u, { tempId, name: f.name, size: f.size, state: "uploading" }]);
      const fd = new FormData();
      fd.set("file", f);
      fd.set("conversationId", conversationId);
      if (f.type.startsWith("image/")) {
        try {
          const bmp = await createImageBitmap(f);
          fd.set("width", String(bmp.width));
          fd.set("height", String(bmp.height));
        } catch {}
      }
      const r = await fetch("/api/chat/files", { method: "POST", body: fd }).catch(() => null);
      const j = r ? ((await r.json().catch(() => ({}))) as { id?: string; error?: string }) : { error: t("message.composer.networkError") };
      setUploads((u) => u.map((x) => (x.tempId === tempId ? (r?.ok && j.id ? { ...x, state: "done", id: j.id } : { ...x, state: "error", error: j.error ?? t("message.composer.uploadFailed") }) : x)));
    }
  }

  async function send() {
    // "/task Call Sarah @Ravi tomorrow 10am" → creates a task and posts its card here (from a thread: in the main chat)
    if (/^\/task\s+\S/i.test(text)) {
      const line = text.replace(/^\/task\s+/i, "");
      setText("");
      const r = await quickAddAction(line, { conversationId });
      if (!r.ok) {
        setText(text);
        setError(r.error);
      } else if (threadRootId) toast(t("message.composer.taskInMainChat", { key: r.data.key }), { tone: "success" });
      return;
    }
    const ready = uploads.filter((u) => u.state === "done").map((u) => u.id!);
    if (uploads.some((u) => u.state === "uploading")) return setError(t("message.composer.waitUpload"));
    const body = toStorage(text, picked).trim();
    if (!body && !ready.length) return;
    const clientId = crypto.randomUUID();
    const q = quote;
    const also = Boolean(threadRootId && alsoSend && alsoSendLabel);
    onOptimistic({
      id: `pending-${clientId}`,
      conversationId,
      seq: Number.MAX_SAFE_INTEGER,
      authorId: me.id,
      kind: "text",
      body,
      threadRootId,
      replyCount: 0,
      lastReplyAt: null,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      clientId,
      data: q ? { quote: { id: q.id, authorId: q.authorId, text: q.text } } : null,
      reactions: [],
      attachments: uploads.filter((u) => u.state === "done").map((u) => ({ id: u.id!, name: u.name, mime: "", size: u.size, width: null, height: null })),
      pinned: false,
    });
    const keep = { text, picked, uploads };
    setText("");
    setPicked([]);
    setUploads([]);
    setQuote(null);
    setAlsoSend(false);
    const r = await sendMessageAction({ conversationId, body, threadRootId, attachmentIds: ready, clientId, quoteId: q?.id ?? null, alsoToChannel: also });
    if (r.ok) onSent(r.data, clientId);
    else {
      onSent(null, clientId, r.error);
      setText(keep.text);
      setPicked(keep.picked);
      setUploads(keep.uploads);
      setQuote(q);
      setError(r.error);
    }
  }

  /** A GIF (its address is the message) or a voice message (attachment only): sent straight away. */
  async function sendDirect(body: string, files: { id: string; name: string; mime: string; size: number; width: number | null; height: number | null }[]) {
    const clientId = crypto.randomUUID();
    onOptimistic({
      id: `pending-${clientId}`, conversationId, seq: Number.MAX_SAFE_INTEGER, authorId: me.id, kind: "text", body, threadRootId, replyCount: 0, lastReplyAt: null,
      editedAt: null, deletedAt: null, createdAt: new Date().toISOString(), clientId, data: null, reactions: [], attachments: files, pinned: false,
    });
    const r = await sendMessageAction({ conversationId, body, threadRootId, attachmentIds: files.map((f) => f.id), clientId });
    if (r.ok) onSent(r.data, clientId);
    else {
      onSent(null, clientId, r.error);
      throw new Error(r.error);
    }
  }

  /** Schedule send (R2-1): text only; the server works out the time in my own time zone. */
  const scheduleBlocked = uploads.length ? t("message.composer.schedTextOnly") : /^\/task\s/i.test(text) ? t("message.composer.schedNoCommands") : !text.trim() ? t("message.composer.schedWriteFirst") : null;
  async function schedule(when: string) {
    setShowSchedule(false);
    const body = toStorage(text, picked).trim();
    if (!body) return;
    const keep = { text, picked };
    setText("");
    setPicked([]);
    setQuote(null);
    const r = await scheduleMessageAction({ conversationId, body, when, threadRootId });
    if (!r.ok) {
      setText(keep.text);
      setPicked(keep.picked);
      setError(r.error);
      return;
    }
    lastSaved.current = "";
    toast(t("message.composer.scheduledFor", { label: r.data.label }), { tone: "success" });
    void reloadScheduled();
  }

  /** Puts text where the cursor is (or over the selection), e.g. an emoji from the picker. */
  function insertAtCursor(insert: string) {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    onChange(text.slice(0, a) + insert + text.slice(b));
    requestAnimationFrame(() => { el?.focus(); const pos = a + insert.length; el?.setSelectionRange(pos, pos); });
  }
  /** Wraps the selection in a markdown marker (or inserts text at the cursor) — the formatting the renderer supports. */
  function wrap(before: string, after = before) {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    const next = text.slice(0, a) + before + text.slice(a, b) + after + text.slice(b);
    onChange(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + before.length, b + before.length); });
  }
  /** Link: asks for the address and puts it after the selected words (links show as links when sent). */
  async function addLink() {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    const raw = (await promptDialog({ title: t("message.composer.addLinkTitle"), label: t("message.composer.linkAddress"), placeholder: "https://…", confirmLabel: t("message.composer.addLink") }))?.trim();
    if (!raw) return;
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const sel = text.slice(a, b);
    const insert = sel ? `${sel} (${url})` : `${a && !/\s$/.test(text.slice(0, a)) ? " " : ""}${url} `;
    onChange(text.slice(0, a) + insert + text.slice(b));
    requestAnimationFrame(() => { el?.focus(); const pos = a + insert.length; el?.setSelectionRange(pos, pos); });
  }
  /** Bulleted list: "• " in front of each selected line (or the current line). Shift+Enter continues the list. */
  function bullets() {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    const start = text.lastIndexOf("\n", a - 1) + 1;
    const block = text.slice(start, b);
    const lines = block.split("\n");
    const allOn = lines.every((l) => l.startsWith("• "));
    const next = lines.map((l) => (allOn ? l.slice(2) : l.startsWith("• ") ? l : `• ${l}`)).join("\n");
    onChange(text.slice(0, start) + next + text.slice(b));
    requestAnimationFrame(() => { el?.focus(); const pos = start + next.length; el?.setSelectionRange(pos, pos); });
  }
  /** Code: inline `code` for one line, a ``` block when the selection has several lines. */
  function code() {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    if (text.slice(a, b).includes("\n")) wrap("```\n", "\n```");
    else wrap("`");
  }
  const tool = (icon: IconName, label: string, onClick: () => void) => (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} aria-label={label} title={label}
      className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg text-text2 hover:bg-hover hover:text-text">
      <Icon name={icon} size={16} />
    </button>
  );
  const sep = <span aria-hidden className="mx-1 h-[18px] w-px bg-border" />;

  const box = (
    <div
      data-composer
      className="relative rounded-[14px] border border-border2 bg-surface transition-shadow focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint dark:bg-raised"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
      }}
    >
      {mention && candidates.length > 0 && (
        <ul role="listbox" className="absolute bottom-full left-2 z-20 mb-1 w-[280px] overflow-hidden rounded-lg border border-border bg-raised shadow-overlay">
          {candidates.map((c, i) => (
            <li key={c.id}>
              <button type="button" role="option" aria-selected={i === sel} onMouseDown={(e) => { e.preventDefault(); choose(c); }} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] ${i === sel ? "bg-tint" : "hover:bg-hover"}`}>
                {c.person ? <Avatar person={c.person} size={22} /> : <span className="w-[22px] text-center">{c.id.startsWith("team:") ? "👥" : "📣"}</span>}
                <span className="truncate">{c.person ? c.label : `@${c.label}`}</span>
                {!c.person && <span className="ml-auto shrink-0 text-[12px] text-muted">{c.id.startsWith("team:") ? t("message.composer.team") : t("message.composer.notifyEveryone")}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {uploads.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-border p-2">
          {uploads.map((u) => (
            <span key={u.tempId} className={`inline-flex max-w-[260px] items-center gap-2 rounded-md px-2 py-1 text-[12px] ${u.state === "error" ? "bg-danger-tint text-danger" : "bg-well"}`}>
              <span className="truncate">{u.name}</span>
              <span className="shrink-0">{u.state === "uploading" ? t("message.composer.uploading") : u.state === "error" ? u.error : `${Math.ceil(u.size / 1024)} KB`}</span>
              <button type="button" aria-label={t("message.composer.removeFile", { name: u.name })} onClick={() => setUploads((x) => x.filter((y) => y.tempId !== u.tempId))} className="shrink-0">✕</button>
            </span>
          ))}
        </div>
      )}
      {quote && (
        <div className="flex items-start gap-2 border-b border-border px-3 py-2">
          <span aria-hidden className="w-[3px] self-stretch rounded-[3px] bg-brand" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[12px] font-bold text-text">{t("message.composer.replyingTo", { name: names.get(quote.authorId ?? "") ?? t("message.someone") })}</span>
            <span className="truncate text-[12px] text-text2">{plainLine(quote.text, names)}</span>
          </span>
          <button type="button" aria-label={t("message.composer.removeQuote")} onClick={() => setQuote(null)} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-text2 hover:bg-hover hover:text-text"><Icon name="x" size={14} /></button>
        </div>
      )}
      {!compact && (
        <div role="toolbar" aria-label={t("message.composer.formatting")} className="flex items-center gap-0.5 px-2 pt-1.5">
          {tool("bold", t("message.composer.bold"), () => wrap("**"))}
          {tool("italic", t("message.composer.italic"), () => wrap("_"))}
          {tool("strike", t("message.composer.strike"), () => wrap("~"))}
          {sep}
          {tool("link", t("message.composer.link"), addLink)}
          {tool("list", t("message.composer.bullets"), bullets)}
          {tool("code", t("message.composer.code"), code)}
        </div>
      )}
      {recording ? (
        <VoiceRecorder
          conversationId={conversationId}
          onCancel={() => setRecording(false)}
          onSend={async (f) => {
            await sendDirect("", [f]);
            setRecording(false);
          }}
        />
      ) : (
      <>
      <textarea
        ref={ta}
        rows={1}
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            void upload(e.clipboardData.files);
          }
        }}
        onKeyDown={(e) => {
          if (mention && candidates.length) {
            if (e.key === "ArrowDown") return e.preventDefault(), setSel((s) => (s + 1) % candidates.length);
            if (e.key === "ArrowUp") return e.preventDefault(), setSel((s) => (s - 1 + candidates.length) % candidates.length);
            if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), choose(candidates[sel]!);
            if (e.key === "Escape") return e.preventDefault(), setMention(null);
          }
          if (e.key === "Escape" && quote) return e.preventDefault(), setQuote(null);
          // ⌘B / ⌘I (Ctrl on Windows): bold / italic, like the formatting bar
          if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === "b" || e.key.toLowerCase() === "i")) {
            e.preventDefault();
            return wrap(e.key.toLowerCase() === "b" ? "**" : "_");
          }
          // ↑ in an empty box: edit my last message here (like Slack)
          if (e.key === "ArrowUp" && !text && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
            const own = document.querySelectorAll<HTMLElement>(`[data-own-msg="${conversationId}:${threadRootId ?? "main"}"]`);
            const last = own[own.length - 1];
            if (last) {
              e.preventDefault();
              window.dispatchEvent(new CustomEvent("connect:edit-message", { detail: last.id.replace(/^m-/, "") }));
              return;
            }
          }
          if (e.key === "Enter" && e.shiftKey && !e.nativeEvent.isComposing) {
            // Shift+Enter on a bullet line starts the next bullet
            const el = e.currentTarget;
            const a = el.selectionStart;
            const line = text.slice(text.lastIndexOf("\n", a - 1) + 1, a);
            if (line.startsWith("• ") && a === el.selectionEnd) {
              e.preventDefault();
              if (line === "• ") return onChange(text.slice(0, a - 2) + text.slice(a)); // empty bullet ends the list
              const next = `${text.slice(0, a)}\n• ${text.slice(a)}`;
              onChange(next);
              requestAnimationFrame(() => el.setSelectionRange(a + 3, a + 3));
            }
            return;
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            // Phones and tablets (touch screen): Enter is a new line, the Send button sends
            if (touch.current) return;
            e.preventDefault();
            void send();
          }
        }}
        className={`block max-h-[200px] w-full resize-none bg-transparent px-3.5 text-[14px] leading-5 outline-none placeholder:text-muted focus:outline-none focus-visible:outline-none ${compact ? "min-h-[52px] pt-2.5 pb-1" : "pt-2 pb-1.5"}`}
      />
      <div className="flex items-center gap-0.5 px-2 pb-2">
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
        {threadRootId ? (
          tool("plus", t("message.composer.attachFile"), () => fileInput.current?.click())
        ) : (
          <div ref={plusRef} className="relative">
            {tool("plus", t("message.composer.addMenu"), () => setShowPlus((v) => !v))}
            {showPlus && (
              <div role="menu" className="absolute bottom-full left-0 z-30 mb-1 w-[230px] rounded-xl border border-border bg-raised p-1 shadow-overlay">
                <button type="button" role="menuitem" onClick={() => { setShowPlus(false); fileInput.current?.click(); }} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
                  <Icon name="file" size={15} className="text-text2" /><span className="truncate whitespace-nowrap">{t("message.composer.uploadFile")}</span> <span className="ml-auto text-[11px] font-medium text-muted">2 MB</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setShowPlus(false); setPollOpen(true); }} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
                  <Icon name="list" size={15} className="text-text2" /><span className="truncate whitespace-nowrap">{t("message.composer.createPoll")}</span>
                </button>
              </div>
            )}
          </div>
        )}
        <div className="relative">
          {tool("smile", t("message.composer.emoji"), () => setShowEmoji((s) => !s))}
          {showEmoji && <EmojiPicker className="absolute bottom-full left-0 mb-1" onClose={() => setShowEmoji(false)} onPick={(em) => { insertAtCursor(em); setShowEmoji(false); }} />}
        </div>
        {features.gifs && (
          <div className="relative">
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShowGif((v) => !v)} aria-label={t("message.composer.gif")} title={t("message.composer.gif")}
              className="inline-flex h-[30px] items-center justify-center rounded-lg px-1.5 text-[11px] font-extrabold tracking-wide text-text2 hover:bg-hover hover:text-text">GIF</button>
            {showGif && (
              <GifPicker
                onClose={() => setShowGif(false)}
                onPick={(url) => {
                  setShowGif(false);
                  void sendDirect(url, []).catch((e: unknown) => setError(e instanceof Error ? e.message : t("message.composer.gifFailed")));
                }}
              />
            )}
          </div>
        )}
        {tool("at", t("message.composer.mention"), () => wrap(text && !/\s$/.test(text) ? " @" : "@", ""))}
        {canRecord && (
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setError(null); setRecording(true); }} aria-label={t("message.composer.recordVoice")} title={t("message.composer.voiceTitle")}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg text-text2 hover:bg-hover hover:text-text">
            <MicIcon size={16} />
          </button>
        )}
        {!compact && tool("slash", t("message.composer.commands"), () => wrap(text ? "" : "/", ""))}
        <span className="flex-1" />
        {!compact && can.tasks && tool("newtask", t("message.composer.taskFromMessage"), () => onChange(text.startsWith("/task ") ? text : `/task ${text}`))}
        {!compact && sep}
        <div className="relative">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShowSchedule((v) => !v)} aria-label={t("message.composer.schedule")} title={t("message.composer.scheduleLater")} aria-expanded={showSchedule}
            className="mr-1 inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text">
            <Icon name="clock" size={16} />
          </button>
          {showSchedule && <ScheduleMenu onClose={() => setShowSchedule(false)} onPick={(w) => void schedule(w)} disabledReason={scheduleBlocked} />}
        </div>
        {compact ? (
          <button type="button" onClick={() => void send()} aria-label={t("message.composer.sendReply")} title={t("message.composer.sendReply")} className="inline-flex h-8 w-9 items-center justify-center rounded-[10px] bg-brand text-on-brand hover:bg-brand-hover disabled:opacity-50" disabled={!text.trim() && !uploads.some((u) => u.state === "done")}>
            <Icon name="send" size={15} strokeWidth={2} />
          </button>
        ) : (
          <button type="button" onClick={() => void send()} className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-[10px] bg-brand pr-3 pl-2.5 text-[13px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50" disabled={!text.trim() && !uploads.some((u) => u.state === "done")}>
            <Icon name="send" size={15} strokeWidth={2} /> {t("message.composer.send")}
          </button>
        )}
      </div>
      </>
      )}
      {error && <p role="alert" className="px-3 pb-2 text-[13px] text-danger">{error}</p>}
      {pollOpen && <PollModal conversationId={conversationId} onClose={() => setPollOpen(false)} />}
    </div>
  );
  const bar = <ScheduledBar conversationId={conversationId} threadRootId={threadRootId} />;
  if (!alsoSendLabel) return <div>{bar}{box}</div>;
  return (
    <div>
      {bar}
      {box}
      <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[13px] text-text2">
        <input type="checkbox" checked={alsoSend} onChange={(e) => setAlsoSend(e.target.checked)} className="h-4 w-4 rounded accent-[var(--c-brand)]" />
        {t("message.composer.alsoSendTo")} <strong className="font-semibold text-text">{alsoSendLabel}</strong>
      </label>
    </div>
  );
}
