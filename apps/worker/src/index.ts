import { Queue, UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";
import webpush from "web-push";
import { Emitter } from "@socket.io/redis-emitter";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import nodemailer from "nodemailer";
import { firstUrl, inDnd, processMessageReminders, processScheduledMessages, toPayloads, unreadBadge } from "@connect/db/chat";
import { processTaskReminders } from "@connect/db/tasks";
import { fetchPreview } from "./unfurl";
import { startExportWorker } from "./export";
import { deliverDue, pruneDeliveries } from "@connect/db/integrations";
import { issueDueInvoices } from "@connect/db/billing";
import { runDailyDigests } from "@connect/db/home/digest";
import { getDb, schema, withOrg } from "@connect/db";
import { eraseOverdueDeletions, pushAllowed } from "@connect/db/people";
import { buildSyncRequest, processDueLeads, processFollowUps, processReplyWarnings, recordSyncResult, signedHeaders, type Effects } from "@connect/db/leads";
import { emailFrom, escapeHtml, renderEmail } from "@connect/shared/email";
import {
  GIPHY_MEDIA_RE,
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
  // Do not disturb with a "clear after" time (the phone's "Pause notifications for 1 hour") stops silencing once it passes.
  const dndOn = status?.status === "dnd" && !(status.statusExpiresAt && status.statusExpiresAt.getTime() < Date.now());
  const quiet = (inDnd(prefs) || dndOn) && !n.kind.startsWith("lead."); // lead alerts always go through
  if (vapidOk && !quiet && pushAllowed(prefs, n.kind, "desktop")) {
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
  // 3. Phone app (Phase 4): Expo push service → Apple / Google. Same quiet rules; lead alerts always go through.
  let phones = 0;
  if (!quiet && pushAllowed(prefs, n.kind, "mobile")) phones = await pushToPhones(n.userId, payload); // Settings → Notifications → Mobile column
  return { pushed, phones, quiet };
}

/** App-icon number: unread direct messages + @mentions across all the person's organisations (null if it can't be counted). */
async function iconBadge(userId: string): Promise<number | null> {
  try {
    const orgs = await db.select({ id: schema.members.organizationId }).from(schema.members).where(and(eq(schema.members.userId, userId), isNull(schema.members.deactivatedAt)));
    let n = 0;
    for (const o of orgs.slice(0, 20)) n += await withOrg(o.id, (tx) => unreadBadge(tx, o.id, userId));
    return n;
  } catch (err) {
    logError("worker", "icon badge count failed", err, { userId });
    return null;
  }
}

/** Send to every phone the person is signed in on. Lead alerts get Open / Call buttons (category "lead"). */
async function pushToPhones(userId: string, p: NotificationPayload) {
  const devices = await db.query.mobileDevices.findMany({ where: eq(schema.mobileDevices.userId, userId) });
  if (!devices.length) return 0;
  const lead = p.kind.startsWith("lead.");
  const badge = await iconBadge(userId);
  const messages = devices.map((d) => ({
    to: d.token,
    title: p.title,
    body: p.body ?? undefined,
    data: { id: p.id, kind: p.kind, url: p.url },
    sound: "default",
    priority: p.priority === "high" || lead ? "high" : "default",
    channelId: lead ? "leads" : "default",
    // Lock-screen buttons (design MLock / MLeadPush), registered by the app in src/lib/push.ts:
    // lead → Open lead / Call; chat → Reply (typed) / Mark read; new task → Accept / Open.
    categoryId: lead && /^\/leads\?id=/.test(p.url ?? "") ? "lead" : p.kind.startsWith("chat.") && /^\/chat\//.test(p.url ?? "") ? "chat" : p.kind === "task.assigned" && /[?&]t=/.test(p.url ?? "") ? "task" : undefined,
    interruptionLevel: lead ? "time-sensitive" : "active",
    ttl: 60 * 60,
    ...(badge != null ? { badge } : {}), // number on the app icon (iPhone; most Android launchers show it too)
  }));
  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(messages),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { status: string; message?: string; details?: { error?: string } }[]; errors?: unknown };
    if (!res.ok) throw new Error(`Expo push ${res.status}: ${JSON.stringify(json.errors ?? json).slice(0, 300)}`);
    let ok = 0;
    for (const [i, t] of (json.data ?? []).entries()) {
      const d = devices[i]!;
      if (t.status === "ok") {
        ok++;
        await db.update(schema.mobileDevices).set({ lastSuccessAt: new Date(), lastError: null }).where(eq(schema.mobileDevices.id, d.id));
      } else if (t.details?.error === "DeviceNotRegistered") {
        await db.delete(schema.mobileDevices).where(eq(schema.mobileDevices.id, d.id)); // app removed / token expired
      } else {
        await db.update(schema.mobileDevices).set({ lastError: (t.message ?? t.details?.error ?? "error").slice(0, 300) }).where(eq(schema.mobileDevices.id, d.id));
      }
    }
    return ok;
  } catch (err) {
    logError("worker", "phone push failed", err, { userId });
    return 0;
  }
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
  // Demo leads (seed) must never reach the real websites
  const l = await db.query.leads.findFirst({ where: eq(schema.leads.id, leadId), columns: { externalId: true } });
  if (l?.externalId?.startsWith("seed-")) return { skipped: "demo lead" };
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
      const warn = await processReplyWarnings(db); // "5 min left to reply" to the person the lead is with
      const fu = await processFollowUps(db);
      await runEffects(due);
      await runEffects(warn);
      await runEffects(fu);
      // Task reminders (due in 1 h, overdue at 10:00 in each person's time zone) + overdue automations
      const tr = await processTaskReminders(db);
      for (const id of tr.notifications) await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
      for (const e of tr.emits) if (e.rooms.length) emitter.to(e.rooms).emit(e.event, e.payload);
      // "Remind me about this message": only the person who set it; skipped if the message is gone or they lost access
      const mr = await processMessageReminders(db);
      for (const id of mr.notifications) await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
      if (mr.sent || mr.skipped) console.log(`[worker] message reminders: ${mr.sent} sent, ${mr.skipped} skipped`);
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
  if (GIPHY_MEDIA_RE.test(msg.body.trim())) return { skipped: "gif" }; // GIF messages show the picture itself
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
      const first = (items[0]!.name || "").split(" ")[0] ?? "";
      await mailer.sendMail({
        from: emailFrom(),
        to: items[0]!.email,
        subject: `${items.length} unread ${items.length === 1 ? "message" : "messages"} for you on Connect`,
        text: `Hi ${items[0]!.name || ""},\n\nYou have unread mentions or direct messages:\n\n${lines.join("\n\n")}\n\nOpen Connect: ${appUrl}/chat\nTurn these emails off in Settings → Notifications.`,
        html: renderEmail({
          preheader: `${items.length} unread ${items.length === 1 ? "message" : "messages"} waiting for you`,
          heading: `${items.length} unread ${items.length === 1 ? "message" : "messages"}`,
          intro: `Hi ${escapeHtml(first)}, these mentions and direct messages are waiting for you:<br><br>${items
            .slice(0, 10)
            .map((i) => `<div style="margin:0 0 12px;padding:10px 12px;border:1px solid #E6E8EF;border-radius:10px"><strong>${escapeHtml(i.n.title)}</strong>${i.n.body ? `<br><span style="color:#5A6275">${escapeHtml(i.n.body)}</span>` : ""}</div>`)
            .join("")}`,
          button: { label: "Open Connect", url: `${appUrl}/chat` },
          reason: "You get this when messages stay unread for 2 hours. Turn it off in Settings → Notifications.",
        }, appUrl),
      });
      await db.update(schema.notifications).set({ emailedAt: new Date() }).where(inArray(schema.notifications.id, items.map((i) => i.n.id)));
    } catch (err) {
      logError("worker", "digest email failed", err);
    }
  }
  return { users: byUser.size };
}

/** Home → Daily digest: weekdays 9:00 in each person's time zone (packages/db/src/home/digest.ts). */
async function dailyDigest() {
  const appUrl = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  const { notificationIds, emails } = await runDailyDigests(db, appUrl);
  for (const id of notificationIds) await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
  let sent = 0;
  if (mailer)
    for (const e of emails) {
      try {
        await mailer.sendMail({
          from: emailFrom(),
          to: e.email,
          subject: `Your Connect digest: ${e.content.body}`,
          text: e.content.text,
          html: renderEmail({ preheader: e.content.body, heading: "Your daily digest", intro: escapeHtml(e.content.text).replace(/\n/g, "<br>"), button: { label: "Open Connect", url: appUrl }, reason: "You chose a daily digest by email. Change it on Home → Daily digest." }, appUrl),
        });
        sent++;
      } catch (err) {
        logError("worker", "daily digest email failed", err, { userId: e.userId });
      }
    }
  return { inApp: notificationIds.length, emails: sent };
}

/**
 * Scheduled send (R2-1): post every due message as its author, like a normal send (live update, pushes, link
 * previews). Not a member any more → not posted, marked failed, and the author gets a notification.
 */
async function scheduledSend() {
  const r = await processScheduledMessages(db);
  for (const id of r.notifications) await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
  for (const e of r.emits) if (e.rooms.length) emitter.to(e.rooms).emit(e.event, e.payload);
  for (const messageId of r.unfurl) await chatQueue.add("unfurl", { messageId }, { attempts: 2, backoff: { type: "fixed", delay: 5000 }, removeOnComplete: 200, removeOnFail: 200 });
  if (r.sent || r.failed) console.log(`[worker] scheduled messages: ${r.sent} sent, ${r.failed} failed`);
  return { sent: r.sent, failed: r.failed };
}

const chatWorker = new Worker(
  QueueName.Chat,
  async (job) => {
    if (job.name === "unfurl") return unfurl((job.data as { messageId: string }).messageId);
    if (job.name === "scheduled-send") return scheduledSend();
    if (job.name === "digest") return digest();
    if (job.name === "daily-digest") return dailyDigest();
    return null;
  },
  { connection, concurrency: 4 },
);
chatWorker.on("failed", (job, err) => logError("worker", "chat job failed", err, { jobId: job?.id, name: job?.name }));
void chatQueue.upsertJobScheduler("chat-digest", { every: 5 * 60_000 }, { name: "digest", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });
void chatQueue.upsertJobScheduler("scheduled-send", { every: 30_000 }, { name: "scheduled-send", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });
void chatQueue.upsertJobScheduler("daily-digest", { every: 5 * 60_000 }, { name: "daily-digest", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });

// Phase 6 integrations: outgoing webhooks (outbox) every 15 s; GST invoices for last month, checked daily.
const integrationsQueue = new Queue(QueueName.Integrations, { connection });
const integrationsWorker = new Worker(
  QueueName.Integrations,
  async (job) => {
    const db = getDb();
    if (job.name === "deliver") {
      while ((await deliverDue(db)) === 25); // keep going while there's a full batch
      if (new Date().getUTCMinutes() === 0) await pruneDeliveries(db);
    }
    if (job.name === "invoices") {
      const r = await issueDueInvoices(db);
      if (r.issued.length) console.log(JSON.stringify({ level: "info", service: "worker", message: "invoices issued", month: r.month, count: r.issued.length }));
    }
    if (job.name === "erase-deletions") {
      // "Delete my account" requests no admin finished within 30 days
      const n = await eraseOverdueDeletions(db);
      if (n) console.log(JSON.stringify({ level: "info", service: "worker", message: "personal data erased after 30 days", count: n }));
    }
    return null;
  },
  { connection, concurrency: 1 },
);
integrationsWorker.on("failed", (job, err) => logError("worker", "integrations job failed", err, { jobId: job?.id, name: job?.name }));
void integrationsQueue.upsertJobScheduler("webhooks-deliver", { every: 15_000 }, { name: "deliver", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });
void integrationsQueue.upsertJobScheduler("erase-deletions-daily", { pattern: "45 3 * * *", tz: "Asia/Kolkata" }, { name: "erase-deletions", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });
void integrationsQueue.upsertJobScheduler("invoices-daily", { pattern: "30 3 * * *", tz: "Asia/Kolkata" }, { name: "invoices", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });

// Round 2: Settings → Export → "Export everything" (ZIP into file storage, link valid 7 days) — ./export.ts
const exportWorker = startExportWorker(connection, async (id) => void (await notifyQueue.add("deliver", { notificationId: id }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 })));

const shutdown = async () => {
  await exportWorker.close();
  await integrationsWorker.close();
  await chatWorker.close();
  await leadsWorker.close();
  await worker.close();
  await connection.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
