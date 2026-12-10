/**
 * Browser sign-in hand-off (0.4.0). Google refuses to sign in inside an embedded browser like Electron, so
 * "Continue with Google / Microsoft / SSO" in the desktop app opens the person's normal browser instead:
 *
 *  1. The app makes a random secret (32 bytes, kept only in memory) and opens
 *     <origin>/desktop/sign-in?provider=…&challenge=<base64url sha256(secret)>&next=<path>.
 *  2. The browser signs in as usual; /desktop/sign-in/done then sends it to connect://auth?code=<one-time code>
 *     (single use, ~60 s, bound to the challenge and the browser's session).
 *  3. The app POSTs { code, secret } to /api/desktop/exchange from the account's own page; the server checks
 *     sha256(secret) = challenge and sets a NEW session cookie for the app. The session itself never travels in a
 *     connect:// link, and a code caught by anyone else is useless without the secret.
 *
 * Pure helpers, tested in test/handoff.test.cjs (main.ts does the Electron parts).
 */
import { createHash, randomBytes } from "node:crypto";
import { PROTOCOL } from "./links";

export type Provider = "google" | "microsoft" | "sso";

/** How long the app waits for the browser before the secret is thrown away. */
export const HANDOFF_WAIT_MS = 15 * 60_000;

/** 32 random bytes, base64url (43 characters). */
export const newSecret = (): string => randomBytes(32).toString("base64url");

/** base64url(sha256(secret)), like PKCE's S256. The web side computes the same (app/desktop/sign-in/handoff.ts). */
export const challengeOf = (secret: string): string => createHash("sha256").update(secret).digest("base64url");

const GOOGLE = new Set(["accounts.google.com"]);
const MICROSOFT = new Set(["login.microsoftonline.com", "login.live.com", "login.microsoft.com"]);

/**
 * The page is leaving the site for a sign-in provider: which one? Only from our own sign-in / sign-up pages, and
 * only for https. Google and Microsoft by host; any other site from a sign-in page is the company's single
 * sign-on (identity provider chosen by email domain). Null = not a sign-in hand-off (normal link rules apply).
 */
export function providerFor(target: string, current: string, origin: string): Provider | null {
  try {
    const t = new URL(target);
    const c = new URL(current);
    if (t.protocol !== "https:" || t.origin === origin || c.origin !== origin) return null;
    if (!isSignInPath(c.pathname)) return null;
    if (GOOGLE.has(t.hostname)) return "google";
    if (MICROSOFT.has(t.hostname)) return "microsoft";
    return "sso";
  } catch {
    return null;
  }
}

/** Our sign-in and sign-up pages (/sign-in, /sign-in/verify, /sign-up …). */
export const isSignInPath = (p: string) => /^\/sign-(in|up)(\/|$)/.test(p);

/** A path on our own site, or "/" (same rule as the website's safeNext). */
export const safeNext = (v: string | null | undefined): string => (v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") && !v.includes("\\") ? v : "/");

/**
 * Where to land after signing in, read from the sign-in page the person is on: its ?next= (e.g. an invite link),
 * or /start after "Sign up" (join your company or create one), else "/".
 */
export function nextFrom(current: string): string {
  try {
    const u = new URL(current);
    const asked = safeNext(u.searchParams.get("next"));
    if (asked !== "/") return asked;
    return u.pathname.startsWith("/sign-up") ? "/start" : "/";
  } catch {
    return "/";
  }
}

/** The page to open in the browser. */
export function handoffUrl(origin: string, provider: Provider, challenge: string, next: string): string {
  const u = new URL("/desktop/sign-in", origin);
  u.searchParams.set("provider", provider);
  u.searchParams.set("challenge", challenge);
  u.searchParams.set("next", safeNext(next));
  return u.toString();
}

/** connect://auth?code=… → the code (URL-safe characters only), else null (not a hand-off link). */
export function handoffCode(link: string): string | null {
  try {
    const u = new URL(link);
    if (u.protocol !== `${PROTOCOL}:` || u.hostname !== "auth") return null;
    const code = u.searchParams.get("code") ?? "";
    return /^[A-Za-z0-9_-]{32,128}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}
