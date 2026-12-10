/**
 * Desktop sign-in hand-off — pure helpers (no imports from the app, so test/desktop-handoff.test.mjs can load them).
 *
 * Google / Microsoft / SSO don't work inside the desktop app (Google blocks embedded browsers), so the app opens
 * /desktop/sign-in in the normal browser with `challenge` = base64url(sha256(secret)); only the app knows the secret.
 * After sign-in, /desktop/sign-in/done stores a one-time code (sha256 only, ~60 s, bound to that challenge and to the
 * browser's session) and sends the browser to connect://auth?code=…; the app then POSTs { code, secret } to
 * /api/desktop/exchange and gets a session of its own. Desktop side: apps/desktop/src/handoff.ts.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PROVIDERS = ["google", "microsoft", "sso"] as const;
export type HandoffProvider = (typeof PROVIDERS)[number];

/** A one-time code lives this long (the browser → app jump takes a second or two). */
export const CODE_TTL_MS = 60_000;

const B64URL_43 = /^[A-Za-z0-9_-]{43}$/;

export const parseProvider = (v: unknown): HandoffProvider | null => (typeof v === "string" && (PROVIDERS as readonly string[]).includes(v) ? (v as HandoffProvider) : null);

/** base64url(sha256(x)) is 43 characters of A–Z a–z 0–9 - _. Secrets are 32 random bytes in base64url: also 43. */
export const isChallenge = (v: unknown): v is string => typeof v === "string" && B64URL_43.test(v);
export const isSecret = isChallenge;

/** base64url(sha256(secret)), like PKCE's S256. */
export const challengeOf = (secret: string): string => createHash("sha256").update(secret).digest("base64url");

/** Does this secret belong to this challenge? (constant-time compare) */
export function secretMatches(secret: unknown, challenge: string): boolean {
  if (!isSecret(secret) || !isChallenge(challenge)) return false;
  const a = Buffer.from(challengeOf(secret));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A new one-time code: 32 random bytes, base64url (43 characters). */
export const newCode = (): string => randomBytes(32).toString("base64url");
export const isCode = (v: unknown): v is string => typeof v === "string" && B64URL_43.test(v);
/** Stored instead of the code itself (hex sha256). */
export const hashCode = (code: string): string => createHash("sha256").update(code).digest("hex");

export const codeExpiry = (now: number = Date.now()): Date => new Date(now + CODE_TTL_MS);

/** A stored code can be traded only once and only before it expires. */
export function codeUsable(row: { expiresAt: Date; usedAt: Date | null }, now: number = Date.now()): boolean {
  return !row.usedAt && row.expiresAt.getTime() > now;
}

/** Only paths on this site (same rule as lib/next-path.ts). */
export const safeNext = (v: unknown): string =>
  typeof v === "string" && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") && !v.includes("\\") ? v : "/";

/** Where the browser goes after the provider: the done page, carrying the challenge (and next, for show). */
export function donePath(challenge: string, next: string): string {
  return `/desktop/sign-in/done?${new URLSearchParams({ challenge, next: safeNext(next) })}`;
}

/** The link that opens the desktop app with the code (never a session token). */
export const appLink = (code: string): string => `connect://auth?code=${encodeURIComponent(code)}`;

/**
 * Better Auth's signed session cookie value: `${token}.${base64(HMAC-SHA256(secret, token))}`, URL-encoded — the same
 * as better-call's signCookieValue, so Better Auth reads it like one it set itself.
 */
export function signedCookieValue(token: string, secret: string): string {
  const sig = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${sig}`);
}

/** Set-Cookie header text (Better Auth's attribute names; the __Secure- prefix is already part of the name). */
export function serializeCookie(
  name: string,
  value: string,
  o: { maxAge?: number; domain?: string; path?: string; httpOnly?: boolean; secure?: boolean; sameSite?: string | boolean; partitioned?: boolean },
): string {
  let c = `${name}=${value}`;
  if (typeof o.maxAge === "number" && o.maxAge >= 0) c += `; Max-Age=${Math.floor(o.maxAge)}`;
  if (o.domain) c += `; Domain=${o.domain}`;
  c += `; Path=${o.path || "/"}`;
  if (o.httpOnly) c += "; HttpOnly";
  if (o.secure || name.startsWith("__Secure-") || name.startsWith("__Host-")) c += "; Secure";
  if (typeof o.sameSite === "string" && o.sameSite) c += `; SameSite=${o.sameSite.charAt(0).toUpperCase()}${o.sameSite.slice(1).toLowerCase()}`;
  if (o.partitioned) c += "; Partitioned";
  return c;
}
