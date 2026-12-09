import { Directory, File, Paths } from "expo-file-system";
import { useMemo } from "react";
import { authClient } from "./auth-client";

/**
 * What the phone last loaded, kept on disk so screens open instantly and still show something offline (like Slack).
 * One JSON file per address under Caches/connect-cache/<user-id>/<hash>.json, keyed by organisation + address (the same
 * address means different data in another organisation). Reads are synchronous (memory first, then disk) so a screen
 * can show the saved copy on its very first frame; writes happen a moment later in the background. Kept under
 * ~10 MB: the oldest files are removed first. `clearCache()` wipes everything (sign-out).
 */

export type CacheScope = { user: string; org: string };

const MAX_BYTES = 10 * 1024 * 1024;
const TRIM_TO = 8 * 1024 * 1024;
const MAX_ENTRY = 1.5 * 1024 * 1024; // one answer bigger than this isn't worth keeping
const MEM_ENTRIES = 150;
const WRITE_DELAY = 400;

const mem = new Map<string, unknown>(); // file id → value
const misses = new Set<string>(); // file ids known not to be on disk (skip the disk check next time)
const pending = new Map<string, { user: string; name: string; text: string }>();
let timer: ReturnType<typeof setTimeout> | null = null;
let writes = 0;
let trimmedOnce = false;
let current: CacheScope | null = null;
const clearListeners = new Set<() => void>();

/** Two 32-bit FNV-1a hashes with different seeds → 16 hex characters (file names can't hold "/api/…?x=1"). */
function hash(s: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    a = Math.imul(a ^ ch, 0x01000193) >>> 0;
    b = Math.imul(b ^ ch, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");
// In the phone's Caches folder (QA 2026-12-10): files in Documents go into iCloud / Android backups, and these hold
// chats, leads and customer phone numbers. Caches is never backed up (Android's cache dir isn't either).
const root = () => {
  migrateOnce();
  return new Directory(Paths.cache, "connect-cache");
};
function userDir(user: string, create: boolean) {
  const d = new Directory(root(), safe(user));
  if (create && !d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

/**
 * Earlier versions kept the copy in Documents/cache: move what can't be fetched again (the send queue, "pin-" files)
 * to the new place and delete the rest, once per launch.
 */
let migrated = false;
function migrateOnce() {
  if (migrated) return;
  migrated = true;
  try {
    const old = new Directory(Paths.document, "cache");
    if (!old.exists) return;
    for (const d of old.list()) {
      if (!(d instanceof Directory)) continue;
      for (const f of d.list()) {
        if (!(f instanceof File) || !f.name.startsWith("pin-")) continue;
        try {
          const to = new Directory(Paths.cache, "connect-cache", d.name);
          if (!to.exists) to.create({ intermediates: true, idempotent: true });
          const dest = new File(to, f.name);
          if (!dest.exists) writeFile(dest, f.textSync());
        } catch {
          /* a queued message that can't be moved is dropped with the old folder */
        }
      }
    }
    old.delete();
  } catch {
    /* ignore: tried again next launch */
  }
}
const fullKey = (scope: CacheScope, key: string) => `${scope.org}|${key}`;
const idOf = (scope: CacheScope, key: string) => `${safe(scope.user)}/${hash(fullKey(scope, key))}`;
/** The send queue ("outbox:…") is never removed by the size clean-up — only by sign-out. */
const fileName = (scope: CacheScope, key: string) => `${key.startsWith("outbox:") ? "pin-" : ""}${hash(fullKey(scope, key))}.json`;

function remember(id: string, v: unknown) {
  mem.delete(id);
  mem.set(id, v);
  if (mem.size > MEM_ENTRIES) mem.delete(mem.keys().next().value as string);
}

/** The saved copy for this address, or null. Never throws. */
export function cacheGet<T>(scope: CacheScope | null, key: string): T | null {
  if (!scope) return null;
  const id = idOf(scope, key);
  if (mem.has(id)) return mem.get(id) as T;
  if (misses.has(id)) return null;
  try {
    const f = new File(userDir(scope.user, false), fileName(scope, key));
    if (!f.exists) {
      misses.add(id);
      return null;
    }
    const saved = JSON.parse(f.textSync()) as { k?: string; v?: T };
    if (saved.k !== fullKey(scope, key) || saved.v === undefined) {
      misses.add(id);
      return null;
    }
    remember(id, saved.v);
    return saved.v;
  } catch {
    misses.add(id);
    return null;
  }
}

/** Save a copy (memory now, disk shortly after). `now`: write straight away (the send queue). */
export function cacheSet(scope: CacheScope | null, key: string, value: unknown, opts: { now?: boolean } = {}) {
  if (!scope) return;
  const id = idOf(scope, key);
  remember(id, value);
  misses.delete(id);
  let text: string;
  try {
    text = JSON.stringify({ k: fullKey(scope, key), at: Date.now(), v: value });
  } catch {
    return;
  }
  if (text.length > MAX_ENTRY) return;
  pending.set(id, { user: scope.user, name: fileName(scope, key), text });
  if (opts.now) return flushWrites();
  if (!timer) timer = setTimeout(flushWrites, WRITE_DELAY);
}

function writeFile(f: File, text: string) {
  if (!f.exists) f.create();
  // Newer expo-file-system has writeSync (write is async); older builds only have a synchronous write
  const w = f as unknown as { writeSync?: (s: string) => void; write: (s: string) => unknown };
  if (typeof w.writeSync === "function") w.writeSync(text);
  else void w.write(text);
}

function flushWrites() {
  if (timer) clearTimeout(timer);
  timer = null;
  const batch = [...pending.values()];
  pending.clear();
  for (const p of batch) {
    try {
      writeFile(new File(userDir(p.user, true), p.name), p.text);
      writes++;
    } catch {
      // disk full / not available: the copy stays in memory only
    }
  }
  if (!trimmedOnce || writes >= 30) {
    trimmedOnce = true;
    writes = 0;
    setTimeout(trim, 1000);
  }
}

/** Over the size cap: delete the files written longest ago until it's back under. */
function trim() {
  try {
    const r = root();
    if (!r.exists) return;
    const files: { f: File; size: number; at: number }[] = [];
    for (const d of r.list()) {
      if (!(d instanceof Directory)) continue;
      for (const f of d.list()) if (f instanceof File) files.push({ f, size: f.size ?? 0, at: f.modificationTime ?? 0 });
    }
    let total = files.reduce((s, x) => s + x.size, 0);
    if (total <= MAX_BYTES) return;
    files.sort((x, y) => x.at - y.at);
    for (const x of files) {
      if (total <= TRIM_TO) break;
      if (x.f.name.startsWith("pin-")) continue;
      try {
        x.f.delete();
        total -= x.size;
      } catch {
        /* ignore */
      }
    }
    mem.clear();
    misses.clear();
  } catch {
    /* ignore */
  }
}

/** Sign-out: forget everything saved on this phone (all users), including messages waiting to send. */
export function clearCache() {
  if (timer) clearTimeout(timer);
  timer = null;
  pending.clear();
  mem.clear();
  misses.clear();
  current = null;
  clearListeners.forEach((l) => l());
  try {
    const r = root();
    if (r.exists) r.delete();
  } catch {
    /* ignore */
  }
}
export const onCacheCleared = (l: () => void) => {
  clearListeners.add(l);
  return () => {
    clearListeners.delete(l);
  };
};

/** Who's signed in and in which organisation (from the saved session) — the cache's folder and key prefix. */
export function useCacheScope(): CacheScope | null {
  const { data } = authClient.useSession();
  const user = data?.user?.id;
  const org = (data?.session as { activeOrganizationId?: string | null } | undefined)?.activeOrganizationId ?? "";
  const scope = useMemo(() => (user ? { user, org } : null), [user, org]);
  noteScope(scope);
  return scope;
}
function noteScope(scope: CacheScope | null) {
  if (scope && (current?.user !== scope.user || current.org !== scope.org)) current = scope;
}
/** The scope last seen by a screen (for code outside React, like the send queue). */
export const currentScope = () => current;
