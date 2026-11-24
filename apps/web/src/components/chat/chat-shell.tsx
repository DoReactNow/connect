"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { RealtimeEvent, type ChatMessagePayload, type PresenceState } from "@connect/shared";
import { Icon } from "../icons";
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
        {/* The conversation draws its own cards (main + thread / details), so this column is transparent */}
        <section className={`min-h-0 ${params.id ? "" : "hidden md:block"}`}>{props.children}</section>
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
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  // Design .chip: 28px pill, tint + brand text when on
  const chip = (f: Filter, label: string, n?: number) => (
    <button type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-[11px] text-[12px] font-semibold ${filter === f ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`}>
      {label}
      {n ? <span className={`tnum text-[11px] ${filter === f ? "text-brand-text" : "text-muted"}`}>{n}</span> : null}
    </button>
  );
  const when = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return "Yesterday";
    if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString("en-IN", { weekday: "short" });
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  };
  const preview = (c: ConvRow) => {
    if (!c.last_body) return c.last_kind === "card" ? "Task card" : c.last_kind === "system" ? "" : "";
    const txt = c.last_body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${names.get(id)?.split(" ")[0] ?? "someone"}`).replace(/[*_~`]/g, "");
    return c.last_author === me.id ? `You: ${txt}` : txt;
  };
  const badge = (c: ConvRow) =>
    c.mentions > 0 ? (
      <span className="tnum flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-[5px] text-[11px] font-bold text-white">{c.mentions}</span>
    ) : c.unread > 0 && !c.muted ? (
      <span className="tnum flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] font-bold text-on-brand">{c.unread > 99 ? "99+" : c.unread}</span>
    ) : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2.5">
        <h2 className="flex-1 text-[18px] leading-6 font-bold">Chats</h2>
        {canCreateChannels && (
          <button type="button" onClick={() => setDialog("channel")} aria-label="New channel" title="New channel" className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text"><Icon name="hash" size={18} /></button>
        )}
        <button type="button" onClick={() => setDialog("dm")} aria-label="New message" title="New message" className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text"><Icon name="compose" size={18} /></button>
      </div>
      <div className="px-4">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("connect:palette"))}
          className="relative flex h-[38px] w-full items-center rounded-[10px] border border-border bg-well pr-[52px] pl-[34px] text-left text-[13px] text-muted hover:bg-hover"
        >
          <Icon name="search" size={16} className="absolute left-[11px]" />
          Search or jump to…
          <kbd className="absolute right-2 rounded-md border border-border2 bg-surface px-1.5 py-0.5 font-sans text-[11px] font-semibold text-text2">⌘K</kbd>
        </button>
        <div role="group" aria-label="Filter conversations" className="mt-3 flex flex-wrap gap-1.5">{chip("all", "All")}{chip("unread", "Unread", unreadTotal)}{chip("mentions", "Mentions", mentionTotal)}</div>
      </div>
      <nav className="mt-1 flex-1 overflow-y-auto px-2.5 pt-1 pb-2" aria-label="Conversations">
        {groups.map(([label, list]) =>
          list.length || (label === "Channels" && filter === "all") ? (
            <div key={label}>
              <div className="flex items-center gap-1 px-1.5 pt-3.5 pb-1">
                <button type="button" onClick={() => setClosed((x) => ({ ...x, [label]: !x[label] }))} aria-expanded={!closed[label]}
                  className="inline-flex items-center gap-1 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">
                  <Icon name={closed[label] ? "right" : "down"} size={14} strokeWidth={2} />{label}
                </button>
                <span className="flex-1" />
                {label === "Channels" && <Link href="/chat/browse" className="text-[12px] font-semibold text-brand-text hover:underline">Browse</Link>}
                <button type="button" onClick={() => setDialog(label === "Channels" && canCreateChannels ? "channel" : "dm")} aria-label={`Add to ${label}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-text2 hover:bg-hover hover:text-text"><Icon name="plus" size={15} /></button>
              </div>
              {!closed[label] && list.map((c) => {
                const title = convTitle(c, me.id, names);
                const on = activeId === c.id;
                const unread = c.unread > 0 && !c.muted;
                if (c.kind === "channel" || c.kind === "private")
                  return (
                    <button key={c.id} type="button" onClick={() => onOpen(c.id)} aria-current={on ? "true" : undefined}
                      className={`flex h-[34px] w-full items-center gap-2 rounded-[10px] px-2 text-left ${on ? "bg-tint text-brand-text" : unread ? "text-text hover:bg-hover" : c.muted ? "text-muted hover:bg-hover" : "text-text2 hover:bg-hover"}`}>
                      {c.kind === "private" ? <span aria-label="Private" className="w-4 text-center text-[12px]">🔒</span> : <Icon name="hash" size={16} strokeWidth={1.8} className={on ? "text-brand-text" : "text-muted"} />}
                      <span className={`flex-1 truncate text-[14px] ${unread || on ? "font-bold" : "font-medium"}`}>{title}</span>
                      {badge(c)}
                    </button>
                  );
                const other = c.kind === "dm" ? c.member_ids.find((u) => u !== me.id) ?? me.id : null;
                const bold = unread || c.mentions > 0;
                return (
                  <button key={c.id} type="button" onClick={() => onOpen(c.id)} aria-current={on ? "true" : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-[10px] px-2 py-[7px] text-left ${on ? "bg-tint" : "hover:bg-hover"}`}>
                    {other ? (
                      <Avatar person={people.get(other)} size={32} presence={presenceOf(other)} />
                    ) : (
                      <span className="flex w-8 justify-center -space-x-2">
                        {c.member_ids.filter((u) => u !== me.id).slice(0, 2).map((u) => <span key={u} className="rounded-full ring-2 ring-surface"><Avatar person={people.get(u)} size={22} /></span>)}
                      </span>
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <span className="flex items-baseline gap-1.5">
                        <span className={`flex-1 truncate text-[14px] text-text ${bold ? "font-bold" : "font-semibold"}`}>{title}</span>
                        <span className={`tnum text-[11px] ${bold ? "font-bold text-brand-text" : "font-medium text-muted"}`}>{when(c.last_message_at)}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className={`flex-1 truncate text-[13px] ${bold ? "text-text" : "text-text2"}`}>{preview(c)}</span>
                        {badge(c)}
                      </span>
                    </span>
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
