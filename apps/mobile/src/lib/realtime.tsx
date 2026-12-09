import { RealtimeEvent, type PresenceState } from "@connect/shared";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { io, type Socket } from "socket.io-client";
import { api, ApiError } from "./api";
import { authClient } from "./auth-client";
import { API_URL } from "./config";
import { useMe } from "./me";
import { flush as flushOutbox } from "./outbox";
import { resynced } from "./resync";
import { t } from "./i18n/core";


/** Same live connection the website uses (new messages, lead and task changes, notifications). */
const Ctx = createContext<Socket | null>(null);
type Dot = "online" | "away" | "busy" | "offline";
/** Detailed state for labels: Busy and Do not disturb told apart; "invisible" only for yourself (R2-3). */
export type DotDetail = "online" | "away" | "busy" | "dnd" | "offline" | "invisible";
const PresenceCtx = createContext<(id: string | null | undefined) => Dot | null>(() => null);
const DetailCtx = createContext<(id: string | null | undefined) => DotDetail | null>(() => null);
const OooCtx = createContext<Record<string, string>>({});
const RT_URL = process.env.EXPO_PUBLIC_REALTIME_URL ?? (__DEV__ ? "http://localhost:4001" : API_URL);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  // Last token request's answer: 401 = the session ended (lib/session.ts handles that), so don't keep retrying
  const [{ s, tokenStatus }] = useState(() => {
    const status = { current: 0 };
    const socket: Socket = io(RT_URL, {
      autoConnect: false,
      transports: ["websocket"],
      auth: (cb) =>
        void api<{ token: string }>("/api/realtime/token?client=mobile")
          .then((r) => {
            status.current = 200;
            cb({ token: r.token });
          })
          .catch((e: unknown) => {
            status.current = e instanceof ApiError ? e.status : 0;
            cb({});
          }),
    });
    return { s: socket, tokenStatus: status };
  });
  useEffect(() => {
    if (__DEV__) {
      s.on("connect", () => console.log("[realtime] connected"));
      s.on("connect_error", (e) => console.log("[realtime] connect error:", e.message));
    }
    // The server turned the connection down (no token: a deploy, a timeout, the token request failed): socket.io gives
    // up for good in that case ("Reconnecting…" forever, QA 2026-12-10), so try again with a growing pause.
    let retryIn = 2000;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const onError = () => {
      if (s.active || retryTimer) return; // socket.io is still retrying by itself
      if (tokenStatus.current === 401) return; // signed out: the session-expired path takes over
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!s.connected) s.connect();
      }, retryIn);
      retryIn = Math.min(retryIn * 2, 60_000);
    };
    s.on("connect_error", onError);
    // Back online after a drop (not the first connect): screens reload what they missed
    let connectedBefore = false;
    const onConnect = () => {
      retryIn = 2000;
      s.emit(RealtimeEvent.PresenceSet, { state: AppState.currentState === "active" ? "online" : "idle" });
      if (connectedBefore) resynced();
      else void flushOutbox(); // messages queued offline in an earlier session go out once the app is connected
      connectedBefore = true;
    };
    s.on("connect", onConnect);
    s.connect();
    // Phones sleep: reconnect when the app comes back to the front; show "away" while it's in the background.
    let wasAway = false;
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active" && !s.connected) s.connect();
      if (st === "background") wasAway = true;
      if (st === "active" && wasAway) {
        wasAway = false;
        resynced();
      }
      if (s.connected) s.emit(RealtimeEvent.PresenceSet, { state: st === "active" ? "online" : "idle" });
    });
    return () => {
      sub.remove();
      if (retryTimer) clearTimeout(retryTimer);
      s.off("connect", onConnect);
      s.off("connect_error", onError);
      s.disconnect();
    };
  }, [s, tokenStatus]);
  // Switched organisation (You → Switch organisation, an invite, a notification from another organisation): the live
  // connection belongs to the old one — reconnect with a fresh token for the new one (QA 2026-12-10 P1-18).
  const { data: session } = authClient.useSession();
  const orgId = (session?.session as { activeOrganizationId?: string | null } | undefined)?.activeOrganizationId ?? null;
  const connectedOrg = useRef(orgId);
  useEffect(() => {
    if (connectedOrg.current === orgId) return;
    connectedOrg.current = orgId;
    s.disconnect();
    s.connect();
  }, [orgId, s]);
  // Who's online (live, from the realtime server) + everyone's own status (Away / Do not disturb), like the website.
  const { me } = useMe();
  const [live, setLive] = useState<Record<string, PresenceState>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const [ooo, setOoo] = useState<Record<string, string>>({});
  // New statuses from the server replace ours — adjusted during render (React's "derive from props" pattern)
  const [seenMe, setSeenMe] = useState<{ statuses?: unknown; id?: string; status?: string; ooo?: unknown }>({});
  if (me && (seenMe.statuses !== me.statuses || seenMe.id !== me.user?.id || seenMe.status !== me.status.status || seenMe.ooo !== me.ooo)) {
    setSeenMe({ statuses: me.statuses, id: me.user?.id, status: me.status.status, ooo: me.ooo });
    if (me.statuses) setOwn({ ...me.statuses, ...(me.user?.id ? { [me.user.id]: me.status.status } : {}) });
    if (me.ooo) setOoo(me.ooo);
  }
  const meId = me?.user?.id;
  useEffect(() => {
    const load = () => s.emit(RealtimeEvent.PresenceList, null, (p: Record<string, PresenceState>) => setLive(p ?? {}));
    const onUpdate = (p: { userId: string; state?: PresenceState; custom?: { status?: string; oooLabel?: string | null } }) => {
      if (p.state) setLive((prev) => ({ ...prev, [p.userId]: p.state! }));
      if (p.custom?.status) setOwn((prev) => ({ ...prev, [p.userId]: p.custom!.status! }));
      if (p.custom && "oooLabel" in p.custom)
        setOoo((prev) => {
          const n = { ...prev };
          if (p.custom!.oooLabel) n[p.userId] = p.custom!.oooLabel;
          else delete n[p.userId];
          return n;
        });
    };
    s.on("connect", load);
    s.on(RealtimeEvent.PresenceUpdate, onUpdate);
    if (s.connected) load();
    return () => {
      s.off("connect", load);
      s.off(RealtimeEvent.PresenceUpdate, onUpdate);
    };
  }, [s]);
  const detailOf = (id: string | null | undefined): DotDetail | null => {
    if (!id) return null;
    if (own[id] === "invisible" && id === meId) return "invisible"; // others never get "invisible" (the server masks it)
    if (own[id] === "dnd") return "dnd";
    if (own[id] === "busy") return "busy";
    const p = live[id] ?? "offline";
    if (p === "offline") return "offline";
    return own[id] === "away" || p === "idle" ? "away" : "online";
  };
  // Avatar dots: Busy and Do not disturb share the red dash; Invisible (me) shows as offline in lists
  const dotOf = (id: string | null | undefined): Dot | null => {
    const d = detailOf(id);
    return d === "dnd" ? "busy" : d === "invisible" ? "offline" : d;
  };
  return (
    <Ctx.Provider value={s}>
      <PresenceCtx.Provider value={dotOf}>
        <DetailCtx.Provider value={detailOf}>
          <OooCtx.Provider value={ooo}>{children}</OooCtx.Provider>
        </DetailCtx.Provider>
      </PresenceCtx.Provider>
    </Ctx.Provider>
  );
}

const roomUsers = new Map<string, number>();

/** The live connection itself (typing indicators). */
export const useSocket = () => useContext(Ctx);

/**
 * "Ravi is typing…" for one conversation (same as the website): join the conversation's room with a short-lived token
 * from /api/chat/room-token, listen for typing events, and return a function the composer calls while typing.
 */
export function useTyping(conversationId: string | undefined, me: string | undefined, threadRootId: string | null = null) {
  const socket = useContext(Ctx);
  const [typing, setTyping] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!socket || !conversationId) return;
    let live = true;
    roomUsers.set(conversationId, (roomUsers.get(conversationId) ?? 0) + 1);
    const join = () =>
      void api<{ token: string }>(`/api/chat/room-token?c=${conversationId}`)
        .then((r) => live && socket.emit(RealtimeEvent.ChatSubscribe, { token: r.token }))
        .catch(() => {});
    const onTyping = (t: { conversationId: string; userId: string; threadRootId: string | null }) => {
      if (t.conversationId === conversationId && t.userId !== me && (t.threadRootId ?? null) === threadRootId) setTyping((s) => ({ ...s, [t.userId]: Date.now() }));
    };
    const onMessage = (m: { conversationId: string; authorId: string | null }) => {
      if (m.conversationId === conversationId && m.authorId) setTyping((s) => { const n = { ...s }; delete n[m.authorId!]; return n; });
    };
    socket.on("connect", join);
    socket.on(RealtimeEvent.ChatTyping, onTyping);
    socket.on(RealtimeEvent.ChatMessage, onMessage);
    if (socket.connected) join();
    const renew = setInterval(join, 9 * 60_000); // tokens last 10 minutes
    const fade = setInterval(() => setTyping((t) => Object.fromEntries(Object.entries(t).filter(([, at]) => Date.now() - at < 6000))), 2000);
    return () => {
      live = false;
      clearInterval(renew);
      clearInterval(fade);
      socket.off("connect", join);
      socket.off(RealtimeEvent.ChatTyping, onTyping);
      socket.off(RealtimeEvent.ChatMessage, onMessage);
      // The thread screen sits on top of its conversation: only leave the room when the last screen using it closes.
      const n = (roomUsers.get(conversationId) ?? 1) - 1;
      roomUsers.set(conversationId, n);
      if (n <= 0) socket.emit(RealtimeEvent.ChatUnsubscribe, { conversationId });
    };
  }, [socket, conversationId, me, threadRootId]);
  const last = useRef(0);
  const ping = () => {
    if (!socket || !conversationId || Date.now() - last.current < 3000) return;
    last.current = Date.now();
    socket.emit(RealtimeEvent.ChatTyping, { conversationId, threadRootId });
  };
  return { typingIds: Object.keys(typing), ping };
}

/** Dot colour for a person's avatar: online / away / busy (Busy or Do not disturb) / offline. */
export const usePresence = () => useContext(PresenceCtx);
/** Detailed state for labels ("Busy" vs "Do not disturb"; "Invisible" for yourself). */
export const usePresenceDetail = () => useContext(DetailCtx);
/** "28 Nov" if this person is out of office (else undefined). */
export const useOoo = () => useContext(OooCtx);
export const presenceDetailLabel = (d: DotDetail | null | undefined) => (d ? t(`status.kinds.${d}`) : null);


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
