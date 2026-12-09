import { createServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { jwtVerify } from "jose";
import {
  convRoom,
  health,
  isDeviceKind,
  logError,
  PROTOCOL_VERSION,
  RealtimeEvent,
  removeLiveDevice,
  rooms,
  setLiveDevice,
  type DeviceKind,
  type DevicePresenceState,
  type HelloPayload,
  type PresenceSetPayload,
  type PresenceState,
} from "@connect/shared";

export interface RealtimeServerOptions {
  secret: string;
  redisUrl?: string;
  corsOrigin?: string;
  heartbeatMs?: number;
}

export async function createRealtimeServer(opts: RealtimeServerOptions) {
  const key = new TextEncoder().encode(opts.secret);
  const corsOrigin = opts.corsOrigin ?? "http://localhost:3000";

  const http = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(health("realtime")));
      return;
    }
    res.writeHead(404).end();
  });

  const io = new Server(http, { cors: { origin: corsOrigin, credentials: true }, transports: ["websocket"] });

  let pub: Redis | null = null;
  let sub: Redis | null = null;
  let deviceRedis: Redis | null = null;
  if (opts.redisUrl) {
    pub = new Redis(opts.redisUrl);
    sub = pub.duplicate();
    deviceRedis = pub.duplicate();
    io.adapter(createAdapter(pub, sub));
  }

  /**
   * Refused handshake. Clients get `connect_error` with message "unauthorized" (unchanged) and
   * `data: { code: "unauthorized", reason }` — reason "expired" / "missing" / "invalid": fetch a fresh token from
   * /api/realtime/token and reconnect; if that answers 401, the person is signed out → sign-in page.
   */
  const unauthorized = (reason: "missing" | "expired" | "invalid") => Object.assign(new Error("unauthorized"), { data: { code: "unauthorized", reason } });

  // Only signed-in users: the client presents a 5-minute token from the web app (/api/realtime/token).
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string" || !token) return next(unauthorized("missing"));
      const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
      if (!payload.sub) return next(unauthorized("invalid"));
      socket.data.userId = payload.sub;
      socket.data.orgId = typeof payload.org === "string" ? payload.org : null;
      socket.data.device = isDeviceKind(payload.dev) ? payload.dev : ("web_desktop" satisfies DeviceKind);
      socket.data.deviceState = "online" satisfies DevicePresenceState;
      socket.data.invisible = payload.inv === true;
      socket.data.invisibleUntil = typeof payload.invUntil === "string" ? Date.parse(payload.invUntil) || null : null;
      next();
    } catch (err) {
      next(unauthorized((err as { code?: string } | null)?.code === "ERR_JWT_EXPIRED" ? "expired" : "invalid"));
    }
  });

  // ---------- Presence: online / idle / offline per org + per-device Redis state for smart push routing ----------
  const presence = new Map<string, Map<string, { sockets: Set<string>; idle: Set<string> }>>(); // org → user → sockets
  const invisible = new Map<string, Map<string, { until: number | null; timer?: ReturnType<typeof setTimeout> }>>(); // org → user → until

  function realState(orgId: string, userId: string): PresenceState {
    const u = presence.get(orgId)?.get(userId);
    if (!u || !u.sockets.size) return "offline";
    return u.idle.size === u.sockets.size ? "idle" : "online";
  }
  function isInvisible(orgId: string, userId: string) {
    const v = invisible.get(orgId)?.get(userId);
    return !!v && (v.until == null || v.until > Date.now());
  }
  /** What others see. */
  function stateOf(orgId: string, userId: string): PresenceState {
    return isInvisible(orgId, userId) ? "offline" : realState(orgId, userId);
  }
  function setPresence(orgId: string, userId: string, fn: (u: { sockets: Set<string>; idle: Set<string> }) => void) {
    const before = stateOf(orgId, userId);
    let org = presence.get(orgId);
    if (!org) presence.set(orgId, (org = new Map()));
    let u = org.get(userId);
    if (!u) org.set(userId, (u = { sockets: new Set(), idle: new Set() }));
    fn(u);
    if (!u.sockets.size) org.delete(userId);
    const after = stateOf(orgId, userId);
    if (after !== before) io.to(rooms.org(orgId)).emit(RealtimeEvent.PresenceUpdate, { userId, state: after });
  }
  /** Turn invisibility on/off (until = when it ends by itself; null = until changed). */
  function setInvisible(orgId: string, userId: string, on: boolean, until: number | null) {
    const before = stateOf(orgId, userId);
    let org = invisible.get(orgId);
    if (!org) invisible.set(orgId, (org = new Map()));
    const old = org.get(userId);
    if (old?.timer) clearTimeout(old.timer);
    if (on && (until == null || until > Date.now())) {
      const v: { until: number | null; timer?: ReturnType<typeof setTimeout> } = { until };
      if (until != null) v.timer = setTimeout(() => setInvisible(orgId, userId, false, null), Math.min(until - Date.now() + 500, 2 ** 31 - 1));
      org.set(userId, v);
    } else org.delete(userId);
    if (!org.size) invisible.delete(orgId);
    const after = stateOf(orgId, userId);
    if (after !== before) io.to(rooms.org(orgId)).emit(RealtimeEvent.PresenceUpdate, { userId, state: after });
  }

  function syncDevice(userId: string, socketId: string, kind: DeviceKind, state: DevicePresenceState) {
    if (!deviceRedis) return;
    void setLiveDevice(deviceRedis, userId, socketId, { kind, state, seenAt: Date.now() }).catch((err) => logError("realtime", "device presence write failed", err));
  }

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    const orgId = socket.data.orgId as string | null;
    const device = socket.data.device as DeviceKind;
    void socket.join(rooms.user(userId));
    if (orgId) {
      void socket.join(rooms.org(orgId));
      // The newest token says whether I'm invisible (set before announcing the socket, so I never flash online)
      setInvisible(orgId, userId, socket.data.invisible === true, socket.data.invisibleUntil ?? null);
      setPresence(orgId, userId, (u) => u.sockets.add(socket.id));
    }
    syncDevice(userId, socket.id, device, socket.data.deviceState as DevicePresenceState);

    const hello: HelloPayload = { protocol: PROTOCOL_VERSION, server: "realtime", userId, time: new Date().toISOString() };
    socket.emit(RealtimeEvent.Hello, hello);
    socket.on(RealtimeEvent.Ping, () => {
      syncDevice(userId, socket.id, device, socket.data.deviceState as DevicePresenceState);
      socket.emit(RealtimeEvent.Pong, { time: new Date().toISOString() });
    });

    socket.on(RealtimeEvent.PresenceList, (_: unknown, ack?: (r: Record<string, PresenceState>) => void) => {
      if (typeof ack !== "function" || !orgId) return;
      const out: Record<string, PresenceState> = {};
      for (const uid of presence.get(orgId)?.keys() ?? []) {
        const st = uid === userId ? realState(orgId, uid) : stateOf(orgId, uid);
        if (st !== "offline") out[uid] = st;
      }
      ack(out);
    });
    socket.on(RealtimeEvent.PresenceSet, (p: PresenceSetPayload) => {
      if (p?.state === "idle" || p?.state === "online") {
        socket.data.deviceState = p.state;
        syncDevice(userId, socket.id, device, p.state);
      }
      if (!orgId) return;
      if (typeof p?.invisible === "boolean") setInvisible(orgId, userId, p.invisible, p.until ? Date.parse(p.until) || null : null);
      if (p?.state === "idle" || p?.state === "online") setPresence(orgId, userId, (u) => (p.state === "idle" ? u.idle.add(socket.id) : u.idle.delete(socket.id)));
    });

    // Conversation rooms (typing): the web app hands out a 10-minute token per conversation the person can read.
    const joined = new Set<string>();
    socket.on(RealtimeEvent.ChatSubscribe, async (p: { token?: string }, ack?: (ok: boolean) => void) => {
      try {
        const { payload } = await jwtVerify(String(p?.token ?? ""), key, { algorithms: ["HS256"], audience: "chat-room" });
        if (payload.sub !== userId || typeof payload.conv !== "string") throw new Error("bad claims");
        await socket.join(convRoom(payload.conv));
        joined.add(payload.conv);
        ack?.(true);
      } catch {
        ack?.(false);
      }
    });
    socket.on(RealtimeEvent.ChatUnsubscribe, (p: { conversationId?: string }) => {
      if (p?.conversationId && joined.delete(p.conversationId)) void socket.leave(convRoom(p.conversationId));
    });
    socket.on(RealtimeEvent.ChatTyping, (p: { conversationId?: string; threadRootId?: string | null }) => {
      if (!p?.conversationId || !joined.has(p.conversationId)) return;
      socket.to(convRoom(p.conversationId)).emit(RealtimeEvent.ChatTyping, { conversationId: p.conversationId, userId, threadRootId: p.threadRootId ?? null });
    });

    socket.on("disconnect", () => {
      if (deviceRedis) void removeLiveDevice(deviceRedis, userId, socket.id).catch(() => {});
      if (orgId) {
        setPresence(orgId, userId, (u) => {
          u.sockets.delete(socket.id);
          u.idle.delete(socket.id);
        });
        if (!presence.get(orgId)?.has(userId)) {
          const v = invisible.get(orgId)?.get(userId);
          if (v?.timer) clearTimeout(v.timer);
          invisible.get(orgId)?.delete(userId);
        }
      }
    });
  });

  // Refresh live socket TTLs in Redis so active connections never expire while crashed instances self-clean in 90s.
  const heartbeat = deviceRedis
    ? setInterval(() => {
        for (const s of io.sockets.sockets.values()) {
          if (typeof s.data.userId === "string" && isDeviceKind(s.data.device)) {
            syncDevice(s.data.userId, s.id, s.data.device, (s.data.deviceState as DevicePresenceState) ?? "online");
          }
        }
      }, opts.heartbeatMs ?? 30_000)
    : null;
  heartbeat?.unref();

  const close = async () => {
    if (heartbeat) clearInterval(heartbeat);
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await Promise.all([pub?.quit(), sub?.quit(), deviceRedis?.quit()]);
  };

  return { http, io, pub, sub, deviceRedis, close };
}

