"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { RealtimeEvent, type PresenceState } from "@connect/shared";
import { DialogHost } from "./dialog";
import { ToastHost } from "./toast";
import { Shortcuts } from "./shortcuts";

type Status = "connecting" | "connected" | "offline";
interface Ctx {
  socket: Socket | null;
  status: Status;
  presence: Record<string, PresenceState>;
}
const RealtimeCtx = createContext<Ctx>({ socket: null, status: "connecting", presence: {} });

export function useRealtime() {
  return useContext(RealtimeCtx);
}

async function fetchToken(client: "desktop" | "web"): Promise<string | null> {
  const r = await fetch(`/api/realtime/token?client=${client}`, { cache: "no-store" });
  if (!r.ok) return null;
  return ((await r.json()) as { token: string }).token;
}

const IDLE_AFTER_MS = 10 * 60 * 1000;

/** One realtime connection per tab, plus who is online. `url` empty = same origin (production). */
export function RealtimeProvider({ url, children }: { url: string; children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [presence, setPresence] = useState<Record<string, PresenceState>>({});

  useEffect(() => {
    const shell = (window as unknown as { connectDesktop?: { isDesktop?: boolean; onIdle?: (cb: (v: boolean) => void) => () => void; idleState?: () => Promise<boolean> } }).connectDesktop;
    const client = shell?.isDesktop ? "desktop" : "web";
    let idle = false;
    const s = io(url || undefined, {
      transports: ["websocket"],
      auth: (cb) => void fetchToken(client).then((token) => cb({ token })),
    });
    const loadPresence = () => s.emit(RealtimeEvent.PresenceList, null, (p: Record<string, PresenceState>) => setPresence(p ?? {}));
    s.on("connect", () => {
      setStatus("connected");
      loadPresence();
      // Re-sync current idle state on reconnect so Redis device presence matches right away
      s.emit(RealtimeEvent.PresenceSet, { state: idle ? "idle" : "online" });
    });
    s.on("disconnect", () => setStatus("offline"));
    s.on("connect_error", () => setStatus("offline"));
    s.on(RealtimeEvent.Hello, () => setStatus("connected"));
    s.on(RealtimeEvent.PresenceUpdate, (p: { userId: string; state?: PresenceState }) => {
      if (p.state) setPresence((prev) => ({ ...prev, [p.userId]: p.state! }));
    });
    setSocket(s);

    // Idle after 10 minutes without mouse/keyboard, or when the tab is hidden for that long.
    let timer: ReturnType<typeof setTimeout>;
    const setIdle = (v: boolean) => {
      if (v === idle) return;
      idle = v;
      if (s.connected) s.emit(RealtimeEvent.PresenceSet, { state: v ? "idle" : "online" });
    };
    const activity = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_AFTER_MS);
    };
    // Desktop app: the computer's own idle time and screen lock decide (you're not "away" while working in other apps)
    if (shell?.onIdle) {
      const stop = shell.onIdle((v) => setIdle(v));
      void shell.idleState?.().then((v) => setIdle(Boolean(v))).catch(() => {});
      return () => {
        stop();
        s.disconnect();
      };
    }
    const events = ["mousemove", "keydown", "pointerdown", "focus", "scroll"] as const;
    for (const e of events) window.addEventListener(e, activity, { passive: true });
    activity();
    return () => {
      for (const e of events) window.removeEventListener(e, activity);
      clearTimeout(timer);
      s.disconnect();
    };
  }, [url]);

  return (
    <RealtimeCtx.Provider value={{ socket, status, presence }}>
      {children}
      {/* App-wide in-app dialogs (confirmDialog / promptDialog) and toasts — components/dialog.tsx, components/toast.tsx */}
      <DialogHost />
      <ToastHost />
      <Shortcuts />
    </RealtimeCtx.Provider>
  );
}
