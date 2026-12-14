/**
 * "Catch up now": fired when the live connection comes back (after the phone slept or lost signal) and when the app
 * returns to the front. Every screen that loads data with useApi reloads on it, and an open chat fetches the
 * messages it missed — so nothing shows stale data after the phone was locked.
 */
const listeners = new Set<() => void>();
let last = 0;
export function onResync(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function resynced() {
  // Reconnect, "app active" and "network is back" usually arrive together: run once
  const now = Date.now();
  if (now - last < 1500) return;
  last = now;
  listeners.forEach((l) => l());
}
