import { api, ApiError } from "./api";
import { badgesChanged } from "./badges";
import { currentScope } from "./cache";
import { dismissNotificationIdsPush } from "./push";
import { createReadQueue, type ReadItem } from "./read-queue";
import { onResync } from "./resync";
import { rpc } from "./rpc";

const listeners = new Set<() => void>();
/** The server has caught up (or refused): reload the Activity list. */
export const onActivityRead = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const queue = createReadQueue({
  list: async () => (await api<{ items: ReadItem[] }>("/api/m/activity?type=all")).items,
  markRead: (ids) => rpc("activity.read", ids),
  retryable: (e) => !(e instanceof ApiError) || e.status === 0 || e.status === 429 || e.status >= 500,
  onDone: (ids) => {
    if (ids.length) void dismissNotificationIdsPush(ids);
    listeners.forEach((l) => l());
    badgesChanged();
  },
  later: (fn, ms) =>
    void setTimeout(() => {
      sameScope();
      fn();
    }, ms),
});
onResync(() => {
  sameScope();
  void queue.flush();
});

// What's waiting belongs to one person in one organisation: dropped after a switch or sign-out
let scopeKey = "";
function sameScope() {
  const s = currentScope();
  const key = s ? `${s.user}|${s.org}` : "";
  if (key !== scopeKey) queue.clear();
  scopeKey = key;
}
export function markActivityRead(id: string) {
  sameScope();
  void dismissNotificationIdsPush([id]);
  void queue.read(id);
}
export function markAllActivityRead() {
  sameScope();
  void queue.readAll();
}
export const isReadPending = queue.isPending;
