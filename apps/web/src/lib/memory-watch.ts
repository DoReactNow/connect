/**
 * Memory recorder (2026-12-16 outage: connect-app-web grew to 1.6 GB and the whole VPS ran out of memory, with nothing
 * in the logs to say why). Started once from instrumentation.ts. Writes to `docker logs connect-app-web`:
 *
 *  - every minute, one line  {"message":"memory", rss, heap, buffers, inFlight, requests, top: [busiest paths]}
 *  - when the process passes MEMORY_WATCH_HIGH_MB (default 600), one "memory high" line (at most every 5 minutes) with
 *    the requests running right now (oldest first), the busiest paths of the last 5 minutes and V8's heap spaces.
 *
 * Read them on the VPS:  docker logs --since 1h connect-app-web 2>&1 | grep '"memory'
 *
 * How requests are seen: Node's http.Server emits "request" for every request Next.js handles; we note its path and
 * when it ends. Paths are grouped (ids → :id, no query string) so nothing personal is logged. Costs a Map update
 * per request. Never throws into a request.
 */
import http from "node:http";
import v8 from "node:v8";

type Live = { method: string; path: string; at: number };

const g = globalThis as unknown as { __connectMemoryWatch?: boolean };

const MB = (v: number) => Math.round(v / 1048576);

/** /api/chat/conversations/3f2a…/messages?x=1 → /api/chat/conversations/:id/messages */
export function groupPath(url: string | undefined): string {
  const p = (url ?? "/").split("?")[0]!.slice(0, 200);
  return p
    .split("/")
    .map((s) => (/^[0-9a-f-]{16,}$/i.test(s) || /^\d+$/.test(s) || /^[A-Za-z0-9_-]{20,}$/.test(s) ? ":id" : s))
    .join("/");
}

function top(counts: Map<string, number>, n: number) {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([path, count]) => ({ path, count }));
}

export function startMemoryWatch(service = "web") {
  if (g.__connectMemoryWatch || process.env.MEMORY_WATCH === "off") return;
  g.__connectMemoryWatch = true;

  const intervalMs = Number(process.env.MEMORY_WATCH_INTERVAL_MS) || 60_000;
  const highMb = Number(process.env.MEMORY_WATCH_HIGH_MB) || 600;
  const live = new Map<number, Live>();
  let nextId = 0;
  let minute = new Map<string, number>(); // requests per path since the last line
  const recent: Map<string, number>[] = []; // the last 5 lines' worth, for "memory high"
  let lastHigh = 0;

  // Every request Next.js serves goes through http.Server#emit("request", req, res)
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (this: http.Server, event: string | symbol, ...args: unknown[]) {
    if (event === "request") {
      try {
        const req = args[0] as http.IncomingMessage;
        const res = args[1] as http.ServerResponse;
        const id = ++nextId;
        const path = groupPath(req.url);
        live.set(id, { method: req.method ?? "?", path, at: Date.now() });
        minute.set(path, (minute.get(path) ?? 0) + 1);
        res.once("close", () => live.delete(id));
      } catch {
        // recording must never break a request
      }
    }
    return emit.apply(this, [event, ...args] as Parameters<typeof emit>);
  } as typeof emit;

  const log = (line: Record<string, unknown>) => console.log(JSON.stringify({ level: "info", service, ...line, time: new Date().toISOString() }));

  const timer = setInterval(() => {
    try {
      const m = process.memoryUsage();
      const total = [...minute.values()].reduce((a, b) => a + b, 0);
      log({ message: "memory", rss: MB(m.rss), heap: MB(m.heapUsed), heapTotal: MB(m.heapTotal), buffers: MB(m.arrayBuffers), external: MB(m.external), inFlight: live.size, requests: total, top: top(minute, 5) });
      recent.push(minute);
      if (recent.length > 5) recent.shift();
      minute = new Map();

      if (MB(m.rss) >= highMb && Date.now() - lastHigh > 5 * 60_000) {
        lastHigh = Date.now();
        const now = Date.now();
        const running = [...live.values()].sort((a, b) => a.at - b.at);
        const byPath = new Map<string, number>();
        for (const r of running) byPath.set(r.path, (byPath.get(r.path) ?? 0) + 1);
        const last5 = new Map<string, number>();
        for (const mm of recent) for (const [k, v] of mm) last5.set(k, (last5.get(k) ?? 0) + v);
        log({
          message: "memory high",
          rss: MB(m.rss),
          heap: MB(m.heapUsed),
          buffers: MB(m.arrayBuffers),
          external: MB(m.external),
          inFlight: running.length,
          runningByPath: top(byPath, 15),
          oldestRunning: running.slice(0, 15).map((r) => ({ method: r.method, path: r.path, seconds: Math.round((now - r.at) / 1000) })),
          busiestLast5Min: top(last5, 15),
          heapSpaces: v8.getHeapSpaceStatistics().map((s) => ({ space: s.space_name, usedMb: MB(s.space_used_size) })).filter((s) => s.usedMb > 0),
          handles: (process as unknown as { _getActiveHandles?: () => unknown[] })._getActiveHandles?.().length ?? null,
        });
      }
    } catch {
      // best effort
    }
  }, intervalMs);
  timer.unref(); // never keeps the process alive on shutdown
}
