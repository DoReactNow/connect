import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import { Redis } from "ioredis";
import { listLiveDevices, RealtimeEvent } from "@connect/shared";
import { createRealtimeServer } from "../src/server";

const secret = "test-realtime-secret-for-devices-suite-32chars";
const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
const run = Date.now().toString(36);
const orgId = `rtorg_${run}`;

let srv: Awaited<ReturnType<typeof createRealtimeServer>>;
let port = 0;
let redis: Redis;

async function signToken(userId: string, dev: string, inv = false) {
  return new SignJWT({ org: orgId, dev, ...(inv ? { inv: true } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(secret));
}

/** Minimal Socket.IO v4 client over Node 22's native WebSocket (avoids extra test deps). */
function connectClient(token: string): Promise<{
  emit: (event: string, data?: unknown) => void;
  ack: <T>(event: string, data?: unknown) => Promise<T>;
  close: () => Promise<void>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    let ackId = 1;
    const pending = new Map<number, (val: unknown) => void>();
    let ready = false;
    ws.addEventListener("error", (e) => {
      if (!ready) reject(e);
    });
    ws.addEventListener("message", (ev) => {
      const msg = String(ev.data);
      if (msg === "2") return ws.send("3"); // Engine.IO ping/pong
      if (msg.startsWith("0")) {
        ws.send(`40${JSON.stringify({ token })}`);
        return;
      }
      if (msg.startsWith("42") && !ready && msg.includes(RealtimeEvent.Hello)) {
        ready = true;
        resolve({
          emit: (event, data) => ws.send(`42${JSON.stringify(data === undefined ? [event] : [event, data])}`),
          ack: <T,>(event: string, data?: unknown) =>
            new Promise<T>((res) => {
              const id = ackId++;
              pending.set(id, res as (v: unknown) => void);
              ws.send(`42${id}${JSON.stringify([event, data ?? null])}`);
            }),
          close: () =>
            new Promise<void>((res) => {
              if (ws.readyState === WebSocket.CLOSED) return res();
              ws.addEventListener("close", () => res(), { once: true });
              ws.close();
            }),
        });
        return;
      }
      if (msg.startsWith("43")) {
        const m = /^43(\d+)([\s\S]*)$/.exec(msg);
        if (m) {
          const fn = pending.get(Number(m[1]));
          if (fn) {
            pending.delete(Number(m[1]));
            const arr = JSON.parse(m[2]!) as unknown[];
            fn(arr[0]);
          }
        }
      }
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  redis = new Redis(redisUrl);
  srv = await createRealtimeServer({ redisUrl, secret, corsOrigin: "*", heartbeatMs: 1000 });
  await new Promise<void>((resolve) => srv.http.listen(0, "127.0.0.1", resolve));
  const addr = srv.http.address();
  port = typeof addr === "object" && addr ? addr.port : 0;
});

after(async () => {
  await srv.close();
  await redis.quit();
});

test("realtime records device kind & online/idle state in Redis and cleans up on disconnect", async () => {
  const userId = `rtu_1_${run}`;
  const desktop = await connectClient(await signToken(userId, "desktop"));
  const browser = await connectClient(await signToken(userId, "web_desktop"));
  const phone = await connectClient(await signToken(userId, "mobile"));

  await wait(50);
  let devices = await listLiveDevices(redis, userId);
  assert.equal(devices.length, 3);
  assert.ok(devices.some((d) => d.kind === "desktop" && d.state === "online"));
  assert.ok(devices.some((d) => d.kind === "web_desktop" && d.state === "online"));
  assert.ok(devices.some((d) => d.kind === "mobile" && d.state === "online"));

  // Desktop locks screen -> idle
  desktop.emit(RealtimeEvent.PresenceSet, { state: "idle" });
  await wait(50);
  devices = await listLiveDevices(redis, userId);
  assert.equal(devices.find((d) => d.kind === "desktop")?.state, "idle");
  assert.equal(devices.find((d) => d.kind === "web_desktop")?.state, "online");

  // Desktop disconnects -> removed from Redis immediately
  await desktop.close();
  await wait(50);
  devices = await listLiveDevices(redis, userId);
  assert.equal(devices.length, 2);
  assert.ok(!devices.some((d) => d.kind === "desktop"));

  await browser.close();
  await phone.close();
  await wait(50);
  assert.equal((await listLiveDevices(redis, userId)).length, 0);
});

test("invisible user still records real device state in Redis for notification routing", async () => {
  const userId = `rtu_inv_${run}`;
  const peerId = `rtu_peer_${run}`;
  const peer = await connectClient(await signToken(peerId, "web_desktop"));
  const invDesktop = await connectClient(await signToken(userId, "desktop", true));

  await wait(50);
  // Teammate sees invisible user as offline
  const seen = await peer.ack<Record<string, string>>(RealtimeEvent.PresenceList);
  assert.equal(seen[userId], undefined);

  // Worker routing still sees desktop is connected & online in Redis
  const devices = await listLiveDevices(redis, userId);
  assert.equal(devices.length, 1);
  assert.equal(devices[0]!.kind, "desktop");
  assert.equal(devices[0]!.state, "online");

  await invDesktop.close();
  await peer.close();
});
