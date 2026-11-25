import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";

/**
 * Open the full emoji picker (app/emoji.tsx) and get the chosen emoji back:
 *   pickEmoji("React", (e) => …)
 * The picker remembers the last 16 picks ("Recent").
 */
let pending: ((e: string) => void) | null = null;
export function pickEmoji(title: string, onPick: (emoji: string) => void, opts: { custom?: boolean } = {}) {
  pending = onPick;
  // custom: also offer the team's own emoji (":name:") — messages and reactions only, not the status emoji
  router.push({ pathname: "/emoji", params: { title, ...(opts.custom ? { custom: "1" } : {}) } });
}
/** Called by the picker screen. */
export function emojiPicked(e: string) {
  const fn = pending;
  pending = null;
  if (fn) setTimeout(() => fn(e), 50);
  void remember(e);
}

const KEY = "connect.recentEmoji";
const DEFAULT = ["👍", "❤️", "😂", "🎉", "👀", "🙏", "✅", "🔥"]; // same order as the quick reactions (web + phone)
let cache: string[] | null = null;
export async function recentEmoji(): Promise<string[]> {
  if (cache) return cache;
  try {
    const v = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "[]") as unknown;
    cache = Array.isArray(v) && v.length ? v.filter((x): x is string => typeof x === "string").slice(0, 16) : DEFAULT;
  } catch {
    cache = DEFAULT;
  }
  return cache;
}
async function remember(e: string) {
  const list = [e, ...(await recentEmoji()).filter((x) => x !== e)].slice(0, 16);
  cache = list;
  await SecureStore.setItemAsync(KEY, JSON.stringify(list)).catch(() => {});
}
