/**
 * Code shared by web, realtime and worker.
 * Realtime events are namespaced ("system.*", "notification.*", later "message.*", "task.*", "lead.*", "call.*")
 * so new modules can be added without breaking old clients.
 */

export const PROTOCOL_VERSION = 1;

export const RealtimeEvent = {
  Hello: "system.hello",
  Ping: "system.ping",
  Pong: "system.pong",
  NotificationNew: "notification.new",
  LeadChanged: "lead.changed",
} as const;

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
}

export const QueueName = {
  System: "system",
  Notifications: "notifications",
  Leads: "leads", // "sync" jobs (push a lead back to its site) + the 30 s "tick" (reply limits, follow-ups)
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

/** One JSON line per error so `docker logs` can be searched (error logging for Phase 0). */
export function logError(service: ServiceName, message: string, err?: unknown, extra?: Record<string, unknown>) {
  const e = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
  console.error(JSON.stringify({ level: "error", service, message, error: e, ...extra, time: new Date().toISOString() }));
}

export function installCrashLogging(service: ServiceName) {
  process.on("unhandledRejection", (reason) => logError(service, "unhandledRejection", reason));
  process.on("uncaughtException", (err) => {
    logError(service, "uncaughtException", err);
    process.exit(1);
  });
}
