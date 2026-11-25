import { useEffect, useState, useSyncExternalStore } from "react";
import { authClient } from "./auth-client";
import { API_URL } from "./config";

/**
 * Profile photos for the Avatar: person id → photo link ("/api/people/avatar/<id>?v=…"), filled from the people list
 * (/api/tasks/meta) and the person screen. The links need the signed-in session, so images load with the Cookie header.
 */
const photos = new Map<string, string | null>();
const subs = new Set<() => void>();
let version = 0;
const emit = () => {
  version++;
  subs.forEach((f) => f());
};

/** Remember photo links (null = no photo). Only changes trigger a re-render. */
export function setPhotos(list: { id: string; image?: string | null }[]) {
  let changed = false;
  for (const p of list) {
    if (p.image === undefined) continue;
    const v = p.image ?? null;
    if (photos.get(p.id) !== v) {
      photos.set(p.id, v);
      changed = true;
    }
  }
  if (changed) emit();
}
export const setPhoto = (id: string, image: string | null) => setPhotos([{ id, image }]);
export const photoOf = (id?: string | null) => (id ? (photos.get(id) ?? null) : null);

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
/** The photo link for this person (re-renders when it changes). */
export function usePhoto(id?: string | null) {
  useSyncExternalStore(subscribe, () => version);
  return photoOf(id);
}

// The session cookie, read once and kept for a few minutes (every avatar needs it).
let cookie: { v: string | null; at: number } | null = null;
let pending: Promise<string | null> | null = null;
async function sessionCookie() {
  if (cookie && Date.now() - cookie.at < 5 * 60_000) return cookie.v;
  pending ??= Promise.resolve(authClient.getCookie())
    .then((v) => {
      cookie = { v: v || null, at: Date.now() };
      return cookie.v;
    })
    .catch(() => null)
    .finally(() => {
      pending = null;
    });
  return pending;
}

export type PhotoSource = { uri: string; headers?: Record<string, string>; cacheKey?: string };
/** An expo-image source for a photo link (absolute URL + session cookie), or null while it isn't known. */
export function usePhotoSource(path?: string | null): PhotoSource | null {
  const [c, setC] = useState<string | null | undefined>(() => (cookie ? cookie.v : undefined));
  useEffect(() => {
    if (!path || c !== undefined) return;
    let live = true;
    void sessionCookie().then((v) => live && setC(v));
    return () => {
      live = false;
    };
  }, [path, c]);
  if (!path || c === undefined) return null;
  const uri = /^https?:/.test(path) ? path : `${API_URL}${path}`;
  return { uri, cacheKey: uri, headers: c ? { Cookie: c } : undefined };
}
