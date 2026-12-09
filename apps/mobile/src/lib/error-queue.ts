/**
 * Phone crash / error reports, the part without React Native (so it can be unit-tested): turns an error into a report,
 * skips noise and repeats, caps how many one app run sends, and keeps them in memory until the phone is online.
 */
import { ERROR_LIMITS, isNoiseError, truncate } from "@connect/shared/client-errors";

export interface PhoneErrorReport {
  source: "phone";
  message: string;
  stack: string | null;
  url: string | null;
  release: string | null;
  platform: string | null;
  extra: Record<string, unknown> | null;
}

export const MAX_PER_RUN = ERROR_LIMITS.perSession; // 20 reports per app run
export const MAX_QUEUED = 10; // waiting while offline

/** "1.1.0 (42) · update 1a2b3c4d" — store version + build, plus the over-the-air update when one is running. */
export function phoneRelease(version: string | null | undefined, build: string | null | undefined, updateId: string | null | undefined): string {
  return `${version ?? "?"}${build ? ` (${build})` : ""}${updateId ? ` · update ${updateId.slice(0, 8)}` : " · built-in"}`;
}

/** "iOS 18.1" / "Android 15" (from Platform.OS + the OS version). */
export function phonePlatform(os: string, version: string | number | null | undefined, model?: string | null): string {
  const name = os === "ios" ? "iOS" : os === "android" ? "Android" : os;
  return `${name} ${version ?? "?"}${model ? ` · ${model}` : ""}`;
}

export function describeError(err: unknown): { message: string; stack: string | null } {
  if (err instanceof Error) return { message: `${err.name && err.name !== "Error" ? `${err.name}: ` : ""}${err.message}`, stack: err.stack ?? null };
  if (typeof err === "string") return { message: err, stack: null };
  let s: string;
  try {
    s = JSON.stringify(err) ?? String(err);
  } catch {
    s = String(err);
  }
  return { message: `Non-error thrown: ${truncate(s, 500)}`, stack: null };
}

export type Sender = (r: PhoneErrorReport) => Promise<boolean>; // true = delivered (or refused for good)

/** Queue with de-duplication and caps. `send` posts one report; on failure the report waits for the next flush. */
export function createErrorQueue(opts: { send: Sender; context: () => { release: string | null; platform: string | null; url?: string | null } }) {
  const seen = new Set<string>();
  const queue: PhoneErrorReport[] = [];
  let accepted = 0;
  let running: Promise<void> | null = null;

  /** Send what's waiting, one at a time (a second call while sending gets the same run). */
  function flush(): Promise<void> {
    if (running) return running;
    const run: Promise<void> = (async () => {
      while (queue.length) {
        const ok = await opts.send(queue[0]!).catch(() => false);
        if (!ok) break; // offline / server down: try again later
        queue.shift();
      }
    })().finally(() => {
      if (running === run) running = null; // .finally is always later, so `running` is set by then
    });
    running = run;
    return run;
  }

  /** A report saved before the last crash (see error-reporter.ts): send as it is. */
  function enqueue(r: PhoneErrorReport) {
    if (queue.length >= MAX_QUEUED) return;
    queue.push(r);
    void flush();
  }

  /** Returns the queued report (null when skipped: noise, a repeat, or over the cap). */
  function report(err: unknown, extra?: Record<string, unknown>): PhoneErrorReport | null {
    try {
      const { message, stack } = describeError(err);
      if (isNoiseError(message, stack)) return null;
      const key = `${message}\n${(stack ?? "").split("\n").slice(0, 2).join("\n")}`;
      if (seen.has(key) || accepted >= MAX_PER_RUN) return null;
      seen.add(key);
      accepted++;
      const ctx = opts.context();
      const r: PhoneErrorReport = {
        source: "phone",
        message: truncate(message, ERROR_LIMITS.message),
        stack: stack ? truncate(stack, ERROR_LIMITS.stack) : null,
        url: ctx.url ?? null,
        release: ctx.release,
        platform: ctx.platform,
        extra: extra ?? null,
      };
      queue.push(r);
      if (queue.length > MAX_QUEUED) queue.shift(); // keep the newest
      void flush();
      return r;
    } catch {
      return null; // reporting must never crash the app
    }
  }

  return { report, enqueue, flush, pending: () => queue.length };
}
