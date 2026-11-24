/** Tell the tab bar to refresh its counts (after marking Activity read, opening a chat…). */
const listeners = new Set<() => void>();
export const onBadgesChanged = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const badgesChanged = () => listeners.forEach((l) => l());
