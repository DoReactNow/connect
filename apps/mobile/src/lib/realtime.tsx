import { RealtimeEvent, type PresenceState } from "@connect/shared";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { io, type Socket } from "socket.io-client";
import { api } from "./api";
import { API_URL } from "./config";
import { useMe } from "./me";

/** Same live connection the website uses (new messages, lead and task changes, notifications). */
const Ctx = createContext<Socket | null>(null);
type Dot = "online" | "away" | "busy" | "offline";
const PresenceCtx = createContext<(id: string | null | undefined) => Dot | null>(() => null);
const RT_URL = process.env.EXPO_PUBLIC_REALTIME_URL ?? (__DEV__ ? "http://localhost:4001" : API_URL);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const [s] = useState<Socket>(() =>
    io(RT_URL, {
      autoConnect: false,
      transports: ["websocket"],
      auth: (cb) =>
        void api<{ token: string }>("/api/realtime/token")
          .then((r) => cb({ token: r.token }))
          .catch(() => cb({})),
    }),
  );
  useEffect(() => {
    if (__DEV__) {
      s.on("connect", () => console.log("[realtime] connected"));
      s.on("connect_error", (e) => console.log("[realtime] connect error:", e.message));
    }
    s.connect();
    // Phones sleep: reconnect when the app comes back to the front; show "away" while it's in the background.
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active" && !s.connected) s.connect();
      if (s.connected) s.emit(RealtimeEvent.PresenceSet, { state: st === "active" ? "online" : "idle" });
    });
    return () => {
      sub.remove();
      s.disconnect();
    };
  }, [s]);
  // Who's online (live, from the realtime server) + everyone's own status (Away / Do not disturb), like the website.
  const { me } = useMe();
  const [live, setLive] = useState<Record<string, PresenceState>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  useEffect(() => {
    if (me?.statuses) setOwn(me.statuses);
  }, [me?.statuses]);
  useEffect(() => {
    const load = () => s.emit(RealtimeEvent.PresenceList, null, (p: Record<string, PresenceState>) => setLive(p ?? {}));
    const onUpdate = (p: { userId: string; state?: PresenceState; custom?: { status?: string } }) => {
      if (p.state) setLive((prev) => ({ ...prev, [p.userId]: p.state! }));
      if (p.custom?.status) setOwn((prev) => ({ ...prev, [p.userId]: p.custom!.status! }));
    };
    s.on("connect", load);
    s.on(RealtimeEvent.PresenceUpdate, onUpdate);
    if (s.connected) load();
    return () => {
      s.off("connect", load);
      s.off(RealtimeEvent.PresenceUpdate, onUpdate);
    };
  }, [s]);
  const dotOf = (id: string | null | undefined): Dot | null => {
    if (!id) return null;
    if (own[id] === "dnd") return "busy";
    const p = live[id] ?? "offline";
    if (p === "offline") return "offline";
    return own[id] === "away" || p === "idle" ? "away" : "online";
  };
  return (
    <Ctx.Provider value={s}>
      <PresenceCtx.Provider value={dotOf}>{children}</PresenceCtx.Provider>
    </Ctx.Provider>
  );
}

/** Dot colour for a person's avatar: online / away / busy (do not disturb) / offline. */
export const usePresence = () => useContext(PresenceCtx);

/** Listen to one realtime event while the screen is mounted. */
export function useRealtime<T = unknown>(event: (typeof RealtimeEvent)[keyof typeof RealtimeEvent], handler: (p: T) => void) {
  const socket = useContext(Ctx);
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!socket) return;
    const fn = (p: T) => ref.current(p);
    socket.on(event, fn);
    return () => {
      socket.off(event, fn);
    };
  }, [socket, event]);
}
