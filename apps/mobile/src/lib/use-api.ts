import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { cacheGet, cacheSet, useCacheScope } from "./cache";
import { onResync } from "./resync";
import { t } from "./i18n/core";

/**
 * Reloads of the same address that overlap share one request (the tab bar and the Chats screen both reload
 * /api/chat/conversations after the same live event). But "load it again" — pulled down, Try again, the phone woke up —
 * never waits on an old request that may be stuck: past STUCK_MS it asks anew (Amit 2026-12-14: the spinner that never
 * ended).
 */
const STUCK_MS = 2_500;
const inFlight = new Map<string, { p: Promise<unknown>; at: number }>();
function shared<T>(path: string, tag = "", again = false): Promise<T> {
  const key = `${tag}|${path}`; // per organisation: a request from before a switch isn't the new one's answer
  const running = inFlight.get(key);
  if (running && !(again && Date.now() - running.at > STUCK_MS)) return running.p as Promise<T>;
  const entry = { p: undefined as unknown as Promise<T>, at: Date.now() };
  entry.p = api<T>(path).finally(() => {
    if (inFlight.get(key) === entry) inFlight.delete(key);
  });
  inFlight.set(key, entry);
  return entry.p;
}
/** Worth trying again by itself: no connection, a timeout, the server restarting. Not "no access" or "not found". */
export const canRetry = (e: unknown) => !(e instanceof ApiError) || e.status === 0 || e.status === 429 || e.status >= 500;
/** Pauses between automatic tries while a screen has nothing to show. */
export const RETRY_PAUSES = [3_000, 6_000, 12_000, 30_000];
export const retryPause = (n: number) => RETRY_PAUSES[Math.min(n, RETRY_PAUSES.length - 1)]!;

/**
 * Load a GET endpoint; `reload` for pull-to-refresh.
 *
 * Opens instantly: the copy saved on the phone last time (lib/cache) shows on the first frame (`loading` false) while
 * the server is asked quietly; the answer replaces it and is saved for next time. Offline, screens keep the saved copy
 * (`stale` true) and the offline strip explains — screens show "Couldn't load" only when there's nothing saved
 * (they check `error && !data`). `{ cache: false }` for answers not worth keeping.
 */
export function useApi<T>(path: string | null, opts: { cache?: boolean } = {}) {
  const scope = useCacheScope();
  const useCache = opts.cache !== false;
  const org = scope?.org;
  const cached = () => (path && useCache ? cacheGet<T>(scope, path) : null);
  const [data, setData] = useState<T | null>(cached);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !!path && data == null);
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(() => data != null);
  // The address (and person) this screen's data is for: another address shows its own saved copy straight away
  const forKey = `${scope?.user ?? ""}|${scope?.org ?? ""}|${path ?? ""}`;
  const [shownFor, setShownFor] = useState({ key: forKey, path, scoped: !!scope });
  if (shownFor.key !== forKey) {
    const c = cached();
    // another address, or another person / organisation: start from that one's saved copy
    if (shownFor.path !== path || shownFor.scoped) {
      setData(c);
      setLoading(!!path && c == null);
      setStale(c != null);
      setError(null);
    } else if (c != null && data == null) {
      // the signed-in session arrived after the first frame: show the saved copy now
      setData(c);
      setLoading(false);
      setStale(true);
    }
    setShownFor({ key: forKey, path, scoped: !!scope });
  }
  // Answers can arrive out of order (a stuck request and its replacement) or after the screen moved to another address:
  // only the newest one for the current address counts
  const turn = useRef({ key: forKey, asked: 0, shown: 0 });
  useEffect(() => {
    if (turn.current.key !== forKey) turn.current = { key: forKey, asked: 0, shown: 0 };
  }, [forKey]);
  const [retryable, setRetryable] = useState(false);
  const load = useCallback(
    async (again: boolean) => {
      if (!path) return;
      const mine = turn.current;
      const n = ++mine.asked;
      const old = () => turn.current !== mine || n < mine.shown;
      try {
        const d = await shared<T>(path, org, again);
        if (useCache) cacheSet(scope, path, d);
        if (old()) return;
        mine.shown = n;
        setData(d);
        setError(null);
        setStale(false);
        setLoading(false);
      } catch (e) {
        if (old() || n < mine.asked) return; // a newer try is on its way: wait for that one
        setRetryable(canRetry(e));
        setError(e instanceof Error ? e.message : t("common.couldntLoad"));
        setLoading(false);
      }
    },
    [path, org, useCache, scope],
  );
  const fetchIt = useCallback(() => load(true), [load]);
  useEffect(() => {
    // state changes only after the server answers
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
  }, [load]);
  // Phone woke up / connection came back: reload quietly
  useEffect(() => (path ? onResync(() => void fetchIt()) : undefined), [path, fetchIt]);
  // Nothing to show and the server couldn't be reached: keep trying, so the screen fills in by itself
  const waiting = !!error && retryable && data == null && !!path;
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        void fetchIt();
        next();
      }, retryPause(n++));
    };
    next();
    return () => clearTimeout(timer);
  }, [waiting, fetchIt]);
  /** Pull-to-refresh: shows the spinner. */
  const empty = data == null;
  const reload = useCallback(async () => {
    setRefreshing(true);
    if (empty) {
      // "Try again": show that it's loading, not the old error
      setError(null);
      setLoading(true);
    }
    await fetchIt();
    setRefreshing(false);
  }, [fetchIt, empty]);
  /** Quiet refresh for live updates (no spinner). */
  const refresh = fetchIt;
  return { data, error, loading, refreshing, reload, refresh, stale };
}
