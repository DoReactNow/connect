import { Queue, UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";
import webpush from "web-push";
import { Emitter } from "@socket.io/redis-emitter";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { buildSyncRequest, processDueLeads, processFollowUps, recordSyncResult, signedHeaders, type Effects } from "@connect/db/leads";
import {
  installCrashLogging,
  logError,
  QueueName,
  RealtimeEvent,
  rooms,
  leadSyncJobId,
  type DeliverNotificationJob,
  type LeadSyncJob,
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

// ---------- Leads: sync back to the sites, reply-limit checks, follow-up reminders ----------
const appUrl = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
const notifyQueue = new Queue<DeliverNotificationJob>(QueueName.Notifications, { connection });
const leadsQueue = new Queue<LeadSyncJob | Record<string, never>>(QueueName.Leads, { connection });

async function runEffects(fx: Effects) {
  for (const id of fx.notifications) await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
  for (const leadId of new Set(fx.sync))
    await leadsQueue.add("sync", { leadId }, { jobId: leadSyncJobId(leadId), delay: 3000, attempts: 11, backoff: { type: "exponential", delay: 60_000 }, removeOnComplete: 500, removeOnFail: 500 });
  for (const c of fx.changed) emitter.to(rooms.org(c.orgId)).emit(RealtimeEvent.LeadChanged, { id: c.leadId });
}

class Permanent extends UnrecoverableError {} // 4xx from the site: BullMQ won't retry

async function syncLead(leadId: string) {
  const req = await buildSyncRequest(db, leadId, appUrl);
  if (!req) return { skipped: true };
  let res: Response;
  try {
    res = await fetch(req.url, { method: "POST", headers: signedHeaders(req.secret, req.body), body: req.body, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    await recordSyncResult(db, req, leadId, false, (err as Error).message);
    throw err; // retry
  }
  if (res.ok) {
    await recordSyncResult(db, req, leadId, true);
    return { ok: true };
  }
  const text = (await res.text().catch(() => "")).slice(0, 200);
  await recordSyncResult(db, req, leadId, false, `HTTP ${res.status} ${text}`);
  if (res.status >= 500 || res.status === 429 || res.status === 408) throw new Error(`site answered ${res.status}`);
  throw new Permanent(`site answered ${res.status}`); // 4xx: don't keep retrying
}

const leadsWorker = new Worker(
  QueueName.Leads,
  async (job) => {
    if (job.name === "tick") {
      const due = await processDueLeads(db);
      const fu = await processFollowUps(db);
      await runEffects(due);
      await runEffects(fu);
      if (due.processed) console.log(`[worker] reply limit: ${due.processed} lead(s) past limit`);
      return { due: due.processed };
    }
    if (job.name === "sync") {
      return await syncLead((job.data as LeadSyncJob).leadId);
    }
    return null;
  },
  { connection, concurrency: 5 },
);
leadsWorker.on("failed", (job, err) => {
  if (job?.name === "sync" && (job.attemptsMade >= (job.opts.attempts ?? 1) || err instanceof Permanent))
    logError("worker", "lead sync gave up", err, { jobId: job.id });
});
void leadsQueue.upsertJobScheduler("leads-tick", { every: 30_000 }, { name: "tick", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });

const shutdown = async () => {
  await leadsWorker.close();
  await worker.close();
  await connection.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
