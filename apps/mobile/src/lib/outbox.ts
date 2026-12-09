import type { ChatMessagePayload } from "@connect/shared";
import * as Network from "expo-network";
import { useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { ApiError } from "./api";
import { cacheGet, cacheSet, currentScope, onCacheCleared, type CacheScope } from "./cache";
import { onResync } from "./resync";
import { rpc } from "./rpc";
import { t } from "./i18n/core";

/**
 * Messages written while the phone had no connection (Slack-style "Waiting for connection…"). Kept on disk with the
 * cache (max 20), sent in order when the connection comes back, the app returns to the front, or every 20 s while
 * something is waiting. Each keeps its clientId, so a message that did reach the server before the phone lost the
 * answer isn't posted twice (the server returns the existing one).
 */
export type Outgoing = {
  clientId: string;
  conversationId: string;
  threadRootId: string | null;
  body: string;
  attachmentIds: string[];
  quoteId: string | null;
  /** Thread reply also posted to the channel ("Also send to #channel") */
  alsoToChannel?: boolean;
  createdAt: string;
  state: "waiting" | "sending" | "failed";
  error?: string;
};

export const OUTBOX_MAX = 20;
const KEY = "outbox:v1";
let items: Outgoing[] = [];
let loadedFor: string | null = null;
let flushing = false;
const listeners = new Set<() => void>();
const sentListeners = new Set<(m: ChatMessagePayload) => void>();

const scopeKey = (s: CacheScope) => `${s.user}|${s.org}`;
function ensureLoaded() {
  const s = currentScope();
  if (!s) return null;
  if (loadedFor !== scopeKey(s)) {
    loadedFor = scopeKey(s);
    // A send that was in progress when the app closed is waiting again
    items = (cacheGet<Outgoing[]>(s, KEY) ?? []).map((x) => (x.state === "sending" ? { ...x, state: "waiting" as const } : x));
  }
  return s;
}
function change(next: Outgoing[]) {
  items = next;
  const s = currentScope();
  if (s) cacheSet(s, KEY, items, { now: true });
  listeners.forEach((l) => l());
}
const patch = (clientId: string, p: Partial<Outgoing>) => change(items.map((x) => (x.clientId === clientId ? { ...x, ...p } : x)));

/** "No connection" (or no answer in time) rather than the server saying no. */
export const isOfflineError = (e: unknown) => e instanceof ApiError && e.status === 0;

/**
 * Put a message in the queue and try to send it. Throws when the queue is full.
 * `inFlight`: a send already on its way (no answer yet on a weak signal): wait for it instead of sending a second copy.
 */
export function enqueue(o: Omit<Outgoing, "state" | "createdAt">, inFlight?: Promise<ChatMessagePayload | null | undefined>) {
  start();
  if (!ensureLoaded()) throw new Error("Not signed in");
  if (items.some((x) => x.clientId === o.clientId)) return;
  if (items.length >= OUTBOX_MAX) throw new Error(`${OUTBOX_MAX} messages are already waiting to send. Wait for the connection to come back.`);
  change([...items, { ...o, state: inFlight ? "sending" : "waiting", createdAt: new Date().toISOString() }]);
  if (!inFlight) return void flush();
  inFlight.then(
    (m) => {
      delivered(o.clientId);
      if (m && m.id) sentListeners.forEach((l) => l(m));
    },
    (e: unknown) => {
      if (!items.some((x) => x.clientId === o.clientId)) return;
      if (isOfflineError(e)) {
        patch(o.clientId, { state: "waiting" });
        void flush();
      } else patch(o.clientId, { state: "failed", error: e instanceof Error ? e.message : t("chat.notSent") });
    },
  );
}

/** It reached the server another way (a late answer, or the live echo): drop it from the queue. */
export function delivered(clientId: string) {
  if (items.some((x) => x.clientId === clientId)) change(items.filter((x) => x.clientId !== clientId));
}
export function retry(clientId: string) {
  patch(clientId, { state: "waiting", error: undefined });
  void flush();
}
export const discard = delivered;

/** A queued message was sent: the open chat adds the real one. */
export const onQueuedSent = (l: (m: ChatMessagePayload) => void) => {
  sentListeners.add(l);
  return () => {
    sentListeners.delete(l);
  };
};

/** Send what's waiting, oldest first. Stops at the first "still offline". */
export async function flush() {
  if (flushing || !ensureLoaded()) return;
  flushing = true;
  try {
    for (;;) {
      const next = items.find((x) => x.state === "waiting");
      if (!next) break;
      patch(next.clientId, { state: "sending" });
      try {
        const m = await rpc<ChatMessagePayload>("chat.send", {
          conversationId: next.conversationId,
          body: next.body,
          attachmentIds: next.attachmentIds,
          clientId: next.clientId,
          quoteId: next.quoteId,
          ...(next.threadRootId ? { threadRootId: next.threadRootId, alsoToChannel: !!next.alsoToChannel } : {}),
        });
        delivered(next.clientId);
        if (m && m.id) sentListeners.forEach((l) => l(m));
      } catch (e) {
        if (isOfflineError(e)) {
          patch(next.clientId, { state: "waiting" });
          break;
        }
        patch(next.clientId, { state: "failed", error: e instanceof Error ? e.message : t("chat.notSent") });
      }
    }
  } finally {
    flushing = false;
  }
}

let started = false;
function start() {
  if (started) return;
  started = true;
  onResync(() => void flush());
  AppState.addEventListener("change", (st) => st === "active" && void flush());
  try {
    Network.addNetworkStateListener((e) => e.isConnected && void flush());
  } catch {
    /* older native build without the listener: resync / foreground / timer still cover it */
  }
  setInterval(() => {
    if (items.some((x) => x.state === "waiting")) void flush();
  }, 20_000);
  onCacheCleared(() => {
    items = [];
    loadedFor = null;
    listeners.forEach((l) => l());
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => items;

/** Queued messages for one conversation (or one thread) — shown at the bottom with their state. */
export function useOutbox(conversationId: string | undefined, threadRootId: string | null = null) {
  start();
  ensureLoaded();
  const all = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => all.filter((x) => x.conversationId === conversationId && (x.threadRootId ?? null) === threadRootId), [all, conversationId, threadRootId]);
}
