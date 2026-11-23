import { createServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { jwtVerify } from "jose";
import { health, installCrashLogging, logError, PROTOCOL_VERSION, RealtimeEvent, rooms, type HelloPayload } from "@connect/shared";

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

io.on("connection", (socket) => {
  const userId = socket.data.userId as string;
  const orgId = socket.data.orgId as string | null;
  void socket.join(rooms.user(userId));
  if (orgId) void socket.join(rooms.org(orgId));
  const hello: HelloPayload = { protocol: PROTOCOL_VERSION, server: "realtime", userId, time: new Date().toISOString() };
  socket.emit(RealtimeEvent.Hello, hello);
  socket.on(RealtimeEvent.Ping, () => socket.emit(RealtimeEvent.Pong, { time: new Date().toISOString() }));
});

http.listen(port, () => console.log(`[realtime] listening on http://localhost:${port}`));

const shutdown = () => io.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
