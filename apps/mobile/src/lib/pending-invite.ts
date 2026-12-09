import * as SecureStore from "expo-secure-store";

/**
 * An invite link that opened the app (https://app.jdconnect.in/invite/<id>, or connect://invite/<id>) waits here
 * until the person is signed in; InviteCatcher in _layout.tsx then asks before joining (store build 2026-12-09,
 * QA 2026-12-10: ask first, and keep the invite when the app is closed before signing in).
 */
const KEY = "connect.pendingInvite";
let pending: string | null = null;
let loaded = false;
const listeners = new Set<(id: string) => void>();

/** The invite saved on the phone from an earlier launch (read once, synchronously, before anyone asks). */
function load() {
  if (loaded) return;
  loaded = true;
  try {
    pending = pending ?? SecureStore.getItem(KEY);
  } catch {
    /* no saved invite */
  }
}

export function setPendingInvite(id: string) {
  loaded = true;
  pending = id;
  void SecureStore.setItemAsync(KEY, id).catch(() => {});
  listeners.forEach((l) => l(id));
}
/** The waiting invite, once: whoever takes it handles it (accepts or the person says no). */
export function takePendingInvite() {
  load();
  const id = pending;
  if (id) clearPendingInvite();
  return id;
}
/** Forget the waiting invite (taken, declined, or signed out). */
export function clearPendingInvite() {
  loaded = true;
  pending = null;
  void SecureStore.deleteItemAsync(KEY).catch(() => {});
}
export function onPendingInvite(fn: (id: string) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
