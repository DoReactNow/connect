"use client";

import { useEffect, useRef, useState } from "react";
import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { sendMessageAction } from "@/app/(app)/chat/actions";
import { quickAddAction } from "@/app/(app)/tasks/actions";
import { useRealtime } from "../realtime-provider";
import { Avatar, useChat } from "./chat-shell";
import { toStorage } from "./message-text";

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
}: {
  conversationId: string;
  threadRootId?: string | null;
  placeholder: string;
  memberIds: string[];
  onOptimistic: (m: ChatMessagePayload) => void;
  onSent: (m: ChatMessagePayload | null, clientId: string, error?: string) => void;
  autoFocus?: boolean;
}) {
  const { me, people } = useChat();
  const { socket } = useRealtime();
  const draftKey = `connect.draft.${conversationId}.${threadRootId ?? "main"}`;
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(draftKey) ?? "";
    } catch {
      return "";
    }
  });
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [mention, setMention] = useState<{ q: string; start: number } | null>(null);
  const [sel, setSel] = useState(0);
  const [showEmoji, setShowEmoji] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);

  useEffect(() => {
    try {
      if (text) localStorage.setItem(draftKey, text);
      else localStorage.removeItem(draftKey);
    } catch {}
  }, [text, draftKey]);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(200, el.scrollHeight)}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus) ta.current?.focus();
  }, [autoFocus, conversationId]);

  const candidates = mention
    ? [
        ...[...people.values()]
          .filter((p) => p.id !== me.id && p.name.toLowerCase().includes(mention.q.toLowerCase()))
          .sort((a, b) => Number(memberIds.includes(b.id)) - Number(memberIds.includes(a.id)))
          .slice(0, 6)
          .map((p) => ({ id: p.id, label: p.name, person: p })),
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
    if (c.person && !picked.some((p) => p.id === c.id)) setPicked([...picked, { id: c.id, name: c.label }]);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + insert.length;
      ta.current?.setSelectionRange(pos, pos);
      ta.current?.focus();
    });
  }

  async function upload(files: FileList | File[]) {
    for (const f of Array.from(files)) {
      const tempId = crypto.randomUUID();
      if (f.size > MAX_BYTES) {
        setUploads((u) => [...u, { tempId, name: f.name, size: f.size, state: "error", error: `${(f.size / 1048576).toFixed(1)} MB — the limit is 2 MB` }]);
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
      const j = r ? ((await r.json().catch(() => ({}))) as { id?: string; error?: string }) : { error: "Network error" };
      setUploads((u) => u.map((x) => (x.tempId === tempId ? (r?.ok && j.id ? { ...x, state: "done", id: j.id } : { ...x, state: "error", error: j.error ?? "Upload failed" }) : x)));
    }
  }

  async function send() {
    // "/task Call Sarah @Ravi tomorrow 10am" → creates a task and posts its card here
    if (/^\/task\s+\S/i.test(text) && !threadRootId) {
      const line = text.replace(/^\/task\s+/i, "");
      setText("");
      const r = await quickAddAction(line, { conversationId });
      if (!r.ok) {
        setText(text);
        setError(r.error);
      }
      return;
    }
    const ready = uploads.filter((u) => u.state === "done").map((u) => u.id!);
    if (uploads.some((u) => u.state === "uploading")) return setError("Wait for the upload to finish");
    const body = toStorage(text, picked).trim();
    if (!body && !ready.length) return;
    const clientId = crypto.randomUUID();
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
      data: null,
      reactions: [],
      attachments: uploads.filter((u) => u.state === "done").map((u) => ({ id: u.id!, name: u.name, mime: "", size: u.size, width: null, height: null })),
      pinned: false,
    });
    const keep = { text, picked, uploads };
    setText("");
    setPicked([]);
    setUploads([]);
    const r = await sendMessageAction({ conversationId, body, threadRootId, attachmentIds: ready, clientId });
    if (r.ok) onSent(r.data, clientId);
    else {
      onSent(null, clientId, r.error);
      setText(keep.text);
      setPicked(keep.picked);
      setUploads(keep.uploads);
      setError(r.error);
    }
  }

  return (
    <div
      className="relative rounded-lg border border-border2 bg-surface focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint"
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
                {c.person ? <Avatar person={c.person} size={22} /> : <span className="w-[22px] text-center">📣</span>}
                <span className="truncate">{c.person ? c.label : `@${c.label}`}</span>
                {!c.person && <span className="ml-auto text-[12px] text-muted">notify everyone</span>}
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
              <span className="shrink-0">{u.state === "uploading" ? "uploading…" : u.state === "error" ? u.error : `${Math.ceil(u.size / 1024)} KB`}</span>
              <button type="button" aria-label={`Remove ${u.name}`} onClick={() => setUploads((x) => x.filter((y) => y.tempId !== u.tempId))} className="shrink-0">✕</button>
            </span>
          ))}
        </div>
      )}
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
            if (e.key === "Escape") return setMention(null);
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
        className="block max-h-[200px] w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-[14px] leading-5 outline-none placeholder:text-muted focus:outline-none focus-visible:outline-none"
      />
      <div className="flex items-center gap-1 px-2 pb-2">
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
        <button type="button" onClick={() => fileInput.current?.click()} className="rounded-md px-2 py-1 text-[16px] text-text2 hover:bg-hover" aria-label="Attach a file (up to 2 MB)" title="Attach a file (up to 2 MB)">📎</button>
        <div className="relative">
          <button type="button" onClick={() => setShowEmoji((s) => !s)} className="rounded-md px-2 py-1 text-[16px] text-text2 hover:bg-hover" aria-label="Emoji">🙂</button>
          {showEmoji && (
            <div className="absolute bottom-full left-0 z-20 mb-1 grid w-[248px] grid-cols-8 gap-0.5 rounded-lg border border-border bg-raised p-2 shadow-overlay">
              {EMOJI.map((em) => (
                <button key={em} type="button" className="rounded p-1 text-[18px] hover:bg-hover" onClick={() => { setText((t) => t + em); setShowEmoji(false); ta.current?.focus(); }}>{em}</button>
              ))}
            </div>
          )}
        </div>
        <span className="ml-1 hidden text-[11px] text-muted sm:inline">**bold** _italic_ `code` · Shift+Enter new line · /task to create a task</span>
        <button type="button" onClick={() => void send()} className="ml-auto rounded-md bg-brand px-3 py-1 text-[13px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50" disabled={!text.trim() && !uploads.some((u) => u.state === "done")}>
          Send
        </button>
      </div>
      {error && <p role="alert" className="px-3 pb-2 text-[13px] text-danger">{error}</p>}
    </div>
  );
}
