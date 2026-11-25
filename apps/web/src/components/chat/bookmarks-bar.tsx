"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatBookmarksEvent } from "@connect/shared";
import { addBookmarkAction, listBookmarksAction, removeBookmarkAction, renameBookmarkAction } from "@/app/(app)/chat/bookmark-actions";
import { Icon } from "../icons";
import { useRealtime } from "../realtime-provider";
import { confirmDialog, promptDialog } from "../dialog";
import { toast } from "../toast";
import { tNow, useT } from "@/lib/i18n/client";

type Bookmark = { id: string; title: string; url: string; canEdit: boolean };
const CHANGED = "connect:bookmarks"; // this tab added / changed one (works without the realtime server too)

/** "+ Add a bookmark": link, then a name (empty = the page's title or its host name). Used by the bar and the header ⋯ menu. */
export async function addBookmarkFlow(conversationId: string) {
  const t = tNow;
  const url = await promptDialog({ title: t("chat.bookmarks.addTitle"), body: t("chat.bookmarks.addBody"), label: t("chat.bookmarks.link"), placeholder: "https://…", confirmLabel: t("chat.bookmarks.next"), required: true });
  if (!url?.trim()) return;
  const title = await promptDialog({ title: t("chat.bookmarks.nameTitle"), label: t("chat.bookmarks.nameOptional"), placeholder: t("chat.bookmarks.namePlaceholder"), confirmLabel: t("chat.bookmarks.addButton") });
  if (title === null) return;
  const r = await addBookmarkAction({ conversationId, url, title: title.trim() || null });
  if (!r.ok) return toast.error(r.error, t("chat.bookmarks.addFailed"));
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: conversationId }));
  toast(t("chat.bookmarks.added"), { tone: "success" });
}

/** Links pinned under the channel header (Slack bookmarks / Cliq chat tabs). Hidden while there are none. */
export function BookmarksBar({ conversationId, canAdd }: { conversationId: string; canAdd: boolean }) {
  const { socket } = useRealtime();
  const t = useT();
  const [list, setList] = useState<Bookmark[]>([]);
  const [menu, setMenuId] = useState<string | null>(null);
  const [at, setAt] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const setMenu = (id: string | null, el?: HTMLElement) => {
    if (el) {
      const r = el.getBoundingClientRect();
      setAt({ top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 196) });
    }
    setMenuId(id);
  };
  const ref = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    const r = await listBookmarksAction(conversationId);
    if (r.ok) setList(r.data);
  }, [conversationId]);
  useEffect(() => {
    setList([]);
    void load();
    const onLocal = (e: Event) => (e as CustomEvent<string>).detail === conversationId && void load();
    window.addEventListener(CHANGED, onLocal);
    return () => window.removeEventListener(CHANGED, onLocal);
  }, [conversationId, load]);
  useEffect(() => {
    if (!socket) return;
    const on = (p: { conversationId?: string }) => p?.conversationId === conversationId && void load();
    socket.on(ChatBookmarksEvent, on);
    socket.on("connect", load);
    return () => {
      socket.off(ChatBookmarksEvent, on);
      socket.off("connect", load);
    };
  }, [socket, conversationId, load]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(null);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  if (!list.length) return null;

  const changed = () => window.dispatchEvent(new CustomEvent(CHANGED, { detail: conversationId }));
  const rename = async (b: Bookmark) => {
    const nm = await promptDialog({ title: t("chat.bookmarks.renameTitle"), label: t("chat.bookmarks.name"), initial: b.title, confirmLabel: t("common.save"), required: true });
    if (!nm?.trim() || nm.trim() === b.title) return;
    const r = await renameBookmarkAction(b.id, nm);
    if (!r.ok) return toast.error(r.error, t("chat.bookmarks.renameFailed"));
    changed();
  };
  const remove = async (b: Bookmark) => {
    if (!(await confirmDialog({ title: t("chat.bookmarks.removeTitle", { name: b.title }), body: t("chat.bookmarks.removeBody"), confirmLabel: t("chat.bookmarks.remove"), danger: true }))) return;
    const r = await removeBookmarkAction(b.id);
    if (!r.ok) return toast.error(r.error, t("chat.bookmarks.removeFailed"));
    changed();
  };
  const item = (label: string, onClick: () => void, danger = false) => (
    <button type="button" role="menuitem" onClick={() => { setMenu(null); onClick(); }} className={`flex h-8 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold hover:bg-hover ${danger ? "text-danger" : "text-text"}`}>{label}</button>
  );
  return (
    <div ref={ref} aria-label={t("chat.bookmarks.aria")} className="flex items-center gap-1 overflow-x-auto pt-2 pb-0.5 [scrollbar-width:none]">
      {list.map((b) => (
        <span key={b.id} className="group relative inline-flex shrink-0 items-center rounded-lg border border-border bg-surface hover:bg-hover">
          <a href={b.url} target="_blank" rel="noopener noreferrer" title={b.url} className="inline-flex h-7 max-w-[220px] items-center gap-1.5 pr-1 pl-2 text-[12px] font-semibold text-text">
            <Icon name="link" size={13} className="shrink-0 text-muted" />
            <span className="truncate">{b.title}</span>
          </a>
          <button type="button" aria-label={t("chat.bookmarks.optionsFor", { name: b.title })} aria-haspopup="menu" aria-expanded={menu === b.id} onClick={(e) => setMenu(menu === b.id ? null : b.id, e.currentTarget)}
            className="mr-0.5 inline-flex h-6 w-5 items-center justify-center rounded-md text-muted hover:text-text">
            <Icon name="down" size={12} strokeWidth={2} />
          </button>
          {menu === b.id && (
            <div role="menu" style={{ top: at.top, left: at.left }} className="fixed z-40 w-[180px] rounded-xl border border-border bg-raised p-1 shadow-overlay">
              {item(t("chat.bookmarks.open"), () => void window.open(b.url, "_blank", "noopener,noreferrer"))}
              {item(t("chat.options.copyLink"), () => void navigator.clipboard.writeText(b.url).then(() => toast(t("chat.linkCopied"), { tone: "success" }), () => toast(t("chat.copyLinkFailed"), { tone: "error" })))}
              {b.canEdit && item(t("chat.bookmarks.rename"), () => void rename(b))}
              {b.canEdit && item(t("chat.bookmarks.remove"), () => void remove(b), true)}
            </div>
          )}
        </span>
      ))}
      {canAdd && list.length < 20 && (
        <button type="button" onClick={() => void addBookmarkFlow(conversationId)} aria-label={t("chat.bookmarks.addTitle")} title={t("chat.bookmarks.addTitle")} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-text2 hover:bg-hover hover:text-text">
          <Icon name="plus" size={13} strokeWidth={2} />{t("chat.bookmarks.add")}
        </button>
      )}
    </div>
  );
}
