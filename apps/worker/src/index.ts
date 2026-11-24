import { Queue, UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";
import webpush from "web-push";
import { Emitter } from "@socket.io/redis-emitter";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import nodemailer from "nodemailer";
import { firstUrl, inDnd, toPayloads } from "@connect/db/chat";
import { processTaskReminders } from "@connect/db/tasks";
import { fetchPreview } from "./unfurl";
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

  // 2. Web Push, to every device that turned on desktop notifications — not during the person's Do-not-disturb hours.
  let pushed = 0;
  const prefs = await db.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, n.organizationId), eq(schema.notificationPrefs.userId, n.userId)) });
  const status = await db.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, n.organizationId), eq(schema.memberStatus.userId, n.userId)) });
  const quiet = (inDnd(prefs) || status?.status === "dnd") && !n.kind.startsWith("lead."); // lead alerts always go through
  if (vapidOk && !quiet) {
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
  return { pushed, quiet };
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
  for (const e of fx.emits ?? []) if (e.rooms.length) emitter.to(e.rooms).emit(e.event, e.payload);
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
      // Task reminders (due in 1 h, overdue at 10:00 in each person's time zone) + overdue automations
      const tr = await processTaskReminders(db);
      for (const id of tr.notifications) await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
      for (const e of tr.emits) if (e.rooms.length) emitter.to(e.rooms).emit(e.event, e.payload);
      if (tr.soon || tr.overdue) console.log(`[worker] task reminders: ${tr.soon} due soon, ${tr.overdue} overdue`);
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

// ---------- Chat: link previews + "missed mentions" emails ----------
const chatQueue = new Queue(QueueName.Chat, { connection });
const mailer =
  process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_PASS !== "replace-with-app-password"
    ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 465), secure: Number(process.env.SMTP_PORT ?? 465) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
    : null;

async function unfurl(messageId: string) {
  const msg = await db.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!msg || msg.deletedAt) return { skipped: true };
  const url = firstUrl(msg.body);
  if (!url) return { skipped: true };
  const preview = await fetchPreview(url).catch(() => null);
  if (!preview) return { none: true };
  // Only if the message hasn't been edited to something else meanwhile
  const [updated] = await db
    .update(schema.messages)
    .set({ data: { ...(msg.data ?? {}), preview } })
    .where(and(eq(schema.messages.id, msg.id), eq(schema.messages.body, msg.body), isNull(schema.messages.deletedAt)))
    .returning();
  if (!updated) return { changed: true };
  const payload = await db.transaction(async (tx) => (await toPayloads(tx, [updated]))[0]);
  const members = await db.select({ userId: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, msg.conversationId));
  emitter.to(members.map((m) => rooms.user(m.userId))).emit(RealtimeEvent.ChatMessage, payload);
  return { ok: true };
}

/** One email per person with mentions / direct messages still unread after 2 hours (opt-in in Settings → Notifications). */
async function digest() {
  if (!mailer) return { skipped: "smtp" };
  const now = Date.now();
  const due = await db
    .select({ n: schema.notifications, email: schema.users.email, name: schema.users.name })
    .from(schema.notifications)
    .innerJoin(schema.notificationPrefs, and(eq(schema.notificationPrefs.userId, schema.notifications.userId), eq(schema.notificationPrefs.organizationId, schema.notifications.organizationId)))
    .innerJoin(schema.users, eq(schema.users.id, schema.notifications.userId))
    .where(
      and(
        eq(schema.notificationPrefs.emailMissed, true),
        inArray(schema.notifications.kind, ["chat.mention", "chat.dm"]),
        isNull(schema.notifications.readAt),
        isNull(schema.notifications.emailedAt),
        lte(schema.notifications.createdAt, new Date(now - 2 * 3600_000)),
        gte(schema.notifications.createdAt, new Date(now - 48 * 3600_000)),
      ),
    )
    .limit(500);
  const byUser = new Map<string, typeof due>();
  for (const d of due) byUser.set(d.n.userId, [...(byUser.get(d.n.userId) ?? []), d]);
  const appUrl = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  for (const [, items] of byUser) {
    const lines = items.slice(0, 20).map((i) => `• ${i.n.title}\n  ${i.n.body ?? ""}\n  ${appUrl}${i.n.url ?? ""}`);
    try {
      await mailer.sendMail({
        from: process.env.EMAIL_FROM ?? process.env.SMTP_USER,
        to: items[0]!.email,
        subject: `${items.length} unread ${items.length === 1 ? "message" : "messages"} for you on Connect`,
        text: `Hi ${items[0]!.name || ""},\n\nYou have unread mentions or direct messages:\n\n${lines.join("\n\n")}\n\nOpen Connect: ${appUrl}/chat\nTurn these emails off in Settings → Notifications.`,
      });
      await db.update(schema.notifications).set({ emailedAt: new Date() }).where(inArray(schema.notifications.id, items.map((i) => i.n.id)));
    } catch (err) {
      logError("worker", "digest email failed", err);
    }
  }
  return { users: byUser.size };
}

const chatWorker = new Worker(
  QueueName.Chat,
  async (job) => {
    if (job.name === "unfurl") return unfurl((job.data as { messageId: string }).messageId);
    if (job.name === "digest") return digest();
    return null;
  },
  { connection, concurrency: 4 },
);
chatWorker.on("failed", (job, err) => logError("worker", "chat job failed", err, { jobId: job?.id, name: job?.name }));
void chatQueue.upsertJobScheduler("chat-digest", { every: 5 * 60_000 }, { name: "digest", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });


const shutdown = async () => {
  await chatWorker.close();
  await leadsWorker.close();
  await worker.close();
  await connection.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
