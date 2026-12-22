import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { isAppClient } from "@/lib/site/app-client";
import { siteRoute } from "@/lib/site/hosts";

/**
 * jdconnect.in and www.jdconnect.in: the public website (rules in lib/site/hosts.ts).
 *
 * app.jdconnect.in: public website on "/" (only "/"; every other path is untouched).
 *
 * - Signed in (session cookie present) → nothing changes: "/" is the normal Home ((app)/page.tsx).
 * - Signed out in a browser → show the marketing page (rewrite to /landing; the address bar stays "/").
 * - Signed out in the desktop app or a phone WebView → nothing changes: the (app) layout sends them to /sign-in.
 *
 * A stale cookie (expired session) also counts as "signed in" here; the (app) layout then redirects to /sign-in,
 * exactly as before this file existed.
 */
export function proxy(request: NextRequest) {
  const site = siteRoute(request.headers.get("host"), request.nextUrl.pathname, request.nextUrl.search);
  if (site.do === "serve") return NextResponse.next();
  if (site.do === "gone") return new NextResponse(null, { status: 410 });
  if (site.do === "redirect") return NextResponse.redirect(site.to, 307); // temporary: browsers don't remember it for ever
  if (site.do === "landing") return landing(request);
  if (request.nextUrl.pathname !== "/") return NextResponse.next();
  if (getSessionCookie(request)) return NextResponse.next();
  if (isAppClient(request.headers.get("user-agent"))) return NextResponse.next();
  return landing(request);
}

function landing(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/landing";
  return NextResponse.rewrite(url);
}

// "/" everywhere; every path only on the website's own addresses, so the app's pages and API never pass through here.
export const config = {
  matcher: ["/", { source: "/:path*", has: [{ type: "host", value: "(www\\.)?jdconnect\\.in" }] }],
};
