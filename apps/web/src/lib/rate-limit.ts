import "server-only";
import { Redis } from "ioredis";

const g = globalThis as unknown as { __connectRateRedis?: Redis };
function redis() {
  if (!g.__connectRateRedis) g.__connectRateRedis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
  return g.__connectRateRedis;
}

/**
 * Fixed-window rate limit in Redis: `limit` requests per `windowSec` for `key`.
 * If Redis is down the request is allowed (integrations shouldn't fail because of the limiter).
 */
export async function rateLimit(key: string, limit: number, windowSec: number, cost = 1): Promise<{ ok: boolean; remaining: number; retryAfter: number }> {
  const bucket = Math.floor(Date.now() / 1000 / windowSec);
  const k = `rl:${key}:${bucket}`;
  try {
    const r = redis();
    const n = cost === 1 ? await r.incr(k) : await r.incrby(k, cost); // cost: e.g. one unit per message in an MCP batch
    if (n === cost) await r.expire(k, windowSec + 1);
    const retryAfter = windowSec - (Math.floor(Date.now() / 1000) % windowSec);
    return { ok: n <= limit, remaining: Math.max(0, limit - n), retryAfter };
  } catch {
    return { ok: true, remaining: limit, retryAfter: 0 };
  }
}

export const tooMany = (retryAfter: number) =>
  Response.json({ ok: false, error: "rate_limited", message: "Too many requests — slow down and retry." }, { status: 429, headers: { "retry-after": String(retryAfter) } });
