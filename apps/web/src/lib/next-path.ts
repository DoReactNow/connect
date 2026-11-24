/** Where to go after sign-in: only paths on this site (no "//evil.com" or "https://…"). */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
