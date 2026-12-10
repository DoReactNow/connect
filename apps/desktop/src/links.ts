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

/**
 * A Connect file the page opens in a new window (`/api/chat/files/<id>`, optionally `?inline=1`) → show it in the
 * desktop's own preview window (PDFs and images render there). Download links (`?download=1`) and every other
 * URL are not previews. Pure — tested in test/links.test.cjs.
 */
export function isFilePreview(url: string, origin: string): boolean {
  try {
    const u = new URL(url);
    if (u.origin !== origin) return false;
    if (!/^\/api\/(chat\/)?files\/[A-Za-z0-9_-]{1,80}\/?$/.test(u.pathname)) return false;
    return u.searchParams.get("download") !== "1";
  } catch {
    return false;
  }
}

/** The same file as a download (`?download=1`, without `inline`). */
export function downloadUrlOf(url: string): string {
  const u = new URL(url);
  u.searchParams.delete("inline");
  u.searchParams.set("download", "1");
  return u.toString();
}

/** `attachment; filename*=UTF-8''Q3%20report.pdf` → "Q3 report.pdf" (for the preview window's title). */
export function filenameFromDisposition(v: string | null | undefined): string | null {
  if (!v) return null;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(v);
  if (star) {
    try {
      return decodeURIComponent(star[1]!.trim().replace(/^"|"$/g, "")).slice(0, 200) || null;
    } catch {}
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/.exec(v);
  return plain ? plain[1]!.trim().slice(0, 200) || null : null;
}

/**
 * Window title: the web page says "Connect — #channel"; the desktop app is called "JD Connect" (0.4.0), so the
 * leading app name is swapped. Other titles stay as they are; an empty one becomes the app's name.
 */
export function brandTitle(title: string, product: string): string {
  const t = title.trim();
  if (!t) return product;
  if (t === product || t.startsWith(`${product} `)) return t;
  if (t === "Connect") return product;
  const m = /^Connect(\s+[—–|·-]\s+.*)$/.exec(t);
  return m ? `${product}${m[1]}` : t;
}
