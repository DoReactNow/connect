/** Error logging: one JSON line per server error, visible with `docker logs connect-app-web`. Also stored for /platform/errors. */

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // logError() also stores a "server" row in client_errors (best effort, never throws)
    const { installServerErrorReporting } = await import("@connect/db/client-errors");
    installServerErrorReporting("web");
    // One "memory" log line a minute, plus details when memory is high (2026-12-16 outage; lib/memory-watch.ts)
    const { startMemoryWatch } = await import("./lib/memory-watch");
    startMemoryWatch("web");
  }
  // Loud startup warning when sign-in emails can't be sent (codes would silently never arrive).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const missing = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"].filter((k) => !process.env[k]);
    if (missing.length)
      console.error(JSON.stringify({ level: "error", service: "web", message: "sign-in emails DISABLED — missing settings", missing, time: new Date().toISOString() }));
  }
}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Same JSON line as before, and stored as a "server" error (logError's sink, installed in register)
    const { logError } = await import("@connect/shared");
    return logError("web", "request failed", err, { path: request.path, method: request.method });
  }
  const e = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
  console.error(JSON.stringify({ level: "error", service: "web", message: "request failed", path: request.path, method: request.method, error: e, time: new Date().toISOString() }));
}
