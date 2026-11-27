import { installCrashLogging, logError } from "@connect/shared";
import { createRealtimeServer } from "./server";

installCrashLogging("realtime");

const port = Number(process.env.REALTIME_PORT ?? 4001);
const secret = process.env.REALTIME_SECRET;
if (!secret) {
  logError("realtime", "REALTIME_SECRET is not set");
  process.exit(1);
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl) console.log("[realtime] using Redis adapter");
else console.log("[realtime] REDIS_URL not set — running single-instance (other services can't reach clients)");

const srv = await createRealtimeServer({
  secret,
  redisUrl,
  // Dev: the web app runs on another port. Production: same origin via Traefik, so CORS is not needed.
  corsOrigin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
});

srv.http.listen(port, () => console.log(`[realtime] listening on http://localhost:${port}`));

const shutdown = () => void srv.close().then(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
