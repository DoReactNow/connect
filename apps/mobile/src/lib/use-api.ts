import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { onResync } from "./resync";

/**
 * Reloads of the same address that overlap share one request (the tab bar and the Chats screen both reload
 * /api/chat/conversations after the same live event).
 */
const inFlight = new Map<string, Promise<unknown>>();
function shared<T>(path: string): Promise<T> {
  const running = inFlight.get(path);
  if (running) return running as Promise<T>;
  const p = api<T>(path).finally(() => inFlight.delete(path));
  inFlight.set(path, p);
  return p;
}

/** Load a GET endpoint; `reload` for pull-to-refresh. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [refreshing, setRefreshing] = useState(false);
  const fetchIt = useCallback(async () => {
    if (!path) return;
    try {
      setData(await shared<T>(path));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load");
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path)
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : "Couldn't load"))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [path]);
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
  return { data, error, loading, refreshing, reload, refresh };
}
