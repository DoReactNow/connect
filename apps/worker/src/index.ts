import { Worker } from "bullmq";
import { Redis } from "ioredis";
import webpush from "web-push";
import { Emitter } from "@socket.io/redis-emitter";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import {
  installCrashLogging,
  logError,
  QueueName,
  RealtimeEvent,
  rooms,
  type DeliverNotificationJob,
  type NotificationPayload,
} from "@connect/shared";

// Background jobs. Phase 0: deliver notifications. Later: 15-minute lead timer, reminders, email digests.
installCrashLogging("worker");

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  logError("worker", "REDIS_URL is not set. Start local services with `pnpm services:up` and copy .env.example to .env.");
  process.exit(1);
}

const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const emitter = new Emitter(new Redis(redisUrl));
const db = getDb();

const vapidOk = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
if (vapidOk) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@jdconnect.in", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
} else {
  console.warn("[worker] VAPID keys missing — Web Push disabled (in-app + realtime still work)");
}

async function deliver(notificationId: string) {
  const n = await db.query.notifications.findFirst({ where: eq(schema.notifications.id, notificationId) });
  if (!n) return { skipped: "not found" };

  const payload: NotificationPayload = {
    id: n.id,
    kind: n.kind,
    priority: n.priority as NotificationPayload["priority"],
    title: n.title,
    body: n.body,
    url: n.url,
    createdAt: n.createdAt.toISOString(),
  };

  // 1. Live, to every open tab of this user.
  emitter.to(rooms.user(n.userId)).emit(RealtimeEvent.NotificationNew, payload);

  // 2. Web Push, to every device that turned on desktop notifications.
  let pushed = 0;
  if (vapidOk) {
    const subs = await db.query.pushSubscriptions.findMany({ where: eq(schema.pushSubscriptions.userId, n.userId) });
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60, urgency: n.priority === "high" ? "high" : "normal" },
        );
        pushed++;
        await db.update(schema.pushSubscriptions).set({ lastSuccessAt: new Date() }).where(eq(schema.pushSubscriptions.id, s.id));
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          // Device unsubscribed or browser data cleared — forget it.
          await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id));
        } else {
          logError("worker", "web push failed", err, { subscriptionId: s.id, statusCode: code });
        }
      }
    }
  }
  return { pushed };
}

const worker = new Worker<DeliverNotificationJob>(
  QueueName.Notifications,
  async (job) => {
    const r = await deliver(job.data.notificationId);
    console.log(`[worker] notification ${job.data.notificationId} delivered`, r);
    return r;
  },
  { connection, concurrency: 10 },
);

worker.on("ready", () => console.log("[worker] connected to Redis, waiting for jobs"));
worker.on("failed", (job, err) => logError("worker", "job failed", err, { jobId: job?.id, queue: QueueName.Notifications }));

const shutdown = async () => {
  await worker.close();
  await connection.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
