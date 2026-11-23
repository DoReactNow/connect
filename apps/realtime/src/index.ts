import { createServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { health, PROTOCOL_VERSION, RealtimeEvent, type HelloPayload } from "@connect/shared";

const port = Number(process.env.REALTIME_PORT ?? 4001);
const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

const http = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(health("realtime")));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(http, { cors: { origin: webOrigin } });

// With Redis, several realtime servers can share events. Without it (simple local dev) one server works alone.
if (process.env.REDIS_URL) {
  const pub = new Redis(process.env.REDIS_URL);
  const sub = pub.duplicate();
  io.adapter(createAdapter(pub, sub));
  console.log("[realtime] using Redis adapter");
} else {
  console.log("[realtime] REDIS_URL not set — running single-instance");
}

io.on("connection", (socket) => {
  const hello: HelloPayload = { protocol: PROTOCOL_VERSION, server: "realtime", time: new Date().toISOString() };
  socket.emit(RealtimeEvent.Hello, hello);
  socket.on(RealtimeEvent.Ping, () => socket.emit(RealtimeEvent.Pong, { time: new Date().toISOString() }));
});

http.listen(port, () => console.log(`[realtime] listening on http://localhost:${port}`));
