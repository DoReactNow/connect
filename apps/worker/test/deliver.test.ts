import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { Redis } from "ioredis";
import { closeDb, getDb, schema } from "@connect/db";
import { devicePresenceKey, removeLiveDevice, setLiveDevice } from "@connect/shared";
import { deliverNotification, type DeliverDeps } from "../src/deliver";

const db = getDb();
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const run = Date.now().toString(36);
const orgId = `worg_${run}`;
const userId = `wu_${run}`;

let emitted: { room: string; event: string; payload: unknown }[] = [];
let webPushes: { endpoint: string; payload: string }[] = [];
let expoBatches: { to: string; title: string; kind: string }[][] = [];

function makeDeps(): DeliverDeps {
  return {
    db,
    redis,
    vapidOk: true,
    emitter: {
      to(room: string) {
        return {
          emit(event: string, payload: unknown) {
            emitted.push({ room, event, payload });
          },
        };
      },
    },
    async sendWebPush(sub, payload) {
      webPushes.push({ endpoint: sub.endpoint, payload });
    },
    async sendExpoPush(messages) {
      expoBatches.push(messages.map((m) => ({ to: m.to, title: m.title, kind: String(m.data.kind) })));
      return messages.map(() => ({ status: "ok" as const }));
    },
  };
}

async function createNote(kind: string, title = kind) {
  const [n] = await db
    .insert(schema.notifications)
    .values({ organizationId: orgId, userId, kind, title, body: "hello", priority: kind.startsWith("lead.") ? "high" : "normal", url: kind.startsWith("lead.") ? "/leads?id=11111111-1111-1111-1111-111111111111" : "/chat/22222222-2222-2222-2222-222222222222" })
    .returning();
  return n!.id;
}

before(async () => {
  await db.insert(schema.organizations).values({ id: orgId, name: "Worker Test", slug: `wt-${run}` });
  await db.insert(schema.users).values({ id: userId, name: "Ravi Test", email: `ravi-${run}@t.test` });
  await db.insert(schema.members).values({ id: `wm_${run}`, organizationId: orgId, userId, role: "member" });
  await db.insert(schema.pushSubscriptions).values([
    { userId, endpoint: `https://push.test/chrome-${run}`, p256dh: "k", auth: "a", userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0.0.0" },
    { userId, endpoint: `https://push.test/electron-${run}`, p256dh: "k", auth: "a", userAgent: "Mozilla/5.0 ConnectDesktop/0.3.5 Electron/45.4.1" },
    { userId, endpoint: `https://push.test/mobileweb-${run}`, p256dh: "k", auth: "a", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile Safari/604.1" },
  ]);
  // Phones only get pushes while the sign-in they registered with is live (P0-11)
  await db.insert(schema.sessions).values({ id: `ws_${run}`, userId, token: `wtok_${run}`, expiresAt: new Date(Date.now() + 864e5), activeOrganizationId: orgId });
  await db.insert(schema.mobileDevices).values({ userId, sessionId: `ws_${run}`, token: `ExponentPushToken[test-${run}]`, platform: "ios", deviceName: "Ravi iPhone" });
});

beforeEach(async () => {
  emitted = [];
  webPushes = [];
  expoBatches = [];
  await redis.del(devicePresenceKey(userId));
  await db.delete(schema.memberStatus).where(eq(schema.memberStatus.userId, userId));
  await db.delete(schema.notificationPrefs).where(eq(schema.notificationPrefs.userId, userId));
});

after(async () => {
  await redis.del(devicePresenceKey(userId));
  await db.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
  await db.delete(schema.users).where(eq(schema.users.id, userId));
  await redis.quit();
  await closeDb();
});

test("desktop app online beats all browsers and mobile for both chat and lead notifications", async () => {
  await setLiveDevice(redis, userId, "d1", { kind: "desktop", state: "online", seenAt: Date.now() });
  await setLiveDevice(redis, userId, "w1", { kind: "web_desktop", state: "online", seenAt: Date.now() });
  await setLiveDevice(redis, userId, "m1", { kind: "mobile", state: "online", seenAt: Date.now() });

  const chatId = await createNote("chat.dm", "New DM");
  const r1 = await deliverNotification(makeDeps(), chatId);
  assert.equal(r1.pushed, 0);
  assert.equal(r1.phones, 0);
  assert.equal(webPushes.length, 0);
  assert.equal(expoBatches.length, 0);
  assert.equal(emitted.length, 1);

  // Smart routing applies to leads too!
  const leadId = await createNote("lead.new", "New lead");
  const r2 = await deliverNotification(makeDeps(), leadId);
  assert.equal(r2.pushed, 0);
  assert.equal(r2.phones, 0);
  assert.equal(webPushes.length, 0);
  assert.equal(expoBatches.length, 0);
});

test("desktop app idle (screen locked / away) falls back to mobile phone", async () => {
  await setLiveDevice(redis, userId, "d1", { kind: "desktop", state: "idle", seenAt: Date.now() });

  const chatId = await createNote("chat.mention", "Mention");
  const r = await deliverNotification(makeDeps(), chatId);
  assert.equal(r.phones, 1);
  assert.equal(expoBatches.length, 1);
  // Desktop Chrome subscription is skipped while mobile takes over; only mobile web (if subscribed) gets Web Push
  assert.deepEqual(webPushes.map((w) => w.endpoint), [`https://push.test/mobileweb-${run}`]);
});

test("desktop app closed, laptop browser online -> sends Chrome Web Push (not Electron/mobileWeb), skips mobile", async () => {
  await setLiveDevice(redis, userId, "w1", { kind: "web_desktop", state: "online", seenAt: Date.now() });

  const id = await createNote("task.assigned", "Task assigned");
  const r = await deliverNotification(makeDeps(), id);
  assert.equal(r.phones, 0);
  assert.equal(expoBatches.length, 0);
  assert.deepEqual(webPushes.map((w) => w.endpoint), [`https://push.test/chrome-${run}`]);
});

test("laptop offline, only mobile app online in foreground -> still sends mobile Expo push", async () => {
  await setLiveDevice(redis, userId, "m1", { kind: "mobile", state: "online", seenAt: Date.now() });

  const id = await createNote("lead.assigned", "Lead assigned");
  const r = await deliverNotification(makeDeps(), id);
  assert.equal(r.phones, 1);
  assert.equal(expoBatches.length, 1);
});

test("DND silences normal notifications even when offline, but lead alerts still route smartly", async () => {
  await db.insert(schema.memberStatus).values({ organizationId: orgId, userId, status: "dnd" });

  // Offline + DND: normal chat suppressed
  const chatId = await createNote("chat.dm", "DM in DND");
  const r1 = await deliverNotification(makeDeps(), chatId);
  assert.equal(r1.quiet, true);
  assert.equal(r1.phones, 0);
  assert.equal(r1.pushed, 0);

  // Offline + DND: lead goes to mobile
  const leadId = await createNote("lead.missed", "Lead missed");
  const r2 = await deliverNotification(makeDeps(), leadId);
  assert.equal(r2.quiet, false);
  assert.equal(r2.phones, 1);

  // Desktop online + DND: lead goes to desktop, NOT mobile
  await setLiveDevice(redis, userId, "d1", { kind: "desktop", state: "online", seenAt: Date.now() });
  expoBatches = [];
  const leadId2 = await createNote("lead.warning", "Lead warning");
  const r3 = await deliverNotification(makeDeps(), leadId2);
  assert.equal(r3.phones, 0);
  assert.equal(expoBatches.length, 0);
  await removeLiveDevice(redis, userId, "d1");
});

test("already-read notification does not send web push or mobile Expo push", async () => {
  const chatId = await createNote("chat.dm", "Already read DM");
  await db.update(schema.notifications).set({ readAt: new Date() }).where(eq(schema.notifications.id, chatId));

  const r = await deliverNotification(makeDeps(), chatId);
  assert.equal(r.pushed, 0);
  assert.equal(r.phones, 0);
  assert.equal(webPushes.length, 0);
  assert.equal(expoBatches.length, 0);
  assert.equal(emitted.length, 0);
});

test("phone signed out (session ended) gets no lock-screen push and its token is gone", async () => {
  const sid = `ws2_${run}`;
  const token = `ExponentPushToken[gone-${run}]`;
  await db.insert(schema.sessions).values({ id: sid, userId, token: `wtok2_${run}`, expiresAt: new Date(Date.now() + 864e5) });
  await db.insert(schema.mobileDevices).values({ userId, sessionId: sid, token, platform: "android", deviceName: "Old phone" });
  await db.delete(schema.sessions).where(eq(schema.sessions.id, sid)); // "Sign out" on Devices
  assert.equal((await db.select().from(schema.mobileDevices).where(eq(schema.mobileDevices.token, token))).length, 0);

  // Expired (not yet deleted) session: no push to that phone either
  const sid3 = `ws3_${run}`;
  const token3 = `ExponentPushToken[expired-${run}]`;
  await db.insert(schema.sessions).values({ id: sid3, userId, token: `wtok3_${run}`, expiresAt: new Date(Date.now() - 1000) });
  await db.insert(schema.mobileDevices).values({ userId, sessionId: sid3, token: token3, platform: "android", deviceName: "Expired phone" });
  const id = await createNote("lead.new", "Lead");
  await deliverNotification(makeDeps(), id);
  assert.ok(expoBatches.flat().every((m) => m.to !== token3));
  await db.delete(schema.sessions).where(eq(schema.sessions.id, sid3));
});

