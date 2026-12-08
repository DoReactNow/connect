/**
 * An invite link that opened the app (https://app.jdconnect.in/invite/<id>, or connect://invite/<id>) waits here
 * until the person is signed in; InviteCatcher in _layout.tsx then accepts it (store build 2026-12-09).
 */
let pending: string | null = null;
const listeners = new Set<(id: string) => void>();

export function setPendingInvite(id: string) {
  pending = id;
  listeners.forEach((l) => l(id));
}
/** The waiting invite, once: whoever takes it accepts it. */
export function takePendingInvite() {
  const id = pending;
  pending = null;
  return id;
}
export function onPendingInvite(fn: (id: string) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
