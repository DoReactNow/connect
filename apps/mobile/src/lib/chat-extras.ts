import { useEffect, useState } from "react";
import { api } from "./api";
import { rpc } from "./rpc";

/**
 * Teams you can @mention as a group, and the messages you saved for later (same list as the website).
 * Loaded once when the tabs open (app/(tabs)/_layout.tsx) and kept up to date after each Save / Remove.
 */
export type MentionTeam = { id: string; name: string; members: number };

let teams: MentionTeam[] = [];
let saved = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function loadChatExtras() {
  const [d, s] = await Promise.all([
    api<{ teams?: MentionTeam[] }>("/api/chat/directory").catch(() => null),
    api<{ ids: string[] }>("/api/chat/saved").catch(() => null),
  ]);
  if (d) teams = d.teams ?? [];
  if (s) saved = new Set(s.ids);
  emit();
}

export const getTeams = () => teams;
export const isSaved = (messageId: string) => saved.has(messageId);

/** Save for later / Remove from saved. Returns true when it's now saved. */
export async function toggleSaved(messageId: string) {
  const on = !saved.has(messageId);
  const ids = await rpc<string[]>("chat.save", messageId, on);
  saved = new Set(Array.isArray(ids) ? ids : on ? [...saved, messageId] : [...saved].filter((x) => x !== messageId));
  emit();
  return on;
}

/** Re-render when the saved list or teams change. */
export function useChatExtras() {
  const [, setN] = useState(0);
  useEffect(() => {
    const l = () => setN((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { teams, saved };
}
