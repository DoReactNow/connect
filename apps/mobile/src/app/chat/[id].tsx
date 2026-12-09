import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNetworkState } from "expo-network";
import { Alert, Animated, AppState, FlatList, Platform, Pressable, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Composer } from "@/components/chat/composer";
import { DateDivider, MessageRow, NewDivider, TypingLine, dayLabel } from "@/components/chat/message";
import { messageMenu } from "@/components/chat/message-actions";
import { pickEmoji } from "@/lib/emoji-pick";
import { mobileQuotePreview } from "@/lib/message-menu-helper";
import { Icon } from "@/components/icon";
import { Btn, IconButton, PresenceDot } from "@/components/kit";
import { Empty, Screen, T } from "@/components/ui";
import { showSheet } from "@/lib/sheet";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { cacheGet, cacheSet, useCacheScope } from "@/lib/cache";
import { onJumpRequest } from "@/lib/open-url";
import { delivered, discard, enqueue, isOfflineError, onQueuedSent, retry, useOutbox, type Outgoing } from "@/lib/outbox";
import { useCan, useMe, usePeople } from "@/lib/me";
import { presenceDetailLabel, useOoo, usePresence, usePresenceDetail, useRealtime, useTyping } from "@/lib/realtime";
import { onResync } from "@/lib/resync";
import { canAddMembersToConversation } from "@/lib/add-members";
import { clearActiveNotificationTarget, dismissConversationPush, setActiveNotificationTarget } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { KeyboardLift, useIosKeyboardShown } from "@/components/keyboard-lift";
import { useT } from "@/lib/i18n";

type Conv = { id: string; kind: string; name: string | null; member_ids: string[] | null };
type Item = { k: string; type: "date"; label: string } | { k: string; type: "new" } | { k: string; type: "msg"; m: ChatMessagePayload; compact: boolean } | { k: string; type: "pending"; o: Outgoing };
/** First page as the server sends it — also what's saved on the phone so the chat opens instantly / offline. */
type Page = { messages: ChatMessagePayload[]; readSeqs?: Record<string, number>; memberCount?: number; memberIds?: string[]; joined?: boolean; myRole?: string | null; muted?: boolean; kind?: string; name?: string | null };
/** A send with no answer after this long shows as "Waiting for connection…" (it still goes through if the answer comes). */
const SEND_WAIT = 10_000;
/** At least this many unread messages from others: the chat opens at the first of them, not at the newest. */
const UNREAD_JUMP_MIN = 8;
/** Scrolled up more than this from the newest message: show the "Jump to newest" pill. */
const AWAY_FROM_NEWEST = 700;
const sortSeq = (l: ChatMessagePayload[]) => [...new Map(l.map((x) => [x.id, x])).values()].sort((a, b) => a.seq - b.seq);

/**
 * A conversation (design MConversation): bubbles with avatars, date and "New messages" dividers, typing line, "Read"
 * on my newest message, live updates, threads, long-press menu, attachments.
 */
export default function Conversation() {
  const { id, title: titleParam, other: otherParam, members, m: focusParam, seq: focusSeq } = useLocalSearchParams<{ id: string; title?: string; other?: string; members?: string; m?: string; seq?: string }>();
  const c = useTheme();
  const t = useT();
  const presenceOf = usePresence();
  // Saved copy of this chat (last ~50 messages + who's in it): shown on the first frame, replaced by the server's
  const scope = useCacheScope();
  const cacheKey = `chat:${id}`;
  const [saved] = useState(() => cacheGet<Page>(scope, cacheKey));
  // Name / kind / members from the server (first page): used when the chat was opened without a title — from Home
  // "Reply", a notification, Activity, search or Saved — so the header isn't just "Conversation"
  const [info, setInfo] = useState<{ kind: string; name: string | null; memberIds: string[] } | null>(() => (saved?.kind ? { kind: saved.kind, name: saved.name ?? null, memberIds: saved.memberIds ?? [] } : null));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { me } = useMe();
  const can = useCan(); // Settings → Roles (2026-12-09)
  const uid = me?.user.id;
  const people = usePeople();
  const otherId = otherParam ?? (info?.kind === "dm" ? info.memberIds.find((x) => x !== uid) : undefined);
  const title =
    titleParam ??
    (!info
      ? undefined
      : info.kind === "channel" || info.kind === "private"
        ? `# ${info.name ?? t("common.channel")}`
        : info.name || info.memberIds.filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || t("common.noteToSelf"));
  const other = otherId;
  // Header (R2-3): "Busy" / "Do not disturb" told apart; Out of office badge for DMs
  const detailOf = usePresenceDetail();
  const oooOf = useOoo();
  const dot = presenceOf(other);
  const dotLabel = presenceDetailLabel(detailOf(other));
  const oooLabel = other ? oooOf[other] : undefined;
  const [msgs, setMsgs] = useState<ChatMessagePayload[] | null>(saved?.messages ?? null);
  const [readSeqs, setReadSeqs] = useState<Record<string, number>>(saved?.readSeqs ?? {});
  const [memberCount, setMemberCount] = useState<number | null>(members ? Number(members) : (saved?.memberCount ?? null));
  const [firstUnread, setFirstUnread] = useState<number | null>(null); // my read position when the chat opened
  // Newest message when the chat opened: messages arriving while I'm looking aren't "new" (QA 2026-12-09)
  const [openedAtSeq, setOpenedAtSeq] = useState<number | null>(null);
  const [editing, setEditing] = useState<ChatMessagePayload | null>(null);
  const [quoting, setQuoting] = useState<ChatMessagePayload | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // From the first page: am I in it (public channels can be read before joining), have I muted it, what kind is it
  const [joined, setJoined] = useState(saved?.joined !== false);
  const [myRole, setMyRole] = useState<string | null>(saved?.myRole ?? null);
  const [muted, setMuted] = useState(!!saved?.muted);
  const [kind, setKind] = useState<string | null>(saved?.kind ?? null);
  const [joining, setJoining] = useState(false);
  const done = useRef(false);
  const lastRead = useRef(0);
  const isChannel = info ? info.kind === "channel" || info.kind === "private" : (title ?? "").startsWith("#");
  const { typingIds, ping } = useTyping(id, uid);

  // Is this chat the screen in front (not covered by a thread, profile, search…)? Set by useFocusEffect below.
  const focused = useRef(false);
  const readWaiting = useRef(false); // something arrived while covered / in the background: mark it read on return
  const markRead = useCallback((list: ChatMessagePayload[]) => {
    const seq = list.reduce((m, x) => Math.max(m, x.seq), 0);
    if (seq <= lastRead.current) return;
    // Only while the person can actually see it (QA 2026-12-10 P1-16)
    if (!focused.current || AppState.currentState !== "active") {
      readWaiting.current = true;
      return;
    }
    lastRead.current = seq;
    void rpc("chat.read", id, seq).catch(() => {});
    void dismissConversationPush(id);
  }, [id]);

  const listRef = useRef<FlatList<Item>>(null);
  // The list is upside down (inverted): row 0 is the newest message and sits at the bottom, so a chat opens at the
  // newest message straight away — no scrolling down from older ones, on Android or iPhone (Amit 2026-12-09).
  // "Bottom" is scroll position 0.
  const toBottom = (animated = false) => listRef.current?.scrollToOffset({ offset: 0, animated });
  // Opening at a message: don't jump to the bottom first
  const nearBottom = useRef(!focusParam);
  const msgsRef = useRef(msgs); // latest list for code that runs outside render (catch-up, jumps)
  const fromServer = useRef(false);
  const meta = useRef<Omit<Page, "messages">>({ kind: saved?.kind, name: saved?.name, memberIds: saved?.memberIds, memberCount: saved?.memberCount });
  // Showing the messages around a linked message (not the newest): newer ones load on scrolling down
  const detached = useRef(false);
  const [isDetached, setIsDetached] = useState(false);
  const setDetached = (v: boolean) => {
    detached.current = v;
    setIsDetached(v);
  };
  const applyMeta = useCallback((r: Page) => {
    if (r.kind) setInfo({ kind: r.kind, name: r.name ?? null, memberIds: r.memberIds ?? [] });
    setJoined(r.joined !== false);
    if ("myRole" in r) setMyRole(r.myRole ?? null);
    setMuted(!!r.muted);
    if (r.kind) setKind(r.kind);
    if (r.readSeqs) setReadSeqs(r.readSeqs);
    if (r.memberCount) setMemberCount(r.memberCount);
    meta.current = { kind: r.kind, name: r.name, memberIds: r.memberIds, memberCount: r.memberCount, myRole: r.myRole };
  }, []);
  const [serverLoaded, setServerLoaded] = useState(false);
  // Scroll to a row once the list has it: a linked message, or the "New messages" line (n-<id>)
  const jumpTarget = useRef<string | null>(focusParam ?? null);
  const jumpPos = useRef(0.7); // where the jumped-to row lands (0.7 = a third of the way down)
  const [jumpTick, setJumpTick] = useState(0);
  const unreadJumped = useRef(false);
  // Who may delete this chat (channels and groups): from its Details, after the messages have loaded
  const [delInfo, setDelInfo] = useState<{ canDelete: boolean; isDefault: boolean } | null>(null);
  useEffect(() => {
    if (!serverLoaded || !kind || kind === "dm") return;
    let live = true;
    void api<{ canDelete?: boolean; isDefault?: boolean }>(`/api/chat/conversations/${id}/info`)
      .then((r) => live && setDelInfo({ canDelete: !!r.canDelete, isDefault: !!r.isDefault }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, serverLoaded, kind]);
  useEffect(() => {
    void api<Page>(`/api/chat/conversations/${id}/messages`).then((r) => {
      fromServer.current = true;
      if (!detached.current) setMsgs(r.messages); // a window around a linked message stays until "Jump to newest"
      setLoadError(null);
      applyMeta(r);
      if (uid && r.readSeqs?.[uid] != null) {
        setFirstUnread(r.readSeqs[uid]!);
        setOpenedAtSeq(r.messages.reduce((n, x) => Math.max(n, x.seq), 0));
      }
      if (r.joined !== false) markRead(r.messages);
      // Many unread messages: open at the first one ("New messages" near the top) instead of the newest; the
      // "Jump to newest" pill takes you down. Only when the chat opens, not on later reloads.
      if (!unreadJumped.current && !focusParam && !detached.current && uid && r.readSeqs?.[uid] != null) {
        unreadJumped.current = true;
        const from = r.readSeqs[uid]!;
        const unread = r.messages.filter((x) => x.seq > from && x.authorId !== uid && x.kind !== "system");
        if (unread.length >= UNREAD_JUMP_MIN) {
          nearBottom.current = false;
          jumpPos.current = 0.95; // upside-down list: near the top of the screen
          jumpTarget.current = `n-${unread[0]!.id}`;
          setJumpTick((n) => n + 1);
        }
      }
      void dismissConversationPush(id);
      setServerLoaded(true);
    }).catch((e: unknown) => setLoadError(e instanceof Error ? e.message : t("errors.checkConnection")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, markRead, uid, attempt, applyMeta]);
  // Keep the saved copy up to date (newest ~50, only while showing the newest)
  useEffect(() => {
    if (!msgs || !fromServer.current || detached.current) return;
    cacheSet(scope, cacheKey, { ...meta.current, joined, muted, readSeqs, messages: msgs.slice(-50) } satisfies Page);
  }, [msgs, joined, muted, readSeqs, scope, cacheKey]);

  // Opened at a message (search, Saved, Activity, a notification): scroll to it and highlight it. A link (no seq)
  // to a message with replies — a mention or reply inside its thread — also opens that thread on top, so Back
  // returns to the chat.
  const infoRef = useRef(info);
  useEffect(() => {
    infoRef.current = info;
  });
  const [highlight, setHighlight] = useState<string | null>(null);
  const showMessage = useCallback(
    async (msgId: string, seqHint: number | undefined, fresh: boolean) => {
      const inf = infoRef.current;
      const openThread = () => router.push({ pathname: "/thread/[id]", params: { id: msgId, ...(inf && (inf.kind === "channel" || inf.kind === "private") ? { channel: `# ${inf.name ?? "channel"}` } : {}) } });
      nearBottom.current = false;
      jumpPos.current = 0.7;
      const loaded = msgsRef.current?.find((x) => x.id === msgId);
      if (loaded) {
        if (!seqHint && loaded.replyCount > 0) openThread();
        if (fresh) {
          jumpTarget.current = msgId;
          setJumpTick((n) => n + 1);
        }
        return;
      }
      let seq = seqHint;
      if (!seq) {
        // Older than what's loaded: the thread address returns the message itself (with its position) and its replies
        const th = await api<{ root: ChatMessagePayload; replies: unknown[] }>(`/api/chat/threads/${msgId}`).catch(() => null);
        if (th && th.root.conversationId === id && !th.root.threadRootId) {
          seq = th.root.seq;
          if (th.replies.length > 0) openThread();
        }
      }
      const giveUp = () => {
        jumpTarget.current = null;
        nearBottom.current = true;
        toBottom();
      };
      if (!seq) return giveUp();
      // The page ending at the message + the page after it
      const [b, a] = await Promise.all([
        api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?before=${seq + 1}`),
        api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?after=${seq}`),
      ]).catch(() => [null, null] as const);
      if (!b || !a || !b.messages.some((x) => x.id === msgId)) return giveUp();
      setDetached(a.messages.length >= 50);
      done.current = false;
      jumpTarget.current = msgId;
      setMsgs(sortSeq([...b.messages, ...a.messages]));
      setJumpTick((n) => n + 1);
    },
    [id],
  );
  const focusDone = useRef(false);
  useEffect(() => {
    // after the first page (or once it failed: offline, the saved copy is all there is)
    if (!focusParam || focusDone.current || (!serverLoaded && !loadError)) return;
    focusDone.current = true;
    void showMessage(focusParam, Number(focusSeq) || undefined, false);
  }, [focusParam, focusSeq, serverLoaded, loadError, showMessage]);
  // Back in front (a thread or profile on top was closed, or the app returned): mark what arrived meanwhile as read
  const readNow = useCallback(() => {
    if (!readWaiting.current || !msgsRef.current) return;
    readWaiting.current = false;
    markRead(msgsRef.current);
  }, [markRead]);
  // A link to this chat tapped while it's open (a notification, Search in this chat): scroll here instead of a new copy
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (id) setActiveNotificationTarget({ conversationId: id });
      readNow();
      return () => {
        focused.current = false;
        if (id) clearActiveNotificationTarget({ conversationId: id });
      };
    }, [id, readNow]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => st === "active" && readNow());
    return () => sub.remove();
  }, [readNow]);
  useEffect(
    () =>
      onJumpRequest((j, o) => {
        if (j.conversationId !== id || (!o.anyScreen && !focused.current)) return false;
        void showMessage(j.messageId, j.seq, true);
        return true;
      }),
    [id, showMessage],
  );

  const upsert = (m: ChatMessagePayload) =>
    setMsgs((list) => {
      if (!list) return list;
      const i = list.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
      if (i >= 0) return list.map((x, j) => (j === i ? m : x));
      return [...list, m].sort((a, b) => a.seq - b.seq);
    });
  // Latest list / upsert for the catch-up after a reconnect (runs outside render)
  const upsertRef = useRef(upsert);
  useEffect(() => {
    msgsRef.current = msgs;
    upsertRef.current = upsert;
  });

  // Phone woke up / connection came back: fetch the messages sent meanwhile
  useEffect(
    () =>
      onResync(() => {
        if (detached.current) return; // reading older messages: newer ones load on scrolling down
        const lastSeq = msgsRef.current?.reduce((m, x) => Math.max(m, x.seq), 0) ?? 0;
        if (!lastSeq) return setAttempt((n) => n + 1);
        void api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?after=${lastSeq}`)
          .then((r) => {
            r.messages.forEach(upsertRef.current);
            if (r.messages.length) markRead(r.messages);
          })
          .catch(() => {});
      }),
    [id, markRead],
  );

  useRealtime<ChatMessagePayload>(RealtimeEvent.ChatMessage, (m) => {
    if (m.conversationId !== id || m.threadRootId) return; // the server re-sends the root with its new reply count
    // Reading older messages around a link: a brand-new one loads with the rest when scrolling down
    if (detached.current && !msgsRef.current?.some((x) => x.id === m.id || (!!m.clientId && x.clientId === m.clientId))) return;
    upsert(m);
    markRead([m]);
  });
  useRealtime<{ id: string; conversationId: string }>(RealtimeEvent.ChatMessageDeleted, (p) => {
    if (p.conversationId === id) setMsgs((l) => l?.map((x) => (x.id === p.id ? { ...x, deletedAt: new Date().toISOString(), body: "" } : x)) ?? l);
  });
  useRealtime<{ messageId: string; conversationId: string; reactions: ChatMessagePayload["reactions"] }>(RealtimeEvent.ChatReactions, (p) => {
    if (p.conversationId === id) setMsgs((l) => l?.map((x) => (x.id === p.messageId ? { ...x, reactions: p.reactions } : x)) ?? l);
  });
  useRealtime<{ conversationId: string; userId: string; seq: number }>(RealtimeEvent.ChatRead, (p) => {
    if (p.conversationId === id && p.userId) setReadSeqs((r) => ({ ...r, [p.userId]: Math.max(r[p.userId] ?? 0, p.seq) }));
  });
  useRealtime<{ conversationId?: string; deleted?: boolean }>(RealtimeEvent.ChatConversation, (p) => {
    if (p?.conversationId === id && !p.deleted && !detached.current) setAttempt((n) => n + 1);
  });

  const older = async () => {
    if (!msgs?.length || loadingOlder || done.current) return;
    setLoadingOlder(true);
    const r = await api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?before=${msgs[0]!.seq}`).catch(() => null);
    setLoadingOlder(false);
    // Failed (no signal): try again on the next scroll up — only an empty answer means there's nothing older (P1-17)
    if (!r) return;
    if (!r.messages.length) done.current = true;
    setMsgs((l) => sortSeq([...r.messages, ...(l ?? [])]));
  };
  // Scrolled down to the end of a window around a linked message: the next newer page
  const loadingNewer = useRef(false);
  const newer = async () => {
    if (!detached.current || !msgs?.length || loadingNewer.current || jumping.current) return;
    loadingNewer.current = true;
    const r = await api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?after=${msgs[msgs.length - 1]!.seq}`).catch(() => null);
    loadingNewer.current = false;
    if (!r) return;
    if (r.messages.length < 50) setDetached(false);
    setMsgs((l) => sortSeq([...(l ?? []), ...r.messages]));
    if (r.messages.length) markRead(r.messages);
  };
  /** "Jump to newest": back to the latest page. */
  const toNewest = () => {
    if (!detached.current) {
      // The newest page is loaded, just scrolled up (or opened at the first unread): scroll down
      nearBottom.current = true;
      return toBottom(true);
    }
    setDetached(false);
    nearBottom.current = true;
    setAttempt((n) => n + 1);
  };

  // Messages written offline wait here ("Waiting for connection…") and go out when the connection is back
  const net = useNetworkState();
  const queued = useOutbox(id);
  useEffect(() => onQueuedSent((m) => m.conversationId === id && !m.threadRootId && upsertRef.current(m)), [id]);
  // The live echo got here first: it's sent
  useEffect(() => {
    queued.forEach((o) => msgs?.some((x) => x.clientId === o.clientId) && delivered(o.clientId));
  }, [queued, msgs]);
  const pendingMenu = (o: Outgoing) =>
    showSheet(o.state === "failed" ? (o.error ? t("chat.notSentWhy", { error: o.error }) : t("chat.notSent")) : o.state === "sending" ? t("chat.sending") : t("chat.waiting"), [
      ...(o.state === "sending" ? [] : [{ label: o.state === "failed" ? t("chat.retry") : t("chat.trySendingNow"), icon: "send" as const, onPress: () => retry(o.clientId) }]),
      { label: t("chat.deleteMessage"), icon: "x", destructive: true, onPress: () => discard(o.clientId) },
    ]);

  // Rows: date dividers between days, "New messages" before the first unread message from someone else.
  const items = useMemo(() => {
    const out: Item[] = [];
    let newShown = false;
    (msgs ?? []).forEach((m, i) => {
      const prev = msgs![i - 1];
      const day = dayLabel(m.createdAt);
      const newDay = !prev || dayLabel(prev.createdAt) !== day;
      if (newDay) out.push({ k: `d-${m.id}`, type: "date", label: day });
      const isNew = !newShown && firstUnread != null && m.seq > firstUnread && (openedAtSeq == null || m.seq <= openedAtSeq) && m.authorId !== uid && m.kind !== "system";
      if (isNew) {
        newShown = true;
        out.push({ k: `n-${m.id}`, type: "new" });
      }
      const compact = !newDay && !isNew && !!prev && prev.authorId === m.authorId && prev.kind !== "system" && m.kind !== "system" && !prev.deletedAt && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
      out.push({ k: m.id, type: "msg", m, compact });
    });
    const sent = new Set((msgs ?? []).map((m) => m.clientId).filter(Boolean));
    queued.forEach((o) => !sent.has(o.clientId) && out.push({ k: `q-${o.clientId}`, type: "pending", o }));
    return out;
    // t: date labels follow the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, firstUnread, openedAtSeq, uid, queued, t]);
  // Newest first, for the upside-down list (it still reads oldest → newest, top to bottom)
  const rows = useMemo(() => [...items].reverse(), [items]);

  // "Read" / "Sent" under my newest message (someone else has read up to it)
  const myLast = useMemo(() => [...(msgs ?? [])].reverse().find((m) => m.authorId === uid && !m.deletedAt), [msgs, uid]);
  const readByOthers = myLast ? Object.entries(readSeqs).some(([u, s]) => u !== uid && s >= myLast.seq) : false;
  // Groups and channels: who has read it (a direct message just says "Read")
  const seenBy = myLast && (memberCount ?? 0) > 2 ? Object.entries(readSeqs).filter(([u, s]) => u !== uid && s >= myLast.seq).map(([u]) => u) : null;

  const scrollTries = useRef(0);
  // While jumping to a linked message: the upside-down list first sits at the bottom of the loaded window, which
  // would load newer messages and pull the view away from the message (seen on iPhone 2026-12-09) — wait
  const jumping = useRef(!!focusParam);
  const jumpDone = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endJumpSoon = () => {
    if (jumpDone.current) clearTimeout(jumpDone.current);
    jumpDone.current = setTimeout(() => (jumping.current = false), 1000);
  };
  useEffect(() => () => void (jumpDone.current && clearTimeout(jumpDone.current)), []);
  useEffect(() => {
    const target = jumpTarget.current;
    if (!target) return;
    const index = rows.findIndex((x) => x.k === target);
    if (index < 0) return;
    jumpTarget.current = null;
    jumping.current = true;
    scrollTries.current = 0;
    setTimeout(() => {
      // Upside-down list: 0.7 from the bottom = a third of the way down the screen
      listRef.current?.scrollToIndex({ index, viewPosition: jumpPos.current, animated: false });
      if (!target.startsWith("n-")) setHighlight(target); // the "New messages" line isn't a message to flash
      endJumpSoon();
    }, 60);
  }, [rows, jumpTick]);
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), 2200);
    return () => clearTimeout(timer);
  }, [highlight]);
  // Scrolled well up from the newest message: show "Jump to newest" (also after opening at the first unread)
  const [away, setAway] = useState(false);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    nearBottom.current = y < 120;
    const far = y > AWAY_FROM_NEWEST;
    if (far !== away) setAway(far);
  };
  const isAdmin = can("delete_any_message"); // Settings → Roles: delete other people's messages (2026-12-09)
  const send = async (body: string, attachmentIds: string[]) => {
    if (editing) {
      const edited = await rpc<ChatMessagePayload>("chat.edit", editing.id, body);
      if (edited && edited.id) upsert(edited); // shows straight away, even before (or without) the live update
      setEditing(null);
      return;
    }
    if (detached.current) toNewest();
    nearBottom.current = true;
    toBottom(true);
    const msg = { conversationId: id, body, attachmentIds, clientId: `m${Date.now()}${Math.random().toString(36).slice(2, 6)}`, quoteId: quoting?.id ?? null };
    // No connection (or no answer in 10 s): show it as waiting; it goes out by itself when the connection is back.
    // The clientId stays the same, so a send that did arrive isn't posted twice.
    const queue = (inFlight?: Promise<ChatMessagePayload>) => {
      enqueue({ ...msg, threadRootId: null }, inFlight);
      setQuoting(null);
    };
    if (net.isConnected === false) return queue();
    const call = rpc<ChatMessagePayload>("chat.send", msg);
    let r: ChatMessagePayload | null;
    try {
      r = await Promise.race([call, new Promise<null>((ok) => setTimeout(() => ok(null), SEND_WAIT))]);
    } catch (e) {
      if (isOfflineError(e)) return queue();
      throw e;
    }
    if (r === null) return queue(call);
    setQuoting(null);
    if (r && r.id) upsert(r);
  };
  const subtitle = [dotLabel ?? (memberCount ? t("common.members", { count: memberCount }) : null), oooLabel ? t("chat.oooUntil", { date: oooLabel }) : null, muted ? t("common.muted") : null].filter(Boolean).join(" · ") || null;
  const typingNames = typingIds.map((u) => people.name(u).split(" ")[0]!);
  const threadChannel = isChannel ? title : undefined;
  const fail = (e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
  const join = async () => {
    setJoining(true);
    try {
      await rpc("chat.join", id);
      setJoined(true);
      setMemberCount((n) => (n ?? 0) + 1);
      if (msgs) markRead(msgs);
    } catch (e) {
      fail(e);
    } finally {
      setJoining(false);
    }
  };
  const toggleMute = () =>
    void rpc("chat.mute", id, !muted)
      .then(() => setMuted(!muted))
      .catch(fail);
  const leave = () =>
    Alert.alert(t("chat.leaveTitle", { name: (title ?? t("common.thisChannel")).replace(/^# /, "#") }), kind === "private" ? t("chat.leavePrivate") : t("chat.leavePublic"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("chat.leave"), style: "destructive", onPress: () => void rpc("chat.leave", id).then(() => router.back()).catch(fail) },
    ]);
  // Delete for everyone — the website's rule (QA 2026-12-10): organisation owners / admins, the channel's own admins,
  // or whoever started a group; never default channels (#general…). The chat's Details answer says it exactly; until
  // it arrives, the same rule from what this screen knows. The server checks again.
  const canDelete =
    (kind === "channel" || kind === "private" || kind === "group") &&
    (delInfo ? delInfo.canDelete && !delInfo.isDefault : me?.role === "owner" || me?.role === "admin" || myRole === "admin");
  const del = () =>
    Alert.alert(t("chat.deleteTitle", { name: kind === "group" ? t("chat.thisGroup") : (title ?? t("common.thisChannel")).replace(/^# /, "#") }), t("chat.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("chat.deleteForEveryone"), style: "destructive", onPress: () => void rpc("chat.deleteConversation", id).then(() => router.back()).catch(fail) },
    ]);
  const canAdd = canAddMembersToConversation({ kind: kind ?? info?.kind, joined, orgRole: me?.role, channelRole: myRole });
  const menu = () =>
    showSheet(title ?? t("common.conversation"), [
      { label: t("chat.searchInChat"), icon: "search", onPress: () => router.push({ pathname: "/search", params: { in: id, inName: (title ?? t("common.thisChat")).replace(/^# /, "#") } }) },
      ...(canAdd ? [{ label: t("chat.addPeople"), icon: "userplus" as const, onPress: () => router.push({ pathname: "/add-members" as never, params: { id, title: (title ?? t("common.thisChat")).replace(/^# /, "#"), members: (info?.memberIds ?? []).join(",") } as never }) }] : []),
      { label: t("chat.bookmarks"), icon: "link", hint: t("chat.bookmarksHint"), onPress: () => router.push({ pathname: "/bookmarks" as never, params: { c: id, name: (title ?? t("common.thisChat")).replace(/^# /, "#"), member: joined ? "1" : "0" } as never }) },
      ...(joined ? [{ label: muted ? t("chat.unmute") : t("chat.mute"), icon: "bell" as const, hint: muted ? t("chat.mutedHint") : t("chat.muteHint"), onPress: toggleMute }] : []),
      ...(joined && (kind === "channel" || kind === "private") ? [{ label: t("chat.leaveChannel"), icon: "logout" as const, destructive: true, onPress: leave }] : []),
      ...(canDelete ? [{ label: kind === "group" ? t("chat.deleteGroup") : t("chat.deleteChannel"), icon: "x" as const, destructive: true, onPress: del }] : []),
    ]);

  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: title ?? t("common.conversation"),
          headerBackTitle: t("tabs.chats"),
          headerRight: () => <IconButton icon="more" label={t("chat.options")} onPress={menu} />,
          headerTitle: () => (
            <Pressable accessibilityRole="button" accessibilityHint={otherId ? t("profile.view") : t("chatInfo.title")} hitSlop={6}
              // Direct message → their profile; channel or group → Details (members, pins, files, tasks)
              onPress={() => (otherId ? router.push({ pathname: "/person/[id]" as never, params: { id: otherId, name: title ?? "" } as never }) : router.push({ pathname: "/chat-info" as never, params: { id } as never }))}
              style={{ alignItems: Platform.OS === "ios" ? "center" : "flex-start" }}>
              <T size={17} weight="700" numberOfLines={1}>{title ?? t("common.conversation")}</T>
              {subtitle ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  {dotLabel && dot ? <PresenceDot presence={dot} size={9} ring={c.surface} /> : null}
                  <T size={12} tone="text2" numberOfLines={1}>{subtitle}</T>
                </View>
              ) : null}
            </Pressable>
          ),
        }}
      />
      <KeyboardLift iosOffset={100} insetInside>
        <FlatList keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          ref={listRef}
          inverted
          data={rows}
          keyExtractor={(x) => x.k}
          onScroll={onScroll}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            // New message while at the bottom: keep it in view (the keyboard opening needs nothing: bottom stays 0)
            if (nearBottom.current) toBottom();
          }}
          // Upside down: paddingTop is the space under the newest message
          contentContainerStyle={{ paddingTop: 10, paddingBottom: 4 }}
          initialNumToRender={25}
          // Upside down: the end is the top (older messages), the start is the bottom (newer, after a jump)
          onEndReached={() => void older()}
          onEndReachedThreshold={0.2}
          onStartReached={() => void newer()}
          onStartReachedThreshold={0.2}
          onScrollToIndexFailed={(f) => {
            // Rows above aren't measured yet: get close, then try again
            if (scrollTries.current++ > 4) return;
            listRef.current?.scrollToOffset({ offset: f.averageItemLength * f.index, animated: false });
            setTimeout(() => {
              listRef.current?.scrollToIndex({ index: f.index, viewPosition: jumpPos.current, animated: false });
              endJumpSoon();
            }, 120);
          }}
          ListEmptyComponent={
            loadError && !msgs ? (
              <Empty title={t("chat.couldntLoadChat")} body={loadError} action={{ label: t("common.tryAgain"), onPress: () => setAttempt((n) => n + 1) }} />
            ) : msgs ? (
              <Empty title={t("chats.noMessagesYet")} body={t("chat.sayHello")} />
            ) : undefined
          }
          ListHeaderComponent={<TypingLine names={typingNames} />}
          renderItem={({ item }) => {
            if (item.type === "date") return <DateDivider label={item.label} />;
            if (item.type === "new") return <NewDivider />;
            if (item.type === "pending") return <QueuedRow o={item.o} me={uid} name={people.name} onPress={() => pendingMenu(item.o)} />;
            const m = item.m;
            return (
              <Highlight on={highlight === m.id}>
              <MessageRow
                m={m}
                me={uid}
                name={people.name}
                compact={item.compact}
                presence={m.authorId ? presenceOf(m.authorId) : null}
                receipt={myLast && m.id === myLast.id ? (readByOthers ? "read" : "sent") : null}
                seenBy={myLast && m.id === myLast.id ? seenBy : null}
                onReact={(x, e) => void rpc("chat.react", x.id, e).catch(() => {})}
                onAddReaction={(x) => pickEmoji(t("messageMenu.react"), (e) => void rpc("chat.react", x.id, e).catch(() => {}), { custom: true })}
                onQuote={setQuoting}
                onOpenThread={(x) => router.push({ pathname: "/thread/[id]", params: { id: x.id, ...(threadChannel ? { channel: threadChannel } : {}) } })}
                onLongPress={(x) => messageMenu(x, { me: uid, isAdmin, name: people.name, channel: isChannel, threadChannel, onEdit: setEditing, onQuote: setQuoting, onMarkedUnread: () => router.back() })}
              />
              </Highlight>
            );
          }}
        />
        {isDetached || away ? <NewestPill onPress={toNewest} /> : null}
        {loadError && !msgs ? null : joined ? (
          <Composer key={editing?.id ?? "new"} conversationId={id} placeholder={title ? t("chat.messageTo", { name: title.replace(/^# /, "#") }) : t("chat.message")} onSend={send} editing={editing} onCancelEdit={() => setEditing(null)} onTyping={ping}
            quote={quoting ? { author: quoting.authorId ? people.name(quoting.authorId) : t("common.bot"), text: mobileQuotePreview(quoting, people.name) } : null} onCancelQuote={() => setQuoting(null)} />
        ) : (
          <JoinBar name={title ?? t("common.thisChannel")} busy={joining} onJoin={() => void join()} />
        )}
      </KeyboardLift>
    </Screen>
  );
}
export type { Conv };

/** Shown instead of the message box while reading a public channel you haven't joined (Browse channels). */
function JoinBar({ name, busy, onJoin }: { name: string; busy: boolean; onJoin: () => void }) {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const kbShown = useIosKeyboardShown(); // iPhone keyboard up: no home-indicator padding under the box
  const label = name.replace(/^# /, "#");
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 16, paddingTop: 12, paddingBottom: kbShown ? 12 : Math.max(insets.bottom, 12), gap: 8 }}>
      <T size={13} tone="text2" style={{ textAlign: "center" }}>{t("chat.joinReading", { name: label })}</T>
      <Btn kind="p" height={46} size={16} label={t("chat.join", { name: label })} busy={busy} onPress={onJoin} />
    </View>
  );
}

/** Brief background flash on the message a link pointed at (like the website). */
function Highlight({ on, children }: { on: boolean; children: React.ReactNode }) {
  const c = useTheme();
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on) return;
    a.setValue(1);
    Animated.timing(a, { toValue: 0, duration: 700, delay: 1400, useNativeDriver: true }).start();
  }, [on, a]);
  return (
    <View>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.tint, opacity: a }} />
      {children}
    </View>
  );
}

/** A message waiting in the send queue: my bubble, dimmed, with "Waiting for connection…" or "Not sent". */
function QueuedRow({ o, me, name, onPress }: { o: Outgoing; me: string | undefined; name: (id: string | null | undefined) => string; onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  const failed = o.state === "failed";
  const m: ChatMessagePayload = {
    id: o.clientId, conversationId: o.conversationId, seq: Number.MAX_SAFE_INTEGER, authorId: me ?? null, kind: "text",
    body: o.body || (o.attachmentIds.length ? `📎 ${t("common.files", { count: o.attachmentIds.length })}` : ""),
    threadRootId: o.threadRootId, replyCount: 0, lastReplyAt: null, editedAt: null, deletedAt: null, createdAt: o.createdAt, clientId: o.clientId,
    data: null, reactions: [], attachments: [], pinned: false,
  };
  const label = failed ? t("chat.notSentTap") : o.state === "sending" ? t("chat.sending") : t("chat.waitingDots");
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${o.body}`}>
      <View style={{ opacity: failed ? 0.75 : 0.6 }}>
        <MessageRow m={m} me={me} name={name} compact={false} presence={null} receipt={null} onLongPress={onPress} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 4, paddingHorizontal: 14, paddingBottom: 6 }}>
        <Icon name={failed ? "alert" : "clock"} size={13} color={failed ? c.danger : c.muted} strokeWidth={2} />
        <T size={12} style={{ color: failed ? c.danger : c.muted }}>{label}</T>
      </View>
    </Pressable>
  );
}

/** Reading older messages around a link: back to the newest. */
function NewestPill({ onPress }: { onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  return (
    <View pointerEvents="box-none" style={{ alignItems: "center", marginTop: -46, height: 46 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t("chat.jumpNewestA11y")}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: c.brand }}>
        <Icon name="down" size={15} color={c.onBrand} strokeWidth={2.2} />
        <T size={13} weight="700" style={{ color: c.onBrand }}>{t("chat.jumpNewest")}</T>

      </Pressable>
    </View>
  );
}
