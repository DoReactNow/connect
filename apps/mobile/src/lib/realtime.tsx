import { RealtimeEvent } from "@connect/shared";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { io, type Socket } from "socket.io-client";
import { api } from "./api";
import { API_URL } from "./config";

/** Same live connection the website uses (new messages, lead and task changes, notifications). */
const Ctx = createContext<Socket | null>(null);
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
    // Phones sleep: reconnect when the app comes back to the front.
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active" && !s.connected) s.connect();
    });
    return () => {
      sub.remove();
      s.disconnect();
    };
  }, [s]);
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}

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
