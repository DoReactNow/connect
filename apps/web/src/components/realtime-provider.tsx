"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { RealtimeEvent } from "@connect/shared";

type Status = "connecting" | "connected" | "offline";
const Ctx = createContext<{ socket: Socket | null; status: Status }>({ socket: null, status: "connecting" });

export function useRealtime() {
  return useContext(Ctx);
}

async function fetchToken(): Promise<string | null> {
  const r = await fetch("/api/realtime/token", { cache: "no-store" });
  if (!r.ok) return null;
  return ((await r.json()) as { token: string }).token;
}

/** One realtime connection per tab. `url` empty = same origin (production: Traefik routes /socket.io). */
export function RealtimeProvider({ url, children }: { url: string; children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<Status>("connecting");

  useEffect(() => {
    const s = io(url || undefined, {
      transports: ["websocket"],
      // A fresh token on every (re)connect, so expired tokens never block reconnection.
      auth: (cb) => void fetchToken().then((token) => cb({ token })),
    });
    s.on("connect", () => setStatus("connected"));
    s.on("disconnect", () => setStatus("offline"));
    s.on("connect_error", () => setStatus("offline"));
    s.on(RealtimeEvent.Hello, () => setStatus("connected"));
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [url]);

  return <Ctx.Provider value={{ socket, status }}>{children}</Ctx.Provider>;
}
