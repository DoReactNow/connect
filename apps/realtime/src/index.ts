import { createServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { jwtVerify } from "jose";
import { convRoom, health, installCrashLogging, logError, PROTOCOL_VERSION, RealtimeEvent, rooms, type HelloPayload, type PresenceState } from "@connect/shared";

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
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});

// ---------- Presence: online / idle / offline per org (one realtime server; clients re-announce on reconnect) ----------
const presence = new Map<string, Map<string, { sockets: Set<string>; idle: Set<string> }>>(); // org → user → sockets

function stateOf(orgId: string, userId: string): PresenceState {
  const u = presence.get(orgId)?.get(userId);
  if (!u || !u.sockets.size) return "offline";
  return u.idle.size === u.sockets.size ? "idle" : "online";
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

io.on("connection", (socket) => {
  const userId = socket.data.userId as string;
  const orgId = socket.data.orgId as string | null;
  void socket.join(rooms.user(userId));
  if (orgId) {
    void socket.join(rooms.org(orgId));
    setPresence(orgId, userId, (u) => u.sockets.add(socket.id));
  }
  const hello: HelloPayload = { protocol: PROTOCOL_VERSION, server: "realtime", userId, time: new Date().toISOString() };
  socket.emit(RealtimeEvent.Hello, hello);
  socket.on(RealtimeEvent.Ping, () => socket.emit(RealtimeEvent.Pong, { time: new Date().toISOString() }));

  socket.on(RealtimeEvent.PresenceList, (_: unknown, ack?: (r: Record<string, PresenceState>) => void) => {
    if (typeof ack !== "function" || !orgId) return;
    const out: Record<string, PresenceState> = {};
    for (const uid of presence.get(orgId)?.keys() ?? []) out[uid] = stateOf(orgId, uid);
    ack(out);
  });
  socket.on(RealtimeEvent.PresenceSet, (p: { state?: string }) => {
    if (!orgId) return;
    setPresence(orgId, userId, (u) => (p?.state === "idle" ? u.idle.add(socket.id) : u.idle.delete(socket.id)));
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
    if (orgId) setPresence(orgId, userId, (u) => {
      u.sockets.delete(socket.id);
      u.idle.delete(socket.id);
    });
  });
});

http.listen(port, () => console.log(`[realtime] listening on http://localhost:${port}`));

const shutdown = () => io.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
