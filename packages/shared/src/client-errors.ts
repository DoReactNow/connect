/**
 * Our own crash / error reporting (no Sentry): shared rules for the website, phone, desktop and server.
 * Pure functions only (no Node or browser APIs) so the web page, the phone app and the server can all use them.
 *
 * Privacy: before anything is stored, message / stack / url / extra go through scrubSecrets() — sign-in tokens,
 * codes, passwords and cookies are removed and email addresses keep only their domain.
 */

export const CLIENT_ERROR_SOURCES = ["web", "phone", "desktop", "server"] as const;
export type ClientErrorSource = (typeof CLIENT_ERROR_SOURCES)[number];
/** Sources a browser / app may send to POST /api/client-errors ("server" rows are written by the server itself). */
export const REPORTABLE_SOURCES = ["web", "phone", "desktop"] as const;

export const ERROR_LIMITS = {
  body: 32 * 1024, // POST body
  message: 2 * 1024,
  stack: 16 * 1024,
  url: 2 * 1024,
  release: 100,
  platform: 300,
  extra: 4 * 1024, // JSON of `extra`
  perSession: 20, // reports one browser tab / app run sends at most
  retentionDays: 30,
  dedupeHours: 24,
} as const;

export interface ClientErrorReport {
  source: ClientErrorSource;
  message: string;
  stack: string | null;
  url: string | null;
  release: string | null;
  platform: string | null;
  extra: Record<string, unknown> | null;
}

/** Cut to at most `max` characters (marks the cut with "…"). */
export function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

const SECRET_NAMES = "(?:[\\w.-]*?(?:token|secret|password|passwd|pwd|api[_-]?key|apikey|session|sessionid|signature|sig|otp|auth|code|key|cookie))";
const PARAM_RE = new RegExp(`\\b(${SECRET_NAMES})=([^&\\s"'#;,)<>]+)`, "gi");
const JSON_NAMES = "(?:[\\w.-]*?(?:token|secret|password|passwd|pwd|api[_-]?key|apikey|cookie|authorization|otp|session))";
const JSON_RE = new RegExp(`(["']${JSON_NAMES}["']\\s*:\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^,}\\s]+)`, "gi");
const HEADER_RE = /\b(cookie|set-cookie|authorization|x-api-key)\s*:\s*[^\n]*/gi;
const BEARER_RE = /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g;
// Long random-looking strings (API keys, session ids). 40+ letters/digits with at least one of each.
const LONG_RE = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{40,}\b/g;

/**
 * Remove secrets from free text: `Bearer …`, `token=…` / `code=…` / `password=…` (also in JSON), Cookie and
 * Authorization lines, JWTs and long key-like strings. Emails keep only the domain: "***@jdfusion.in".
 */
export function scrubSecrets(text: string): string {
  return text
    .replace(HEADER_RE, (_m, name: string) => `${name}: [redacted]`)
    .replace(JWT_RE, "[jwt]")
    .replace(BEARER_RE, (_m, kind: string) => `${kind} [redacted]`)
    .replace(PARAM_RE, (_m, name: string) => `${name}=[redacted]`)
    .replace(JSON_RE, (_m, pre: string) => `${pre}"[redacted]"`)
    .replace(EMAIL_RE, (_m, domain: string) => `***@${domain}`)
    .replace(LONG_RE, "[redacted]");
}

const SECRET_KEY_RE = /token|secret|password|passwd|pwd|cookie|authorization|api[_-]?key|session|otp|^code$/i;

/** `extra` from a report: small plain values only, secret-looking keys dropped, strings scrubbed. Null when empty / too big. */
export function scrubExtra(v: unknown): Record<string, unknown> | null {
  const clean = (x: unknown, depth: number): unknown => {
    if (x == null || typeof x === "number" || typeof x === "boolean") return x;
    if (typeof x === "string") return truncate(scrubSecrets(x), 1000);
    if (depth >= 3) return undefined;
    if (Array.isArray(x)) return x.slice(0, 20).map((y) => clean(y, depth + 1));
    if (typeof x === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(x as Record<string, unknown>).slice(0, 30)) {
        if (SECRET_KEY_RE.test(k)) continue;
        const c = clean(val, depth + 1);
        if (c !== undefined) out[k.slice(0, 60)] = c;
      }
      return out;
    }
    return undefined;
  };
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = clean(v, 0) as Record<string, unknown>;
  if (!Object.keys(out).length) return null;
  return JSON.stringify(out).length <= ERROR_LIMITS.extra ? out : null;
}

const optStr = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? truncate(scrubSecrets(v.trim()), max) : null);

/** Scrub + truncate every field (used for both client reports and server errors). */
export function cleanReport(r: { source: ClientErrorSource; message: string; stack?: unknown; url?: unknown; release?: unknown; platform?: unknown; extra?: unknown }): ClientErrorReport {
  return {
    source: r.source,
    message: truncate(scrubSecrets(r.message.trim() || "(no message)"), ERROR_LIMITS.message),
    stack: optStr(r.stack, ERROR_LIMITS.stack),
    url: optStr(r.url, ERROR_LIMITS.url),
    release: optStr(r.release, ERROR_LIMITS.release),
    platform: optStr(r.platform, ERROR_LIMITS.platform),
    extra: scrubExtra(r.extra),
  };
}

/** Validate a POST /api/client-errors body. Strict: unknown sources, missing message or wrong types are rejected. */
export function parseClientErrorReport(body: unknown): { ok: true; report: ClientErrorReport } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "body must be a JSON object" };
  const b = body as Record<string, unknown>;
  if (typeof b.source !== "string" || !(REPORTABLE_SOURCES as readonly string[]).includes(b.source)) return { ok: false, error: "source must be web, phone or desktop" };
  if (typeof b.message !== "string" || !b.message.trim()) return { ok: false, error: "message is required" };
  for (const k of ["stack", "url", "release", "platform"] as const) if (b[k] != null && typeof b[k] !== "string") return { ok: false, error: `${k} must be a string` };
  if (b.extra != null && (typeof b.extra !== "object" || Array.isArray(b.extra))) return { ok: false, error: "extra must be an object" };
  return { ok: true, report: cleanReport({ ...b, source: b.source as ClientErrorSource, message: b.message }) };
}

/** First line of a stack that is a real frame ("at fn (file:1:2)" or "fn@file:1:2"), without line/column and query. */
export function topFrame(stack: string | null | undefined): string {
  if (!stack) return "";
  for (const raw of stack.split("\n")) {
    const line = raw.trim();
    if (!/^at\s/.test(line) && !/^[^\s@]*@\S+:\d+/.test(line)) continue; // V8 "at …" / Safari + Firefox "fn@file:1:2"
    return line
      .replace(/https?:\/\/[^/\s)]+/g, "") // host: same error on localhost and the live site
      .replace(/\?[^:\s)]*/g, "")
      .replace(/:\d+(:\d+)?(?=\)?$)/, "")
      .slice(0, 300);
  }
  return "";
}

/** The message with ids and numbers taken out, so "Lead 123 not found" and "Lead 456 not found" group together. */
export function normalizeMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>")
    .replace(/\b[0-9a-f]{12,}\b/gi, "<id>")
    .replace(/\d{3,}/g, "<n>")
    .trim()
    .slice(0, 500);
}

// cyrb53 (public domain): a fast 53-bit string hash. Two seeds → 106 bits, plenty to group errors.
function cyrb53(str: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Same error = same source + message (ids/numbers removed) + top stack frame. */
export function errorFingerprint(source: string, message: string, stack?: string | null): string {
  const key = `${source}\n${normalizeMessage(message)}\n${topFrame(stack)}`;
  return cyrb53(key, 1) + cyrb53(key, 2);
}

/** Errors not worth reporting: browser noise, extensions, cancelled / dropped network requests. */
export function isNoiseError(message: string | null | undefined, stack?: string | null): boolean {
  const m = message ?? "";
  if (!m.trim() || m === "Script error." || m === "Script error") return true; // another site's script: no details
  if (/ResizeObserver loop/i.test(m)) return true;
  if (/(chrome|moz|safari(-web)?)-extension:\/\//i.test(`${m}\n${stack ?? ""}`)) return true;
  if (/AbortError|The (user|operation) aborted|signal is aborted|aborted a request|cancell?ed/i.test(m)) return true;
  if (/^(TypeError: )?(Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed|Network request failed)$/i.test(m)) return true;
  if (/NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK/.test(m)) return true; // Next.js navigation signals, not errors
  return false;
}
