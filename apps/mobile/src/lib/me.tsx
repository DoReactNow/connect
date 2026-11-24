import { createContext, useContext } from "react";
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
  status: { status: "available" | "away" | "dnd"; text: string | null; emoji: string | null };
  statuses?: Record<string, string>; // userId → "available" | "away" | "dnd"
  features: { leads: boolean };
  appLock: "allowed" | "off";
  alerts: Alerts;
};
export type Person = { id: string; name: string; email: string; role: string };
export type Project = { id: string; name: string; color: string };
type Meta = { people: Person[]; projects: Project[]; prefix: string; tz: string };

const Ctx = createContext<{ me: Me | null; meta: Meta | null; reload: () => Promise<void> }>({ me: null, meta: null, reload: async () => {} });

/** Who I am, my settings, and the people / projects list (for names, @mentions and quick add). */
export function MeProvider({ children }: { children: React.ReactNode }) {
  const me = useApi<Me>("/api/m/me");
  const meta = useApi<Meta>("/api/tasks/meta");
  const reload = async () => {
    await Promise.all([me.reload(), meta.reload()]);
  };
  return <Ctx.Provider value={{ me: me.data, meta: meta.data, reload }}>{children}</Ctx.Provider>;
}
export const useMe = () => useContext(Ctx);
export function usePeople() {
  const { meta } = useMe();
  const map = new Map((meta?.people ?? []).map((p) => [p.id, p]));
  return { list: meta?.people ?? [], name: (id: string | null | undefined) => (id ? (map.get(id)?.name ?? "Someone") : "Someone") };
}
