import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { cacheGet, cacheSet, useCacheScope } from "./cache";
import { onResync } from "./resync";
import { t } from "./i18n/core";

/**
 * Reloads of the same address that overlap share one request (the tab bar and the Chats screen both reload
 * /api/chat/conversations after the same live event).
 */
const inFlight = new Map<string, Promise<unknown>>();
function shared<T>(path: string, tag = ""): Promise<T> {
  const key = `${tag}|${path}`; // per organisation: a request from before a switch isn't the new one's answer
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const p = api<T>(path).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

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
  const got = useCallback(
    (d: T) => {
      setData(d);
      setError(null);
      setStale(false);
      if (path && useCache) cacheSet(scope, path, d);
    },
    [path, useCache, scope],
  );
  const fetchIt = useCallback(async () => {
    if (!path) return;
    try {
      got(await shared<T>(path, org));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.couldntLoad"));
    } finally {
      setLoading(false);
    }
  }, [path, got, org]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    shared<T>(path, org)
      .then((d) => live && got(d))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : t("common.couldntLoad")))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // `got` changes with the signed-in scope; asking the server again for that is what we want
  }, [path, got, org]);
  // Phone woke up / connection came back: reload quietly
  useEffect(() => (path ? onResync(() => void fetchIt()) : undefined), [path, fetchIt]);
  /** Pull-to-refresh: shows the spinner. */
  const reload = useCallback(async () => {
    setRefreshing(true);
    await fetchIt();
    setRefreshing(false);
  }, [fetchIt]);
  /** Quiet refresh for live updates (no spinner). */
  const refresh = fetchIt;
  return { data, error, loading, refreshing, reload, refresh, stale };
}
