import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useState } from "react";
import { setTimePrefs } from "./dates";
import { useApi } from "./use-api";

export type Alerts = {
  dms: boolean; mentions: boolean; threadReplies: boolean; allChannelMessages: boolean; keywords: string[]; emailMissed: boolean;
  dndEnabled: boolean; dndStart: string; dndEnd: string; dndDays: number[];
  taskAssigned: boolean; taskDueSoon: boolean; taskOverdue: boolean; taskComments: boolean; taskReview: boolean;
};
export type Me = {
  user: { id: string; name: string; email: string };
  org: { id: string; name: string; role: string };
  orgs: { id: string; name: string; role: string }[];
  role: string;
  timezone: string;
  theme: "system" | "light" | "dark";
  clock?: "12h" | "24h"; // Settings → Appearance (older servers don't send it → 12-hour)
  weekStart?: "mon" | "sun";
  status: { status: "available" | "away" | "dnd"; text: string | null; emoji: string | null; expiresAt?: string | null };
  statuses?: Record<string, string>; // userId → "available" | "away" | "dnd"
  features: { leads: boolean };
  appLock: "allowed" | "off";
  alerts: Alerts;
};
/** You → Pause notifications sets Do not disturb with this status text and an end time. */
export const PAUSE_TEXT = "Notifications paused";
/** Paused right now? Returns the end time. */
export const pausedUntil = (me: Me | null) => {
  const st = me?.status;
  if (st?.status !== "dnd" || st.text !== PAUSE_TEXT || !st.expiresAt) return null;
  const d = new Date(st.expiresAt);
  return d.getTime() > Date.now() ? d : null;
};
/** Custom status text, unless it has expired (the server keeps it until it's replaced). */
export const liveStatusText = (me: Me | null) => {
  const st = me?.status;
  if (!st?.text) return null;
  if (st.expiresAt && new Date(st.expiresAt).getTime() < Date.now()) return null;
  return st.text;
};
export type Person ={ id: string; name: string; email: string; role: string };
export type Project = { id: string; name: string; color: string };
type Meta = { people: Person[]; projects: Project[]; prefix: string; tz: string };

const ME_KEY = "connect.me";
const Ctx = createContext<{ me: Me | null; meta: Meta | null; reload: () => Promise<void> }>({ me: null, meta: null, reload: async () => {} });

/** Who I am, my settings, and the people / projects list (for names, @mentions and quick add). */
export function MeProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const me = useApi<Me>("/api/m/me");
  const meta = useApi<Meta>("/api/tasks/meta");
  // Last copy of "me" saved on the phone: shown straight away at launch so the name, organisation badge and tabs
  // (Leads vs Activity) don't flash "?" / the wrong tabs while the server answers. Only used for the same person.
  const [saved, setSaved] = useState<Me | null>(null);
  useEffect(() => {
    void SecureStore.getItemAsync(ME_KEY)
      .then((v) => {
        const m = v ? (JSON.parse(v) as Me) : null;
        if (m?.user?.id === userId) setSaved(m);
      })
      .catch(() => {});
  }, [userId]);
  useEffect(() => {
    if (!me.data) return;
    // Small copy (no presence map) — the phone's secure storage is meant for small values
    const { statuses: _s, ...small } = me.data;
    void SecureStore.setItemAsync(ME_KEY, JSON.stringify(small)).catch(() => {});
  }, [me.data]);
  // Clock / Week starts on (Settings → Appearance): set before children render so their times follow it
  const cur = me.data ?? saved;
  if (cur) setTimePrefs(cur.clock, cur.weekStart);
  const reload = async () => {
    await Promise.all([me.reload(), meta.reload()]);
  };
  return <Ctx.Provider value={{ me: me.data ?? saved, meta: meta.data, reload }}>{children}</Ctx.Provider>;
}
export const useMe = () => useContext(Ctx);
export function usePeople() {
  const { meta } = useMe();
  const map = new Map((meta?.people ?? []).map((p) => [p.id, p]));
  return { list: meta?.people ?? [], name: (id: string | null | undefined) => (id ? (map.get(id)?.name ?? "Someone") : "Someone") };
}
