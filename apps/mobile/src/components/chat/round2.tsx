import type { ChatMessagePayload } from "@connect/shared";
import { Image } from "expo-image";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Alert } from "react-native";
import { api } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { rpc } from "@/lib/rpc";
import { authedSource } from "@/lib/upload";
import { t } from "@/lib/i18n/core";

/**
 * Round-2 message features on the phone (same server rules as the website):
 * custom emoji + feature switches (GIFs, Translate), translations (only for me), opening files in the app.
 */

/** Push a screen added in this round (typed routes are generated at build time, so new paths are cast). */
export function go(pathname: string, params?: Record<string, string>) {
  router.push({ pathname: pathname as never, params } as never);
}

// ───── Custom emoji + features (GET /api/chat/emoji) ─────

export type CustomEmoji = { name: string; url: string };
type Extras = { emoji: CustomEmoji[]; canManage: boolean; features: { gifs: boolean; translate: boolean } };
const EMPTY: Extras = { emoji: [], canManage: false, features: { gifs: false, translate: false } };
let extras = EMPTY;
let loadedAt = 0;
let busy: Promise<void> | null = null;
const subs = new Set<() => void>();
export function loadExtras(force = false) {
  if (!force && (busy || Date.now() - loadedAt < 5 * 60_000)) return busy ?? Promise.resolve();
  busy = api<Extras>("/api/chat/emoji")
    .then((v) => {
      extras = v;
      loadedAt = Date.now();
      subs.forEach((f) => f());
    })
    .catch(() => {})
    .finally(() => (busy = null));
  return busy;
}
const subscribe = (f: () => void) => {
  subs.add(f);
  void loadExtras();
  return () => void subs.delete(f);
};
export const getExtras = () => extras;
export function useChatExtras() {
  const v = useSyncExternalStore(subscribe, getExtras, getExtras);
  const emojiMap = useMemo(() => new Map(v.emoji.map((e) => [e.name, e.url])), [v.emoji]);
  return { ...v, emojiMap };
}

/** A custom emoji picture (the file needs the session, like chat photos). */
export function CustomEmojiImage({ url, size = 20, name }: { url: string; size?: number; name: string }) {
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  useEffect(() => {
    let live = true;
    void authedSource(url).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [url]);
  return src ? (
    <Image source={src} style={{ width: size, height: size }} contentFit="contain" accessibilityLabel={`:${name}:`} cachePolicy="memory-disk" />
  ) : (
    <Image style={{ width: size, height: size }} accessibilityLabel={`:${name}:`} />
  );
}

// ───── Translate (message menu; only when the AI key is set on the server) ─────

type Tr = { lang: "en" | "hi"; text: string | null; error?: string };
const translations = new Map<string, Tr>();
const trSubs = new Set<() => void>();
const trChanged = () => trSubs.forEach((f) => f());
export function translateMessage(id: string, lang: "en" | "hi") {
  translations.set(id, { lang, text: null });
  trChanged();
  void rpc<{ text: string }>("chat.translate", id, lang)
    .then((r) => translations.set(id, { lang, text: r.text }))
    .catch((e: unknown) => translations.set(id, { lang, text: null, error: e instanceof Error ? e.message : t("chat.couldntTranslate") }))
    .finally(trChanged);
}
export function hideTranslation(id: string) {
  translations.delete(id);
  trChanged();
}
export function useTranslation(id: string) {
  return useSyncExternalStore(
    (f) => {
      trSubs.add(f);
      return () => void trSubs.delete(f);
    },
    () => translations.get(id) ?? null,
  );
}

// ───── Files: pictures in the app's viewer; PDFs, voice messages and other files in the in-app browser ─────

type Att = ChatMessagePayload["attachments"][number];

/** A 10-minute link (chat.fileLink) — the in-app browser can't send the session cookie. */
export async function openFileInBrowser(a: Pick<Att, "id" | "name">) {
  try {
    const { url } = await rpc<{ url: string }>("chat.fileLink", a.id);
    await WebBrowser.openBrowserAsync(`${API_URL}${url}`, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
  } catch (e) {
    Alert.alert(t("chat.couldntOpenFile"), e instanceof Error ? e.message : t("common.tryAgain"));
  }
}

export function openAttachment(a: Att, all: Att[]) {
  if (a.mime.startsWith("image/")) {
    const images = all.filter((x) => x.mime.startsWith("image/"));
    go("/image-viewer", { ids: images.map((x) => x.id).join(","), names: images.map((x) => encodeURIComponent(x.name)).join(","), start: String(Math.max(0, images.findIndex((x) => x.id === a.id))) });
    return;
  }
  void openFileInBrowser(a);
}

// ───── Scheduled send (R2-1): long-press Send → when; Chats ⋯ → Scheduled messages ─────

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

/** Custom date and time screen (app/schedule-time.tsx) hands its answer back here: "local:YYYY-MM-DDTHH:mm". */
let pendingTime: ((when: string, label: string) => void) | null = null;
export function pickScheduleTime(onPick: (when: string, label: string) => void, title = t("composer.sendAt"), opts: { action?: string; allDay?: boolean; initial?: string | null } = {}) {
  pendingTime = onPick;
  go("/schedule-time", { title, ...(opts.action ? { action: opts.action } : {}), ...(opts.allDay ? { allDay: "1" } : {}), ...(opts.initial ? { initial: opts.initial } : {}) });
}
export function scheduleTimePicked(when: string, label: string) {
  const fn = pendingTime;
  pendingTime = null;
  if (fn) setTimeout(() => fn(when, label), 50);
}

/** The presets (times in my own time zone, worked out by the server). */
export const SCHEDULE_PRESETS = [
  ["30m", "composer.in30m"],
  ["tomorrow", "composer.tomorrow9"],
  ["monday", "composer.monday9"],
] as const;


/** Poll screen (app/new-poll.tsx) for this conversation. */
export const openNewPoll = (conversationId: string) => go("/new-poll", { conversationId });
/** GIF search screen (app/gifs.tsx): picking one sends it straight away through `onPick`. */
let pendingGif: ((url: string) => void) | null = null;
export function pickGif(onPick: (url: string) => void) {
  pendingGif = onPick;
  go("/gifs");
}
export function gifPicked(url: string) {
  const fn = pendingGif;
  pendingGif = null;
  if (fn) setTimeout(() => fn(url), 50);
}
