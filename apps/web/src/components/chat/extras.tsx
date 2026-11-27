"use client";

/**
 * Small shared stores for the round-2 message features (website):
 *  - the team's custom emoji + which optional features this server has (GIFs, Translate) — GET /api/chat/emoji
 *  - my scheduled messages — GET /api/chat/scheduled, refreshed live when they change
 * Each is loaded once per page and shared by every message box, message and the chat list.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "../realtime-provider";

export type CustomEmoji = { name: string; url: string };
export type ChatExtras = { emoji: CustomEmoji[]; canManage: boolean; features: { gifs: boolean; translate: boolean } };
const EMPTY: ChatExtras = { emoji: [], canManage: false, features: { gifs: false, translate: false } };

function store<T>(initial: T, load: () => Promise<T | null>) {
  let value = initial;
  let loaded = false;
  let busy: Promise<void> | null = null;
  const subs = new Set<() => void>();
  const reload = () => {
    busy ??= load()
      .then((v) => {
        if (v !== null) {
          value = v;
          loaded = true;
          subs.forEach((f) => f());
        }
      })
      .catch(() => {})
      .finally(() => (busy = null));
    return busy;
  };
  return {
    get: () => value,
    loaded: () => loaded,
    reload,
    subscribe: (f: () => void) => {
      subs.add(f);
      if (!loaded) void reload();
      return () => void subs.delete(f);
    },
  };
}

const extrasStore = store<ChatExtras>(EMPTY, async () => {
  const r = await fetch("/api/chat/emoji", { cache: "no-store" });
  return r.ok ? ((await r.json()) as ChatExtras) : null;
});

/** Custom emoji (name → image URL) and feature switches. */
export function useChatExtras() {
  const v = useSyncExternalStore(extrasStore.subscribe, extrasStore.get, () => EMPTY);
  const emojiMap = useMemo(() => new Map(v.emoji.map((e) => [e.name, e.url])), [v.emoji]);
  return { ...v, emojiMap, reload: extrasStore.reload };
}

/** A custom emoji image, sized like text emoji. */
export function CustomEmojiImg({ name, url, size = 20 }: { name: string; url: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={`:${name}:`} title={`:${name}:`} width={size} height={size} loading="lazy" className="inline-block object-contain align-[-0.2em]" style={{ width: size, height: size }} />;
}

/** A reaction or picked emoji: a normal emoji character, or ":name:" of a custom one. */
export function EmojiGlyph({ value, size = 16 }: { value: string; size?: number }) {
  const { emojiMap } = useChatExtras();
  const m = /^:([a-z0-9_-]{2,32}):$/.exec(value);
  const url = m ? emojiMap.get(m[1]!) : undefined;
  return url ? <CustomEmojiImg name={m![1]!} url={url} size={size} /> : <>{value}</>;
}

// ───── Scheduled messages ─────

export type ScheduledItem = {
  id: string;
  conversationId: string;
  threadRootId: string | null;
  body: string;
  text: string;
  sendAt: string;
  label: string;
  status: "pending" | "failed";
  error: string | null;
  where: string;
  conversation: { id: string; kind: string; name: string | null };
};

const EMPTY_SCHEDULED: ScheduledItem[] = [];
const scheduledStore = store<ScheduledItem[]>(EMPTY_SCHEDULED, async () => {
  const r = await fetch("/api/chat/scheduled", { cache: "no-store" });
  return r.ok ? ((await r.json()) as { items: ScheduledItem[] }).items : null;
});
export const reloadScheduled = () => scheduledStore.reload();

/** My scheduled messages (all conversations), kept fresh by the realtime "scheduled" signal. */
export function useScheduled() {
  const items = useSyncExternalStore(scheduledStore.subscribe, scheduledStore.get, () => EMPTY_SCHEDULED);
  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket) return;
    const on = (p?: { scheduled?: boolean }) => p?.scheduled && void scheduledStore.reload();
    const back = () => void scheduledStore.reload();
    socket.on(RealtimeEvent.ChatConversation, on);
    socket.on("connect", back);
    return () => {
      socket.off(RealtimeEvent.ChatConversation, on);
      socket.off("connect", back);
    };
  }, [socket]);
  return { items, reload: scheduledStore.reload, pending: items.filter((i) => i.status === "pending").length };
}
