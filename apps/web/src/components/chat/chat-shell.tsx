"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { RealtimeEvent, formatLastMessagePreview, type ChatMessagePayload, type PresenceState } from "@connect/shared";
import { sortChats } from "@connect/shared/chat-order";
import { Icon } from "../icons";
import { useRealtime } from "../realtime-provider";
import { NewConversationDialog } from "./new-conversation";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtTime, type Clock } from "@/lib/time-format";
import { calendarDaysBetween } from "./chat-time";
import { LoadError } from "./load-error";
import { importLocalPinsAction, saveMessageAction, setPinAction } from "@/app/(app)/pin-actions";
import { blockAction, createSectionAction, deleteSectionAction, markReadAction, moveSectionAction, renameSectionAction, saveDraftAction } from "@/app/(app)/chat/actions";
import { confirmDialog, promptDialog } from "@/components/dialog";
import { toast } from "@/components/toast";
import { ScheduledFilter, useScheduledCount } from "./scheduled-filter";
import { tNow, useT } from "@/lib/i18n/client";
import { setTitleBadge, setTitleBase } from "@/components/doc-title";

export interface Person {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  deactivated?: boolean;
}
export interface CustomStatus {
  status: string;
  text: string | null;
  emoji: string | null;
  expiresAt: string | null;
  /** Out of office until (ISO) + "28 Nov" — null when not out of office. */
  oooUntil?: string | null;
  oooLabel?: string | null;
}
export interface ConvRow {
  id: string;
  /** My own sidebar section (null = Channels / Direct messages / Groups) */
  section_id?: string | null;
  kind: "channel" | "private" | "dm" | "group";
  name: string | null;
  topic: string | null;
  is_default: boolean;
  last_seq: number;
  last_message_at: string | null;
  last_read_seq: number;
  muted: boolean;
  unread: number;
  mentions: number;
  member_ids: string[];
  last_body: string | null;
  last_author: string | null;
  last_kind: string | null;
  last_data?: Record<string, unknown> | null;
  last_attachments?: { name: string; mime: string }[];
}

/** Named permissions (Settings → Roles) that change what chat shows: Pin, Delete anyone’s message, Create task. */
export type ChatCan = { pin: boolean; deleteAny: boolean; tasks: boolean };

interface ChatCtx {
  me: Person;
  canCreateChannels: boolean;
  isOrgAdmin: boolean;
  can: ChatCan;
  people: Map<string, Person>;
  names: Map<string, string>;
  /** People I blocked: their messages are drawn as "Message from someone you blocked". */
  blockedIds: Set<string>;
  /** Block / unblock (asks first when blocking). */
  toggleBlocked: (userId: string) => Promise<void>;
  statuses: Record<string, CustomStatus>;
  presence: Record<string, PresenceState>;
  conversations: ConvRow[];
  refresh: () => void;
  setActive: (id: string | null) => void;
  markLocallyRead: (id: string, seq: number) => void;
  /** Conversations pinned to the top of the chat list (saved to the account). */
  pinnedConvs: string[];
  togglePinConv: (id: string) => void;
  /** Messages saved for later (account-wide, same list on the phone). */
  savedIds: Set<string>;
  toggleSaved: (messageId: string) => void;
  /** Teams people can @mention as a group. */
  teams: MentionTeam[];
  /** My custom sidebar sections, in order. */
  sections: ChatSection[];
  /** Unsent drafts saved to the account (target = conversation id or "conversation:thread root"), body in storage form. */
  drafts: Map<string, string>;
  /** Save a draft to the account (debounced by the caller); empty clears it. */
  saveDraft: (conversationId: string, threadRootId: string | null, body: string) => void;
}
export type ChatSection = { id: string; name: string; position: number };
export type MentionTeam = { id: string; name: string; members: number };

/** Conversation rooms the chat list keeps open for "typing…" (the conversation view must not leave them). */
export const sidebarRooms = new Set<string>();
const PIN_KEY = "connect.pinnedConversations"; // old browser-only pins, moved to the account on first load
const Ctx = createContext<ChatCtx | null>(null);
/** The chat context when inside ChatShell, else null (e.g. the profile preview on Settings → Profile). */
export function useChatMaybe() {
  return useContext(Ctx);
}
export function useChat() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useChat outside ChatShell");
  return c;
}

export function convTitle(c: Pick<ConvRow, "kind" | "name" | "member_ids">, meId: string, names: Map<string, string>) {
  if (c.kind === "channel" || c.kind === "private") return c.name ?? tNow("chat.channelFallback");
  const others = c.member_ids.filter((u) => u !== meId);
  if (c.kind === "dm") return others.length ? (names.get(others[0]!) ?? tNow("chat.someone")) : tNow("chat.youSuffix", { name: names.get(meId) ?? tNow("common.you") });
  return c.name || others.map((u) => names.get(u)?.split(" ")[0] ?? "?").join(", ");
}

export function initials(name: string) {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

const PALETTE = ["bg-brand-100 text-brand-800", "bg-success-tint text-success", "bg-warn-tint text-warning", "bg-info-tint text-info", "bg-danger-tint text-danger"];
/** What a person's dot shows (R2-3): live connection + their own status. "invisible" only ever shows for yourself. */
export type Dot = PresenceState | "busy" | "dnd" | "invisible";
export const dotLabel = (d: Dot | null | undefined, online?: string) =>
  d === "online" ? (online ?? tNow("chat.status.available")) : d === "idle" ? tNow("chat.status.away") : d === "busy" ? tNow("chat.status.busy") : d === "dnd" ? tNow("chat.status.dnd") : d === "invisible" ? tNow("chat.status.invisible") : tNow("chat.status.offline");

/**
 * Presence dot. Shape tells the state too (not only colour), same as the phone: online filled green, away amber ring,
 * busy / do not disturb red with a dash (the label tells them apart), invisible (yourself only) hollow grey ring, offline grey.
 */
export function StatusDot({ dot, size = 9, ring = "border-surface", className = "" }: { dot: Dot; size?: number; ring?: string; className?: string }) {
  const hollow = dot === "idle" || dot === "invisible";
  const fill = dot === "online" ? "bg-online" : dot === "busy" || dot === "dnd" ? "bg-busy" : dot === "idle" ? "bg-surface" : dot === "invisible" ? "bg-surface" : "bg-offline";
  const inner = dot === "idle" ? "border-away" : "border-offline";
  return (
    <span role="img" aria-label={dotLabel(dot)} className={`inline-flex items-center justify-center rounded-full border-2 ${ring} ${fill} ${className}`} style={{ width: size, height: size }}>
      {hollow && <span className={`rounded-full border-2 ${inner}`} style={{ width: Math.max(4, size - 4), height: Math.max(4, size - 4) }} />}
      {(dot === "dnd" || dot === "busy") && <span className="rounded-[1px] bg-surface" style={{ width: Math.max(3, size * 0.45), height: Math.max(1.5, size * 0.14) }} />}
    </span>
  );
}

/** A person's photo (when they've added one) or coloured initials, with an optional presence dot. */
export function Avatar({ person, size = 32, presence }: { person?: (Pick<Person, "id" | "name"> & { image?: string | null }) | null; size?: number; presence?: Dot }) {
  const name = person?.name ?? "?";
  const tone = PALETTE[(person?.id ?? name).split("").reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {person?.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed-in avatar route, already small
        <img src={person.image} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} className="h-full w-full rounded-full bg-well object-cover" />
      ) : (
        <span className={`inline-flex h-full w-full items-center justify-center rounded-full font-bold ${tone}`} style={{ fontSize: Math.max(10, size * 0.38) }}>
          {initials(name)}
        </span>
      )}
      {presence && <StatusDot dot={presence} size={Math.max(9, size * 0.32)} className="absolute -right-0.5 -bottom-0.5" />}
    </span>
  );
}

/** Presence dot to show for a person: their own Busy / Do not disturb / Away wins over the connection state; Invisible only for yourself. */
export function usePresenceOf() {
  const c = useChat();
  return (id: string): Dot => presenceFrom(c, id);
}
/** Same rule as usePresenceOf, for code that may run outside ChatShell (pass the context from useChatMaybe). */
export function presenceFrom({ presence, statuses, me }: Pick<ChatCtx, "presence" | "statuses" | "me">, id: string): Dot {
  const s = statuses[id]?.status;
  if (s === "invisible" && id === me.id) return "invisible";
  if (s === "dnd") return "dnd";
  if (s === "busy") return "busy";
  const p = presence[id] ?? "offline";
  if (s === "away" && p !== "offline") return "idle";
  return p;
}

/** "Out of office until 28 Nov" chip (DM header, profile). */
export function OooBadge({ userId, short = false }: { userId: string; short?: boolean }) {
  const { statuses } = useChat();
  const t = useT();
  const label = statuses[userId]?.oooLabel;
  if (!label) return null;
  return (
    <span title={t("chat.status.outOfOfficeUntil", { date: label })} className="inline-flex h-[20px] shrink-0 items-center gap-1 rounded-full bg-warn-tint px-2 text-[11px] font-bold whitespace-nowrap text-warning">
      <Icon name="clock" size={12} strokeWidth={2.2} />{short ? t("chat.status.awayUntil", { date: label }) : t("chat.status.outOfOfficeUntil", { date: label })}
    </span>
  );
}

export function ChatShell(props: {
  me: Person;
  people: Person[];
  statuses: Record<string, CustomStatus>;
  blocked: string[];
  conversations: ConvRow[];
  pinned: string[];
  sections: ChatSection[];
  drafts: { target: string; body: string }[];
  canCreateChannels: boolean;
  isOrgAdmin: boolean;
  can: ChatCan;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const params = useParams<{ id?: string }>();
  const { socket, presence } = useRealtime();
  const [conversations, setConversations] = useState(props.conversations);
  const [statuses, setStatuses] = useState(props.statuses);
  const [people, setPeople] = useState(props.people);
  const [blocked, setBlocked] = useState(props.blocked);
  const blockedIds = useMemo(() => new Set(blocked), [blocked]);
  const blockedRef = useRef(blockedIds);
  blockedRef.current = blockedIds;
  const activeRef = useRef<string | null>(params.id ?? null);
  const [, force] = useState(0);
  const peopleMap = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // Pinned conversations are saved to the account (user_pins). Older versions kept them in this browser: move those
  // up once (only if the account has none yet), then forget the local copy.
  const [pinnedConvs, setPinnedConvs] = useState<string[]>(props.pinned);
  useEffect(() => {
    let local: string[] = [];
    try {
      local = JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]") as string[];
    } catch {}
    if (!Array.isArray(local) || !local.length) return;
    const forget = () => {
      try {
        localStorage.removeItem(PIN_KEY);
      } catch {}
    };
    if (props.pinned.length) return forget();
    void importLocalPinsAction("conversation", local).then((r) => {
      if (r.ok) {
        setPinnedConvs(r.data);
        forget();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pinsRef = useRef(pinnedConvs);
  pinsRef.current = pinnedConvs;
  const [sections, setSections] = useState<ChatSection[]>(props.sections);
  const [drafts, setDrafts] = useState(() => new Map(props.drafts.map((d) => [d.target, d.body])));
  const loadDrafts = useCallback(async () => {
    const r = await fetch("/api/chat/drafts", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setDrafts(new Map(((await r.json()) as { drafts: { target: string; body: string }[] }).drafts.map((d) => [d.target, d.body])));
  }, []);
  const saveDraft = useCallback((conversationId: string, threadRootId: string | null, body: string) => {
    const target = threadRootId ? `${conversationId}:${threadRootId}` : conversationId;
    setDrafts((m) => {
      const n = new Map(m);
      if (body.trim()) n.set(target, body);
      else n.delete(target);
      return n;
    });
    void saveDraftAction({ conversationId, threadRootId, body });
  }, []);
  // Saved for later + @group teams (loaded after first paint; refreshed with the directory)
  const [saved, setSaved] = useState<string[]>([]);
  const [teams, setTeams] = useState<MentionTeam[]>([]);
  useEffect(() => {
    let live = true;
    void fetch("/api/chat/saved", { cache: "no-store" }).then(async (r) => r.ok && live && setSaved(((await r.json()) as { ids: string[] }).ids));
    void fetch("/api/chat/directory", { cache: "no-store" }).then(async (r) => r.ok && live && setTeams(((await r.json()) as { teams?: MentionTeam[] }).teams ?? []));
    return () => { live = false; };
  }, []);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const toggleSaved = useCallback((id: string) => {
    const on = !savedRef.current.includes(id);
    setSaved((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
    void saveMessageAction(id, on).then((r) => {
      if (r.ok) setSaved(r.data);
      else {
        setSaved((cur) => (on ? cur.filter((x) => x !== id) : [...cur, id])); // undo
        toast.error(r.error, on ? tNow("chat.saveMessageFailed") : tNow("chat.unsaveFailed"));
      }
    });
  }, []);
  const savedIds = useMemo(() => new Set(saved), [saved]);
  const togglePinConv = useCallback((id: string) => {
    const on = !pinsRef.current.includes(id);
    setPinnedConvs((list) => (on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id)));
    void setPinAction("conversation", id, on).then((r) => {
      if (r.ok) setPinnedConvs(r.data);
      else {
        setPinnedConvs((cur) => (on ? cur.filter((x) => x !== id) : [...cur, id])); // undo
        toast(on ? tNow("chat.pinFailed") : tNow("chat.unpinFailed"), { tone: "error" });
      }
    });
  }, []);
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);

  const refresh = useCallback(async () => {
    const [c, d] = await Promise.all([fetch("/api/chat/conversations", { cache: "no-store" }), fetch("/api/chat/directory", { cache: "no-store" })]);
    if (c.ok) {
      const j = (await c.json()) as { conversations: ConvRow[]; pinned?: string[]; sections?: ChatSection[] };
      setConversations(j.conversations);
      if (j.pinned) setPinnedConvs(j.pinned);
      if (j.sections) setSections(j.sections);
    }
    if (d.ok) {
      const j = (await d.json()) as { people: Person[]; statuses: Record<string, CustomStatus>; blocked?: string[]; teams?: MentionTeam[] };
      setPeople(j.people);
      if (j.blocked) setBlocked(j.blocked);
      if (j.teams) setTeams(j.teams);
      setStatuses(j.statuses);
    }
  }, []);

  const toggleBlocked = useCallback(async (userId: string) => {
    const on = !blockedRef.current.has(userId);
    const name = names.get(userId) ?? tNow("chat.someone");
    if (on && !(await confirmDialog({ title: tNow("chat.profile.blockAsk", { name }), body: tNow("chat.profile.blockBody"), confirmLabel: tNow("chat.profile.block"), danger: true }))) return;
    const r = await blockAction(userId, on);
    if (!r.ok) return void toast.error(r.error, tNow("chat.profile.blockFailed"));
    setBlocked((list) => (on ? [...list.filter((x) => x !== userId), userId] : list.filter((x) => x !== userId)));
    toast(tNow(on ? "chat.profile.blockedDone" : "chat.profile.unblockedDone", { name }), { tone: "success" });
    void refresh();
  }, [names, refresh]);

  useEffect(() => {
    activeRef.current = params.id ?? null;
    force((n) => n + 1);
  }, [params.id]);

  useEffect(() => {
    if (!socket) return;
    const onMsg = (m: ChatMessagePayload) => {
      setConversations((list) => {
        const i = list.findIndex((c) => c.id === m.conversationId);
        if (i === -1) {
          void refresh();
          return list;
        }
        const c = { ...list[i]! };
        const isNew = m.seq > c.last_seq;
        if (!isNew || m.threadRootId) return list.map((x, j) => (j === i ? c : x)); // edits, thread replies: no unread bump
        c.last_seq = m.seq;
        if ((m.kind as string) === "system") {
          // "Priya joined" notices are sent live too, but don't change the preview or the time (same as the server list)
          if (m.authorId === props.me.id || activeRef.current === m.conversationId) c.last_read_seq = m.seq;
          return list.map((x, j) => (j === i ? c : x));
        }
        if (m.authorId && blockedRef.current.has(m.authorId)) return list.map((x, j) => (j === i ? c : x)); // hidden: no preview, no unread
        c.last_message_at = m.createdAt;
        c.last_body = m.body;
        c.last_author = m.authorId;
        c.last_kind = m.kind;
        c.last_data = m.data;
        c.last_attachments = m.attachments.map((a) => ({ name: a.name, mime: a.mime }));
        const mine = m.authorId === props.me.id;
        const viewing = activeRef.current === m.conversationId && document.visibilityState === "visible";
        if (mine || viewing) c.last_read_seq = m.seq;
        else if (m.kind !== "system") {
          c.unread += 1;
          if (m.body.includes(`<@${props.me.id}>`) || /(^|\s)@(channel|here|everyone)\b/i.test(m.body)) c.mentions += 1;
        }
        return [c, ...list.filter((_, j) => j !== i)];
      });
    };
    const onRead = (r: { conversationId: string; userId: string; seq: number }) => {
      if (r.userId !== props.me.id) return;
      setConversations((list) => list.map((c) => (c.id === r.conversationId && r.seq >= c.last_read_seq ? { ...c, last_read_seq: r.seq, unread: 0, mentions: 0 } : c)));
    };
    const onConv = (p?: { draft?: boolean }) => (p?.draft ? void loadDrafts() : void refresh()); // a draft saved on another device
    const onPresence = (p: { userId: string; custom?: CustomStatus }) => {
      if (p.custom) setStatuses((s) => ({ ...s, [p.userId]: p.custom! }));
    };
    socket.on(RealtimeEvent.ChatMessage, onMsg);
    socket.on(RealtimeEvent.ChatRead, onRead);
    socket.on(RealtimeEvent.ChatConversation, onConv);
    socket.on(RealtimeEvent.NotificationRead, onConv); // e.g. a thread was opened: its mentions stop counting
    socket.on(RealtimeEvent.PresenceUpdate, onPresence);
    socket.on("connect", onConv);
    return () => {
      socket.off(RealtimeEvent.ChatMessage, onMsg);
      socket.off(RealtimeEvent.ChatRead, onRead);
      socket.off(RealtimeEvent.ChatConversation, onConv);
      socket.off(RealtimeEvent.NotificationRead, onConv);
      socket.off(RealtimeEvent.PresenceUpdate, onPresence);
      socket.off("connect", onConv);
    };
  }, [socket, props.me.id, refresh, loadDrafts]);

  // App badge (installed app) = unread direct messages + mentions
  const badge = conversations.reduce((n, c) => n + (c.kind === "dm" || c.kind === "group" ? c.unread : c.mentions), 0);
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (badge) void nav.setAppBadge?.(badge).catch(() => {});
    else void nav.clearAppBadge?.().catch(() => {});
    setTitleBadge(badge);
  }, [badge]);
  // Tab title: the open conversation ("#sales · Connect", "Karan Mehta · Connect")
  const openConv = params.id ? conversations.find((c) => c.id === params.id) : undefined;
  const openTitle = openConv ? `${openConv.kind === "channel" || openConv.kind === "private" ? "#" : ""}${convTitle(openConv, props.me.id, names)}` : "Chat";
  useEffect(() => {
    setTitleBase(openTitle);
  }, [openTitle]);

  const value: ChatCtx = {
    me: props.me,
    canCreateChannels: props.canCreateChannels,
    isOrgAdmin: props.isOrgAdmin,
    can: props.can,
    people: peopleMap,
    names,
    blockedIds,
    toggleBlocked,
    statuses,
    presence,
    conversations,
    refresh,
    setActive: (id) => (activeRef.current = id),
    markLocallyRead: (id, seq) => setConversations((list) => list.map((c) => (c.id === id ? { ...c, last_read_seq: Math.max(seq, c.last_read_seq), unread: 0, mentions: 0 } : c))),
    pinnedConvs,
    togglePinConv,
    savedIds,
    toggleSaved,
    teams,
    sections,
    drafts,
    saveDraft,
  };

  return (
    <Ctx.Provider value={value}>
      {/* Design frame: cards on the background with 12px gaps (design/generator/main.py → app_body) */}
      <div className="grid h-full grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] md:gap-3 md:p-3 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className={`min-h-0 overflow-hidden border-border bg-surface max-md:border-r md:rounded-2xl md:border ${params.id ? "hidden md:block" : ""}`}>
          <Sidebar activeId={params.id ?? null} onOpen={(id) => router.push(`/chat/${id}`)} />
        </aside>
        {/* The conversation draws its own cards (main + thread / details), so this column is transparent */}
        <section className={`min-h-0 min-w-0 ${params.id ? "" : "hidden md:block"}`}>{props.children}</section>
      </div>
    </Ctx.Provider>
  );
}

type Filter = "all" | "unread" | "mentions" | "dms" | "threads" | "saved" | "scheduled";
type ThreadItem = { rootId: string; conversationId: string; conversationName: string; body: string; newCount: number; authors: { id: string; name: string }[]; lastReplyAt: string; url: string };
type SetupStep = { key: string; label: string; done: boolean; action: string; href: string };

/** Chat-list time, in the person's own time zone (same on the server and in the browser). */
function when(iso: string | null, clock: Clock, locale = "en-IN", tz?: string) {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const days = calendarDaysBetween(d, now, tz);
  if (days <= 0) return fmtTime(d, clock, tz, locale);
  if (days === 1) return tNow("common.yesterday");
  if (days < 7) return d.toLocaleDateString(locale, { timeZone: tz, weekday: "short" });
  return d.toLocaleDateString(locale, { timeZone: tz, day: "numeric", month: "short" });
}

/** "typing…" in the chat list: joins the rooms of the 10 most recent direct messages and groups. */
function useListTyping(conversations: ConvRow[], meId: string, activeId: string | null) {
  const { socket } = useRealtime();
  const [typingIn, setTypingIn] = useState<Record<string, { userId: string; at: number }>>({});
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const ids = conversations.filter((c) => c.kind === "dm" || c.kind === "group").slice(0, 10).map((c) => c.id).sort().join(",");
  useEffect(() => {
    if (!socket || !ids) return;
    const list = ids.split(",");
    const subscribe = async () => {
      const r = await fetch(`/api/chat/room-token?cs=${ids}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      const { tokens } = (await r.json()) as { tokens: Record<string, string> };
      for (const [id, token] of Object.entries(tokens)) {
        sidebarRooms.add(id);
        socket.emit(RealtimeEvent.ChatSubscribe, { token });
      }
    };
    const onTyping = (t: { conversationId: string; userId: string; threadRootId: string | null }) => {
      if (t.userId === meId || t.threadRootId) return;
      setTypingIn((s) => ({ ...s, [t.conversationId]: { userId: t.userId, at: Date.now() } }));
    };
    const onMsg = (m: ChatMessagePayload) =>
      setTypingIn((s) => {
        if (s[m.conversationId]?.userId !== m.authorId) return s;
        const n = { ...s };
        delete n[m.conversationId];
        return n;
      });
    if (socket.connected) void subscribe();
    socket.on("connect", subscribe);
    socket.on(RealtimeEvent.ChatTyping, onTyping);
    socket.on(RealtimeEvent.ChatMessage, onMsg);
    return () => {
      socket.off("connect", subscribe);
      socket.off(RealtimeEvent.ChatTyping, onTyping);
      socket.off(RealtimeEvent.ChatMessage, onMsg);
      for (const id of list) {
        sidebarRooms.delete(id);
        if (id !== activeRef.current) socket.emit(RealtimeEvent.ChatUnsubscribe, { conversationId: id });
      }
    };
  }, [socket, ids, meId]);
  useEffect(() => {
    const i = setInterval(() => setTypingIn((t) => {
      const live = Object.entries(t).filter(([, v]) => Date.now() - v.at < 6000);
      return live.length === Object.keys(t).length ? t : Object.fromEntries(live);
    }), 2000);
    return () => clearInterval(i);
  }, []);
  return typingIn;
}

/** Design Main board: "Set up Connect · 3 of 5 done" card at the bottom of the chat list (owners and admins). */
function SetupCard({ onNewChannel, version }: { onNewChannel: () => void; version: number }) {
  const t = useT();
  const [data, setData] = useState<{ show: boolean; steps: SetupStep[] } | null>(null);
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem("connect.setupDismissed") === "1");
    } catch {
      setDismissed(false);
    }
  }, []);
  useEffect(() => {
    if (dismissed) return;
    let live = true;
    void fetch("/api/chat/setup", { cache: "no-store" }).then(async (r) => r.ok && live && setData(await r.json()));
    return () => { live = false; };
  }, [dismissed, version]);
  if (dismissed || !data?.show) return null;
  const done = data.steps.filter((s) => s.done).length;
  const pct = Math.round((done / data.steps.length) * 100);
  const next = data.steps.find((s) => !s.done)!;
  return (
    <div className="relative mx-3 mt-2 mb-3 rounded-[14px] bg-tint p-3.5">
      <button type="button" aria-label={t("chat.setup.dismiss")} onClick={() => { setDismissed(true); try { localStorage.setItem("connect.setupDismissed", "1"); } catch {} }}
        className="absolute top-2 right-2 inline-flex h-[26px] w-[26px] items-center justify-center rounded-lg text-text2 hover:bg-surface hover:text-text"><Icon name="x" size={15} /></button>
      <div className="text-[14px] font-bold text-text">{t("chat.setup.title")}</div>
      <div className="tnum mt-0.5 text-[12px] text-text2">{t("chat.setup.progress", { done, total: data.steps.length })}</div>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("chat.setup.progressAria")} className="mt-2.5 mb-3 h-1.5 overflow-hidden rounded-full bg-surface">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex items-center gap-2 text-[13px] text-text">
        <Icon name="circle" size={16} strokeWidth={2} className="text-brand-text" />
        <span className="flex-1">{next.label}</span>
        {next.href === "#new-channel" ? (
          <button type="button" onClick={onNewChannel} className="text-[13px] font-bold text-brand-text hover:underline">{next.action}</button>
        ) : (
          <Link href={next.href} className="text-[13px] font-bold text-brand-text hover:underline">{next.action}</Link>
        )}
      </div>
    </div>
  );
}

type SavedItem = { message: ChatMessagePayload; conversation: { id: string; name: string | null; kind: string } };
/** Sidebar "Saved" filter: messages saved for later, newest first. Open one or remove it. */
function SavedList({ onOpen }: { onOpen: (url: string) => void }) {
  const { names, me, savedIds, toggleSaved } = useChat();
  const { clock, locale, tz } = useTimePrefs();
  const t = useT();
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = [...savedIds].join(",");
  useEffect(() => {
    let live = true;
    setFailed(false);
    void fetch("/api/chat/saved", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const list = ((await r.json()) as { items: SavedItem[] }).items;
        if (live) setItems(list);
      })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [key, attempt]);
  if (!items && failed) return <LoadError className="px-2 pt-6" onRetry={() => setAttempt((n) => n + 1)} />;
  if (!items) return <p className="px-2 pt-6 text-center text-[13px] text-muted">{t("common.loading")}</p>;
  if (!items.length) return <p className="px-2 pt-6 text-center text-[13px] text-muted">{t("chat.saved.empty")}</p>;
  const where = (c: SavedItem["conversation"]) => (c.kind === "channel" || c.kind === "private" ? `#${c.name}` : t("chat.saved.directMessage"));
  return (
    <ul className="flex flex-col gap-0.5 pt-2">
      {items.map(({ message: m, conversation }) => (
        <li key={m.id} className="group relative">
          <button type="button" onClick={() => onOpen(`/chat/${conversation.id}?m=${m.id}`)} className="flex w-full flex-col gap-1 rounded-[10px] px-2 py-2 pr-8 text-left hover:bg-hover">
            <span className="flex items-center gap-1.5 text-[12px] text-text2">
              <Icon name="star" size={13} className="text-warning" />
              <span className="flex-1 truncate font-semibold">{where(conversation)} · {m.authorId === me.id ? t("common.you") : (names.get(m.authorId ?? "") ?? t("chat.someone"))}</span>
              <span className="tnum text-[11px] text-muted">{when(m.createdAt, clock, locale, tz)}</span>
            </span>
            <span className="line-clamp-2 text-[13px] text-text">{m.body.replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1").replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${names.get(id) ?? t("chat.someoneLower")}`).replace(/[*_~`]/g, "") || (m.attachments.length ? `📎 ${m.attachments.map((a) => a.name).join(", ")}` : t("chat.saved.message"))}</span>
          </button>
          <button type="button" onClick={() => { toggleSaved(m.id); setItems((l) => l?.filter((x) => x.message.id !== m.id) ?? l); }} aria-label={t("chat.saved.remove")} title={t("chat.saved.remove")}
            className="absolute top-2 right-1.5 hidden h-6 w-6 items-center justify-center rounded-md text-text2 group-hover:inline-flex hover:bg-surface hover:text-text focus:inline-flex"><Icon name="x" size={14} /></button>
        </li>
      ))}
    </ul>
  );
}

function ThreadList({ onOpen }: { onOpen: (url: string) => void }) {
  const { people } = useChat();
  const { clock, locale, tz } = useTimePrefs();
  const t = useT();
  const { socket } = useRealtime();
  const [threads, setThreads] = useState<ThreadItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    void fetch("/api/chat/threads", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const list = ((await r.json()) as { threads: ThreadItem[] }).threads;
        if (live) setThreads(list);
      })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [tick]);
  useEffect(() => {
    if (!socket) return;
    const on = (m: ChatMessagePayload) => m.threadRootId && setTick((t) => t + 1);
    socket.on(RealtimeEvent.ChatMessage, on);
    return () => { socket.off(RealtimeEvent.ChatMessage, on); };
  }, [socket]);
  if (!threads && failed) return <LoadError className="px-2 pt-6" onRetry={() => setTick((n) => n + 1)} />;
  if (!threads) return <p className="px-2 pt-6 text-center text-[13px] text-muted">{t("common.loading")}</p>;
  if (!threads.length) return <p className="px-2 pt-6 text-center text-[13px] text-muted">{t("chat.threads.empty")}</p>;
  return (
    <ul className="flex flex-col gap-0.5 pt-2">
      {threads.map((th) => (
        <li key={th.rootId}>
          <button type="button" onClick={() => onOpen(th.url)} className="flex w-full flex-col gap-1 rounded-[10px] px-2 py-2 text-left hover:bg-hover">
            <span className="flex items-center gap-1.5 text-[12px] text-text2">
              <Icon name="thread" size={13} className="text-muted" />
              <span className="flex-1 truncate font-semibold">{th.conversationName}</span>
              <span className="tnum text-[11px] text-muted">{when(th.lastReplyAt, clock, locale, tz)}</span>
            </span>
            <span className="line-clamp-2 text-[13px] text-text">{th.body || t("chat.threads.thread")}</span>
            <span className="flex items-center gap-2">
              <span className="flex -space-x-1.5">{th.authors.slice(0, 3).map((a) => <span key={a.id} className="rounded-full ring-2 ring-surface"><Avatar person={people.get(a.id) ?? a} size={18} /></span>)}</span>
              <span className="text-[12px] font-bold text-brand-text">{t("chat.threads.newReplies", { count: th.newCount })}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Chats list header: mark every unread chat read (Slack's "Mark all as read"), with the existing per-chat action. */
function MarkAllRead() {
  const { conversations, markLocallyRead } = useChat();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const unread = conversations.filter((c) => c.unread > 0 || c.mentions > 0);
  if (!unread.length) return null;
  const run = async () => {
    if (busy || !(await confirmDialog({ title: t("chat.sidebar.markAllReadTitle", { count: unread.length }), confirmLabel: t("chat.sidebar.markAllRead") }))) return;
    setBusy(true);
    let failed = 0;
    for (const c of unread) {
      const r = await markReadAction(c.id, c.last_seq).catch(() => null);
      if (r?.ok) markLocallyRead(c.id, c.last_seq);
      else failed++;
    }
    setBusy(false);
    if (failed) toast(t("chat.sidebar.markAllReadFailed", { count: failed }), { tone: "error" });
  };
  return (
    <button type="button" onClick={() => void run()} disabled={busy} aria-label={t("chat.sidebar.markAllRead")} title={t("chat.sidebar.markAllRead")}
      className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text disabled:opacity-50"><Icon name="checks" size={18} /></button>
  );
}

/** "+ New section" under the chat list. */
function NewSectionLink({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className="mt-3 flex items-center gap-1.5 px-1.5 text-[12px] font-semibold text-text2 hover:text-text">
        <Icon name="plus" size={14} />{t("chat.sections.newSection")}
      </button>
    );
  const save = async () => {
    const r = await createSectionAction(name);
    if (!r.ok) return setErr(r.error);
    setEditing(false);
    setName("");
    onDone();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="mt-3 flex flex-col gap-1.5 px-1">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} maxLength={40}
        placeholder={t("chat.sections.namePlaceholder")} aria-label={t("chat.sections.name")} className="h-8 rounded-lg border border-border bg-surface px-2 text-[13px] text-text outline-none focus:border-brand" />
      {err && <span className="text-[12px] text-danger">{err}</span>}
      <span className="flex gap-1.5">
        <button type="submit" disabled={!name.trim()} className="h-7 rounded-md bg-brand px-2.5 text-[12px] font-semibold text-on-brand disabled:opacity-50">{t("chat.sections.add")}</button>
        <button type="button" onClick={() => setEditing(false)} className="h-7 rounded-md px-2 text-[12px] font-semibold text-text2 hover:bg-hover">{t("common.cancel")}</button>
      </span>
      <span className="text-[11px] text-muted">{t("chat.sections.hint")}</span>
    </form>
  );
}

/** ⋯ on a section header: rename, move up / down, delete (its chats go back to Channels / Direct messages). */
function SectionMenu({ section, first, last, onChanged }: { section: ChatSection; first?: boolean; last?: boolean; onChanged: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!section) return null;
  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setOpen(false);
    const r = await fn();
    if (!r.ok) toast.error(r.error);
    onChanged();
  };
  const item = (label: string, onClick: () => void, opts: { danger?: boolean; disabled?: boolean } = {}) => (
    <button type="button" role="menuitem" disabled={opts.disabled} onClick={onClick} className={`flex h-8 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold hover:bg-hover disabled:opacity-40 ${opts.danger ? "text-danger" : "text-text"}`}>{label}</button>
  );
  return (
    <span ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={t("chat.sections.options", { name: section.name })} className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-text2 hover:bg-hover hover:text-text">
        <Icon name="more" size={15} />
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-30 mt-1 w-[180px] rounded-xl border border-border bg-raised p-1 shadow-overlay">
          {item(t("chat.sections.renameItem"), async () => { setOpen(false); const n = await promptDialog({ title: t("chat.sections.renameTitle"), label: t("chat.sections.name"), initial: section.name, confirmLabel: t("chat.sections.rename") }); if (n && n.trim() && n.trim() !== section.name) void run(() => renameSectionAction(section.id, n)); })}
          {item(t("chat.sections.moveUp"), () => void run(() => moveSectionAction(section.id, -1)), { disabled: first })}
          {item(t("chat.sections.moveDown"), () => void run(() => moveSectionAction(section.id, 1)), { disabled: last })}
          {item(t("chat.sections.delete"), async () => { setOpen(false); if (await confirmDialog({ title: t("chat.sections.deleteTitle", { name: section.name }), body: t("chat.sections.deleteBody"), confirmLabel: t("chat.sections.delete"), danger: true })) void run(() => deleteSectionAction(section.id)); }, { danger: true })}
        </div>
      )}
    </span>
  );
}

const NEW_CONVERSATION_EVENT = "connect:new-conversation";
/** Opens the sidebar's "New message" (dm) or "New channel" dialog from anywhere inside the chat pages. */
export function openNewConversation(mode: "channel" | "dm") {
  window.dispatchEvent(new CustomEvent(NEW_CONVERSATION_EVENT, { detail: mode }));
}

function Sidebar({ activeId, onOpen }: { activeId: string | null; onOpen: (id: string) => void }) {
  const router = useRouter();
  const { conversations, me, names, people, canCreateChannels, pinnedConvs, savedIds, sections, refresh } = useChat();
  const { clock, locale, tz } = useTimePrefs();
  const t = useT();
  const groupLabel: Record<string, string> = { Pinned: t("chat.sidebar.pinned"), Chats: t("chat.sidebar.allChats") };
  const presenceOf = usePresenceOf();
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<null | "channel" | "dm">(null);
  // Keyboard shortcuts (components/shortcuts.tsx): ⌘⇧A → Unread filter, ⌘⇧K → New message; ?filter=unread / ?new=1 too
  useEffect(() => {
    const f = (e: Event) => setFilter((e as CustomEvent<Filter>).detail);
    const n = () => setDialog("dm");
    window.addEventListener("connect:chat-filter", f);
    window.addEventListener("connect:new-message", n);
    const sp = new URLSearchParams(location.search);
    if (sp.get("filter") === "unread") setFilter("unread");
    if (sp.get("new") === "1") setDialog("dm");
    return () => {
      window.removeEventListener("connect:chat-filter", f);
      window.removeEventListener("connect:new-message", n);
    };
  }, []);
  useEffect(() => {
    // "New message" / "Create a channel" buttons elsewhere on the chat pages (openNewConversation below)
    const on = (e: Event) => {
      const mode = (e as CustomEvent<"channel" | "dm">).detail;
      setDialog(mode === "channel" && !canCreateChannels ? "dm" : mode);
    };
    window.addEventListener(NEW_CONVERSATION_EVENT, on);
    return () => window.removeEventListener(NEW_CONVERSATION_EVENT, on);
  }, [canCreateChannels]);
  const typingIn = useListTyping(conversations, me.id, activeId);
  const scheduledN = useScheduledCount(); // Scheduled send: the chip shows while I have any
  const shown = conversations.filter((c) => (filter === "unread" ? c.unread > 0 : filter === "mentions" ? c.mentions > 0 : filter === "dms" ? c.kind === "dm" : true));
  const unreadTotal = conversations.filter((c) => c.unread > 0).length;
  const mentionTotal = conversations.reduce((n, c) => n + c.mentions, 0);
  const pinned = shown.filter((c) => pinnedConvs.includes(c.id));
  const known = new Set(sections.map((x) => x.id));
  const inSection = (c: ConvRow) => Boolean(c.section_id && known.has(c.section_id));
  const rest = shown.filter((c) => !pinnedConvs.includes(c.id) && !inSection(c));
  const sectionKey = (id: string) => `section:${id}`;
  // Like WhatsApp and the phone (Amit 2026-12-07): Pinned, my own sections, then channels, groups and direct messages
  // mixed in one list — unread first, then unread muted, then read, newest first in each (@connect/shared/chat-order)
  const titleOf = (c: ConvRow) => convTitle(c, me.id, names);
  const groups: [string, ConvRow[]][] = [
    ["Pinned", pinned],
    ...sections.map((sec) => [sectionKey(sec.id), sortChats(shown.filter((c) => !pinnedConvs.includes(c.id) && c.section_id === sec.id), titleOf)] as [string, ConvRow[]]),
    ["Chats", sortChats(rest, titleOf)],
  ];
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  // Design .chip: 28px pill, tint + brand text when on
  const chip = (f: Filter, label: string, n?: number) => (
    <button type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-[11px] text-[12px] font-semibold whitespace-nowrap ${filter === f ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`}>
      {label}
      {n ? <span className={`tnum text-[11px] ${filter === f ? "text-brand-text" : "text-muted"}`}>{n}</span> : null}
    </button>
  );
  const preview = (c: ConvRow) => {
    const txt = formatLastMessagePreview({
      body: c.last_body,
      kind: c.last_kind,
      attachments: c.last_attachments,
      data: c.last_data,
      resolveMention: (id) => names.get(id)?.split(" ")[0] ?? t("chat.someoneLower"),
      labels: {
        photo: t("chat.sidebar.photo"),
        photos: t("chat.sidebar.photos"),
        voice: t("chat.sidebar.voiceMessage"),
        files: t("chat.sidebar.filesCount"),
        taskCard: t("chat.sidebar.taskCard"),
        poll: t("chat.sidebar.pollCard"),
        forwarded: t("chat.sidebar.forwardedMessage"),
      },
    });
    if (!txt) return "";
    return c.last_author === me.id ? <><span className="text-muted">{t("chat.sidebar.youPrefix")}</span>{txt}</> : c.kind !== "dm" && c.last_author ? `${names.get(c.last_author)?.split(" ")[0] ?? t("chat.someone")}: ${txt}` : txt;
  };
  const badge = (c: ConvRow) =>
    c.mentions > 0 ? (
      <span className="tnum flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-[5px] text-[11px] font-bold text-white">{c.mentions}</span>
    ) : c.unread > 0 ? (
      <span className={`tnum flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-[5px] text-[11px] font-bold ${c.muted ? "bg-well text-muted shadow-[inset_0_0_0_1px_var(--c-border)]" : "bg-brand text-on-brand"}`}>{c.unread > 99 ? "99+" : c.unread}</span>
    ) : null;

  const row = (c: ConvRow) => {
    const title = convTitle(c, me.id, names);
    const on = activeId === c.id;
    const unread = c.unread > 0 && !c.muted;
    const other = c.kind === "dm" ? c.member_ids.find((u) => u !== me.id) ?? me.id : null;
    const bold = unread || c.mentions > 0;
    const typing = typingIn[c.id];
    return (
      <button key={c.id} type="button" data-conv-row={c.id} data-unread={unread || c.mentions > 0 ? "true" : undefined} onClick={() => onOpen(c.id)} aria-current={on ? "true" : undefined}
        className={`flex w-full items-center gap-2.5 rounded-[10px] px-2 py-[7px] text-left ${on ? "bg-tint" : "hover:bg-hover"}`}>
        {c.kind === "channel" || c.kind === "private" ? (
          <span {...(c.kind === "private" ? { role: "img", "aria-label": t("chat.sidebar.private") } : {})} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${on ? "bg-surface" : "bg-tint"}`}>
            {c.kind === "private"
              ? <Icon name="lock" size={15} strokeWidth={1.9} className="text-brand-text" />
              : <Icon name="hash" size={16} strokeWidth={1.9} className="text-brand-text" />}
          </span>
        ) : other ? (
          <Avatar person={people.get(other)} size={32} presence={presenceOf(other)} />
        ) : (
          <span className="flex w-8 justify-center -space-x-2">
            {c.member_ids.filter((u) => u !== me.id).slice(0, 2).map((u) => <span key={u} className="rounded-full ring-2 ring-surface"><Avatar person={people.get(u)} size={22} /></span>)}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="flex items-baseline gap-1.5">
            <span className={`flex-1 truncate text-[14px] ${c.muted && !bold ? "text-text2" : "text-text"} ${bold ? "font-bold" : "font-semibold"}`}>{title}</span>
            <span className={`tnum text-[11px] ${bold ? "font-bold text-brand-text" : "font-medium text-muted"}`}>{typing ? t("chat.sidebar.now") : when(c.last_message_at, clock, locale, tz)}</span>
          </span>
          <span data-conv-preview className="flex items-center gap-1.5">
            <span className={`flex-1 truncate text-[13px] ${bold ? "text-text" : "text-text2"}`}>
              {typing ? <span className="font-semibold text-brand-text">{c.kind === "group" ? t("chat.sidebar.isTyping", { name: names.get(typing.userId)?.split(" ")[0] ?? t("chat.someone") }) : t("chat.sidebar.typing")}</span> : preview(c)}
            </span>
            {badge(c)}
          </span>
        </span>
      </button>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2.5">
        <h2 className="flex-1 text-[18px] leading-6 font-bold">{t("chat.sidebar.title")}</h2>
        <MarkAllRead />
        {canCreateChannels && (
          <button type="button" onClick={() => setDialog("channel")} aria-label={t("chat.sidebar.newChannel")} title={t("chat.sidebar.newChannel")} className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text"><Icon name="hash" size={18} /></button>
        )}
        <button type="button" onClick={() => setDialog("dm")} aria-label={t("chat.sidebar.newMessage")} title={t("chat.sidebar.newMessage")} className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text"><Icon name="compose" size={18} /></button>
      </div>
      <div className="px-4">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("connect:palette"))}
          className="relative flex h-[38px] w-full items-center rounded-[10px] border border-border bg-well pr-[52px] pl-[34px] text-left text-[13px] text-muted hover:bg-hover"
        >
          <Icon name="search" size={16} className="absolute left-[11px]" />
          <span className="truncate">{t("chat.sidebar.searchOrJump")}</span>
          <kbd className="absolute right-2 rounded-md border border-border2 bg-surface px-1.5 py-0.5 font-sans text-[11px] font-semibold text-text2">⌘K</kbd>
        </button>
        <div role="group" aria-label={t("chat.sidebar.filterAria")} className="mt-3 flex flex-wrap gap-1.5">{chip("all", t("chat.sidebar.all"))}{chip("unread", t("chat.sidebar.unread"), unreadTotal)}{chip("mentions", t("chat.sidebar.mentions"), mentionTotal)}{chip("dms", t("chat.sidebar.dms"))}{chip("threads", t("chat.sidebar.threads"))}{chip("saved", t("chat.sidebar.saved"), savedIds.size)}{scheduledN || filter === "scheduled" ? chip("scheduled", t("chat.sidebar.scheduled"), scheduledN) : null}</div>
      </div>
      <nav className="mt-1 flex-1 overflow-y-auto px-2.5 pt-1 pb-2" aria-label={t("chat.sidebar.conversationsAria")}>
        {filter === "threads" ? (
          <ThreadList onOpen={(url) => router.push(url)} />
        ) : filter === "saved" ? (
          <SavedList onOpen={(url) => router.push(url)} />
        ) : filter === "scheduled" ? (
          <ScheduledFilter onOpen={(url) => router.push(url)} />
        ) : (
          <>
            {groups.map(([label, list]) =>
              list.length || (label.startsWith("section:") && filter === "all") ? (
                <div key={label}>
                  <div className="flex items-center gap-1 px-1.5 pt-3.5 pb-1">
                    <button type="button" onClick={() => setClosed((x) => ({ ...x, [label]: !x[label] }))} aria-expanded={!closed[label]}
                      className="inline-flex min-w-0 items-center gap-1 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">
                      <Icon name={closed[label] ? "right" : "down"} size={14} strokeWidth={2} /><span className="truncate">{label.startsWith("section:") ? (sections.find((x) => sectionKey(x.id) === label)?.name ?? "") : (groupLabel[label] ?? label)}</span>
                    </button>
                    <span className="flex-1" />
                    {label === "Chats" && <Link href="/chat/browse" className="text-[12px] font-semibold text-brand-text hover:underline">{t("chat.sidebar.browse")}</Link>}
                    {label.startsWith("section:") && <SectionMenu section={sections.find((x) => sectionKey(x.id) === label)!} first={sections[0] && sectionKey(sections[0].id) === label} last={sections.at(-1) && sectionKey(sections.at(-1)!.id) === label} onChanged={refresh} />}
                    {label !== "Pinned" && !label.startsWith("section:") && (
                      <button type="button" onClick={() => setDialog("dm")} aria-label={t("chat.sidebar.newMessage")}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-text2 hover:bg-hover hover:text-text"><Icon name="plus" size={15} /></button>
                    )}
                  </div>
                  {!closed[label] && list.map(row)}
                </div>
              ) : null,
            )}
            {!shown.length && <p className="px-2 pt-6 text-center text-[13px] text-muted">{filter === "all" ? t("chat.sidebar.noConversations") : t("chat.sidebar.allCaughtUp")}</p>}
            {filter === "all" && <NewSectionLink onDone={refresh} />}
          </>
        )}
      </nav>
      <SetupCard onNewChannel={() => setDialog("channel")} version={conversations.length} />
      {dialog && <NewConversationDialog mode={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}
