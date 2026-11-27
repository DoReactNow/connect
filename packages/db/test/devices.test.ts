import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyClientDevice,
  decidePushTargets,
  devicePresenceKey,
  isDesktopAppUa,
  isMobileWebUa,
  listLiveDevices,
  parseLiveDevices,
  removeLiveDevice,
  setLiveDevice,
  shouldDeliverWebPush,
  type LiveDeviceRecord,
  type RedisHashClient,
} from "@connect/shared";

function memoryRedis(): RedisHashClient {
  const store = new Map<string, Map<string, string>>();
  return {
    async hset(key, field, value) {
      let h = store.get(key);
      if (!h) store.set(key, (h = new Map()));
      h.set(field, value);
      return 1;
    },
    async hdel(key, ...fields) {
      const h = store.get(key);
      if (!h) return 0;
      let n = 0;
      for (const f of fields) if (h.delete(f)) n++;
      return n;
    },
    async hgetall(key) {
      const h = store.get(key);
      return h ? Object.fromEntries(h.entries()) : {};
    },
    async expire() {
      return 1;
    },
  };
}

test("classifyClientDevice detects desktop app, mobile app, mobile browser, and desktop browser", () => {
  // Desktop Electron UA contains "Connect/..." so desktop MUST win over mobile UA check
  assert.equal(classifyClientDevice({ userAgent: "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Connect/0.3.5 ConnectDesktop/0.3.5 Electron/45.4.1" }), "desktop");
  assert.equal(classifyClientDevice({ client: "desktop", userAgent: "Mozilla/5.0 Chrome/131.0" }), "desktop");
  assert.equal(classifyClientDevice({ client: "mobile", userAgent: "okhttp/4.12.0" }), "mobile");
  assert.equal(classifyClientDevice({ userAgent: "Connect/1.0.0 CFNetwork/1496 Darwin/23.5.0" }), "mobile");
  assert.equal(classifyClientDevice({ userAgent: "okhttp/4.12.0" }), "mobile");
  assert.equal(classifyClientDevice({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" }), "web_mobile");
  assert.equal(classifyClientDevice({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36" }), "web_mobile");
  assert.equal(classifyClientDevice({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36" }), "web_desktop");
  assert.equal(classifyClientDevice({ userAgent: null }), "web_desktop");
});

test("UA helpers distinguish Electron desktop app and mobile browsers", () => {
  assert.equal(isDesktopAppUa("Mozilla/5.0 ConnectDesktop/0.3.5"), true);
  assert.equal(isDesktopAppUa("Mozilla/5.0 Electron/45.4.1"), true);
  assert.equal(isDesktopAppUa("Mozilla/5.0 Chrome/130.0"), false);
  assert.equal(isMobileWebUa("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148 Safari/604.1"), true);
  assert.equal(isMobileWebUa("Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36"), true);
  assert.equal(isMobileWebUa("Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36"), false);
});

test("decidePushTargets: desktop app online has priority over all browsers and mobile", () => {
  const devices: LiveDeviceRecord[] = [
    { kind: "desktop", state: "online", seenAt: 1000 },
    { kind: "web_desktop", state: "online", seenAt: 1000 },
    { kind: "mobile", state: "online", seenAt: 1000 },
  ];
  const d = decidePushTargets({ liveDevices: devices, quiet: false, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: true });
  assert.equal(d.webPushScope, "none");
  assert.equal(d.sendMobilePush, false);
  assert.equal(d.reason, "desktop_online");
});

test("decidePushTargets: desktop app idle + no online laptop browser falls back to mobile", () => {
  const devices: LiveDeviceRecord[] = [
    { kind: "desktop", state: "idle", seenAt: 1000 },
    { kind: "web_desktop", state: "idle", seenAt: 1000 },
    { kind: "mobile", state: "idle", seenAt: 1000 },
  ];
  const d = decidePushTargets({ liveDevices: devices, quiet: false, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: true });
  assert.equal(d.sendMobilePush, true);
  assert.equal(d.webPushScope, "mobile_web_only");
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/130.0"), false);
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile Safari/604.1"), true);
});

test("decidePushTargets: laptop A desktop idle, laptop B desktop online -> laptop B wins, mobile skipped", () => {
  const devices: LiveDeviceRecord[] = [
    { kind: "desktop", state: "idle", seenAt: 1000 },
    { kind: "desktop", state: "online", seenAt: 1000 },
    { kind: "mobile", state: "online", seenAt: 1000 },
  ];
  const d = decidePushTargets({ liveDevices: devices, quiet: false, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: true });
  assert.equal(d.webPushScope, "none");
  assert.equal(d.sendMobilePush, false);
});

test("decidePushTargets: desktop offline, laptop browser online -> web_desktop Web Push sent, mobile skipped", () => {
  const devices: LiveDeviceRecord[] = [
    { kind: "web_desktop", state: "online", seenAt: 1000 },
    { kind: "mobile", state: "online", seenAt: 1000 },
  ];
  const d = decidePushTargets({ liveDevices: devices, quiet: false, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: true });
  assert.equal(d.webPushScope, "web_desktop_only");
  assert.equal(d.sendMobilePush, false);
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0"), true);
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 ConnectDesktop/0.3.5 Electron/45.4.1"), false);
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 (iPhone) Mobile Safari/604.1"), false);
});

test("decidePushTargets: mobile app foreground or mobile browser online NEVER suppresses mobile push", () => {
  const devices: LiveDeviceRecord[] = [
    { kind: "mobile", state: "online", seenAt: 1000 },
    { kind: "web_mobile", state: "online", seenAt: 1000 },
  ];
  const d = decidePushTargets({ liveDevices: devices, quiet: false, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: true });
  assert.equal(d.sendMobilePush, true);
  assert.equal(d.webPushScope, "mobile_web_only");
});

test("decidePushTargets: no mobile devices registered -> closed laptop browser Web Push still delivers", () => {
  const d = decidePushTargets({ liveDevices: [], quiet: false, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: false });
  assert.equal(d.sendMobilePush, false);
  assert.equal(d.webPushScope, "all");
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0"), true);
  assert.equal(shouldDeliverWebPush(d.webPushScope, "Mozilla/5.0 ConnectDesktop/0.3.5"), false);
});

test("decidePushTargets: quiet hours and per-device prefs are always respected", () => {
  const quiet = decidePushTargets({ liveDevices: [], quiet: true, allowDesktopPref: true, allowMobilePref: true, hasMobileDevices: true });
  assert.equal(quiet.sendMobilePush, false);
  assert.equal(quiet.webPushScope, "none");

  const mobileOff = decidePushTargets({ liveDevices: [], quiet: false, allowDesktopPref: true, allowMobilePref: false, hasMobileDevices: true });
  assert.equal(mobileOff.sendMobilePush, false);
  assert.equal(mobileOff.webPushScope, "mobile_web_only");

  const desktopOff = decidePushTargets({
    liveDevices: [{ kind: "web_desktop", state: "online", seenAt: 1000 }],
    quiet: false,
    allowDesktopPref: false,
    allowMobilePref: true,
    hasMobileDevices: true,
  });
  assert.equal(desktopOff.webPushScope, "none");
  assert.equal(desktopOff.sendMobilePush, false);
});

test("parseLiveDevices & Redis hash helpers ignore stale/corrupt records and remove disconnected sockets", async () => {
  const now = 1_000_000;
  const parsed = parseLiveDevices(
    {
      s1: JSON.stringify({ kind: "desktop", state: "online", seenAt: now - 10_000 }),
      s2: JSON.stringify({ kind: "desktop", state: "online", seenAt: now - 120_000 }), // stale (>90s)
      s3: "not-json",
      s4: JSON.stringify({ kind: "bogus", state: "online", seenAt: now }),
    },
    now,
  );
  assert.deepEqual(parsed, [{ kind: "desktop", state: "online", seenAt: now - 10_000 }]);

  const redis = memoryRedis();
  assert.equal(devicePresenceKey("u1"), "rt:devices:u1");
  await setLiveDevice(redis, "u1", "sockA", { kind: "desktop", state: "online", seenAt: now });
  await setLiveDevice(redis, "u1", "sockB", { kind: "mobile", state: "online", seenAt: now });
  assert.equal((await listLiveDevices(redis, "u1", now)).length, 2);
  await setLiveDevice(redis, "u1", "sockA", { kind: "desktop", state: "idle", seenAt: now + 1000 });
  const afterIdle = await listLiveDevices(redis, "u1", now + 1000);
  assert.equal(afterIdle.find((d) => d.kind === "desktop")?.state, "idle");
  await removeLiveDevice(redis, "u1", "sockA");
  const afterRemove = await listLiveDevices(redis, "u1", now + 1000);
  assert.deepEqual(afterRemove.map((d) => d.kind), ["mobile"]);
});

