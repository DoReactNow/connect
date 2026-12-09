import { and, eq, isNull, sql } from "drizzle-orm";
import { schema, withOrg, type Db } from "@connect/db";
import { inDnd, unreadBadge } from "@connect/db/chat";
import { pushAllowed } from "@connect/db/people";
import {
  decidePushTargets,
  listLiveDevices,
  logError,
  RealtimeEvent,
  rooms,
  shouldDeliverWebPush,
  type NotificationPayload,
  type RedisHashClient,
} from "@connect/shared";

export interface ExpoPushMessage {
  to: string;
  title: string;
  body?: string;
  data: { id: string; kind: string; url: string | null; orgId: string | null };
  sound: string;
  priority: "high" | "default";
  channelId: string;
  categoryId?: string;
  interruptionLevel: "time-sensitive" | "active";
  ttl: number;
  badge?: number;
}

export interface ExpoPushTicket {
  status: string;
  message?: string;
  details?: { error?: string };
}

export interface DeliverDeps {
  db: Db;
  redis: RedisHashClient;
  emitter: { to(room: string): { emit(event: string, payload: unknown): void } };
  vapidOk: boolean;
  sendWebPush: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, opts: { TTL: number; urgency: "high" | "normal" }) => Promise<unknown>;
  sendExpoPush: (messages: ExpoPushMessage[]) => Promise<ExpoPushTicket[]>;
}

/** App-icon number: unread direct messages + @mentions across all the person's organisations (null if it can't be counted). */
async function iconBadge(db: Db, userId: string): Promise<number | null> {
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

async function pushToPhones(
  deps: DeliverDeps,
  userId: string,
  p: NotificationPayload,
  devices: (typeof schema.mobileDevices.$inferSelect)[],
  orgId: string | null,
) {
  if (!devices.length) return 0;
  const lead = p.kind.startsWith("lead.");
  const badge = await iconBadge(deps.db, userId);
  const messages: ExpoPushMessage[] = devices.map((d) => ({
    to: d.token,
    title: p.title,
    body: p.body ?? undefined,
    // orgId: the phone switches to this organisation before opening the link or replying
    data: { id: p.id, kind: p.kind, url: p.url, orgId },
    sound: "default",
    priority: p.priority === "high" || lead ? "high" : "default",
    channelId: lead ? "leads" : "default",
    // Lock-screen buttons (design MLock / MLeadPush), registered by the app in src/lib/push.ts:
    categoryId: lead && /^\/leads\?id=/.test(p.url ?? "") ? "lead" : p.kind.startsWith("chat.") && /^\/chat\//.test(p.url ?? "") ? "chat" : p.kind === "task.assigned" && /[?&]t=/.test(p.url ?? "") ? "task" : undefined,
    interruptionLevel: lead ? "time-sensitive" : "active",
    ttl: 60 * 60,
    ...(badge != null ? { badge } : {}),
  }));
  try {
    const tickets = await deps.sendExpoPush(messages);
    let ok = 0;
    for (const [i, t] of tickets.entries()) {
      const d = devices[i]!;
      if (t.status === "ok") {
        ok++;
        await deps.db.update(schema.mobileDevices).set({ lastSuccessAt: new Date(), lastError: null }).where(eq(schema.mobileDevices.id, d.id));
      } else if (t.details?.error === "DeviceNotRegistered") {
        await deps.db.delete(schema.mobileDevices).where(eq(schema.mobileDevices.id, d.id));
      } else {
        await deps.db.update(schema.mobileDevices).set({ lastError: (t.message ?? t.details?.error ?? "error").slice(0, 300) }).where(eq(schema.mobileDevices.id, d.id));
      }
    }
    return ok;
  } catch (err) {
    logError("worker", "phone push failed", err, { userId });
    return 0;
  }
}

export async function deliverNotification(deps: DeliverDeps, notificationId: string) {
  const n = await deps.db.query.notifications.findFirst({ where: eq(schema.notifications.id, notificationId) });
  if (!n) return { skipped: "not found" as const };
  if (n.readAt) return { skipped: "already read" as const, pushed: 0, phones: 0 };

  const payload: NotificationPayload = {
    id: n.id,
    kind: n.kind,
    priority: n.priority as NotificationPayload["priority"],
    title: n.title,
    body: n.body,
    url: n.url,
    createdAt: n.createdAt.toISOString(),
  };

  // 1. Live, to every open tab/app of this user (updates badges, bells, and desktop app native banner).
  deps.emitter.to(rooms.user(n.userId)).emit(RealtimeEvent.NotificationNew, payload);

  const [prefs, status, subs, phonesList, liveDevices] = await Promise.all([
    deps.db.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, n.organizationId), eq(schema.notificationPrefs.userId, n.userId)) }),
    deps.db.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, n.organizationId), eq(schema.memberStatus.userId, n.userId)) }),
    deps.db.query.pushSubscriptions.findMany({ where: eq(schema.pushSubscriptions.userId, n.userId) }),
    // Only phones whose sign-in is still live: expired sessions stay in the table until touched, and a phone signed
    // out that way must not keep showing previews on the lock screen. Older rows (no session) need any live sign-in.
    deps.db
      .select()
      .from(schema.mobileDevices)
      .where(
        and(
          eq(schema.mobileDevices.userId, n.userId),
          sql`exists (select 1 from sessions s where s.user_id = ${n.userId} and s.expires_at > now() and (${schema.mobileDevices.sessionId} is null or s.id = ${schema.mobileDevices.sessionId}))`,
        ),
      ),
    listLiveDevices(deps.redis, n.userId).catch((err) => {
      logError("worker", "live devices lookup failed", err, { userId: n.userId });
      return [];
    }),
  ]);

  const dndOn = status?.status === "dnd" && !(status.statusExpiresAt && status.statusExpiresAt.getTime() < Date.now());
  const quiet = (inDnd(prefs) || dndOn) && !n.kind.startsWith("lead.");
  const decision = decidePushTargets({
    liveDevices,
    quiet,
    allowDesktopPref: pushAllowed(prefs, n.kind, "desktop"),
    allowMobilePref: pushAllowed(prefs, n.kind, "mobile"),
    hasMobileDevices: phonesList.length > 0,
  });

  // 2. Web Push (respects desktop app priority and device routing).
  let pushed = 0;
  if (deps.vapidOk && decision.webPushScope !== "none") {
    for (const s of subs) {
      if (!shouldDeliverWebPush(decision.webPushScope, s.userAgent)) continue;
      try {
        await deps.sendWebPush(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60, urgency: n.priority === "high" ? "high" : "normal" },
        );
        pushed++;
        await deps.db.update(schema.pushSubscriptions).set({ lastSuccessAt: new Date() }).where(eq(schema.pushSubscriptions.id, s.id));
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await deps.db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id));
        } else {
          logError("worker", "web push failed", err, { subscriptionId: s.id, statusCode: code });
        }
      }
    }
  }

  // 3. Phone app (Expo push → APNs / FCM): sent only when no laptop/desktop device is online.
  const phones = decision.sendMobilePush ? await pushToPhones(deps, n.userId, payload, phonesList, n.organizationId ?? null) : 0;
  return { pushed, phones, quiet, route: decision.reason };
}

