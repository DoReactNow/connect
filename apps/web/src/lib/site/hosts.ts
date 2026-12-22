/**
 * Which address shows what (Amit 2026-12-22):
 *   https://jdconnect.in      the public website
 *   https://www.jdconnect.in  → jdconnect.in
 *   https://app.jdconnect.in  the app: sign-in, chat, API. Installed phone and desktop apps and the lead websites have
 *                             this address built in, so it never moves. It also keeps serving the public pages, because
 *                             both app stores link to its privacy / support / delete-account pages.
 * One server answers for all three; src/proxy.ts asks siteRoute() what to do on the first two.
 */
export const SITE_HOST = "jdconnect.in";
export const APP_ORIGIN = "https://app.jdconnect.in";

const PAGES = new Set(["/download", "/security", "/contact", "/support", "/privacy", "/terms"]);
const FILES = /^\/(_next\/|site\/|desktop\/updates\/|(icon[^/]*|apple-icon[^/]*|opengraph-image[^/]*|robots\.txt|sitemap\.xml|manifest\.webmanifest|favicon\.ico)$)/;
const API = new Set(["/api/health", "/api/client-errors"]);

export type SiteRoute = { do: "app" } | { do: "landing" } | { do: "serve" } | { do: "gone" } | { do: "redirect"; to: string };

/** `app` = not the public website's address: carry on as usual. */
export function siteRoute(host: string | null | undefined, pathname: string, search = ""): SiteRoute {
  const h = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  if (h === `www.${SITE_HOST}`) return { do: "redirect", to: `https://${SITE_HOST}${pathname}${search}` };
  if (h !== SITE_HOST) return { do: "app" };
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (p === "/") return { do: "landing" };
  if (PAGES.has(p) || API.has(p) || FILES.test(pathname)) return { do: "serve" };
  // Zulip lived here until 2026-12: its apps keep asking for these for a while
  if (/^\/(api|json|static|user_uploads|user_avatars)(\/|$)/.test(p)) return { do: "gone" };
  if (p === "/landing") return { do: "redirect", to: `https://${SITE_HOST}/` };
  if (p === "/login" || p === "/accounts/login") return { do: "redirect", to: `${APP_ORIGIN}/sign-in` };
  return { do: "redirect", to: `${APP_ORIGIN}${pathname}${search}` };
}
