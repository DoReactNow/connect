import "server-only";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { EXPORT_QUEUE } from "@connect/db/people";

const g = globalThis as unknown as { __connectExportQueue?: Queue };

/** Settings → Export jobs, built by the worker (apps/worker/src/export.ts). */
export function exportQueue(): Queue {
  if (!g.__connectExportQueue) {
    const url = process.env.REDIS_URL;
    if (!url) throw new Error("REDIS_URL is not set");
    g.__connectExportQueue = new Queue(EXPORT_QUEUE, {
      connection: new Redis(url, { maxRetriesPerRequest: null }),
      defaultJobOptions: { attempts: 2, backoff: { type: "fixed", delay: 60_000 }, removeOnComplete: 100, removeOnFail: 100 },
    });
  }
  return g.__connectExportQueue;
}
