/** Error logging: one JSON line per server error, visible with `docker logs connect-app-web`. */

export async function register() {
  // Loud startup warning when sign-in emails can't be sent (codes would silently never arrive).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const missing = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"].filter((k) => !process.env[k]);
    if (missing.length)
      console.error(JSON.stringify({ level: "error", service: "web", message: "sign-in emails DISABLED — missing settings", missing, time: new Date().toISOString() }));
  }
}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  const e = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
  console.error(JSON.stringify({ level: "error", service: "web", message: "request failed", path: request.path, method: request.method, error: e, time: new Date().toISOString() }));
}
