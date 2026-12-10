/**
 * Crash reports from the desktop app to Connect's own error log (POST <origin>/api/client-errors, source "desktop";
 * no Sentry). main.ts reports: errors in the app's own code (uncaughtException / unhandledRejection), a page that
 * crashed (render-process-gone: reason + exit code) and a page that froze ("unresponsive").
 * Fire and forget: a report never throws, never waits, and never reports its own failure.
 * Limits: the same error at most once every 10 minutes, and at most 20 reports an hour.
 */

export const DEDUPE_MS = 10 * 60_000;
export const MAX_PER_HOUR = 20;

/** Decides which reports go out (pure — tested in test/report.test.cjs). */
export class ReportGate {
  private seen = new Map<string, number>();
  private sent: number[] = [];
  constructor(private readonly dedupeMs = DEDUPE_MS, private readonly maxPerHour = MAX_PER_HOUR) {}

  allow(key: string, now: number = Date.now()): boolean {
    while (this.sent.length && now - this.sent[0]! >= 3600_000) this.sent.shift();
    for (const [k, at] of this.seen) if (now - at >= this.dedupeMs) this.seen.delete(k);
    if (this.seen.has(key) || this.sent.length >= this.maxPerHour) return false;
    this.seen.set(key, now);
    this.sent.push(now);
    return true;
  }
}

export type DesktopReport = { kind: string; message: string; stack?: string | null; url?: string | null; extra?: Record<string, string | number | boolean | null> };

/** Same error = same kind + message + first line of the stack below the message. */
export const reportKey = (r: DesktopReport) => `${r.kind}|${r.message}|${(r.stack ?? "").split("\n").slice(1, 2).join("").trim()}`;

/** An Error, a rejected value or anything else → message + stack (short, never throws). */
export function describeError(err: unknown): { message: string; stack: string | null } {
  try {
    if (err instanceof Error) return { message: `${err.name}: ${err.message}`.slice(0, 1000), stack: err.stack ? err.stack.slice(0, 8000) : null };
    return { message: String(typeof err === "object" ? JSON.stringify(err) : err).slice(0, 1000), stack: null };
  } catch {
    return { message: "unknown error", stack: null };
  }
}

/** A page address without its query or #part (they can hold ids or codes). */
export function pageUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    if (x.protocol === "file:") return `file://…/${x.pathname.split("/").pop() ?? ""}`;
    return `${x.origin}${x.pathname}`;
  } catch {
    return null;
  }
}

/** The JSON body /api/client-errors expects. */
export function reportBody(r: DesktopReport, release: string, platform: string) {
  return {
    source: "desktop" as const,
    message: r.message.slice(0, 1000) || r.kind,
    ...(r.stack ? { stack: r.stack.slice(0, 8000) } : {}),
    ...(r.url ? { url: r.url } : {}),
    release,
    platform,
    extra: { kind: r.kind, ...(r.extra ?? {}) },
  };
}
