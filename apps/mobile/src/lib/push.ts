import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { router } from "expo-router";
import { openChatAt, openUrl } from "./open-url";
import { AppState, Platform } from "react-native";
import { api } from "./api";
import { authClient } from "./auth-client";
import { currentScope } from "./cache";
import { badgesChanged } from "./badges";
import { rpc } from "./rpc";
import { t } from "./i18n/core";
import {
  clearActiveNotificationTarget,
  dismissNotificationsForConversation,
  dismissNotificationsForIds,
  dismissNotificationsForThread,
  dismissReadConversationNotifications,
  setActiveNotificationTarget,
  shouldPresentForegroundNotification,
} from "./push-tray";

export { clearActiveNotificationTarget, setActiveNotificationTarget };

// Show banners while the app is open, except for the conversation/thread the user is actively viewing right now.
Notifications.setNotificationHandler({
  handleNotification: async (n) =>
    shouldPresentForegroundNotification(
      n.request.content.data as { url?: string; kind?: string } | undefined,
      AppState.currentState === "active",
    ),
});

export const dismissConversationPush = (conversationId: string) =>
  dismissNotificationsForConversation(conversationId, Notifications);

export const dismissThreadPush = (threadRootId: string) =>
  dismissNotificationsForThread(threadRootId, Notifications);

export const dismissReadChatsPush = (conversations: { id: string; unread: number; mentions?: number }[]) =>
  dismissReadConversationNotifications(conversations, Notifications);

export const dismissNotificationIdsPush = (ids: string[]) =>
  dismissNotificationsForIds(ids, Notifications);

let lastToken: string | null = null;
export const currentPushToken = () => lastToken;

export type PushHealth = { permission: string; registered: boolean; reason?: string };

/**
 * Lock-screen buttons (design MLock / MLeadPush). The worker picks the category per notification:
 * lead → Open lead / Call; chat → Reply (typed right on the notification) / Mark read; new task → Accept / Open.
 */
async function registerCategories() {
  await Notifications.setNotificationCategoryAsync("lead", [
    { identifier: "open", buttonTitle: "Open lead", options: { opensAppToForeground: true } },
    { identifier: "call", buttonTitle: "Call", options: { opensAppToForeground: true } },
  ]);
  await Notifications.setNotificationCategoryAsync("chat", [
    { identifier: "reply", buttonTitle: "Reply", textInput: { submitButtonTitle: "Send", placeholder: "Reply…" }, options: { opensAppToForeground: true } },
    // Opens the app (QA 2026-12-10): with the app closed there's no background task to run "mark read" in, so a
    // background button did nothing. Opening briefly runs it reliably (handlePushResponse below).
    { identifier: "markread", buttonTitle: "Mark read", options: { opensAppToForeground: true } },
  ]);
  await Notifications.setNotificationCategoryAsync("task", [
    { identifier: "accept", buttonTitle: "Accept", options: { opensAppToForeground: true } },
    { identifier: "open", buttonTitle: "Open", options: { opensAppToForeground: true } },
  ]);
}

// One registration at a time: the root layout, You and Notification settings all ask on start-up.
let registering: Promise<PushHealth> | null = null;

/** Ask permission, set up Android channels + the notification buttons, and register this phone with Connect. */
export function registerForPush(): Promise<PushHealth> {
  registering ??= registerOnce().finally(() => {
    registering = null;
  });
  return registering;
}

async function registerOnce(): Promise<PushHealth> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("leads", { name: "New leads", importance: AndroidImportance.MAX, vibrationPattern: [0, 300, 200, 300] }); // no `sound`: the channel uses the phone's default sound ("default" was read as a missing custom file)
    await Notifications.setNotificationChannelAsync("default", { name: "Messages and tasks", importance: AndroidImportance.HIGH });
  }
  await registerCategories().catch(() => {});
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return { permission: status, registered: false, reason: t("you.pushOffSettings") };
  if (!Device.isDevice) return { permission: status, registered: false, reason: t("you.pushSimulator") };
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { permission: status, registered: false, reason: t("you.pushNoProject") };
  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    lastToken = token;
    await api("/api/m/devices", { method: "POST", body: JSON.stringify({ token, platform: Platform.OS, deviceName: Device.deviceName ?? Device.modelName, appVersion: Application.nativeApplicationVersion }) });
    return { permission: status, registered: true };
  } catch (e) {
    return { permission: status, registered: false, reason: e instanceof Error ? e.message : t("you.couldntRegister") };

  }
}

/** This phone's Expo push token, without asking for permission (null when off, offline or slow). */
async function tokenNow(): Promise<string | null> {
  if (lastToken) return lastToken;
  try {
    if ((await Notifications.getPermissionsAsync()).status !== "granted" || !Device.isDevice) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null;
    const got = Notifications.getExpoPushTokenAsync({ projectId }).then((x) => x.data);
    return await Promise.race([got, new Promise<null>((ok) => setTimeout(() => ok(null), 3000))]);
  } catch {
    return null;
  }
}

/**
 * Stop notifications on this phone (part of every sign-out — lib/session.ts). `server: false`: the session is already
 * gone, so only this phone's copy is forgotten (the server drops the tokens of ended sessions itself).
 */
export async function unregisterPush(opts: { server?: boolean } = {}) {
  const token = opts.server === false ? null : await tokenNow();
  if (token) await api("/api/m/devices", { method: "DELETE", body: JSON.stringify({ token }) }).catch(() => {});
  lastToken = null;
  await Notifications.setBadgeCountAsync(0).catch(() => {}); // no number on the icon after signing out
  await Notifications.dismissAllNotificationsAsync().catch(() => {}); // and no message previews left in the tray
}

/**
 * The phone's push token changed (Apple / Google rotate them, e.g. after a restore): register the new one, or
 * notifications silently stop. Call once while signed in; returns the unsubscribe.
 *
 * iOS and Android announce the token every time it's *fetched*, not only when it changes — and registerForPush fetches
 * it. Re-registering on every announcement was an endless loop (2026-12-10 → 12-16: each open phone called
 * /api/m/devices several times a second). So: ignore announcements while registering, and any for a token we've
 * already seen.
 */
let lastDeviceToken: string | null = null;
export function watchPushToken() {
  const sub = Notifications.addPushTokenListener((t) => {
    const token = typeof t.data === "string" ? t.data : JSON.stringify(t.data);
    const seen = token === lastDeviceToken;
    lastDeviceToken = token;
    if (seen || registering) return;
    lastToken = null;
    void registerForPush();
  });
  return () => sub.remove();
}

/** The number on the app icon: unread direct messages + @mentions in all my organisations (same as the desktop dock). */
export async function setAppBadge(n: number) {
  await Notifications.setBadgeCountAsync(Math.max(0, n)).catch(() => {});
}

/** Open the right screen for a notification URL from the server (same links as the website). */
export function openPushUrl(url: string | null | undefined, action?: string) {
  if (!url) return;
  const lead = url.match(/^\/leads\?id=([0-9a-f-]{36})/i);
  if (lead) return router.push({ pathname: "/lead/[id]", params: { id: lead[1]!, ...(action === "call" ? { call: "1" } : {}) } });
  const chat = url.match(/^\/chat\/([0-9a-f-]{36})/i);
  const m = url.match(/[?&]m=([0-9a-f-]{36})/i)?.[1];
  if (chat) return openChatAt(chat[1]!, m); // already in that chat: scroll to the message instead of a second copy
  const task = url.match(/[?&]t=([A-Za-z]+-\d+)/);
  if (task) return router.push(`/task/${task[1]}`);
  if (url.startsWith("/tasks")) return router.push("/tasks");
  if (url.startsWith("/leads")) return router.push("/leads");
  // Anything else (/activity, /settings/…, "/" on a test notification): the matching screen, else Activity
  openUrl(url);
}

/**
 * A notification from another organisation (the server adds `orgId` to the push data): switch to it first, or the
 * chat / task / lead opens as "not found" and a lock-screen reply goes to the wrong place. Without `orgId` (older
 * servers) there's nothing to switch.
 */
async function switchOrgFor(orgId: string | undefined) {
  if (!orgId) return;
  let active = currentScope()?.org;
  if (!active) {
    const s = await authClient.getSession().catch(() => null);
    active = (s?.data?.session as { activeOrganizationId?: string | null } | undefined)?.activeOrganizationId ?? "";
  }
  if (active === orgId) return;
  await authClient.organization.setActive({ organizationId: orgId });
}

// A tap can arrive twice (the live listener and "last response" on start-up): run each one once.
const handled = new Set<string>();

/** A tap on a notification or one of its buttons. */
export async function handlePushResponse(r: Notifications.NotificationResponse) {
  const req = r.notification.request;
  const id = `${req.identifier}:${r.actionIdentifier}`;
  if (handled.has(id)) return;
  handled.add(id);
  const data = (req.content.data ?? {}) as { url?: string; kind?: string; orgId?: unknown };
  const url = data.url ?? "";
  await switchOrgFor(typeof data.orgId === "string" ? data.orgId : undefined).catch(() => {});
  const conv = url.match(/^\/chat\/([0-9a-f-]{36})/i)?.[1];
  const msg = url.match(/[?&]m=([0-9a-f-]{36})/i)?.[1];
  try {
    if (r.actionIdentifier === "reply" && conv) {
      const body = r.userText?.trim();
      if (body) await rpc("chat.send", { conversationId: conv, body, clientId: `n${Date.now()}`, ...(data.kind === "chat.thread" && msg ? { threadRootId: msg } : {}) });
      return openPushUrl(data.kind === "chat.thread" && msg ? `/chat/${conv}` : url);
    }
    if (r.actionIdentifier === "markread" && conv) {
      const m = await api<{ messages: { seq: number }[] }>(`/api/chat/conversations/${conv}/messages`);
      const seq = m.messages.reduce((x, y) => Math.max(x, y.seq), 0);
      if (seq) await rpc("chat.read", conv, seq);
      if (data.kind === "chat.thread" && msg) {
        await api(`/api/chat/threads/${msg}`).catch(() => {}); // opening a thread marks it read
        await dismissThreadPush(msg);
      } else {
        await dismissConversationPush(conv);
      }
      await Notifications.dismissNotificationAsync(req.identifier).catch(() => {});
      badgesChanged();
      return;
    }
    if (r.actionIdentifier === "accept") {
      const key = url.match(/[?&]t=([A-Za-z]+-\d+)/)?.[1];
      if (key) {
        const t = await api<{ task: { id: string; status: string } }>(`/api/tasks/${encodeURIComponent(key)}`);
        if (t.task.status === "todo") await rpc("task.status", t.task.id, "in_progress");
      }
      return openPushUrl(url);
    }
  } catch {
    // Fall through to opening the screen, where the person can try again.
  }
  void Notifications.dismissNotificationAsync(req.identifier).catch(() => {});
  openPushUrl(url, r.actionIdentifier);
}
