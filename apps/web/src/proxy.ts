import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { isAppClient } from "@/lib/site/app-client";

/**
 * Public website on "/" (only "/"; every other path is untouched).
 *
 * - Signed in (session cookie present) → nothing changes: "/" is the normal Home ((app)/page.tsx).
 * - Signed out in a browser → show the marketing page (rewrite to /landing; the address bar stays "/").
 * - Signed out in the desktop app or a phone WebView → nothing changes: the (app) layout sends them to /sign-in.
 *
 * A stale cookie (expired session) also counts as "signed in" here; the (app) layout then redirects to /sign-in,
 * exactly as before this file existed.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  if (isAppClient(request.headers.get("user-agent"))) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/landing";
  return NextResponse.rewrite(url);
}

export const config = { matcher: "/" };
