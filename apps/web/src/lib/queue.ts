import "server-only";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { QueueName, type DeliverNotificationJob } from "@connect/shared";

const g = globalThis as unknown as { __connectNotifyQueue?: Queue<DeliverNotificationJob> };

export function notificationsQueue(): Queue<DeliverNotificationJob> {
  if (!g.__connectNotifyQueue) {
    const url = process.env.REDIS_URL;
    if (!url) throw new Error("REDIS_URL is not set");
    g.__connectNotifyQueue = new Queue<DeliverNotificationJob>(QueueName.Notifications, {
      connection: new Redis(url, { maxRetriesPerRequest: null }),
      defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000, removeOnFail: 1000 },
    });
  }
  return g.__connectNotifyQueue;
}
