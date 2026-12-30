/**
 * Code shared by web, realtime and worker.
 * Realtime events are namespaced ("system.*", "notification.*", later "message.*", "task.*", "lead.*", "call.*")
 * so new modules can be added without breaking old clients.
 */

import type { DeviceKind } from "./devices";
import { hasOffensiveWords } from "./moderation";
export * from "./devices";

export const PROTOCOL_VERSION = 1;

/**
 * People's names (Amit 2026-11-26): everyone gives a first AND last name. Returns what's wrong, or null when fine.
 * Used on the website (welcome, create organisation, profile) and the phone (name screen, edit profile).
 */
export function fullNameProblem(raw: string | null | undefined): string | null {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!name) return "Enter your first and last name.";
  if (/@|https?:\/\//i.test(name)) return "Use your name, not an email or link.";
  if (name.length > 60) return "Keep it under 60 characters.";
  if (hasOffensiveWords(name)) return "Please use your real name.";
  const parts = name.split(" ").filter((p) => /\p{L}/u.test(p));
  if (parts.length < 2) return "Enter your first and last name (e.g. Ravi Kumar).";
  return null;
}
export const hasFullName = (name: string | null | undefined) => fullNameProblem(name) === null;
/**
 * Free and throwaway email providers (Amit 2026-11-26): new Connect accounts need a work email, so these can't sign
 * up — unless the person has a pending invite. People who already have an account keep signing in.
 */
const FREE_EMAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "yahoo.co.uk", "ymail.com", "rocketmail.com",
  "outlook.com", "outlook.in", "hotmail.com", "hotmail.co.uk", "hotmail.in", "live.com", "live.in", "msn.com", "passport.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "aim.com", "proton.me", "protonmail.com", "pm.me", "zoho.com", "zohomail.com",
  "zohomail.in", "rediffmail.com", "rediff.com", "gmx.com", "gmx.net", "gmx.de", "web.de", "yandex.com", "yandex.ru", "mail.ru",
  "mail.com", "email.com", "inbox.com", "tutanota.com", "tuta.io", "fastmail.com", "hushmail.com", "qq.com", "163.com", "126.com",
  "sina.com", "naver.com", "daum.net", "seznam.cz", "libero.it", "orange.fr", "free.fr", "laposte.net", "t-online.de",
  "mailinator.com", "yopmail.com", "guerrillamail.com", "sharklasers.com", "10minutemail.com", "temp-mail.org", "tempmail.com",
  "trashmail.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com", "fakeinbox.com", "mintemail.com",
]);
export function isFreeEmail(email: string | null | undefined): boolean {
  const d = String(email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  return FREE_EMAIL.has(d) || /^(yahoo|hotmail|outlook|live|gmx|yandex)\./.test(d);
}
export const FREE_EMAIL_MESSAGE = "Please use your work email (like you@yourcompany.com). Personal addresses such as Gmail, Yahoo or Outlook can’t create a JD Connect account — unless you’ve been invited.";

/** "Ravi" + "Kumar" → "Ravi Kumar" (extra spaces removed). */
export const joinName = (first: string, last: string) => `${first} ${last}`.replace(/\s+/g, " ").trim();

/**
 * Notifications that are really messages (Amit 2026-11-26): they count on the Chats icon (unread DMs + mentions),
 * not on the bell. The bell / Activity count is everything else (tasks, leads, reactions, reminders…). They still
 * pop up as desktop / phone notifications.
 */
export const MESSAGE_NOTIFICATION_KINDS = ["chat.dm", "chat.mention", "chat.thread", "chat.message", "chat.keyword"] as const;
export const isMessageNotification = (kind: string) => (MESSAGE_NOTIFICATION_KINDS as readonly string[]).includes(kind);
/**
 * What the bell counts and Activity lists: not messages (Chats has them) and not lead alerts (Leads has them — Amit,
 * 2026-12-30). Both still pop up on the desktop and the phone.
 */
export const isActivityNotification = (kind: string) => !isMessageNotification(kind) && !kind.startsWith("lead.");

export const RealtimeEvent = {
  Hello: "system.hello",
  Ping: "system.ping",
  Pong: "system.pong",
  NotificationNew: "notification.new",
  NotificationRead: "notification.read", // to the user's room: something was marked read → reload bells / counts
  LeadChanged: "lead.changed",
  // Chat — to user rooms
  ChatMessage: "chat.message", // new or updated message (full payload)
  ChatMessageDeleted: "chat.message.deleted",
  ChatReactions: "chat.reactions", // { messageId, conversationId, reactions }
  ChatRead: "chat.read", // { conversationId, userId, seq }
  ChatConversation: "chat.conversation", // created / renamed / members changed → refresh the list
  // Chat — conversation rooms (only while a conversation is open)
  ChatSubscribe: "chat.subscribe", // client → server { token }
  ChatUnsubscribe: "chat.unsubscribe",
  ChatTyping: "chat.typing", // both ways { conversationId, userId, threadRootId? }
  // Presence — org room
  PresenceUpdate: "presence.update", // { userId, state }
  PresenceList: "presence.list", // client → server (ack: Record<userId, state>)
  PresenceSet: "presence.set", // client → server { state: "online" | "idle" }
  TaskChanged: "task.changed", // org room { id } — views refetch
} as const;

export type PresenceState = "online" | "idle" | "offline";

/** A chat message as clients see it. */
export interface ChatMessagePayload {
  id: string;
  conversationId: string;
  seq: number;
  authorId: string | null;
  kind: "text" | "system" | "card";
  body: string;
  threadRootId: string | null;
  replyCount: number;
  lastReplyAt: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  clientId: string | null;
  data: Record<string, unknown> | null;
  reactions: { emoji: string; userIds: string[] }[];
  attachments: { id: string; name: string; mime: string; size: number; width: number | null; height: number | null }[];
  pinned: boolean;
  /** Thread roots: up to three latest repliers (thread summary avatars). */
  replierIds?: string[];
}

/** Signed claim that lets a socket join one conversation room (typing indicators). */
export interface ChatRoomClaims {
  sub: string;
  conv: string;
}
export const convRoom = (conversationId: string) => `conv:${conversationId}`;

export type RealtimeEventName = (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

export interface HelloPayload {
  protocol: number;
  server: string;
  userId: string;
  time: string; // ISO-8601, UTC
}

/** What a client receives for a new notification (realtime and Web Push use the same shape). */
export interface NotificationPayload {
  id: string;
  kind: string;
  priority: "low" | "normal" | "high";
  title: string;
  body: string | null;
  url: string | null;
  createdAt: string;
}

/** Socket.IO rooms. */
export const rooms = {
  user: (userId: string) => `user:${userId}`,
  org: (orgId: string) => `org:${orgId}`,
};

/** Claims inside the short-lived token the web app gives the browser for the realtime connection. */
export interface RealtimeTokenClaims {
  sub: string; // user id
  org: string | null; // active organisation id
  dev?: DeviceKind;
}

export const QueueName = {
  System: "system",
  Notifications: "notifications",
  Chat: "chat", // "unfurl" (link previews), "digest" (missed-mention emails)
  Leads: "leads", // "sync" jobs (push a lead back to its site) + the 30 s "tick" (reply limits, follow-ups)
  LeadTexts: "lead-texts", // AI texts, every 5 s; own queue because a website can take a minute to write one
  Integrations: "integrations", // Phase 6: "deliver" (outgoing webhooks, every 15 s) + "invoices" (daily GST invoices)
} as const;

export interface LeadSyncJob {
  leadId: string;
}

export interface LeadChangedPayload {
  id: string;
}

/** BullMQ job id that collapses bursts of changes to one sync every 5 s per lead. */
export const leadSyncJobId = (leadId: string, now = Date.now()) => `sync-${leadId}-${Math.floor(now / 5000)}`;

export interface DeliverNotificationJob {
  notificationId: string;
}

export type ServiceName = "web" | "realtime" | "worker";

export interface HealthResponse {
  ok: true;
  service: ServiceName;
  version: string;
  time: string;
}

export function health(service: ServiceName, version = process.env.APP_VERSION ?? "dev"): HealthResponse {
  return { ok: true, service, version, time: new Date().toISOString() };
}

/** Where logError also sends errors (the web app and worker store them in client_errors as "server"). */
export type ErrorSink = (service: ServiceName, message: string, err?: unknown, extra?: Record<string, unknown>) => unknown;
// On globalThis: Next.js may load this module more than once per process (instrumentation vs. routes).
const sinkHolder = globalThis as unknown as { __connectErrorSink?: ErrorSink | null; __connectInSink?: boolean };
export function setErrorSink(sink: ErrorSink | null) {
  sinkHolder.__connectErrorSink = sink;
}

/** One JSON line per error so `docker logs` can be searched (error logging for Phase 0). Also stored for /platform/errors. */
export function logError(service: ServiceName, message: string, err?: unknown, extra?: Record<string, unknown>) {
  const e = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
  console.error(JSON.stringify({ level: "error", service, message, error: e, ...extra, time: new Date().toISOString() }));
  const sink = sinkHolder.__connectErrorSink;
  if (!sink || sinkHolder.__connectInSink) return; // never recurse (an error while storing an error)
  sinkHolder.__connectInSink = true;
  try {
    const r = sink(service, message, err, extra);
    if (r && typeof (r as Promise<unknown>).catch === "function") (r as Promise<unknown>).catch(() => {});
  } catch {
    // best effort: reporting must never throw
  } finally {
    sinkHolder.__connectInSink = false;
  }
}

export function installCrashLogging(service: ServiceName) {
  process.on("unhandledRejection", (reason: unknown) => logError(service, "unhandledRejection", reason));
  process.on("uncaughtException", (err: Error) => {
    logError(service, "uncaughtException", err);
    process.exit(1);
  });
}

/** Time zones people can choose (My profile) — India + US shifts first. */
export const TIMEZONES: { id: string; label: string }[] = [
  { id: "Asia/Kolkata", label: "India (IST)" },
  { id: "America/New_York", label: "US Eastern (New York)" },
  { id: "America/Chicago", label: "US Central (Chicago)" },
  { id: "America/Denver", label: "US Mountain (Denver)" },
  { id: "America/Phoenix", label: "US Arizona (Phoenix)" },
  { id: "America/Los_Angeles", label: "US Pacific (Los Angeles)" },
  { id: "America/Anchorage", label: "Alaska" },
  { id: "Pacific/Honolulu", label: "Hawaii" },
  { id: "Europe/London", label: "UK (London)" },
  { id: "Asia/Dubai", label: "UAE (Dubai)" },
  { id: "Asia/Singapore", label: "Singapore" },
  { id: "Australia/Sydney", label: "Australia (Sydney)" },
  { id: "UTC", label: "UTC" },
];
export const tzLabel = (id: string) => TIMEZONES.find((t) => t.id === id)?.label ?? id;

/** Channel bookmarks changed (to members' user rooms) { conversationId } — reload that conversation's bookmarks bar. */
export const ChatBookmarksEvent = "chat.bookmarks" as const;

/** Status kinds people can pick (decision R2-3). Invisible shows as Offline to everyone else. */
export const STATUS_KINDS = ["available", "away", "busy", "dnd", "invisible"] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];
/** Presence payload for a person's own status ("custom" in PresenceUpdate). */
export interface CustomStatusPayload {
  status: string;
  text: string | null;
  emoji: string | null;
  expiresAt: string | null;
  /** Out of office until (ISO) and its "28 Nov" label — null when not out of office. */
  oooUntil?: string | null;
  oooLabel?: string | null;
}
/** Client → realtime PresenceSet: { invisible: true, until?: ISO } hides my dot from everyone else (until = when it ends). */
export interface PresenceSetPayload {
  state?: "online" | "idle";
  invisible?: boolean;
  until?: string | null;
}

// ── Round 2 messages (GIFs, voice notes, custom emoji): shared by the website and the phone ──
export {
  GIPHY_MEDIA_RE,
  isVoiceAttachment,
  formatLastMessagePreview,
  type LastMessagePreviewInput,
  type LastMessagePreviewLabels,
} from "./preview";
/** :name: of a custom emoji inside message text. */
export const CUSTOM_EMOJI_IN_TEXT = /:([a-z0-9_-]{2,32}):/g;
export const fmtDuration = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, "0")}`;
export { hideImpliedReplies } from "./lead-history";
