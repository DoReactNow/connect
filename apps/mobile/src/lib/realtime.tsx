import { RealtimeEvent, type PresenceState } from "@connect/shared";
import * as Network from "expo-network";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { io, type Socket } from "socket.io-client";
import { api, ApiError } from "./api";
import { authClient } from "./auth-client";
import { API_URL } from "./config";
import { useMe } from "./me";
import { onSilentConnection, transport } from "./net";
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
/**
 * Is the live connection really alive? After the phone slept or changed network it can look connected for 45 s while
 * nothing gets through: online dots go wrong and new messages don't arrive (Amit 2026-12-14). So the app asks the
 * server who's online — when it returns to the front, when the network changes, and every PROBE_EVERY while in use —
 * and reconnects when there's no answer in PROBE_WAIT. The answer also corrects any dot that was missed.
 */
const PROBE_EVERY = 20_000;
const PROBE_WAIT = 3_000;
/** Reconnecting for longer than this: we no longer know who's online, so show no dot instead of "offline". */
const PRESENCE_KEEP = 8_000;
const RT_URL = process.env.EXPO_PUBLIC_REALTIME_URL ?? (__DEV__ ? "http://localhost:4001" : API_URL);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  // Last token request's answer: 401 = the session ended (lib/session.ts handles that), so don't keep retrying
  const [{ s, tokenStatus }] = useState(() => {
    const status = { current: 0 };
    const socket: Socket = io(RT_URL, {
      autoConnect: false,
      transports: ["websocket"],
      timeout: 8_000, // one try to connect; then a fresh one
      reconnectionDelay: 500,
      reconnectionDelayMax: 5_000,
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
  // Who's online, live from the server; null = not known (yet)
  const [live, setLive] = useState<Record<string, PresenceState> | null>(null);
  const probing = useRef(false);
  const probe = useCallback(() => {
    if (!s.connected) {
      if (!s.active) s.connect();
      return;
    }
    if (probing.current) return;
    probing.current = true;
    const conn = s.id;
    s.timeout(PROBE_WAIT).emit(RealtimeEvent.PresenceList, null, (err: Error | null, p?: Record<string, PresenceState>) => {
      if (!s.connected || s.id !== conn) return; // signed out, or already reconnected: not about this connection
      probing.current = false;
      if (!err) return setLive(p ?? {});
      if (AppState.currentState !== "active") return; // the phone stopped us, not the connection: checked on return
      s.disconnect();
      s.connect();
    });
  }, [s]);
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
      retryIn = Math.min(retryIn * 2, 15_000);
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
      if (st === "background") wasAway = true;
      if (s.connected) s.emit(RealtimeEvent.PresenceSet, { state: st === "active" ? "online" : "idle" });
      if (st !== "active") return;
      if (wasAway) {
        wasAway = false;
        transport.renew(); // whatever was open before the phone slept can't be trusted: start on a new connection
        resynced();
      }
      probe();
    });
    // Wi-Fi ↔ mobile data, or back from no signal: the old connection is usually dead
    let net = "";
    const netName = (e: Network.NetworkState) => (e.isConnected === false ? "none" : String(e.type));
    void Network.getNetworkStateAsync().then((e) => (net ||= netName(e))).catch(() => {});
    let netSub: { remove: () => void } | null = null;
    try {
      netSub = Network.addNetworkStateListener((e) => {
        const now = netName(e);
        const changed = net !== "" && net !== now;
        net = now;
        if (!changed || now === "none" || AppState.currentState !== "active") return;
        transport.renew();
        resynced();
        probe();
      });
    } catch {
      /* older native build without the listener: the regular check covers it */
    }
    const offSilent = onSilentConnection(probe);
    const regular = setInterval(() => AppState.currentState === "active" && probe(), PROBE_EVERY);
    return () => {
      sub.remove();
      netSub?.remove();
      offSilent();
      clearInterval(regular);
      if (retryTimer) clearTimeout(retryTimer);
      s.off("connect", onConnect);
      s.off("connect_error", onError);
      s.disconnect();
    };
  }, [s, tokenStatus, probe]);
  // Switched organisation (You → Switch organisation, an invite, a notification from another organisation): the live
  // connection belongs to the old one — reconnect with a fresh token for the new one (QA 2026-12-10 P1-18).
  const { data: session } = authClient.useSession();
  const orgId = (session?.session as { activeOrganizationId?: string | null } | undefined)?.activeOrganizationId ?? null;
  const connectedOrg = useRef(orgId);
  useEffect(() => {
    if (connectedOrg.current === orgId) return;
    connectedOrg.current = orgId;
    setLive(null); // the other organisation's people
    s.disconnect();
    s.connect();
  }, [orgId, s]);
  // Who's online (live, from the realtime server) + everyone's own status (Away / Do not disturb), like the website.
  const { me } = useMe();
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
    let forget: ReturnType<typeof setTimeout> | null = null;
    const onConnect = () => {
      if (forget) clearTimeout(forget);
      forget = null;
      probing.current = false; // a question to the old connection won't be answered
      probe();
    };
    const onDisconnect = () => {
      forget ??= setTimeout(() => setLive(null), PRESENCE_KEEP);
    };
    const onUpdate = (p: { userId: string; state?: PresenceState; custom?: { status?: string; oooLabel?: string | null } }) => {
      if (p.state) setLive((prev) => (prev ? { ...prev, [p.userId]: p.state! } : prev)); // the full list is on its way
      if (p.custom?.status) setOwn((prev) => ({ ...prev, [p.userId]: p.custom!.status! }));
      if (p.custom && "oooLabel" in p.custom)
        setOoo((prev) => {
          const n = { ...prev };
          if (p.custom!.oooLabel) n[p.userId] = p.custom!.oooLabel;
          else delete n[p.userId];
          return n;
        });
    };
    s.on("connect", onConnect);
    s.on("disconnect", onDisconnect);
    s.on(RealtimeEvent.PresenceUpdate, onUpdate);
    if (s.connected) onConnect();
    return () => {
      if (forget) clearTimeout(forget);
      s.off("connect", onConnect);
      s.off("disconnect", onDisconnect);
      s.off(RealtimeEvent.PresenceUpdate, onUpdate);
    };
  }, [s, probe]);
  const detailOf = (id: string | null | undefined): DotDetail | null => {
    if (!id) return null;
    if (own[id] === "invisible" && id === meId) return "invisible"; // others never get "invisible" (the server masks it)
    if (own[id] === "dnd") return "dnd";
    if (own[id] === "busy") return "busy";
    if (!live) return null; // not known yet: no dot, rather than a wrong "offline"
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
