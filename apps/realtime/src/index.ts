import { createServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { jwtVerify } from "jose";
import { convRoom, health, installCrashLogging, logError, PROTOCOL_VERSION, RealtimeEvent, rooms, type HelloPayload, type PresenceSetPayload, type PresenceState } from "@connect/shared";

installCrashLogging("realtime");

const port = Number(process.env.REALTIME_PORT ?? 4001);
const secret = process.env.REALTIME_SECRET;
if (!secret) {
  logError("realtime", "REALTIME_SECRET is not set");
  process.exit(1);
}
const key = new TextEncoder().encode(secret);
// Dev: the web app runs on another port. Production: same origin via Traefik, so CORS is not needed.
const corsOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

const http = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(health("realtime")));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(http, { cors: { origin: corsOrigin, credentials: true }, transports: ["websocket"] });

if (process.env.REDIS_URL) {
  const pub = new Redis(process.env.REDIS_URL);
  const sub = pub.duplicate();
  io.adapter(createAdapter(pub, sub));
  console.log("[realtime] using Redis adapter");
} else {
  console.log("[realtime] REDIS_URL not set — running single-instance (other services can't reach clients)");
}

// Only signed-in users: the browser presents a 5-minute token from the web app (/api/realtime/token).
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string") return next(new Error("unauthorized"));
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (!payload.sub) return next(new Error("unauthorized"));
    socket.data.userId = payload.sub;
    socket.data.orgId = typeof payload.org === "string" ? payload.org : null;
    socket.data.invisible = payload.inv === true;
    socket.data.invisibleUntil = typeof payload.invUntil === "string" ? Date.parse(payload.invUntil) || null : null;
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});

// ---------- Presence: online / idle / offline per org (one realtime server; clients re-announce on reconnect) ----------
// Invisible people (status "invisible", R2-3) are reported as offline to everyone but themselves —
// in PresenceList and PresenceUpdate. They say so in their token (inv) and with PresenceSet { invisible } when it changes.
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
    // "Clear after" ended it: show the real state again (capped so the timer stays valid; a later reconnect re-checks)
    if (until != null) v.timer = setTimeout(() => setInvisible(orgId, userId, false, null), Math.min(until - Date.now() + 500, 2 ** 31 - 1));
    org.set(userId, v);
  } else org.delete(userId);
  if (!org.size) invisible.delete(orgId);
  const after = stateOf(orgId, userId);
  if (after !== before) io.to(rooms.org(orgId)).emit(RealtimeEvent.PresenceUpdate, { userId, state: after });
}

io.on("connection", (socket) => {
  const userId = socket.data.userId as string;
  const orgId = socket.data.orgId as string | null;
  void socket.join(rooms.user(userId));
  if (orgId) {
    void socket.join(rooms.org(orgId));
    // The newest token says whether I'm invisible (set before announcing the socket, so I never flash online)
    setInvisible(orgId, userId, socket.data.invisible === true, socket.data.invisibleUntil ?? null);
    setPresence(orgId, userId, (u) => u.sockets.add(socket.id));
  }
  const hello: HelloPayload = { protocol: PROTOCOL_VERSION, server: "realtime", userId, time: new Date().toISOString() };
  socket.emit(RealtimeEvent.Hello, hello);
  socket.on(RealtimeEvent.Ping, () => socket.emit(RealtimeEvent.Pong, { time: new Date().toISOString() }));

  socket.on(RealtimeEvent.PresenceList, (_: unknown, ack?: (r: Record<string, PresenceState>) => void) => {
    if (typeof ack !== "function" || !orgId) return;
    const out: Record<string, PresenceState> = {};
    for (const uid of presence.get(orgId)?.keys() ?? []) {
      const st = uid === userId ? realState(orgId, uid) : stateOf(orgId, uid); // I still see myself
      if (st !== "offline") out[uid] = st;
    }
    ack(out);
  });
  socket.on(RealtimeEvent.PresenceSet, (p: PresenceSetPayload) => {
    if (!orgId) return;
    // { invisible }: my own status changed to / from Invisible (only ever about the sender)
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
    if (!p?.conversationId || !joined.has(p.conversationId)) return; // only rooms this socket was allowed into
    socket.to(convRoom(p.conversationId)).emit(RealtimeEvent.ChatTyping, { conversationId: p.conversationId, userId, threadRootId: p.threadRootId ?? null });
  });

  socket.on("disconnect", () => {
    if (orgId) {
      setPresence(orgId, userId, (u) => {
        u.sockets.delete(socket.id);
        u.idle.delete(socket.id);
      });
      // Last device gone: forget the invisible flag (the next token brings it back)
      if (!presence.get(orgId)?.has(userId)) {
        const v = invisible.get(orgId)?.get(userId);
        if (v?.timer) clearTimeout(v.timer);
        invisible.get(orgId)?.delete(userId);
      }
    }
  });
});

http.listen(port, () => console.log(`[realtime] listening on http://localhost:${port}`));

const shutdown = () => io.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
