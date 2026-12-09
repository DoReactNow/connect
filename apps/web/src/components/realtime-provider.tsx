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

/** A realtime token, or why there isn't one: "signed-out" (401 — the session ended) or "failed" (network, deploy…). */
async function fetchToken(client: "desktop" | "web"): Promise<{ token: string } | "signed-out" | "failed"> {
  try {
    const r = await fetch(`/api/realtime/token?client=${client}`, { cache: "no-store" });
    if (r.status === 401) return "signed-out";
    if (!r.ok) return "failed";
    return { token: ((await r.json()) as { token: string }).token };
  } catch {
    return "failed";
  }
}

/** Wait before reconnect attempt n after a refused connection: 1 s, 2 s, 4 s … up to 30 s (plus a little jitter). */
const retryDelay = (attempt: number) => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)) + Math.floor(Math.random() * 500);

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
    let signedOut = false;
    const s = io(url || undefined, {
      transports: ["websocket"],
      // Always answer the callback — without a token the server refuses and we retry below (QA P1-1)
      auth: (cb) =>
        void fetchToken(client).then((r) => {
          if (r === "signed-out" && !signedOut) {
            signedOut = true;
            location.href = `/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`;
          }
          cb({ token: typeof r === "object" ? r.token : null });
        }),
    });
    // socket.io gives up after a refused connection (bad / missing token, e.g. during a deploy): try again with back-off
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const loadPresence = () => s.emit(RealtimeEvent.PresenceList, null, (p: Record<string, PresenceState>) => setPresence(p ?? {}));
    s.on("connect", () => {
      attempts = 0;
      clearTimeout(retry);
      setStatus("connected");
      loadPresence();
      // Re-sync current idle state on reconnect so Redis device presence matches right away
      s.emit(RealtimeEvent.PresenceSet, { state: idle ? "idle" : "online" });
    });
    s.on("disconnect", () => setStatus("offline"));
    s.on("connect_error", () => {
      setStatus("offline");
      if (s.active || signedOut) return; // still reconnecting by itself, or on the way to the sign-in page
      clearTimeout(retry);
      retry = setTimeout(() => s.connect(), retryDelay(attempts++));
    });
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
        clearTimeout(retry);
        s.disconnect();
      };
    }
    const events = ["mousemove", "keydown", "pointerdown", "focus", "scroll"] as const;
    for (const e of events) window.addEventListener(e, activity, { passive: true });
    activity();
    return () => {
      for (const e of events) window.removeEventListener(e, activity);
      clearTimeout(timer);
      clearTimeout(retry);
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
