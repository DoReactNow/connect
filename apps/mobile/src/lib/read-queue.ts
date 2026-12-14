/**
 * "Mark as read" that can't fail in front of anyone (Amit 2026-12-14: "Couldn't mark read" popped up over another
 * tab, up to 30 s after the tap, on a weak signal). The item shows as read at once; the server is told in the
 * background and, when it can't be reached, again later (after a pause, or when the connection comes back).
 * Pure (no Expo / React Native imports) so test/read-queue.test.mjs can run it; wired up in lib/activity-read.ts.
 */
export type ReadItem = { id: string; read: boolean; at: string };
export type ReadQueueDeps = {
  /** The newest activity items, as the server sees them now. */
  list: () => Promise<ReadItem[]>;
  markRead: (ids: string[]) => Promise<unknown>;
  /** True when trying again later can help (no connection, timeout, server restarting). */
  retryable: (e: unknown) => boolean;
  onDone: (ids: string[]) => void;
  later: (fn: () => void, ms: number) => void;
};
const ROUNDS = 5; // the list holds the latest 80 items; a few rounds cover a long backlog
const FIRST_RETRY = 3_000;
const MAX_RETRY = 60_000;

export function createReadQueue(d: ReadQueueDeps) {
  const ids = new Set<string>();
  let allBefore = 0; // "Mark all read" pressed at this time (0 = not waiting); newer items stay unread
  let running = false;
  let waiting = false;
  let pause = FIRST_RETRY;
  let generation = 0; // clear() (sign-out, another organisation) makes a running send stop

  const pending = () => ids.size > 0 || allBefore > 0;

  async function flush() {
    if (running || !pending()) return;
    running = true;
    const mine = generation;
    try {
      while (mine === generation && pending()) {
        if (ids.size) {
          const batch = [...ids].slice(0, 200);
          await d.markRead(batch);
          if (mine !== generation) return;
          batch.forEach((id) => ids.delete(id));
          d.onDone(batch);
          continue;
        }
        const until = allBefore;
        const done: string[] = [];
        for (let i = 0; i < ROUNDS; i++) {
          const unread = (await d.list()).filter((x) => !x.read && new Date(x.at).getTime() <= until).map((x) => x.id);
          if (mine !== generation) return;
          if (!unread.length) break;
          await d.markRead(unread);
          if (mine !== generation) return;
          done.push(...unread);
        }
        if (allBefore === until) allBefore = 0; // pressed again meanwhile: go round once more
        d.onDone(done);
      }
      pause = FIRST_RETRY;
    } catch (e) {
      if (mine !== generation) return;
      if (!d.retryable(e)) {
        // The server said no (signed out, no access): the list shows the truth at its next reload
        ids.clear();
        allBefore = 0;
        d.onDone([]);
      } else if (!waiting) {
        waiting = true;
        d.later(() => {
          waiting = false;
          void flush();
        }, pause);
        pause = Math.min(pause * 2, MAX_RETRY);
      }
    } finally {
      running = false;
      if (mine !== generation && pending()) void flush();
    }
  }

  return {
    read(id: string) {
      ids.add(id);
      return flush();
    },
    readAll(now = Date.now()) {
      allBefore = now;
      return flush();
    },
    /** Shown as read although the server may not know yet. */
    isPending: (x: { id: string; at: string }) => ids.has(x.id) || (allBefore > 0 && new Date(x.at).getTime() <= allBefore),
    allPending: () => allBefore > 0,
    flush,
    clear() {
      generation++;
      ids.clear();
      allBefore = 0;
      pause = FIRST_RETRY;
    },
  };
}
