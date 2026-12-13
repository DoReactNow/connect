import * as SecureStore from "expo-secure-store";
import { BUILTIN_PERMISSIONS, type PermissionKey } from "@connect/db/permissions";
import { createContext, useContext, useEffect, useState } from "react";
import { setPhotos } from "./avatars";
import { setProfileTz, setTimePrefs } from "./dates";
import { useApi } from "./use-api";
import { setAppearancePrefs } from "./appearance-prefs";
import { setLanguage, t } from "./i18n/core";

export type Alerts = {
  dms: boolean; mentions: boolean; threadReplies: boolean; allChannelMessages: boolean; keywords: string[]; emailMissed: boolean;
  dndEnabled: boolean; dndStart: string; dndEnd: string; dndDays: number[];
  taskAssigned: boolean; taskDueSoon: boolean; taskOverdue: boolean; taskComments: boolean; taskReview: boolean;
};
export type StatusKind = "available" | "away" | "busy" | "dnd" | "invisible";
/** "Available", "Busy"… in the person's language (status.kinds in lib/i18n). */
export const statusLabel = (k: StatusKind) => t(`status.kinds.${k}`);
export type Me = {
  user: { id: string; name: string; email: string; image?: string | null; title?: string | null; department?: string | null };
  org: { id: string; name: string; role: string };
  orgs: { id: string; name: string; role: string }[];
  role: string;
  /** Settings → Roles (2026-12-09): named permissions; missing on older servers → fall back to role rules */
  permissions?: string[];
  timezone: string;
  theme: "system" | "light" | "dark";
  clock?: "12h" | "24h"; // Settings → Appearance (older servers don't send it → 12-hour)
  weekStart?: "mon" | "sun";
  density?: "comfortable" | "compact"; // Settings → Appearance (R2-10)
  textSize?: "small" | "default" | "large";
  accent?: "indigo" | "blue" | "green" | "amber" | "rose";
  language?: "en" | "hi"; // You → Language (older servers don't send it → English)
  // R2-3: + "busy" | "invisible". expiresAt ends the whole status ("Clear after"). ooo* = my out of office (newer servers)
  status: { status: StatusKind; text: string | null; emoji: string | null; expiresAt?: string | null; oooUntil?: string | null; oooLabel?: string | null; oooMessage?: string | null };
  statuses?: Record<string, string>; // userId → "available" | "away" | "busy" | "dnd" (others' Invisible arrives as "available")
  ooo?: Record<string, string>; // userId → "28 Nov" while out of office
  features: { leads: boolean };
  blocked?: string[]; // people I blocked (2026-12-13; older servers don't send it)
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
export type Person = { id: string; name: string; email: string; role: string; image?: string | null };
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
  // Read straight away (not after the first frame) so the app opens in the person's language.
  const [saved, setSaved] = useState<Me | null>(() => {
    try {
      const v = SecureStore.getItem(ME_KEY);
      const m = v ? (JSON.parse(v) as Me) : null;
      return m?.user?.id === userId ? m : null;
    } catch {
      return null;
    }
  });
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
    const { statuses: _s, ooo: _o, ...small } = me.data;
    void SecureStore.setItemAsync(ME_KEY, JSON.stringify(small)).catch(() => {});
  }, [me.data]);
  // Profile photos for every Avatar (newer servers send `image` with each person)
  useEffect(() => {
    if (meta.data?.people) setPhotos(meta.data.people);
  }, [meta.data]);
  // Clock / Week starts on (Settings → Appearance): set before children render so their times follow it
  const cur = me.data ?? saved;
  if (cur) {
    setTimePrefs(cur.clock, cur.weekStart);
    setProfileTz(cur.timezone);
    setAppearancePrefs(cur);
  }
  setLanguage(cur?.language); // Hindi or English for t() outside components and the date helpers
  const reload = async () => {
    await Promise.all([me.reload(), meta.reload()]);
  };
  return <Ctx.Provider value={{ me: me.data ?? saved, meta: meta.data, reload }}>{children}</Ctx.Provider>;
}
export const useMe = () => useContext(Ctx);
export function usePeople() {
  const { meta } = useMe();
  const map = new Map((meta?.people ?? []).map((p) => [p.id, p]));
  return { list: meta?.people ?? [], name: (id: string | null | undefined) => (id ? (map.get(id)?.name ?? t("common.someone")) : t("common.someone")) };
}

/**
 * May I do this? Named permissions from Settings → Roles (2026-12-09) — the same ones the website and server check.
 * An older server without `permissions` → the built-in defaults for my role.
 */
export function useCan() {
  const { me } = useMe();
  return (permission: PermissionKey) => {
    if (!me) return false;
    if (me.permissions) return me.permissions.includes(permission);
    return ((BUILTIN_PERMISSIONS[me.role as keyof typeof BUILTIN_PERMISSIONS] ?? []) as readonly string[]).includes(permission);
  };
}
