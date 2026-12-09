/**
 * Website crash / error reporting (browser side): sends errors to POST /api/client-errors, seen on /platform/errors.
 * At most 20 reports per browser tab session, each distinct error once, noise (extensions, ResizeObserver,
 * cancelled requests) skipped. The server scrubs tokens, codes, passwords and emails before storing.
 */
import { ERROR_LIMITS, isNoiseError, truncate } from "@connect/shared/client-errors";

const KEY = "connect.errorReports";
const seen = new Set<string>();
let release: string | null = null;
let memCount = 0;

/** The build version (set once by <ErrorReporter/> in the root layout). */
export function setErrorRelease(v: string | null) {
  release = v;
}

function bump(): boolean {
  let n = memCount;
  try {
    n = Math.max(n, Number(sessionStorage.getItem(KEY) ?? 0));
  } catch {}
  if (n >= ERROR_LIMITS.perSession) return false;
  memCount = n + 1;
  try {
    sessionStorage.setItem(KEY, String(n + 1));
  } catch {}
  return true;
}

function describe(err: unknown): { message: string; stack: string | null } {
  if (err instanceof Error) return { message: `${err.name && err.name !== "Error" ? `${err.name}: ` : ""}${err.message}`, stack: err.stack ?? null };
  if (typeof err === "string") return { message: err, stack: null };
  try {
    return { message: `Non-error thrown: ${truncate(JSON.stringify(err) ?? String(err), 500)}`, stack: null };
  } catch {
    return { message: `Non-error thrown: ${String(err)}`, stack: null };
  }
}

/** Report one error. Never throws. `extra`: small context (e.g. { boundary: "app", digest }). */
export function reportClientError(err: unknown, extra?: Record<string, unknown>) {
  try {
    if (typeof window === "undefined") return;
    const { message, stack } = describe(err);
    if (isNoiseError(message, stack)) return;
    const key = `${message}\n${(stack ?? "").split("\n").slice(0, 2).join("\n")}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (!bump()) return;
    const body = JSON.stringify({
      source: "web",
      message: truncate(message, ERROR_LIMITS.message),
      stack: stack ? truncate(stack, ERROR_LIMITS.stack) : null,
      url: location.href,
      release,
      platform: navigator.userAgent,
      extra: extra ?? null,
    });
    if (body.length > ERROR_LIMITS.body) return;
    // keepalive: still sent when the page is closing
    void fetch("/api/client-errors", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch {
    // reporting must never break the page
  }
}
