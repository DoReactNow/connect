/**
 * How the phone's requests survive a bad connection (Amit 2026-12-14: blank screens, "takes forever").
 *
 * A phone sends everything to a server over one connection, and keeps using it after it has gone silent (the phone
 * slept, Wi-Fi ↔ mobile data, a lift) — for minutes; an answer cut off half-way never ended at all. So requests go
 * over numbered "lines", each its own connection:
 *  - no complete answer after HEDGE_MS → the same question goes out over a new line too, the first complete answer
 *    wins, and everything after it uses the line that answered;
 *  - `renew()` — back from the background, the network changed — starts on a new line straight away.
 *
 * Every limit here covers the WHOLE answer (headers and body).
 * Pure (no Expo / React Native imports) so test/transport.test.mjs can run it; wired up in lib/net.ts.
 */
export type WireRequest = { url: string; method: string; headers: Record<string, string>; body?: string };
export type WireResponse = { status: number; text: string; headers?: Record<string, string> };
/** Ask over line number `line`. Must resolve only with the complete answer. */
export type Ask<R extends WireRequest = WireRequest> = (line: number, req: R, signal: AbortSignal) => Promise<WireResponse>;

/** No complete answer after this long: ask over a new line too (loading only, never for changes). */
export const HEDGE_MS = 3_000;
/** Loading gives up after this long in total. */
export const GET_TIMEOUT_MS = 20_000;
/** Changes (send, save…) are asked once and wait longer: repeating them could do them twice. */
export const WRITE_TIMEOUT_MS = 30_000;
/** Requests that run late together share one new line, if it was opened this recently. */
const SHARE_MS = 2_500;

export class NoAnswer extends Error {}

/** `onSilent`: the usual line didn't answer but a new one did — the live connection is probably dead as well. */
export function createTransport<R extends WireRequest = WireRequest>(ask: Ask<R>, onSilent: () => void = () => {}) {
  let current = 0; // the line to use
  let newest = 0;
  let openedAt = -Infinity;

  const open = () => {
    openedAt = Date.now();
    return ++newest;
  };
  /** Another line than `line`, which isn't answering. */
  const otherThan = (line: number) => (current > line ? current : newest > line && Date.now() - openedAt < SHARE_MS ? newest : open());
  const moveTo = (line: number) => {
    if (line > current) current = line;
  };

  function run(line: number, req: R, ms: number, outer?: AbortSignal | null) {
    const ctl = new AbortController();
    const cancel = () => ctl.abort();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = new Promise<WireResponse>((ok, no) => {
      // Rejects by itself: the limit holds even if the request ignores the abort
      ctl.signal.addEventListener("abort", () => no(new NoAnswer("no answer")));
      timer = setTimeout(cancel, ms);
      if (outer?.aborted) return cancel();
      outer?.addEventListener("abort", cancel);
      ask(line, req, ctl.signal).then(ok, no);
    }).finally(() => {
      if (timer) clearTimeout(timer);
      outer?.removeEventListener("abort", cancel);
    });
    return { done, cancel };
  }

  /** Loading: safe to ask twice. */
  function get(req: R, outer?: AbortSignal | null): Promise<WireResponse> {
    const a = current;
    const first = run(a, req, GET_TIMEOUT_MS, outer);
    let second: ReturnType<typeof run> | null = null;
    return new Promise<WireResponse>((ok, no) => {
      let settled = false;
      let failed = 0;
      const win = (r: WireResponse) => {
        settled = true;
        clearTimeout(hedge);
        ok(r);
      };
      const lose = (e: unknown) => {
        if (settled) return;
        failed++;
        if (!second && !outer?.aborted) return askAgain(); // failed outright: try a new line now
        if (second && failed < 2) return; // the other is still going
        settled = true;
        clearTimeout(hedge);
        no(e);
      };
      const askAgain = () => {
        if (settled || second) return;
        const b = otherThan(a);
        second = run(b, req, GET_TIMEOUT_MS - HEDGE_MS, outer);
        second.done.then((r) => {
          const wasUsed = current >= b;
          moveTo(b); // even if the first answered meanwhile, this one is known to work
          if (settled) return;
          win(r);
          first.cancel();
          if (!wasUsed) onSilent();
        }, lose);
      };
      const hedge = setTimeout(askAgain, HEDGE_MS);
      first.done.then((r) => !settled && win(r), lose); // a late second answer is simply ignored
    });
  }

  /** Changes: asked once. No answer → the next request uses another line. */
  async function write(req: R, outer?: AbortSignal | null, ms = WRITE_TIMEOUT_MS): Promise<WireResponse> {
    const line = current;
    try {
      return await run(line, req, ms, outer).done;
    } catch (e) {
      if (!outer?.aborted) moveTo(otherThan(line));
      throw e;
    }
  }

  /** The old connection is probably dead: use a new line from now on. */
  const renew = () => moveTo(open());

  return { get, write, renew };
}
