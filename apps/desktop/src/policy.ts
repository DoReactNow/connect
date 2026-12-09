/**
 * Small rules main.ts / extras.ts follow, kept free of Electron so they can be tested (test/policy.test.cjs):
 * which app address to open, which page may ask the shell for what, which sites stay in the window, how long the
 * offline screen waits, which spelling languages to offer, and which window size to remember.
 */

export const DEFAULT_APP_URL = "https://app.jdconnect.in";

/**
 * The Connect site the window opens. CONNECT_URL / --url= are for testing against a local copy only
 * (QA 2026-12-10 P3): an installed app always opens the real site, so a shortcut with --url= can't point it elsewhere.
 */
export function appUrlFrom(packaged: boolean, env: { CONNECT_URL?: string }, argv: string[]): URL {
  if (packaged) return new URL(DEFAULT_APP_URL);
  const arg = argv.find((x) => x.startsWith("--url="));
  return new URL(env.CONNECT_URL || (arg ? arg.slice("--url=".length) : "") || DEFAULT_APP_URL);
}

/** The IPC message came from one of the expected pages (compared by WebContents id; destroyed / missing = no). */
export function senderAllowed(senderId: number, allowed: (number | null | undefined)[]): boolean {
  return allowed.some((id) => typeof id === "number" && id === senderId);
}

/** Permissions the Connect site may have. No camera / microphone (no calls in Connect). */
export const ALLOWED_PERMISSIONS = ["notifications", "clipboard-sanitized-write", "fullscreen"];

/** A permission request or check is allowed only for the Connect site itself (not a frame from another site). */
export function permissionAllowed(permission: string, requestingUrl: string | null | undefined, origin: string): boolean {
  if (!ALLOWED_PERMISSIONS.includes(permission) || !requestingUrl) return false;
  try {
    return new URL(requestingUrl).origin === origin;
  } catch {
    return false;
  }
}

/** Microsoft's sign-in pages work inside the window and redirect back to Connect. */
export const IN_APP_AUTH_HOSTS = ["login.microsoftonline.com", "login.microsoft.com", "login.live.com"];
/** Google refuses sign-in inside embedded windows ("disallowed_useragent"), so it never loads in the app. */
export const GOOGLE_AUTH_HOSTS = ["accounts.google.com"];

export type Nav = "stay" | "google" | "external";
/**
 * Where a page navigation (or a server redirect) of a Connect window should go: stay in the window (the Connect site,
 * Microsoft sign-in), the Google sign-in notice, or the normal browser (everything else).
 */
export function navigationFor(url: string, origin: string): Nav {
  try {
    const u = new URL(url);
    if (u.origin === origin) return "stay";
    if (u.protocol === "https:" && IN_APP_AUTH_HOSTS.includes(u.hostname)) return "stay";
    if (u.protocol === "https:" && GOOGLE_AUTH_HOSTS.includes(u.hostname)) return "google";
    return "external";
  } catch {
    return "external";
  }
}

/**
 * Offline screen: seconds before it tries again by itself. Grows with each failed try in a row
 * (8 s, 16 s, 32 s, 64 s, then every 2 minutes) instead of every 8 s forever (QA 2026-12-10 P3).
 */
export function offlineWait(attempt: number): number {
  const n = Math.max(0, Math.floor(Number(attempt)) || 0);
  return Math.min(8 * 2 ** Math.min(n, 10), 120);
}

/**
 * Spelling languages to offer: the usual ones for the office first (only those this computer actually has),
 * then every other language Electron can check, in a "More" list.
 */
export function spellChoices(available: string[], preferred: { code: string; label: string }[], name: (code: string) => string = (c) => c) {
  const have = new Set(available);
  const main = preferred.filter((p) => have.has(p.code));
  const used = new Set(main.map((p) => p.code));
  const more = [...have].filter((c) => !used.has(c)).sort().map((code) => ({ code, label: name(code) }));
  return { main, more };
}

export type WindowState = { x: number; y: number; width: number; height: number; maximized?: boolean };
/** What to remember when the window closes: its normal (not maximised) size and place, and whether it was maximised. */
export function windowStateToSave(normal: { x: number; y: number; width: number; height: number }, maximized: boolean): WindowState {
  return { x: normal.x, y: normal.y, width: normal.width, height: normal.height, ...(maximized ? { maximized: true } : {}) };
}
