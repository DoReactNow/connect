"use client";

import { useState, useTransition } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { forwardMessageAction } from "@/app/(app)/chat/actions";
import { Icon } from "../icons";
import { Modal } from "../modal";
import { convTitle, useChat } from "./chat-shell";
import { useT } from "@/lib/i18n/client";

/** Forward a message: pick up to 10 of my conversations, add a note if you like. The copy shows the original. */
export function ForwardModal({ m, onClose, onDone }: { m: ChatMessagePayload; onClose: () => void; onDone: (n: number) => void }) {
  const { conversations, me, names } = useChat();
  const t = useT();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = conversations
    .map((c) => ({ c, title: convTitle(c, me.id, names) }))
    .filter(({ title }) => !q.trim() || title.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 50);
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= 10 ? x : [...x, id]));
  const send = () =>
    start(async () => {
      const r = await forwardMessageAction({ messageId: m.id, conversationIds: picked, note: note.trim() || undefined });
      if (r.ok) onDone(r.data.count);
      else setError(r.error);
    });
  return (
    <Modal title={t("message.forwardModal.title")} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("message.forwardModal.search")} aria-label={t("message.forwardModal.searchLabel")} autoFocus
          className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-[14px] text-text outline-none focus:border-brand" />
        <ul className="max-h-[260px] overflow-y-auto rounded-lg border border-border">
          {list.map(({ c, title }) => {
            const on = picked.includes(c.id);
            return (
              <li key={c.id}>
                <button type="button" onClick={() => toggle(c.id)} aria-pressed={on} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-hover ${on ? "bg-tint" : ""}`}>
                  <span className="flex w-4 justify-center text-muted">{c.kind === "private" ? <Icon name="lock" size={13} strokeWidth={2} /> : c.kind === "channel" ? "#" : "@"}</span>
                  <span className="flex-1 truncate">{title}</span>
                  {on && <span className="text-brand-text">✓</span>}
                </button>
              </li>
            );
          })}
          {!list.length && <li className="px-3 py-4 text-center text-[13px] text-muted">{t("message.forwardModal.noMatch")}</li>}
        </ul>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={t("message.forwardModal.note")} aria-label={t("message.forwardModal.noteLabel")}
          className="w-full resize-none rounded-lg border border-border bg-surface p-2.5 text-[14px] text-text outline-none focus:border-brand" />
        {error && <p className="text-[13px] text-danger">{error}</p>}
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-[12px] text-muted">{picked.length ? `${t("message.forwardModal.selected", { count: picked.length })}${picked.length >= 10 ? t("message.forwardModal.most") : ""}` : t("message.forwardModal.pickUpTo")}</span>
          <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-[14px] font-semibold text-text2 hover:bg-hover">{t("common.cancel")}</button>
          <button type="button" disabled={!picked.length || pending} onClick={send} className="h-9 rounded-lg bg-brand px-4 text-[14px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50">
            {pending ? t("message.forwardModal.forwarding") : t("message.forwardModal.forward")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
