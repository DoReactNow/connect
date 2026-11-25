import { useCallback, useEffect, useRef } from "react";

/** Run `fn` once, `ms` after the last call (a burst of calls → one run). `cancel()` drops a waiting run. */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms = 400) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const run = (...a: A) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      fn(...a);
    }, ms);
  };
  run.cancel = () => {
    if (t) clearTimeout(t);
    t = null;
  };
  return run;
}

/**
 * Stable debounced version of `fn` for live updates (realtime events): several events in a row reload once, 400 ms
 * after the last one. Always calls the latest `fn`; a waiting run is dropped when the screen goes away.
 */
export function useDebounced(fn: () => unknown, ms = 400) {
  const latest = useRef(fn);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void latest.current();
    }, ms);
  }, [ms]);
}
