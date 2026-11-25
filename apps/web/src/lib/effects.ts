import "server-only";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { Emitter } from "@socket.io/redis-emitter";
import type { Effects } from "@connect/db/leads";
import type { ChatEffects } from "@connect/db/chat";
import type { TaskEffects } from "@connect/db/tasks";
import { leadSyncJobId, logError, QueueName, RealtimeEvent, rooms, type LeadSyncJob } from "@connect/shared";
import { notificationsQueue } from "./queue";

const g = globalThis as unknown as { __connectLeadsQueue?: Queue<LeadSyncJob>; __connectEmitter?: Emitter; __connectChatQueue?: Queue<{ messageId: string }> };

function leadsQueue() {
  if (!g.__connectLeadsQueue) {
    g.__connectLeadsQueue = new Queue<LeadSyncJob>(QueueName.Leads, {
      connection: new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null }),
    });
  }
  return g.__connectLeadsQueue;
}

function emitter() {
  if (!g.__connectEmitter) g.__connectEmitter = new Emitter(new Redis(process.env.REDIS_URL!));
  return g.__connectEmitter;
}

/** Tell this person's open apps (website bell, desktop badge, phone counts) that notifications were marked read. Never throws. */
export function notificationsRead(userId: string) {
  try {
    emitter().to(rooms.user(userId)).emit(RealtimeEvent.NotificationRead, {});
  } catch (err) {
    logError("web", "notificationsRead emit failed", err);
  }
}

/** Deliver notifications, schedule site syncs, refresh open inboxes. Never throws. */
export async function runEffects(fx: Effects) {
  try {
    for (const id of fx.notifications) await notificationsQueue().add("deliver", { notificationId: id });
    for (const leadId of new Set(fx.sync))
      await leadsQueue().add(
        "sync",
        { leadId },
        { jobId: leadSyncJobId(leadId), delay: 3000, attempts: 11, backoff: { type: "exponential", delay: 60_000 }, removeOnComplete: 500, removeOnFail: 500 },
      );
    for (const e of fx.emits ?? []) if (e.rooms.length) emitter().to(e.rooms).emit(e.event, e.payload);
    const seen = new Set<string>();
    for (const c of fx.changed) {
      const k = `${c.orgId}:${c.leadId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      emitter().to(rooms.org(c.orgId)).emit(RealtimeEvent.LeadChanged, { id: c.leadId });
    }
  } catch (err) {
    logError("web", "runEffects failed", err);
  }
}

function chatQueue() {
  if (!g.__connectChatQueue)
    g.__connectChatQueue = new Queue<{ messageId: string }>(QueueName.Chat, { connection: new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null }) });
  return g.__connectChatQueue;
}

/** Chat side effects: live events to members, pushes, link previews. Never throws. */
export async function runChatEffects(fx: ChatEffects) {
  try {
    for (const e of fx.emits) if (e.rooms.length) emitter().to(e.rooms).emit(e.event, e.payload);
    for (const id of fx.notifications) await notificationsQueue().add("deliver", { notificationId: id });
    for (const messageId of fx.unfurl) await chatQueue().add("unfurl", { messageId }, { attempts: 2, backoff: { type: "fixed", delay: 5000 }, removeOnComplete: 200, removeOnFail: 200 });
  } catch (err) {
    logError("web", "runChatEffects failed", err);
  }
}

/** Task side effects: pushes, live refresh, chat cards, lead sync back to the site. Never throws. */
export async function runTaskEffects(fx: TaskEffects) {
  try {
    for (const e of fx.emits) if (e.rooms.length) emitter().to(e.rooms).emit(e.event, e.payload);
    for (const id of fx.notifications) await notificationsQueue().add("deliver", { notificationId: id });
    for (const leadId of new Set(fx.leadSync))
      await leadsQueue().add("sync", { leadId }, { jobId: leadSyncJobId(leadId), delay: 3000, attempts: 11, backoff: { type: "exponential", delay: 60_000 }, removeOnComplete: 500, removeOnFail: 500 });
  } catch (err) {
    logError("web", "runTaskEffects failed", err);
  }
}
