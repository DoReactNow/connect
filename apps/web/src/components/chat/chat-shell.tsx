"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { RealtimeEvent, type ChatMessagePayload, type PresenceState } from "@connect/shared";
import { useRealtime } from "../realtime-provider";
import { NewConversationDialog } from "./new-conversation";

export interface Person {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
}
export interface CustomStatus {
  status: string;
  text: string | null;
  emoji: string | null;
  expiresAt: string | null;
}
export interface ConvRow {
  id: string;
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
}

interface ChatCtx {
  me: Person;
  canCreateChannels: boolean;
  isOrgAdmin: boolean;
  people: Map<string, Person>;
  names: Map<string, string>;
  statuses: Record<string, CustomStatus>;
  presence: Record<string, PresenceState>;
  conversations: ConvRow[];
  refresh: () => void;
  setActive: (id: string | null) => void;
  markLocallyRead: (id: string, seq: number) => void;
}
const Ctx = createContext<ChatCtx | null>(null);
export function useChat() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useChat outside ChatShell");
  return c;
}

export function convTitle(c: Pick<ConvRow, "kind" | "name" | "member_ids">, meId: string, names: Map<string, string>) {
  if (c.kind === "channel" || c.kind === "private") return c.name ?? "channel";
  const others = c.member_ids.filter((u) => u !== meId);
  if (c.kind === "dm") return others.length ? (names.get(others[0]!) ?? "Someone") : `${names.get(meId) ?? "You"} (you)`;
  return c.name || others.map((u) => names.get(u)?.split(" ")[0] ?? "?").join(", ");
}

export function initials(name: string) {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

const PALETTE = ["bg-brand-100 text-brand-800", "bg-success-tint text-success", "bg-warn-tint text-warning", "bg-info-tint text-info", "bg-danger-tint text-danger"];
export function Avatar({ person, size = 32, presence }: { person?: Person | null; size?: number; presence?: PresenceState | "dnd" }) {
  const name = person?.name ?? "?";
  const tone = PALETTE[(person?.id ?? name).split("").reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span className={`inline-flex h-full w-full items-center justify-center rounded-full font-bold ${tone}`} style={{ fontSize: Math.max(10, size * 0.38) }}>
        {initials(name)}
      </span>
      {presence && (
        <span
          aria-label={presence}
          className={`absolute -right-0.5 -bottom-0.5 rounded-full border-2 border-surface ${presence === "online" ? "bg-online" : presence === "idle" ? "bg-away" : presence === "dnd" ? "bg-busy" : "bg-offline"}`}
          style={{ width: Math.max(9, size * 0.32), height: Math.max(9, size * 0.32) }}
        />
      )}
    </span>
  );
}

/** Presence dot to show for a person: their own "do not disturb"/"away" wins over the connection state. */
export function usePresenceOf() {
  const { presence, statuses } = useChat();
  return (id: string): PresenceState | "dnd" => {
    const s = statuses[id]?.status;
    if (s === "dnd") return "dnd";
    const p = presence[id] ?? "offline";
    if (s === "away" && p !== "offline") return "idle";
    return p;
  };
}

export function ChatShell(props: {
  me: Person;
  people: Person[];
  statuses: Record<string, CustomStatus>;
  conversations: ConvRow[];
  canCreateChannels: boolean;
  isOrgAdmin: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const params = useParams<{ id?: string }>();
  const { socket, presence } = useRealtime();
  const [conversations, setConversations] = useState(props.conversations);
  const [statuses, setStatuses] = useState(props.statuses);
  const [people, setPeople] = useState(props.people);
  const activeRef = useRef<string | null>(params.id ?? null);
  const [, force] = useState(0);
  const peopleMap = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);

  const refresh = useCallback(async () => {
    const [c, d] = await Promise.all([fetch("/api/chat/conversations", { cache: "no-store" }), fetch("/api/chat/directory", { cache: "no-store" })]);
    if (c.ok) setConversations(((await c.json()) as { conversations: ConvRow[] }).conversations);
    if (d.ok) {
      const j = (await d.json()) as { people: Person[]; statuses: Record<string, CustomStatus> };
      setPeople(j.people);
      setStatuses(j.statuses);
    }
  }, []);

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
        c.last_message_at = m.createdAt;
        c.last_body = m.body;
        c.last_author = m.authorId;
        c.last_kind = m.kind;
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
    const onConv = () => void refresh();
    const onPresence = (p: { userId: string; custom?: CustomStatus }) => {
      if (p.custom) setStatuses((s) => ({ ...s, [p.userId]: p.custom! }));
    };
    socket.on(RealtimeEvent.ChatMessage, onMsg);
    socket.on(RealtimeEvent.ChatRead, onRead);
    socket.on(RealtimeEvent.ChatConversation, onConv);
    socket.on(RealtimeEvent.PresenceUpdate, onPresence);
    socket.on("connect", onConv);
    return () => {
      socket.off(RealtimeEvent.ChatMessage, onMsg);
      socket.off(RealtimeEvent.ChatRead, onRead);
      socket.off(RealtimeEvent.ChatConversation, onConv);
      socket.off(RealtimeEvent.PresenceUpdate, onPresence);
      socket.off("connect", onConv);
    };
  }, [socket, props.me.id, refresh]);

  // App badge (installed app) = unread direct messages + mentions
  const badge = conversations.reduce((n, c) => n + (c.kind === "dm" || c.kind === "group" ? c.unread : c.mentions), 0);
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (badge) void nav.setAppBadge?.(badge).catch(() => {});
    else void nav.clearAppBadge?.().catch(() => {});
    document.title = badge ? `(${badge}) Connect` : "Connect";
  }, [badge]);

  const value: ChatCtx = {
    me: props.me,
    canCreateChannels: props.canCreateChannels,
    isOrgAdmin: props.isOrgAdmin,
    people: peopleMap,
    names,
    statuses,
    presence,
    conversations,
    refresh,
    setActive: (id) => (activeRef.current = id),
    markLocallyRead: (id, seq) => setConversations((list) => list.map((c) => (c.id === id ? { ...c, last_read_seq: Math.max(seq, c.last_read_seq), unread: 0, mentions: 0 } : c))),
  };

  return (
    <Ctx.Provider value={value}>
      {/* Design frame: cards on the background with 12px gaps (design/generator/main.py → app_body) */}
      <div className="grid h-full grid-cols-1 md:grid-cols-[280px_1fr] md:gap-3 md:p-3">
        <aside className={`min-h-0 overflow-hidden border-border bg-surface max-md:border-r md:rounded-2xl md:border ${params.id ? "hidden md:block" : ""}`}>
          <Sidebar activeId={params.id ?? null} onOpen={(id) => router.push(`/chat/${id}`)} />
        </aside>
        <section className={`min-h-0 overflow-hidden bg-surface md:rounded-2xl md:border md:border-border ${params.id ? "" : "hidden md:block"}`}>{props.children}</section>
      </div>
    </Ctx.Provider>
  );
}

type Filter = "all" | "unread" | "mentions";

function Sidebar({ activeId, onOpen }: { activeId: string | null; onOpen: (id: string) => void }) {
  const { conversations, me, names, people, canCreateChannels } = useChat();
  const presenceOf = usePresenceOf();
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<null | "channel" | "dm">(null);
  const shown = conversations.filter((c) => (filter === "unread" ? c.unread > 0 : filter === "mentions" ? c.mentions > 0 : true));
  const unreadTotal = conversations.filter((c) => c.unread > 0).length;
  const mentionTotal = conversations.reduce((n, c) => n + c.mentions, 0);
  const groups: [string, ConvRow[]][] = [
    ["Channels", shown.filter((c) => c.kind === "channel" || c.kind === "private").sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))],
    ["Direct messages", shown.filter((c) => c.kind === "dm")],
    ["Groups", shown.filter((c) => c.kind === "group")],
  ];
  const chip = (f: Filter, label: string, n?: number) => (
    <button type="button" onClick={() => setFilter(f)} className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${filter === f ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`}>
      {label}
      {n ? <span className="ml-1 tnum">{n}</span> : null}
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pt-3">
        <h2 className="text-[16px] font-bold">Chats</h2>
        <div className="flex gap-1">
          <button type="button" onClick={() => setDialog("dm")} className="rounded-md px-2 py-1 text-[13px] font-semibold text-text2 hover:bg-hover" title="New direct message">✎ New</button>
          {canCreateChannels && <button type="button" onClick={() => setDialog("channel")} className="rounded-md px-2 py-1 text-[13px] font-semibold text-text2 hover:bg-hover" title="New channel">＃</button>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent("connect:palette"))}
        className="mx-3 mt-2 flex h-9 items-center justify-between rounded-md border border-border bg-well px-3 text-[13px] text-muted hover:bg-hover"
      >
        Search or jump to… <kbd className="rounded border border-border px-1 text-[11px]">⌘K</kbd>
      </button>
      <div className="flex gap-1 px-3 pt-2">{chip("all", "All")}{chip("unread", "Unread", unreadTotal)}{chip("mentions", "Mentions", mentionTotal)}</div>
      <nav className="mt-1 flex-1 overflow-y-auto px-2 pb-3" aria-label="Conversations">
        {groups.map(([label, list]) =>
          list.length || (label === "Channels" && filter === "all") ? (
            <div key={label} className="mt-3">
              <div className="flex items-center justify-between px-2 pb-1 text-[12px] font-semibold text-muted">
                {label}
                {label === "Channels" && <Link href="/chat/browse" className="font-semibold text-brand-text hover:underline">Browse</Link>}
              </div>
              {list.map((c) => {
                const title = convTitle(c, me.id, names);
                const other = c.kind === "dm" ? c.member_ids.find((u) => u !== me.id) ?? me.id : null;
                const unread = c.unread > 0 && !c.muted;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpen(c.id)}
                    className={`flex h-[var(--row)] w-full items-center gap-2 rounded-md px-2 text-left text-[14px] ${activeId === c.id ? "bg-tint text-brand-text" : "hover:bg-hover"}`}
                  >
                    {c.kind === "dm" ? (
                      <Avatar person={people.get(other!)} size={22} presence={presenceOf(other!)} />
                    ) : (
                      <span className="w-[22px] text-center text-muted">{c.kind === "private" ? "🔒" : c.kind === "group" ? "👥" : "#"}</span>
                    )}
                    <span className={`flex-1 truncate ${unread ? "font-bold text-text" : c.muted ? "text-muted" : "text-text2"}`}>{title}</span>
                    {c.mentions > 0 ? (
                      <span className="min-w-[20px] rounded-full bg-danger px-1.5 text-center text-[11px] leading-5 font-bold text-white tnum">{c.mentions}</span>
                    ) : unread ? (
                      <span className="min-w-[20px] rounded-full bg-brand px-1.5 text-center text-[11px] leading-5 font-bold text-on-brand tnum">{c.unread > 99 ? "99+" : c.unread}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null,
        )}
        {!shown.length && <p className="px-2 pt-6 text-center text-[13px] text-muted">{filter === "all" ? "No conversations yet." : "All caught up."}</p>}
      </nav>
      {dialog && <NewConversationDialog mode={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}
