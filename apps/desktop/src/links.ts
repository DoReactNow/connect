/** connect:// deep links. Pure — tested in test/links.test.cjs. */
export const PROTOCOL = "connect";

/**
 * connect://chat/<id> → /chat/<id> · connect://tasks?t=JD-12 → /tasks?t=JD-12 · connect://open?path=/leads → /leads.
 * Always a path on the Connect site — never another host (so a link can't send the window somewhere else).
 */
export function deepLinkToPath(link: string): string | null {
  try {
    const u = new URL(link);
    if (u.protocol !== `${PROTOCOL}:`) return null;
    let p = u.hostname === "open" ? (u.searchParams.get("path") ?? "/") : `/${u.hostname}${u.pathname}${u.search}`;
    if (!p.startsWith("/") || p.startsWith("//") || p.includes("\\") || /^\/[a-z]+:/i.test(p)) return null;
    p = p.replace(/\/+(\?|$)/, "$1") || "/";
    return p;
  } catch {
    return null;
  }
}

/** Only paths on our own site may be opened from a notification click. */
export const safePath = (v: unknown): string | null => (typeof v === "string" && v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v : null);
