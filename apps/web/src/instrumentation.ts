/** Error logging: one JSON line per server error, visible with `docker logs connect-app-web`. Also stored for /platform/errors. */
import { logError } from "@connect/shared";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // logError() also stores a "server" row in client_errors (best effort, never throws)
    const { installServerErrorReporting } = await import("@connect/db/client-errors");
    installServerErrorReporting("web");
  }
  // Loud startup warning when sign-in emails can't be sent (codes would silently never arrive).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const missing = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"].filter((k) => !process.env[k]);
    if (missing.length)
      console.error(JSON.stringify({ level: "error", service: "web", message: "sign-in emails DISABLED — missing settings", missing, time: new Date().toISOString() }));
  }
}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  logError("web", "request failed", err, { path: request.path, method: request.method });
}
