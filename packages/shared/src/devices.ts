/**
 * Smart multi-device notification routing shared by web, realtime, and worker.
 * Pure functions + a minimal Redis hash interface (no Node-only imports so web/mobile/edge bundles stay clean).
 */

export const DEVICE_KINDS = ["desktop", "web_desktop", "web_mobile", "mobile"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];
export type DevicePresenceState = "online" | "idle";

export interface LiveDeviceRecord {
  kind: DeviceKind;
  state: DevicePresenceState;
  seenAt: number;
}

export const DEVICE_PRESENCE_TTL_SEC = 90;
export const DEVICE_PRESENCE_TTL_MS = DEVICE_PRESENCE_TTL_SEC * 1000;

export function isDeviceKind(v: unknown): v is DeviceKind {
  return typeof v === "string" && (DEVICE_KINDS as readonly string[]).includes(v);
}

/** Electron desktop shell UA (check before mobile UA because desktop UA includes "Connect/x.y.z"). */
export function isDesktopAppUa(ua: string | null | undefined): boolean {
  return Boolean(ua && /Electron\/|ConnectDesktop\//.test(ua));
}

/** Mobile browser UA (iPhone/iPad/Android web browsers, not the native phone app). */
export function isMobileWebUa(ua: string | null | undefined): boolean {
  if (!ua || isDesktopAppUa(ua)) return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/** Classify a connecting client into desktop app, desktop browser, mobile browser, or native mobile app. */
export function classifyClientDevice(opts: { client?: string | null; userAgent?: string | null }): DeviceKind {
  const ua = opts.userAgent ?? "";
  if (opts.client === "desktop" || isDesktopAppUa(ua)) return "desktop";
  if (opts.client === "mobile" || /expo|okhttp|CFNetwork|Connect\//i.test(ua)) return "mobile";
  if (isMobileWebUa(ua)) return "web_mobile";
  return "web_desktop";
}

export const devicePresenceKey = (userId: string) => `rt:devices:${userId}`;

export interface RedisHashClient {
  hset(key: string, field: string, value: string): Promise<unknown>;
  hdel(key: string, ...fields: string[]): Promise<unknown>;
  hgetall(key: string): Promise<Record<string, string>>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export async function setLiveDevice(
  redis: RedisHashClient,
  userId: string,
  socketId: string,
  record: LiveDeviceRecord,
  ttlSec = DEVICE_PRESENCE_TTL_SEC,
): Promise<void> {
  const key = devicePresenceKey(userId);
  await redis.hset(key, socketId, JSON.stringify(record));
  await redis.expire(key, ttlSec);
}

export async function removeLiveDevice(redis: RedisHashClient, userId: string, socketId: string): Promise<void> {
  await redis.hdel(devicePresenceKey(userId), socketId);
}

export function parseLiveDevices(
  raw: Record<string, string> | null | undefined,
  now = Date.now(),
  ttlMs = DEVICE_PRESENCE_TTL_MS,
): LiveDeviceRecord[] {
  if (!raw) return [];
  const out: LiveDeviceRecord[] = [];
  for (const val of Object.values(raw)) {
    try {
      const p = JSON.parse(val) as Partial<LiveDeviceRecord>;
      if (!isDeviceKind(p.kind)) continue;
      if (p.state !== "online" && p.state !== "idle") continue;
      if (typeof p.seenAt !== "number" || now - p.seenAt > ttlMs) continue;
      out.push({ kind: p.kind, state: p.state, seenAt: p.seenAt });
    } catch {
      // Ignore malformed entries
    }
  }
  return out;
}

export async function listLiveDevices(redis: RedisHashClient, userId: string, now = Date.now()): Promise<LiveDeviceRecord[]> {
  const raw = await redis.hgetall(devicePresenceKey(userId));
  return parseLiveDevices(raw, now);
}

export type WebPushScope = "none" | "all" | "web_desktop_only" | "mobile_web_only";

export interface PushTargetDecision {
  webPushScope: WebPushScope;
  sendMobilePush: boolean;
  reason: "quiet" | "desktop_online" | "web_desktop_online" | "mobile_fallback";
}

/**
 * Decide which push transports should fire for a notification:
 * 1. Quiet hours / DND suppress all pushes (callers already exempt lead.* from `quiet`).
 * 2. Desktop app online (not idle/locked) → desktop handles it natively; skip all browser Web Push and mobile push.
 * 3. Laptop browser online (not idle) → desktop browser Web Push handles unfocused tabs; skip mobile push.
 * 4. Otherwise (no laptop device online) → send mobile push; skip desktop browser Web Push if user has a mobile device
 *    (so closed/idle laptops don't queue stale popups), but keep Web Push for browser-only users with no phone app.
 */
export function decidePushTargets(opts: {
  liveDevices: LiveDeviceRecord[];
  quiet: boolean;
  allowDesktopPref: boolean;
  allowMobilePref: boolean;
  hasMobileDevices: boolean;
}): PushTargetDecision {
  if (opts.quiet) return { webPushScope: "none", sendMobilePush: false, reason: "quiet" };

  const desktopOnline = opts.liveDevices.some((d) => d.kind === "desktop" && d.state === "online");
  if (desktopOnline) {
    return { webPushScope: "none", sendMobilePush: false, reason: "desktop_online" };
  }

  const webDesktopOnline = opts.liveDevices.some((d) => d.kind === "web_desktop" && d.state === "online");
  if (webDesktopOnline) {
    return {
      webPushScope: opts.allowDesktopPref ? "web_desktop_only" : "none",
      sendMobilePush: false,
      reason: "web_desktop_online",
    };
  }

  return {
    webPushScope: !opts.allowDesktopPref ? "none" : opts.hasMobileDevices ? "mobile_web_only" : "all",
    sendMobilePush: opts.allowMobilePref && opts.hasMobileDevices,
    reason: "mobile_fallback",
  };
}

export function shouldDeliverWebPush(scope: WebPushScope, userAgent: string | null | undefined): boolean {
  if (scope === "none") return false;
  if (isDesktopAppUa(userAgent)) return false;
  if (scope === "web_desktop_only") return !isMobileWebUa(userAgent);
  if (scope === "mobile_web_only") return isMobileWebUa(userAgent);
  return true;
}

