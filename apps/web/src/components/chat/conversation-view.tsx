"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { deleteConversationAction, addMembersAction, createSectionAction, followThreadAction, joinChannelAction, leaveAction, markReadAction, muteAction, removeMemberAction, setConversationSectionAction, updateConversationAction } from "@/app/(app)/chat/actions";
import { Icon } from "../icons";
import { useRealtime } from "../realtime-provider";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { Avatar, convTitle, dotLabel, OooBadge, sidebarRooms, StatusDot, useChat, usePresenceOf, type ConvRow } from "./chat-shell";
import { Composer } from "./composer";
import { hoveredMessage, MessageItem, plainLine } from "./message-item";
import { ProfilePanel } from "./profile-panel";
import { addBookmarkFlow, BookmarksBar } from "./bookmarks-bar";
import type { TaskRow } from "@connect/db/tasks";
import { PeoplePicker } from "./new-conversation";
import { TaskMetaProvider } from "../tasks/task-meta";
import { QuickAdd } from "../tasks/quick-add";
import { TaskRowView } from "../tasks/task-list";
import { TaskDrawer } from "../tasks/task-drawer";
import { CreateTaskModal } from "../tasks/create-task-modal";
import { useTaskList, useTasks } from "../tasks/task-ui";
import { confirmDialog, promptDialog } from "../dialog";
import { toast } from "../toast";
import { useTimePrefs } from "../time-prefs";
import { tNow, useT } from "@/lib/i18n/client";
import { chatDayLabel, sameDay } from "./chat-time";
import { LoadError } from "./load-error";

/** Fills {key}-style slots in a translated sentence with React nodes (e.g. bold keyboard hints). */
function rich(text: string, nodes: Record<string, React.ReactNode>) {
  return text.split(/(\{\w+\})/).map((part, i) => {
    const m = /^\{(\w+)\}$/.exec(part);
    return m && m[1] && m[1] in nodes ? <span key={i}>{nodes[m[1]]}</span> : part;
  });
}

export interface ConversationInfo {
  id: string;
  kind: ConvRow["kind"];
  name: string | null;
  topic: string | null;
  isDefault: boolean;
  archived: boolean;
  createdAt: string;
  createdBy?: string | null;
  memberIds: string[];
  memberRoles: Record<string, string>;
  readSeqs: Record<string, number>;
  isMember: boolean;
  myRole: string | null;
  muted: boolean;
}

function upsert(list: ChatMessagePayload[], m: ChatMessagePayload) {
  const i = list.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
  if (i === -1) return [...list, m].sort((a, b) => a.seq - b.seq);
  const next = [...list];
  next[i] = m;
  return next.sort((a, b) => a.seq - b.seq);
}

/** Catch-up after a reconnect: newer messages page by page (50 at a time) until a short page says we're current. */
const CATCH_UP_PAGE = 50;
const CATCH_UP_MAX_PAGES = 40;

/** Is this keyboard event inside a text field (where letters and Escape belong to the field)? */
const inField = (el: EventTarget | null) => {
  const h = el as HTMLElement | null;
  return Boolean(h && (h.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(h.tagName)));
};

export function ConversationView({ info, initial, pinned, focusId, openThreadId }: { info: ConversationInfo; initial: ChatMessagePayload[]; pinned: ChatMessagePayload[]; focusId?: string | null; openThreadId?: string | null }) {
  const router = useRouter();
  const { me, names, people, conversations, markLocallyRead, setActive, refresh, can } = useChat();
  const presenceOf = usePresenceOf();
  const { socket } = useRealtime();
  const t = useT();
  const { locale, tz } = useTimePrefs();
  const [messages, setMessages] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length >= 50);
  const [readSeqs, setReadSeqs] = useState(info.readSeqs);
  const readSeqsRef = useRef(readSeqs);
  readSeqsRef.current = readSeqs;
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [thread, setThread] = useState<string | null>(openThreadId ?? null);
  const [tab, setTab] = useState<"messages" | "files" | "pins" | "tasks">("messages");
  const [details, setDetails] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [taskFrom, setTaskFrom] = useState<ChatMessagePayload | null>(null);
  const [options, setOptions] = useState(false);
  const [openTasks, setOpenTasks] = useState<number | null>(null);
  const [pins, setPins] = useState(pinned);
  // Newest message we have (not counting ones still being sent); the ref is read by catch-up and live events
  const latestSeq = messages.filter((m) => !m.id.startsWith("pending-")).at(-1)?.seq ?? 0;
  const latestSeqRef = useRef(latestSeq);
  latestSeqRef.current = latestSeq;
  const scroller = useRef<HTMLDivElement>(null);
  // Worked out after the first scroll (opening at the first unread or a search result isn't "at the bottom")
  const atBottom = useRef(true);
  // Opened at the first unread: hold the "New messages" line in view while the page is still filling in
  const anchorDivider = useRef(false);
  // "Jump to newest" pill: shown when scrolled up; counts messages that arrived below meanwhile
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const firstUnread = useRef<number>(info.readSeqs[me.id] ?? 0);
  // Newest message when the chat opened: messages arriving while you're looking aren't marked "New" (QA 2026-12-09)
  const openedAtSeq = useRef<number>(initial.reduce((n, m) => Math.max(n, m.seq), 0));
  const conv = conversations.find((c) => c.id === info.id);
  const title = convTitle({ kind: info.kind, name: info.name, member_ids: info.memberIds }, me.id, names);
  const dmOther = info.kind === "dm" ? info.memberIds.find((u) => u !== me.id) ?? me.id : null;
  const where = info.kind === "channel" || info.kind === "private" ? `#${info.name}` : title;
  const openProfile = useCallback((id: string) => { setThread(null); setProfileId(id); }, []);
  const toggleDetails = () => {
    setThread(null);
    if (dmOther) return setProfileId((x) => (x ? null : dmOther)); // a DM's details are the other person's profile
    setProfileId(null);
    setDetails((d) => !d);
  };

  // Tasks tab count (open tasks linked to this conversation)
  useEffect(() => {
    if (!can.tasks) return; // no "Use tasks" (Settings → Roles): no Tasks tab
    let live = true;
    const load = () => void fetch(`/api/tasks?scope=conversation&conversationId=${info.id}`, { cache: "no-store" }).then(async (r) => r.ok && live && setOpenTasks(((await r.json()) as { tasks: TaskRow[] }).tasks.filter((t) => !t.completedAt).length));
    load();
    socket?.on(RealtimeEvent.TaskChanged, load);
    return () => { live = false; socket?.off(RealtimeEvent.TaskChanged, load); };
  }, [info.id, socket, can.tasks]);

  // T: create a task from the message under the mouse (or focused), like the hover bar's button
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "t" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const m = hoveredMessage.current;
      if (!m || m.conversationId !== info.id || m.kind !== "text" || m.deletedAt || m.id.startsWith("pending-")) return;
      e.preventDefault();
      setTaskFrom(m);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [info.id]);

  useEffect(() => {
    setActive(info.id);
    return () => setActive(null);
  }, [info.id, setActive]);

  // ----- live events
  useEffect(() => {
    if (!socket) return;
    let joined = false;
    let live = true;
    const subscribe = async () => {
      const r = await fetch(`/api/chat/room-token?c=${info.id}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      const { token } = (await r.json()) as { token: string };
      socket.emit(RealtimeEvent.ChatSubscribe, { token }, (ok: boolean) => (joined = ok));
    };
    // Messages sent while the laptop slept or the connection was down (QA P0-12): start from the newest message we
    // have *now* (a ref — this effect's own copy of `messages` is from when the chat opened) and page until current.
    let catching = false;
    const catchUp = async () => {
      if (catching) return;
      catching = true;
      try {
        let last = latestSeqRef.current;
        for (let page = 0; page < CATCH_UP_MAX_PAGES && live; page++) {
          const r = await fetch(`/api/chat/conversations/${info.id}/messages?after=${last}`, { cache: "no-store" }).catch(() => null);
          if (!r?.ok || !live) return;
          const got = ((await r.json()) as { messages: ChatMessagePayload[] }).messages;
          if (got.length) {
            setMessages((l) => got.reduce(upsert, l));
            last = Math.max(last, ...got.map((m) => m.seq));
          }
          if (got.length < CATCH_UP_PAGE) return;
        }
      } finally {
        catching = false;
      }
    };
    const onConnect = () => {
      // Join the room first, then fetch: anything sent in between arrives live or in the catch-up
      void subscribe().then(catchUp);
    };
    const onMsg = (m: ChatMessagePayload) => {
      if (m.conversationId !== info.id) return;
      if (m.threadRootId) return; // thread panel listens itself
      if (!atBottom.current && m.authorId !== me.id && m.seq > latestSeqRef.current) setNewBelow((n) => n + 1);
      setMessages((l) => upsert(l, m));
      setPins((p) => (m.pinned ? (p.some((x) => x.id === m.id) ? p.map((x) => (x.id === m.id ? m : x)) : [m, ...p]) : p.filter((x) => x.id !== m.id)));
      if (m.authorId) setTyping((t) => { const n = { ...t }; delete n[m.authorId!]; return n; });
    };
    const onDel = (d: { id: string; conversationId: string }) => {
      if (d.conversationId !== info.id) return;
      setMessages((l) => l.map((x) => (x.id === d.id ? { ...x, deletedAt: new Date().toISOString(), body: "", attachments: [], reactions: [], data: null } : x)));
      setPins((p) => p.filter((x) => x.id !== d.id));
    };
    const onRx = (r: { messageId: string; conversationId: string; reactions: ChatMessagePayload["reactions"] }) => {
      if (r.conversationId === info.id) setMessages((l) => l.map((x) => (x.id === r.messageId ? { ...x, reactions: r.reactions } : x)));
    };
    const onRead = (r: { conversationId: string; userId: string; seq: number }) => {
      if (r.conversationId === info.id) setReadSeqs((s) => ({ ...s, [r.userId]: Math.max(r.seq, s[r.userId] ?? 0) }));
    };
    const onTyping = (t: { conversationId: string; userId: string; threadRootId: string | null }) => {
      if (t.conversationId === info.id && t.userId !== me.id && !t.threadRootId) setTyping((s) => ({ ...s, [t.userId]: Date.now() }));
    };
    socket.on("connect", onConnect);
    socket.on(RealtimeEvent.ChatMessage, onMsg);
    socket.on(RealtimeEvent.ChatMessageDeleted, onDel);
    socket.on(RealtimeEvent.ChatReactions, onRx);
    socket.on(RealtimeEvent.ChatRead, onRead);
    socket.on(RealtimeEvent.ChatTyping, onTyping);
    // Already connected: join now, and fetch whatever arrived between the page being drawn and joining the room
    if (socket.connected) onConnect();
    return () => {
      live = false;
      socket.off("connect", onConnect);
      socket.off(RealtimeEvent.ChatMessage, onMsg);
      socket.off(RealtimeEvent.ChatMessageDeleted, onDel);
      socket.off(RealtimeEvent.ChatReactions, onRx);
      socket.off(RealtimeEvent.ChatRead, onRead);
      socket.off(RealtimeEvent.ChatTyping, onTyping);
      if (joined && !sidebarRooms.has(info.id)) socket.emit(RealtimeEvent.ChatUnsubscribe, { conversationId: info.id }); // the chat list may still want "typing…"
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, info.id, me.id]);

  // typing indicators fade after 6 s
  useEffect(() => {
    const i = setInterval(() => setTyping((t) => Object.fromEntries(Object.entries(t).filter(([, at]) => Date.now() - at < 6000))), 2000);
    return () => clearInterval(i);
  }, []);

  // ----- read state: mark read when the newest message is on screen and the tab is visible
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // "Mark as unread": don't mark it read again while I'm still looking at it (until a new message arrives or I leave)
  const holdRead = useRef<number | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string; seq: number }>).detail;
      if (d?.conversationId !== info.id) return;
      if (readTimer.current) clearTimeout(readTimer.current);
      holdRead.current = latestSeqRef.current;
      setReadSeqs((s) => ({ ...s, [me.id]: d.seq }));
    };
    window.addEventListener("connect:mark-unread", on);
    return () => window.removeEventListener("connect:mark-unread", on);
  }, [info.id, me.id]);
  useEffect(() => {
    holdRead.current = null;
  }, [info.id]);
  const maybeMarkRead = useCallback(() => {
    if (!info.isMember || document.visibilityState !== "visible" || !atBottom.current) return;
    if (holdRead.current != null && latestSeq <= holdRead.current) return;
    if (latestSeq <= (readSeqs[me.id] ?? 0)) return;
    if (readTimer.current) clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => {
      // Still at the bottom? (a task card or picture that loaded meanwhile can push the newest out of view)
      // Measure again rather than trust the flag, which was set before they loaded
      const el = scroller.current;
      if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      if (!atBottom.current || document.visibilityState !== "visible") {
        setAwayFromBottom(!atBottom.current);
        return;
      }
      setReadSeqs((s) => ({ ...s, [me.id]: latestSeq }));
      markLocallyRead(info.id, latestSeq);
      void markReadAction(info.id, latestSeq);
    }, anchorDivider.current ? 2000 : 600); // opened at "New messages": give the page time to fill in first
  }, [info.id, info.isMember, latestSeq, readSeqs, me.id, markLocallyRead]);
  useEffect(() => {
    maybeMarkRead();
    const v = () => maybeMarkRead();
    document.addEventListener("visibilitychange", v);
    window.addEventListener("focus", v);
    return () => {
      document.removeEventListener("visibilitychange", v);
      window.removeEventListener("focus", v);
    };
  }, [maybeMarkRead]);

  // Esc (no menu or dialog open): mark this chat read, like Slack — shortcut sheet (components/shortcuts.tsx)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || !info.isMember) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      // Inside a text field only the main message box counts (the edit box, search etc. use Escape themselves)
      if (inField(e.target) && !(e.target as HTMLElement).closest("[data-composer]")) return;
      const seq = latestSeqRef.current;
      if (!seq || seq <= (readSeqsRef.current[me.id] ?? 0)) return;
      holdRead.current = null;
      setReadSeqs((s) => ({ ...s, [me.id]: seq }));
      markLocallyRead(info.id, seq);
      void markReadAction(info.id, seq);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [info.id, info.isMember, me.id, markLocallyRead]);

  // ----- scrolling
  // Open at the first unread message ("New messages" line near the top) when there is one, at a search result when
  // opened from one, otherwise at the newest. Nothing is marked read until the person reaches the bottom.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const divider = el.querySelector<HTMLElement>("[data-new-divider]");
    anchorDivider.current = !focusId && Boolean(divider);
    if (focusId) document.getElementById(`m-${focusId}`)?.scrollIntoView({ block: "center" });
    else if (divider) el.scrollTop = Math.max(0, divider.offsetTop - 56);
    else el.scrollTop = el.scrollHeight;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAwayFromBottom(!atBottom.current);
    // Until the person scrolls themselves, task cards / pictures loading later keep the "New messages" line in place
    const stop = () => { anchorDivider.current = false; };
    const opts = { passive: true } as const;
    el.addEventListener("wheel", stop, opts);
    el.addEventListener("touchstart", stop, opts);
    el.addEventListener("pointerdown", stop, opts);
    el.addEventListener("keydown", stop);
    return () => {
      el.removeEventListener("wheel", stop);
      el.removeEventListener("touchstart", stop);
      el.removeEventListener("pointerdown", stop);
      el.removeEventListener("keydown", stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.id]);
  const jumpToNewest = () => {
    const el = scroller.current;
    if (!el) return;
    setNewBelow(0);
    anchorDivider.current = false;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current && !anchorDivider.current) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  // Pictures and link previews finish loading after the first scroll and push the newest messages out of view.
  // While the person is at the bottom, stay at the bottom whenever the content grows.
  useEffect(() => {
    const el = scroller.current;
    const inner = el?.firstElementChild?.parentElement === el ? el : null;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    let last = 0; // the first callback (on observe) settles the position too: content may have grown before this ran
    const ro = new ResizeObserver(() => {
      const grew = el.scrollHeight > last;
      last = el.scrollHeight;
      if (!grew) return;
      const divider = anchorDivider.current ? el.querySelector<HTMLElement>("[data-new-divider]") : null;
      if (divider) {
        el.scrollTop = Math.max(0, divider.offsetTop - 56);
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        setAwayFromBottom(!atBottom.current);
      } else if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    for (const child of Array.from(el.children)) ro.observe(child);
    const mo = new MutationObserver(() => { for (const child of Array.from(el.children)) ro.observe(child); });
    mo.observe(el, { childList: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [info.id]);

  async function loadOlder() {
    const first = messages.find((m) => !m.id.startsWith("pending-"));
    if (!first) return;
    const el = scroller.current;
    const before = el?.scrollHeight ?? 0;
    const r = await fetch(`/api/chat/conversations/${info.id}/messages?before=${first.seq}`, { cache: "no-store" });
    if (!r.ok) return;
    const older = ((await r.json()) as { messages: ChatMessagePayload[] }).messages;
    setHasMore(older.length >= 50);
    setMessages((l) => [...older.filter((o) => !l.some((x) => x.id === o.id)), ...l]);
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - before;
    });
  }

  // My latest message gets the read tick
  const myLast = [...messages].reverse().find((m) => m.authorId === me.id && m.kind === "text" && !m.deletedAt && !m.id.startsWith("pending-"));
  const readers = myLast ? info.memberIds.filter((u) => u !== me.id && (readSeqs[u] ?? 0) >= myLast.seq) : [];
  const readLabel = myLast
    ? info.kind === "dm"
      ? readers.length ? t("chat.conv.seen") : t("chat.conv.sent")
      : readers.length ? t("chat.conv.seenBy", { count: readers.length }) : t("chat.conv.sent")
    : null;

  const typingNames = Object.keys(typing).map((u) => names.get(u)?.split(" ")[0] ?? t("chat.someone"));

  const rendered = useMemo(() => {
    const out: React.ReactNode[] = [];
    let prev: ChatMessagePayload | null = null;
    let dividerShown = false;
    for (const m of messages) {
      if (!prev || !sameDay(prev.createdAt, m.createdAt, tz))
        out.push(
          <div key={`d-${m.id}`} role="separator" className="my-3.5 flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-semibold text-text2">{chatDayLabel(m.createdAt, { tz, locale, today: t("common.today"), yesterday: t("common.yesterday") })}</span>
            <span className="h-px flex-1 bg-border" />
          </div>,
        );
      if (!dividerShown && firstUnread.current && m.seq > firstUnread.current && m.seq <= openedAtSeq.current && m.authorId !== me.id && m.kind !== "system" && !m.id.startsWith("pending-")) {
        dividerShown = true;
        out.push(<div key={`n-${m.id}`} data-new-divider role="separator" aria-label={t("chat.conv.newMessages")} className="my-3 flex items-center gap-2.5 text-[12px] font-bold text-danger"><span className="h-px flex-1 bg-danger" />{t("chat.conv.newMessages")}</div>);
      }
      const compact = Boolean(prev && prev.authorId === m.authorId && prev.kind === "text" && m.kind === "text" && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60000 && !prev.deletedAt && sameDay(prev.createdAt, m.createdAt, tz));
      out.push(
        <MessageItem key={m.clientId ?? m.id} m={m} compact={compact} onReply={(x) => { setProfileId(null); setThread(x.id); }} onOpenThread={(id) => { setProfileId(null); setThread(id); }}
          onProfile={openProfile} onCreateTask={setTaskFrom} highlight={focusId === m.id} readLabel={myLast?.id === m.id ? readLabel : null} />,
      );
      prev = m;
    }
    return out;
  }, [messages, me.id, focusId, myLast?.id, readLabel, openProfile, t, locale, tz]);
  const quiet = !hasMore && !messages.some((m) => m.kind !== "system");

  const tabCls = (t: typeof tab) => `inline-flex h-10 items-center gap-1.5 border-b-2 px-0.5 text-[13px] font-semibold ${tab === t ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`;
  const ib = "inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text";

  return (
    // Design: the conversation is one card; thread / details open as their own cards beside it (12px gap)
    <div className="relative flex h-full min-h-0 min-w-0 md:gap-3">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-surface md:rounded-2xl md:border md:border-border">
        <header className="border-b border-border bg-surface px-5 pt-3.5">
          <div className="flex items-center gap-3">
            <Link href="/chat" data-back-to-chats aria-label={t("chat.conv.backToChats")} className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover md:hidden"><Icon name="right" size={18} className="rotate-180" /></Link>
            {dmOther && <button type="button" onClick={() => openProfile(dmOther)} aria-label={t("chat.conv.profile")} className="rounded-full"><Avatar person={people.get(dmOther)} size={32} presence={presenceOf(dmOther)} /></button>}
            <div className="min-w-0 flex-1">
              <h1 className="flex items-center gap-1.5 text-[18px] leading-6 font-bold">
                {!dmOther && (info.kind === "group" ? <Icon name="users" size={19} strokeWidth={2} className="text-text2" /> : info.kind === "private" ? <span role="img" aria-label={t("chat.conv.private")} className="text-text2"><Icon name="lock" size={17} strokeWidth={2} /></span> : <Icon name="hash" size={19} strokeWidth={2} className="text-text2" />)}
                {dmOther ? <button type="button" onClick={() => openProfile(dmOther)} className="truncate hover:underline">{title}</button> : <span className="truncate">{title}</span>}
                {dmOther && <OooBadge userId={dmOther} />}
                {info.archived && <span className="rounded-full bg-well px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-muted">{t("chat.conv.archived")}</span>}
                {conv?.muted && <span role="img" aria-label={t("chat.conv.muted")} title={t("chat.conv.muted")} className="text-muted"><Icon name="belloff" size={15} strokeWidth={2} /></span>}
                <ConversationOptions info={info} open={options} setOpen={setOptions} muted={conv?.muted ?? info.muted} onDetails={toggleDetails} />
              </h1>
              {info.topic && <p className="mt-0.5 truncate text-[13px] text-text2">{info.topic}</p>}
              {dmOther && !info.topic && <DmStatus userId={dmOther} />}
            </div>
            <button type="button" onClick={() => { setThread(null); setProfileId(null); setDetails(true); }} aria-label={t("chat.conv.members", { count: info.memberIds.length })} className="hidden items-center gap-1.5 rounded-[10px] py-1 pr-2 pl-1 hover:bg-hover sm:inline-flex">
              <span className="flex -space-x-1.5">
                {info.memberIds.slice(0, 3).map((u) => <span key={u} className="rounded-full ring-2 ring-surface"><Avatar person={people.get(u)} size={26} /></span>)}
              </span>
              <span className="tnum text-[13px] font-semibold text-text2">{info.memberIds.length}</span>
            </button>
            <span className="flex gap-0.5">
              <Link href={`/search?in=${info.id}`} aria-label={t("chat.conv.searchIn")} title={t("chat.conv.searchIn")} className={ib}><Icon name="search" size={18} /></Link>
              <button type="button" onClick={() => setTab("pins")} aria-label={t("chat.conv.pinnedMessages")} title={t("chat.conv.pinned")} className={ib}><Icon name="pin" size={18} /></button>
              {info.kind !== "dm" && <button type="button" onClick={() => { setThread(null); setProfileId(null); setDetails(true); }} aria-label={t("chat.conv.addPeople")} title={t("chat.conv.addPeople")} className={ib}><Icon name="userplus" size={18} /></button>}
              {(() => {
                const shown = dmOther ? Boolean(profileId) : details && !profileId;
                return <button type="button" onClick={toggleDetails} aria-label={shown ? t("chat.conv.hideDetails") : t("chat.conv.showDetails")} aria-pressed={shown} title={t("chat.conv.details")} className={`${ib} ${shown ? "bg-tint text-brand-text hover:bg-tint hover:text-brand-text" : ""}`}><Icon name="panel" size={18} /></button>;
              })()}
            </span>
          </div>
          <BookmarksBar conversationId={info.id} canAdd={info.isMember && !info.archived} />
          <div role="tablist" aria-label={t("chat.conv.tabsAria")} className="mt-2 flex gap-[22px] overflow-x-auto whitespace-nowrap [scrollbar-width:none]">
            <button type="button" role="tab" aria-selected={tab === "messages"} className={tabCls("messages")} onClick={() => setTab("messages")}>{t("chat.conv.tabMessages")}</button>
            {can.tasks && <button type="button" role="tab" aria-selected={tab === "tasks"} className={tabCls("tasks")} onClick={() => setTab("tasks")}>{t("chat.conv.tabTasks")} {openTasks ? <span className="tnum rounded-full bg-hover px-[7px] py-px text-[11px] font-bold text-text2">{openTasks}</span> : null}</button>}
            <button type="button" role="tab" aria-selected={tab === "files"} className={tabCls("files")} onClick={() => setTab("files")}>{t("chat.conv.tabFiles")}</button>
            <button type="button" role="tab" aria-selected={tab === "pins"} className={tabCls("pins")} onClick={() => setTab("pins")}>{t("chat.conv.tabPins")} {pins.length ? <span className="tnum rounded-full bg-hover px-[7px] py-px text-[11px] font-bold text-text2">{pins.length}</span> : null}</button>
          </div>
        </header>

        {tab === "messages" ? (
          <>
            <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={scroller}
              role="log"
              aria-label={t("chat.conv.messagesIn", { name: title })}
              className="relative flex-1 overflow-y-auto bg-well px-4 pt-2 pb-3 sm:px-6"
              onScroll={(e) => {
                const el = e.currentTarget;
                atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                setAwayFromBottom(!atBottom.current);
                if (atBottom.current) {
                  setNewBelow(0);
                  maybeMarkRead();
                }
              }}
            >
              {hasMore ? (
                <div className="py-3 text-center"><button type="button" onClick={() => void loadOlder()} className={`${btn.secondary} h-8 px-3 text-[13px]`}>{t("chat.conv.loadEarlier")}</button></div>
              ) : (
                <StartOfConversation info={info} title={title} quiet={quiet} onAddPeople={() => { setThread(null); setProfileId(null); setDetails(true); }} onProfile={dmOther ? () => openProfile(dmOther) : undefined} />
              )}
              {rendered}
            </div>
            {awayFromBottom && (
              <button type="button" onClick={jumpToNewest}
                className="absolute bottom-3 left-1/2 z-10 inline-flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-raised px-3.5 text-[13px] font-semibold whitespace-nowrap text-text shadow-overlay hover:bg-hover">
                <Icon name="down" size={15} strokeWidth={2} />
                {newBelow > 0 ? t("chat.conv.newBelow", { count: newBelow }) : t("chat.conv.jumpToNewest")}
              </button>
            )}
            </div>
            <div className="bg-well px-3 pb-4 sm:px-5">
              <div className="flex h-5 items-center gap-2 px-1 text-[12px] text-text2">
                {typingNames.length ? (
                  <>
                    <span aria-hidden className="flex gap-0.5">{[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 120}ms` }} />)}</span>
                    <span><strong className="font-semibold">{typingNames.slice(0, 3).join(", ")}</strong> {typingNames.length > 1 ? t("chat.conv.areTyping") : t("chat.conv.isTyping")}</span>
                  </>
                ) : null}
              </div>
              {info.archived ? (
                <p className="rounded-md bg-well p-3 text-center text-[13px] text-muted">{t("chat.conv.archivedNotice")}</p>
              ) : info.isMember ? (
                <Composer
                  conversationId={info.id}
                  memberIds={info.memberIds}
                  placeholder={t("chat.conv.messagePlaceholder", { name: info.kind === "channel" || info.kind === "private" ? `#${info.name}` : title })}
                  onOptimistic={(m) => { atBottom.current = true; anchorDivider.current = false; setMessages((l) => [...l, m]); }}
                  onSent={(m, clientId) => setMessages((l) => (m ? upsert(l.filter((x) => x.clientId !== clientId || !x.id.startsWith("pending-")), m) : l.filter((x) => x.clientId !== clientId)))}
                  autoFocus
                />
              ) : (
                <JoinBar conversationId={info.id} name={info.name ?? ""} onJoined={() => { void refresh(); router.refresh(); }} />
              )}
            </div>
          </>
        ) : tab === "tasks" ? (
          <div className="flex-1 overflow-y-auto bg-well px-5 py-4">
            <TaskMetaProvider>{() => <><ConversationTasks conversationId={info.id} where={where} /><TaskDrawer /></>}</TaskMetaProvider>
          </div>
        ) : tab === "files" ? (
          <FilesTab conversationId={info.id} />
        ) : (
          <div className="flex-1 overflow-y-auto py-2">
            {pins.length ? pins.map((m) => <MessageItem key={m.id} m={m} compact={false} onReply={(msg) => setThread(msg.id)} onProfile={openProfile} />) : <p className="p-8 text-center text-[13px] text-muted">{t("chat.conv.noPins")}</p>}
          </div>
        )}
      </div>

      {thread && <ThreadPanel rootId={thread} info={info} where={where} onClose={() => setThread(null)} onProfile={openProfile} />}
      {profileId && !thread && <ProfilePanel key={profileId} userId={profileId} onClose={() => setProfileId(null)} />}
      {details && !thread && !profileId && info.kind !== "dm" && <DetailsPanel info={info} onClose={() => setDetails(false)} muted={conv?.muted ?? info.muted} onProfile={openProfile} />}
      {taskFrom && (
        <CreateTaskModal
          onClose={() => setTaskFrom(null)}
          from={{ messageId: taskFrom.id, text: plainLine(taskFrom.body, names), authorId: taskFrom.authorId, authorName: people.get(taskFrom.authorId ?? "")?.name ?? t("chat.someone"), where: where }}
        />
      )}
    </div>
  );
}

/** Header chevron next to the name (design main.py → header "Channel options"). */
function ConversationOptions({ info, open, setOpen, muted, onDetails }: { info: ConversationInfo; open: boolean; setOpen: (o: boolean) => void; muted: boolean; onDetails: () => void }) {
  const router = useRouter();
  const { pinnedConvs, togglePinConv, refresh, sections, conversations } = useChat();
  const [sectionPick, setSectionPick] = useState(false);
  const t = useT();
  const mySection = conversations.find((c) => c.id === info.id)?.section_id ?? null;
  const [, start] = useTransition();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, setOpen]);
  const item = (label: string, onClick: () => void, danger = false) => (
    <button type="button" role="menuitem" onClick={() => { setOpen(false); onClick(); }} className={`flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold hover:bg-hover ${danger ? "text-danger" : "text-text"}`}>{label}</button>
  );
  const pinnedHere = pinnedConvs.includes(info.id);
  return (
    <span ref={ref} className="relative inline-flex">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={t("chat.options.aria")} className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-text2 hover:bg-hover hover:text-text">
        <Icon name="down" size={15} strokeWidth={2} />
      </button>
      {open && (
        <div role="menu" className="absolute top-full left-0 z-30 mt-1 w-[230px] rounded-xl border border-border bg-raised p-1 text-left shadow-overlay">
          {item(info.kind === "dm" ? t("chat.options.viewProfile") : t("chat.options.detailsMembers"), onDetails)}
          {info.isMember && item(pinnedHere ? t("chat.options.unpin") : t("chat.options.pin"), () => togglePinConv(info.id))}
          {info.isMember && (
            <button type="button" role="menuitem" onClick={() => setSectionPick(!sectionPick)} aria-expanded={sectionPick} className="flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
              <span className="flex-1">{t("chat.options.moveToSection")}</span><Icon name={sectionPick ? "down" : "right"} size={14} className="text-muted" />
            </button>
          )}
          {info.isMember && sectionPick && (
            <div className="mb-1 ml-2 border-l border-border pl-1">
              {sections.map((sec) => <span key={sec.id}>{item(`${mySection === sec.id ? "✓ " : ""}${sec.name}`, () => start(async () => { const r = await setConversationSectionAction(info.id, mySection === sec.id ? null : sec.id); if (!r.ok) toast.error(r.error, t("chat.moveFailed")); void refresh(); }))}</span>)}
              {mySection && item(t("chat.options.backToList"), () => start(async () => { const r = await setConversationSectionAction(info.id, null); if (!r.ok) toast.error(r.error, t("chat.moveFailed")); void refresh(); }))}
              {item(t("chat.options.newSection"), async () => { const n = await promptDialog({ title: t("chat.options.newSectionTitle"), label: t("chat.sections.name"), placeholder: t("chat.options.sectionPlaceholder"), confirmLabel: t("common.create") }); if (n?.trim()) start(async () => { const r = await createSectionAction(n); if (r.ok) await setConversationSectionAction(info.id, r.data.id); else toast.error(r.error); void refresh(); }); })}
            </div>
          )}
          {info.isMember && item(muted ? t("chat.options.unmute") : t("chat.options.mute"), () => start(async () => { const r = await muteAction(info.id, !muted); if (!r.ok) toast.error(r.error, muted ? t("chat.unmuteFailed") : t("chat.muteFailed")); void refresh(); }))}
          {info.isMember && !info.archived && item(t("chat.options.addBookmark"), () => void addBookmarkFlow(info.id))}
          {item(t("chat.options.copyLink"), () => void navigator.clipboard.writeText(`${location.origin}/chat/${info.id}`).then(() => toast(t("chat.linkCopied"), { tone: "success" }), () => toast(t("chat.copyLinkFailed"), { tone: "error" })))}
          {item(t("chat.conv.searchIn"), () => router.push(`/search?in=${info.id}`))}
          {info.isMember && info.kind !== "dm" && !info.isDefault && item(t("chat.options.leave"), async () => { if (await confirmDialog({ title: t("chat.options.leaveTitle"), body: t("chat.options.leaveBody"), confirmLabel: t("chat.options.leave"), danger: true })) start(async () => { const r = await leaveAction(info.id); if (r.ok) { void refresh(); router.push("/chat"); } else toast.error(r.error); }); }, true)}
        </div>
      )}
    </span>
  );
}

/** Top of the history. A channel with no messages yet gets the design's empty state (p4.py → empties: icon tile + actions). */
function StartOfConversation({ info, title, quiet, onAddPeople, onProfile }: { info: ConversationInfo; title: string; quiet: boolean; onAddPeople: () => void; onProfile?: () => void }) {
  const { names, isOrgAdmin, me } = useChat();
  const t = useT();
  const { locale, tz } = useTimePrefs();
  const channel = info.kind === "channel" || info.kind === "private";
  const creator = names.get(info.createdBy ?? "") ?? null;
  const made = new Date(info.createdAt);
  const madeLabel = sameDay(made, Date.now(), tz) ? t("chat.start.today") : t("chat.start.onDate", { date: made.toLocaleDateString(locale, { timeZone: tz, day: "numeric", month: "long" }) });
  const heading = info.kind === "dm" ? t("chat.start.dmHeading", { name: title }) : info.kind === "group" ? t("chat.start.groupHeading") : t("chat.start.channelHeading", { name: info.name ?? "" });
  const body = info.topic ?? (channel
    ? `${creator ? `${t("chat.start.createdBy", { name: creator, when: madeLabel })} ` : ""}${info.kind === "channel" ? t("chat.start.publicBody") : t("chat.start.privateBody")} ${t("chat.start.shareHere")}`
    : t("chat.start.onlyPeopleHere"));
  const canAdmin = info.kind !== "dm" && (isOrgAdmin || info.myRole === "admin");
  if (!quiet)
    return (
      <div className="flex items-start gap-3 pt-6 pb-2">
        <span className="inline-flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-tint text-brand-text"><Icon name={channel ? "hash" : info.kind === "group" ? "users" : "chat"} size={20} /></span>
        <div>
          <h2 className="text-[18px] font-bold">{heading}</h2>
          <p className="text-[13px] text-text2">{body}</p>
        </div>
      </div>
    );
  return (
    <div className="flex flex-col items-center px-4 pt-14 pb-8 text-center">
      <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-tint text-brand-text"><Icon name={channel ? "hash" : info.kind === "group" ? "users" : "chat"} size={28} /></span>
      <h2 className="mt-[18px] mb-1.5 text-[18px] font-bold">{heading}</h2>
      <p className="max-w-[340px] text-[14px] leading-[21px] text-text2">{body}</p>
      <div className="mt-[18px] flex flex-wrap justify-center gap-2">
        {info.kind !== "dm" && info.isMember && (info.kind !== "private" || canAdmin) && (
          <button type="button" onClick={onAddPeople} className={`${btn.primary} h-[34px] px-3.5 text-[13px]`}><Icon name="userplus" size={15} strokeWidth={2} />{t("chat.conv.addPeople")}</button>
        )}
        {canAdmin && !info.topic && <button type="button" onClick={onAddPeople} className={`${btn.secondary} h-[34px] px-3.5 text-[13px]`}>{t("chat.start.setTopic")}</button>}
        {onProfile && info.memberIds.some((u) => u !== me.id) && <button type="button" onClick={onProfile} className={`${btn.secondary} h-[34px] px-3.5 text-[13px]`}>{t("chat.options.viewProfile")}</button>}
      </div>
    </div>
  );
}

function DmStatus({ userId }: { userId: string }) {
  const { statuses } = useChat();
  const presenceOf = usePresenceOf();
  const s = statuses[userId];
  const p = presenceOf(userId);
  const label = dotLabel(p, tNow("chat.status.online"));
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-text2">
      <span className="truncate">{label}{s?.text ? ` · ${s.emoji ?? ""} ${s.text}` : ""}</span>
    </p>
  );
}

function JoinBar({ conversationId, name, onJoined }: { conversationId: string; name: string; onJoined: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-well p-3">
      <span className="text-[13px] text-text2">{t("chat.join.viewing", { name })}</span>
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await joinChannelAction(conversationId); if (r.ok) onJoined(); else setError(r.error); })} className={`${btn.primary} h-9 px-4 text-sm whitespace-nowrap`}>{t("chat.join.join")}</button>
      {error && <span className="text-[13px] text-danger">{error}</span>}
    </div>
  );
}

function ThreadPanel({ rootId, info, where, onClose, onProfile }: { rootId: string; info: ConversationInfo; where: string; onClose: () => void; onProfile: (id: string) => void }) {
  const { socket } = useRealtime();
  const [root, setRoot] = useState<ChatMessagePayload | null>(null);
  const [replies, setReplies] = useState<ChatMessagePayload[]>([]);
  const [following, setFollowing] = useState<boolean | null>(null);
  const [taskFrom, setTaskFrom] = useState<ChatMessagePayload | null>(null);
  const { names, people } = useChat();
  const t = useT();
  const [, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  // "loading" → "ready"; "gone" = the thread's first message was deleted (or no longer exists); "error" = Retry
  const [state, setState] = useState<"loading" | "ready" | "gone" | "error">("loading");
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setState("loading");
    const r = await fetch(`/api/chat/threads/${rootId}`, { cache: "no-store" }).catch(() => null);
    if (r?.status === 404) return setState("gone");
    if (!r?.ok) return quiet ? undefined : setState("error"); // a failed background refresh keeps what's shown
    const j = (await r.json()) as { root: ChatMessagePayload; replies: ChatMessagePayload[]; following?: boolean };
    setRoot(j.root);
    setReplies((l) => [...j.replies, ...l.filter((x) => x.id.startsWith("pending-"))]);
    setFollowing(j.following ?? null);
    setState(j.root.deletedAt ? "gone" : "ready");
  }, [rootId]);
  useEffect(() => {
    void load();
  }, [load]);
  // Back online after sleep / a dropped connection: fetch the thread again so missed replies show (QA P0-12)
  useEffect(() => {
    if (!socket) return;
    const again = () => void load(true);
    socket.on("connect", again);
    return () => { socket.off("connect", again); };
  }, [socket, load]);
  const toggleFollow = () => {
    const next = !following;
    setFollowing(next);
    start(async () => { const r = await followThreadAction(rootId, next); if (!r.ok) setFollowing(!next); });
  };
  useEffect(() => {
    if (!socket) return;
    const onMsg = (m: ChatMessagePayload) => {
      if (m.id === rootId) setRoot(m);
      if (m.threadRootId === rootId) setReplies((l) => upsert(l, m).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    };
    const onDel = (d: { id: string }) => {
      if (d.id === rootId) setState("gone"); // the thread's first message was deleted while open
      setReplies((l) => l.map((x) => (x.id === d.id ? { ...x, deletedAt: new Date().toISOString(), body: "", attachments: [] } : x)));
    };
    const onRx = (r: { messageId: string; reactions: ChatMessagePayload["reactions"] }) => setReplies((l) => l.map((x) => (x.id === r.messageId ? { ...x, reactions: r.reactions } : x)));
    socket.on(RealtimeEvent.ChatMessage, onMsg);
    socket.on(RealtimeEvent.ChatMessageDeleted, onDel);
    socket.on(RealtimeEvent.ChatReactions, onRx);
    return () => {
      socket.off(RealtimeEvent.ChatMessage, onMsg);
      socket.off(RealtimeEvent.ChatMessageDeleted, onDel);
      socket.off(RealtimeEvent.ChatReactions, onRx);
    };
  }, [socket, rootId]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [replies.length]);
  return (
    // Design p2.py → thread_panel: title + #channel, Following toggle, parent on the well, "N replies" rule, compact reply box
    <aside className="flex w-full max-w-[380px] min-w-[300px] flex-col overflow-hidden bg-surface max-md:fixed max-md:inset-x-0 max-md:top-14 max-md:bottom-0 max-md:z-30 max-md:max-w-none md:rounded-2xl md:border md:border-border md:max-xl:absolute md:max-xl:inset-y-0 md:max-xl:right-0 md:max-xl:z-20 md:max-xl:shadow-overlay" aria-label={t("chat.thread.title")}>
      <div className="flex items-center gap-2 border-b border-border py-3 pr-3 pl-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-bold">{t("chat.thread.title")}</h2>
          <div className="truncate text-[12px] text-text2">{where}</div>
        </div>
        {following !== null && (
          <button type="button" onClick={toggleFollow} aria-pressed={following} title={following ? t("chat.thread.followingTitle") : t("chat.thread.followTitle")}
            className={`inline-flex h-[30px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap ${following ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`}>
            <Icon name="bell" size={14} strokeWidth={2} />{following ? t("chat.thread.following") : t("chat.thread.follow")}
          </button>
        )}
        <button type="button" onClick={onClose} aria-label={t("chat.thread.close")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="border-b border-border bg-well px-4 pt-3 pb-1.5">
          {state === "gone" ? (
            <p role="status" className="p-4 text-[13px] text-muted italic">{t("chat.thread.deleted")}</p>
          ) : state === "error" && !root ? (
            <LoadError onRetry={() => void load()} />
          ) : root ? (
            <MessageItem m={root} compact={false} inThread onProfile={onProfile} onCreateTask={setTaskFrom} />
          ) : (
            <p className="p-4 text-[13px] text-muted">{t("common.loading")}</p>
          )}
        </div>
        {replies.length > 0 && (
          <div className="flex items-center gap-2.5 px-4 pt-2.5 text-[12px] font-bold text-text2">{t("chat.thread.replies", { count: replies.length })}<span className="h-px flex-1 bg-border" /></div>
        )}
        <div className="px-4 pt-1 pb-2">
          {replies.map((m, i) => <MessageItem key={m.clientId ?? m.id} m={m} inThread onProfile={onProfile} onCreateTask={setTaskFrom} compact={Boolean(i && replies[i - 1]!.authorId === m.authorId && !replies[i - 1]!.deletedAt)} />)}
        </div>
        <div ref={end} />
      </div>
      {info.isMember && !info.archived && state !== "gone" && (
        <div className="border-t border-border px-4 pt-2.5 pb-4">
          <Composer
            conversationId={info.id}
            threadRootId={rootId}
            memberIds={info.memberIds}
            placeholder={t("chat.thread.replyPlaceholder")}
            variant="compact"
            alsoSendLabel={info.kind === "dm" ? t("chat.conv.theConversation") : where}
            onOptimistic={(m) => { setReplies((l) => [...l, m]); if (following === false) setFollowing(true); }}
            onSent={(m, clientId) => setReplies((l) => (m ? upsert(l.filter((x) => x.clientId !== clientId || !x.id.startsWith("pending-")), m).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : l.filter((x) => x.clientId !== clientId)))}
            autoFocus
          />
        </div>
      )}
      {taskFrom && (
        <CreateTaskModal
          onClose={() => setTaskFrom(null)}
          from={{ messageId: taskFrom.id, text: plainLine(taskFrom.body, names), authorId: taskFrom.authorId, authorName: people.get(taskFrom.authorId ?? "")?.name ?? t("chat.someone"), where: t("chat.conv.threadIn", { where }) }}
        />
      )}
    </aside>
  );
}

function FilesTab({ conversationId }: { conversationId: string }) {
  const [files, setFiles] = useState<{ id: string; name: string; mime: string; size: number; createdAt: string; uploaderId: string | null }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { names } = useChat();
  const t = useT();
  const { locale, tz } = useTimePrefs();
  useEffect(() => {
    let live = true;
    setFailed(false);
    void fetch(`/api/chat/search?in=${conversationId}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const list = ((await r.json()) as { files: NonNullable<typeof files> }).files;
        if (live) setFiles(list);
      })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [conversationId, attempt]);
  if (!files && failed) return <LoadError onRetry={() => setAttempt((n) => n + 1)} />;
  if (!files) return <p className="p-8 text-center text-[13px] text-muted">{t("common.loading")}</p>;
  if (!files.length) return <p className="p-8 text-center text-[13px] text-muted">{t("chat.files.empty")}</p>;
  return (
    <ul className="flex-1 overflow-y-auto p-4">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 border-b border-border py-2.5 text-[14px]">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-tint text-[11px] font-bold text-brand-text uppercase">{f.name.split(".").pop()?.slice(0, 4)}</span>
          <div className="min-w-0 flex-1">
            <a href={`/api/chat/files/${f.id}`} target="_blank" rel="noreferrer" className="block truncate font-semibold text-brand-text hover:underline">{f.name}</a>
            <div className="text-[12px] text-muted">{names.get(f.uploaderId ?? "") ?? t("chat.someone")} · {new Date(f.createdAt).toLocaleDateString(locale, { timeZone: tz })} · {Math.max(1, Math.round(f.size / 1024))} KB</div>
          </div>
          <a href={`/api/chat/files/${f.id}?download=1`} className="text-[13px] font-semibold whitespace-nowrap text-brand-text">{t("chat.files.download")}</a>
        </li>
      ))}
    </ul>
  );
}

function DetailsPanel({ info, onClose, muted, onProfile }: { info: ConversationInfo; onClose: () => void; muted: boolean; onProfile: (id: string) => void }) {
  const router = useRouter();
  const { me, people, isOrgAdmin, refresh, statuses, can } = useChat();
  const presenceOf = usePresenceOf();
  const t = useT();
  const [assignTo, setAssignTo] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [topic, setTopic] = useState(info.topic ?? "");
  const [name, setName] = useState(info.name ?? "");
  const canAdmin = info.kind !== "dm" && (isOrgAdmin || info.myRole === "admin");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? t("chat.details.failed"));
      else {
        after?.();
        void refresh();
        router.refresh();
      }
    });
  return (
    <aside className="w-full max-w-[340px] min-w-[280px] overflow-y-auto bg-surface p-5 pt-3 max-md:fixed max-md:inset-x-0 max-md:top-14 max-md:bottom-0 max-md:z-30 max-md:max-w-none md:rounded-2xl md:border md:border-border md:max-xl:absolute md:max-xl:inset-y-0 md:max-xl:right-0 md:max-xl:z-20 md:max-xl:shadow-overlay" aria-label={t("chat.conv.details")}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-bold">{info.kind === "dm" ? t("chat.details.profile") : t("chat.details.details")}</h2>
        <button type="button" onClick={onClose} aria-label={t("chat.details.close")} className="-mr-2 inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
      </div>
      {info.kind === "dm" && (() => {
        // Design: profile card — banner, 72px avatar, name, role, status chips, Message / Assign / Email
        const otherId = info.memberIds.find((u) => u !== me.id) ?? me.id;
        const p = people.get(otherId);
        const pres = presenceOf(otherId);
        const st = statuses[otherId];
        const label = dotLabel(pres);
        return (
          <div className="-mx-5 mb-4 border-b border-border px-5 pb-4">
            <div className="-mx-2 h-[88px] rounded-[14px] bg-[linear-gradient(120deg,var(--brand-100),var(--brand-200))] dark:bg-[linear-gradient(120deg,var(--brand-900),var(--brand-800))]" />
            <div className="-mt-9">
              <span className="inline-flex rounded-full ring-4 ring-surface"><Avatar person={p} size={72} presence={pres} /></span>
              <div className="mt-2.5 text-[20px] leading-[26px] font-bold">{p?.name ?? t("chat.formerMember")}</div>
              <div className="mt-0.5 text-[13px] text-text2 capitalize">{p?.role ?? ""}</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold ${pres === "online" ? "bg-success-tint text-success" : pres === "busy" || pres === "dnd" ? "bg-danger-tint text-danger" : "bg-hover text-text2"}`}>
                  <StatusDot dot={pres} size={9} ring="border-transparent" />{label}
                </span>
                {st?.text && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-hover px-2.5 text-[12px] font-semibold text-text">{st.emoji} {st.text}</span>}
                {st?.oooLabel && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-warn-tint px-2.5 text-[12px] font-bold text-warning"><Icon name="clock" size={13} strokeWidth={2.2} />{t("chat.status.outOfOfficeUntil", { date: st.oooLabel })}</span>}
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-2">
                {can.tasks && <button type="button" onClick={() => setAssignTo(otherId)} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="newtask" size={15} />{t("chat.details.assign")}</button>}
                {p?.email && <a href={`mailto:${p.email}`} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="mail" size={15} />{t("chat.details.email")}</a>}
              </div>
              {p?.email && (
                <div className="mt-4">
                  <h3 className="mb-2 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{t("chat.details.contact")}</h3>
                  <div className="flex items-center gap-2.5 py-1 text-[13px]"><Icon name="mail" size={16} className="text-muted" /><span className="w-[84px] text-text2">{t("chat.details.email")}</span><a href={`mailto:${p.email}`} className="min-w-0 flex-1 truncate font-medium text-brand-text">{p.email}</a></div>
                </div>
              )}
            </div>
          </div>
        );
      })()}
      {canAdmin && (
        <div className="mb-4 flex flex-col gap-2">
          {info.kind !== "group" && (
            <>
              <label className="text-[12px] font-semibold text-muted" htmlFor="d-name">{t("chat.details.name")}</label>
              <input id="d-name" value={name} onChange={(e) => setName(e.target.value)} className={`${field} h-9 text-[14px]`} />
            </>
          )}
          <label className="text-[12px] font-semibold text-muted" htmlFor="d-topic">{t("chat.details.topic")}</label>
          <input id="d-topic" value={topic} onChange={(e) => setTopic(e.target.value)} className={`${field} h-9 text-[14px]`} placeholder={t("chat.details.topicPlaceholder")} />
          <button type="button" disabled={pending} onClick={() => run(() => updateConversationAction(info.id, { topic, ...(info.kind !== "group" ? { name } : {}) }))} className={`${btn.secondary} h-9 text-[13px]`}>{t("common.save")}</button>
        </div>
      )}
      {!canAdmin && info.topic && <p className="mb-4 text-[13px] text-text2">{info.topic}</p>}

      <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-muted">
        {t("chat.details.members", { count: info.memberIds.length })}
        {info.kind !== "dm" && info.isMember && (info.kind !== "private" || canAdmin) && <button type="button" onClick={() => setAdding(true)} className="text-brand-text">{t("chat.conv.addPeople")}</button>}
      </div>
      <ul className="mb-4 flex flex-col gap-1">
        {info.memberIds.map((u) => (
          <li key={u} className="flex items-center gap-2 text-[14px]">
            <button type="button" onClick={() => onProfile(u)} className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left hover:text-brand-text">
              <Avatar person={people.get(u)} size={26} presence={presenceOf(u)} />
              <span className="flex-1 truncate">{people.get(u)?.name ?? t("chat.formerMember")}{u === me.id ? ` ${t("chat.you")}` : ""}{info.memberRoles[u] === "admin" && info.kind !== "dm" ? <span className="ml-1 text-[11px] text-muted">{t("chat.details.admin")}</span> : null}</span>
            </button>
            {canAdmin && u !== me.id && !info.isDefault && <button type="button" disabled={pending}
              onClick={async () => { if (await confirmDialog({ title: t("chat.details.removeTitle", { name: people.get(u)?.name ?? t("chat.formerMember") }), body: t("chat.details.removeBody"), confirmLabel: t("chat.details.remove"), danger: true })) run(() => removeMemberAction(info.id, u)); }}
              className="text-[12px] text-danger disabled:opacity-50">{t("chat.details.remove")}</button>}
          </li>
        ))}
      </ul>

      {info.isMember && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <button type="button" onClick={() => run(() => muteAction(info.id, !muted))} className={`${btn.secondary} h-9 text-[13px]`}>{muted ? t("chat.options.unmute") : t("chat.options.mute")}</button>
          {info.kind !== "dm" && !info.isDefault && <button type="button" onClick={async () => { if (await confirmDialog({ title: t("chat.options.leaveTitle"), body: t("chat.options.leaveBody"), confirmLabel: t("chat.options.leave"), danger: true })) run(() => leaveAction(info.id), () => router.push("/chat")); }} className={`${btn.ghost} h-9 text-[13px] text-danger`}>{t("chat.options.leave")}</button>}
        </div>
      )}
      {canAdmin && info.kind !== "group" && (
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          {isOrgAdmin && info.kind === "channel" && (
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={info.isDefault} onChange={(e) => run(() => updateConversationAction(info.id, { isDefault: e.target.checked }))} className="h-4 w-4 accent-[var(--c-brand)]" />
              {t("chat.details.defaultChannel")}
            </label>
          )}
          <button type="button" onClick={async () => { if (await confirmDialog(info.archived ? { title: t("chat.details.unarchiveTitle"), confirmLabel: t("chat.details.unarchive") } : { title: t("chat.details.archiveTitle"), body: t("chat.details.archiveBody"), confirmLabel: t("chat.details.archive"), danger: true })) run(() => updateConversationAction(info.id, { archived: !info.archived })); }} className={`${btn.ghost} h-9 text-[13px] text-danger`}>
            {info.archived ? t("chat.details.unarchiveChannel") : t("chat.details.archiveChannel")}
          </button>
        </div>
      )}
      {/* Delete for everyone: org admins, channel admins, or whoever started a group (never #general-style default channels) */}
      {info.kind !== "dm" && !info.isDefault && (isOrgAdmin || info.myRole === "admin" || (info.kind === "group" && info.createdBy === me.id)) && (
        <div className="mt-3 border-t border-border pt-3">
          <button
            type="button"
            onClick={async () => {
              const label = info.kind === "group" ? t("chat.details.thisGroup") : `#${info.name ?? ""}`;
              if (await confirmDialog({ title: t("chat.details.deleteTitle", { name: label }), body: t("chat.details.deleteBody"), confirmLabel: t("chat.details.deleteForEveryone"), danger: true }))
                run(() => deleteConversationAction(info.id), () => { refresh(); router.push("/chat"); });
            }}
            className={`${btn.ghost} h-9 text-[13px] font-semibold text-danger`}
          >
            {info.kind === "group" ? t("chat.details.deleteGroup") : t("chat.details.deleteChannel")}
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      {assignTo && <CreateTaskModal onClose={() => setAssignTo(null)} assigneeId={assignTo} />}
      {adding && (
        <Modal title={t("chat.details.addPeopleTitle")} onClose={() => setAdding(false)}>
          <PeoplePicker selected={picked} onChange={setPicked} exclude={info.memberIds} />
          <button type="button" disabled={!picked.length || pending} onClick={() => run(() => addMembersAction(info.id, picked), () => { setAdding(false); setPicked([]); })} className={`${btn.primary} mt-3 h-10 w-full text-sm`}>{picked.length ? t("chat.details.addCount", { count: picked.length }) : t("common.add")}</button>
        </Modal>
      )}
    </aside>
  );
}

type TaskChip = "open" | "mine" | "overdue" | "done";

/** Design p3.py → channel_tasks: Open / Mine / Overdue / Done chips, linked project, quick add, rows, summary footer. */
function ConversationTasks({ conversationId, where }: { conversationId: string; where: string }) {
  const { me, projects } = useTasks();
  const { tasks } = useTaskList(`scope=conversation&conversationId=${conversationId}&doneDays=30`);
  const [chip, setChip] = useState<TaskChip>("open");
  const t = useT();
  const quick = useRef<HTMLDivElement>(null);
  const now = Date.now();
  const all = tasks ?? [];
  const open = all.filter((t) => !t.completedAt);
  const sets: Record<TaskChip, TaskRow[]> = {
    open,
    mine: open.filter((t) => t.assigneeIds.includes(me.id)),
    overdue: open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < now),
    done: all.filter((t) => t.completedAt).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
  };
  const project = projects.find((p) => p.channelId === conversationId && !p.archived);
  const doneWeek = all.filter((t) => t.completedAt && now - new Date(t.completedAt).getTime() < 7 * 86400000).length;
  const label: Record<TaskChip, string> = { open: t("chat.tasks.open"), mine: t("chat.tasks.mine"), overdue: t("chat.tasks.overdue"), done: t("chat.tasks.done") };
  const list = sets[chip];
  const focusQuick = () => quick.current?.querySelector<HTMLInputElement>("input")?.focus();
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("chat.tasks.filterAria")} className="flex flex-wrap gap-1.5">
          {(Object.keys(label) as TaskChip[]).map((c) => (
            <button key={c} type="button" onClick={() => setChip(c)} aria-pressed={chip === c}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full px-[11px] text-[12px] font-semibold whitespace-nowrap ${chip === c ? "bg-tint text-brand-text" : "bg-surface text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`}>
              {label[c]}
              {tasks && sets[c].length ? <span className={`tnum text-[11px] ${chip === c ? "text-brand-text" : "text-muted"}`}>{sets[c].length}</span> : null}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {project && (
          <Link href={`/tasks/p/${project.id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-text hover:underline">
            {t("chat.tasks.linkedProject", { name: project.name })}<Icon name="right" size={14} strokeWidth={2} />
          </Link>
        )}
      </div>
      <div ref={quick} className="mb-2"><QuickAdd conversationId={conversationId} projectId={project?.id ?? null} placeholder={t("chat.tasks.addTo", { name: project?.name ?? where })} /></div>
      {!tasks ? (
        <p className="p-4 text-[13px] text-muted">{t("common.loading")}</p>
      ) : list.length ? (
        <ul className="rounded-xl border border-border bg-surface p-1">{list.map((t) => <TaskRowView key={t.id} t={t} showProject={!project} />)}</ul>
      ) : (
        // Design p4.py → empties "No tasks": icon tile, title, help, actions
        <div className="flex flex-col items-center rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-tint text-brand-text"><Icon name="circlecheck" size={28} /></span>
          <h2 className="mt-[18px] mb-1.5 text-[18px] font-bold">
            {chip === "open" ? (all.length ? t("chat.tasks.caughtUp") : t("chat.tasks.none")) : chip === "mine" ? t("chat.tasks.noneMine") : chip === "overdue" ? t("chat.tasks.noneOverdue") : t("chat.tasks.noneDone")}
          </h2>
          <p className="max-w-[340px] text-[14px] leading-[21px] text-text2">{rich(t("chat.tasks.help", { where }), { key: <strong className="font-semibold text-text">T</strong>, command: <strong className="font-semibold text-text">/task</strong> })}</p>
          <div className="mt-[18px] flex flex-wrap justify-center gap-2">
            {chip !== "done" && sets.done.length > 0 && <button type="button" onClick={() => setChip("done")} className={`${btn.secondary} h-[34px] px-3.5 text-[13px]`}>{t("chat.tasks.viewDone")}</button>}
            {chip !== "open" && open.length > 0 && <button type="button" onClick={() => setChip("open")} className={`${btn.secondary} h-[34px] px-3.5 text-[13px]`}>{t("chat.tasks.viewOpen")}</button>}
            <button type="button" onClick={focusQuick} className={`${btn.ghost} h-[34px] px-3.5 text-[13px]`}><Icon name="plus" size={15} />{t("chat.tasks.newTask")}</button>
          </div>
        </div>
      )}
      {tasks && all.length > 0 && (
        <p className="tnum mx-1 mt-2.5 text-[12px] text-muted">{t("chat.tasks.summary", { open: open.length, done: doneWeek })}</p>
      )}
    </div>
  );
}
