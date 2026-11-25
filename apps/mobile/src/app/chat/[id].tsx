import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, FlatList, Platform, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Composer } from "@/components/chat/composer";
import { DateDivider, MessageRow, NewDivider, TypingLine, dayLabel } from "@/components/chat/message";
import { messageMenu } from "@/components/chat/message-actions";
import { plainLine } from "@/components/chat/message-text";
import { Btn, IconButton } from "@/components/kit";
import { Empty, Screen, T } from "@/components/ui";
import { showSheet } from "@/lib/sheet";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime, useTyping } from "@/lib/realtime";
import { onResync } from "@/lib/resync";
import { rpc } from "@/lib/rpc";
import { KeyboardLift } from "@/components/keyboard-lift";

type Conv = { id: string; kind: string; name: string | null; member_ids: string[] | null };
type Item = { k: string; type: "date"; label: string } | { k: string; type: "new" } | { k: string; type: "msg"; m: ChatMessagePayload; compact: boolean };

/**
 * A conversation (design MConversation): bubbles with avatars, date and "New messages" dividers, typing line, "Read"
 * on my newest message, live updates, threads, long-press menu, attachments.
 */
export default function Conversation() {
  const { id, title: titleParam, other: otherParam, members, m: focusParam } = useLocalSearchParams<{ id: string; title?: string; other?: string; members?: string; m?: string }>();
  const c = useTheme();
  const presenceOf = usePresence();
  // Name / kind / members from the server (first page): used when the chat was opened without a title — from Home
  // "Reply", a notification, Activity, search or Saved — so the header isn't just "Conversation"
  const [info, setInfo] = useState<{ kind: string; name: string | null; memberIds: string[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { me } = useMe();
  const uid = me?.user.id;
  const people = usePeople();
  const otherId = otherParam ?? (info?.kind === "dm" ? info.memberIds.find((x) => x !== uid) : undefined);
  const title =
    titleParam ??
    (!info
      ? undefined
      : info.kind === "channel" || info.kind === "private"
        ? `# ${info.name ?? "channel"}`
        : info.name || info.memberIds.filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || "Note to self");
  const other = otherId;
  const dot = presenceOf(other);
  const dotLabel = dot === "online" ? "Online" : dot === "away" ? "Away" : dot === "busy" ? "Do not disturb" : dot === "offline" ? "Offline" : null;
  const [msgs, setMsgs] = useState<ChatMessagePayload[] | null>(null);
  const [readSeqs, setReadSeqs] = useState<Record<string, number>>({});
  const [memberCount, setMemberCount] = useState<number | null>(members ? Number(members) : null);
  const [firstUnread, setFirstUnread] = useState<number | null>(null); // my read position when the chat opened
  const [editing, setEditing] = useState<ChatMessagePayload | null>(null);
  const [quoting, setQuoting] = useState<ChatMessagePayload | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // From the first page: am I in it (public channels can be read before joining), have I muted it, what kind is it
  const [joined, setJoined] = useState(true);
  const [muted, setMuted] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const done = useRef(false);
  const lastRead = useRef(0);
  const isChannel = info ? info.kind === "channel" || info.kind === "private" : (title ?? "").startsWith("#");
  const { typingIds, ping } = useTyping(id, uid);

  const markRead = useCallback((list: ChatMessagePayload[]) => {
    const seq = list.reduce((m, x) => Math.max(m, x.seq), 0);
    if (seq > lastRead.current) {
      lastRead.current = seq;
      void rpc("chat.read", id, seq).catch(() => {});
    }
  }, [id]);

  useEffect(() => {
    void api<{ messages: ChatMessagePayload[]; readSeqs?: Record<string, number>; memberCount?: number; memberIds?: string[]; joined?: boolean; muted?: boolean; kind?: string; name?: string | null }>(`/api/chat/conversations/${id}/messages`).then((r) => {
      setMsgs(r.messages);
      setLoadError(null);
      if (r.kind) setInfo({ kind: r.kind, name: r.name ?? null, memberIds: r.memberIds ?? [] });
      if (r.joined === false) setJoined(false);
      setMuted(!!r.muted);
      if (r.kind) setKind(r.kind);
      if (r.readSeqs) setReadSeqs(r.readSeqs);
      if (r.memberCount) setMemberCount(r.memberCount);
      if (uid && r.readSeqs?.[uid] != null) setFirstUnread(r.readSeqs[uid]!);
      if (r.joined !== false) markRead(r.messages);
    }).catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "Check your connection"));
  }, [id, markRead, uid, attempt]);

  // Opened from a link to a message that has a thread (a mention or reply inside it): open that thread on top,
  // so Back returns to the chat
  const focusDone = useRef(false);
  useEffect(() => {
    if (!focusParam || focusDone.current || !msgs || !info) return;
    focusDone.current = true;
    const openThread = () => router.push({ pathname: "/thread/[id]", params: { id: focusParam, ...(info.kind === "channel" || info.kind === "private" ? { channel: `# ${info.name ?? "channel"}` } : {}) } });
    const target = msgs.find((x) => x.id === focusParam);
    if (target) {
      if (target.replyCount > 0) openThread();
      return;
    }
    // Older than the first page: ask the server whether it's a thread with replies
    void api<{ replies: unknown[] }>(`/api/chat/threads/${focusParam}`).then((r) => r.replies.length > 0 && openThread()).catch(() => {});
  }, [focusParam, msgs, info]);

  const upsert = (m: ChatMessagePayload) =>
    setMsgs((list) => {
      if (!list) return list;
      const i = list.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
      if (i >= 0) return list.map((x, j) => (j === i ? m : x));
      return [...list, m].sort((a, b) => a.seq - b.seq);
    });
  // Latest list / upsert for the catch-up after a reconnect (runs outside render)
  const msgsRef = useRef(msgs);
  const upsertRef = useRef(upsert);
  useEffect(() => {
    msgsRef.current = msgs;
    upsertRef.current = upsert;
  });

  // Phone woke up / connection came back: fetch the messages sent meanwhile
  useEffect(
    () =>
      onResync(() => {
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

  const older = async () => {
    if (!msgs?.length || loadingOlder || done.current) return;
    setLoadingOlder(true);
    const r = await api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?before=${msgs[0]!.seq}`).catch(() => ({ messages: [] }));
    if (!r.messages.length) done.current = true;
    setMsgs((l) => [...r.messages, ...(l ?? [])]);
    setLoadingOlder(false);
  };

  // Rows: date dividers between days, "New messages" before the first unread message from someone else.
  const items = useMemo(() => {
    const out: Item[] = [];
    let newShown = false;
    (msgs ?? []).forEach((m, i) => {
      const prev = msgs![i - 1];
      const day = dayLabel(m.createdAt);
      const newDay = !prev || dayLabel(prev.createdAt) !== day;
      if (newDay) out.push({ k: `d-${m.id}`, type: "date", label: day });
      const isNew = !newShown && firstUnread != null && m.seq > firstUnread && m.authorId !== uid && m.kind !== "system";
      if (isNew) {
        newShown = true;
        out.push({ k: `n-${m.id}`, type: "new" });
      }
      const compact = !newDay && !isNew && !!prev && prev.authorId === m.authorId && prev.kind !== "system" && m.kind !== "system" && !prev.deletedAt && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
      out.push({ k: m.id, type: "msg", m, compact });
    });
    return out;
  }, [msgs, firstUnread, uid]);
  // "Read" / "Sent" under my newest message (someone else has read up to it)
  const myLast = useMemo(() => [...(msgs ?? [])].reverse().find((m) => m.authorId === uid && !m.deletedAt), [msgs, uid]);
  const readByOthers = myLast ? Object.entries(readSeqs).some(([u, s]) => u !== uid && s >= myLast.seq) : false;

  const listRef = useRef<FlatList<Item>>(null);
  const nearBottom = useRef(true);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    nearBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 120;
  };
  const isAdmin = ["owner", "admin"].includes(me?.role ?? "");
  const send = async (body: string, attachmentIds: string[]) => {
    if (editing) {
      await rpc("chat.edit", editing.id, body);
      setEditing(null);
      return;
    }
    nearBottom.current = true;
    const r = await rpc<ChatMessagePayload>("chat.send", { conversationId: id, body, attachmentIds, clientId: `m${Date.now()}`, quoteId: quoting?.id ?? null });
    setQuoting(null);
    if (r && (r as ChatMessagePayload).id) upsert(r as ChatMessagePayload);
  };
  const subtitle = [dotLabel ?? (memberCount ? `${memberCount} ${memberCount === 1 ? "member" : "members"}` : null), muted ? "Muted" : null].filter(Boolean).join(" · ") || null;
  const typingNames = typingIds.map((u) => people.name(u).split(" ")[0]!);
  const threadChannel = isChannel ? title : undefined;
  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again");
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
    Alert.alert(`Leave ${(title ?? "this channel").replace(/^# /, "#")}?`, kind === "private" ? "You'll need someone to add you back." : "You can join again from Browse channels.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => void rpc("chat.leave", id).then(() => router.back()).catch(fail) },
    ]);
  const menu = () =>
    showSheet(title ?? "Conversation", [
      { label: "Search in this chat", icon: "search", onPress: () => router.push({ pathname: "/search", params: { in: id, inName: (title ?? "this chat").replace(/^# /, "#") } }) },
      ...(joined ? [{ label: muted ? "Unmute notifications" : "Mute notifications", icon: "bell" as const, hint: muted ? "Muted: no push and no unread count" : "No push and no unread count for this chat", onPress: toggleMute }] : []),
      ...(joined && (kind === "channel" || kind === "private") ? [{ label: "Leave channel", icon: "logout" as const, destructive: true, onPress: leave }] : []),
    ]);

  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: title ?? "Conversation",
          headerBackTitle: "Chats",
          headerRight: () => <IconButton icon="more" label="Chat options" onPress={menu} />,
          headerTitle: () => (
            <View style={{ alignItems: Platform.OS === "ios" ? "center" : "flex-start" }}>
              <T size={17} weight="700" numberOfLines={1}>{title ?? "Conversation"}</T>
              {subtitle ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  {dotLabel ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot === "online" ? c.online : dot === "away" ? c.away : dot === "busy" ? c.busy : c.offline }} /> : null}
                  <T size={12} tone="text2">{subtitle}</T>
                </View>
              ) : null}
            </View>
          ),
        }}
      />
      <KeyboardLift iosOffset={100} insetInside>
        <FlatList
          ref={listRef}
          onLayout={() => {
            // The list gets shorter when the keyboard opens: keep the newest message in view.
            if (nearBottom.current) listRef.current?.scrollToEnd({ animated: false });
          }}
          data={items}
          keyExtractor={(x) => x.k}
          onScroll={onScroll}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (nearBottom.current) setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 60);
          }}
          contentContainerStyle={{ paddingTop: 4, paddingBottom: 10 }}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onStartReached={() => void older()}
          onStartReachedThreshold={0.2}
          ListEmptyComponent={
            loadError && !msgs ? (
              <Empty title="Couldn't load this chat" body={loadError} action={{ label: "Try again", onPress: () => setAttempt((n) => n + 1) }} />
            ) : msgs ? (
              <Empty title="No messages yet" body="Say hello 👋" />
            ) : undefined
          }
          ListFooterComponent={<TypingLine names={typingNames} />}
          renderItem={({ item }) => {
            if (item.type === "date") return <DateDivider label={item.label} />;
            if (item.type === "new") return <NewDivider />;
            const m = item.m;
            return (
              <MessageRow
                m={m}
                me={uid}
                name={people.name}
                compact={item.compact}
                presence={m.authorId ? presenceOf(m.authorId) : null}
                receipt={myLast && m.id === myLast.id ? (readByOthers ? "read" : "sent") : null}
                onReact={(x, e) => void rpc("chat.react", x.id, e).catch(() => {})}
                onOpenThread={(x) => router.push({ pathname: "/thread/[id]", params: { id: x.id, ...(threadChannel ? { channel: threadChannel } : {}) } })}
                onLongPress={(x) => messageMenu(x, { me: uid, isAdmin, name: people.name, channel: isChannel, threadChannel, onEdit: setEditing, onQuote: setQuoting, onMarkedUnread: () => router.back() })}
              />
            );
          }}
        />
        {loadError && !msgs ? null : joined ? (
          <Composer key={editing?.id ?? "new"} conversationId={id} placeholder={title ? `Message ${title.replace(/^# /, "#")}` : "Message"} onSend={send} editing={editing} onCancelEdit={() => setEditing(null)} onTyping={ping}
            quote={quoting ? { author: quoting.authorId ? people.name(quoting.authorId) : "Bot", text: plainLine(quoting.body, people.name) } : null} onCancelQuote={() => setQuoting(null)} />
        ) : (
          <JoinBar name={title ?? "this channel"} busy={joining} onJoin={() => void join()} />
        )}
      </KeyboardLift>
    </Screen>
  );
}
export type { Conv };

/** Shown instead of the message box while reading a public channel you haven't joined (Browse channels). */
function JoinBar({ name, busy, onJoin }: { name: string; busy: boolean; onJoin: () => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const label = name.replace(/^# /, "#");
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12), gap: 8 }}>
      <T size={13} tone="text2" style={{ textAlign: "center" }}>You’re reading {label}. Join to post and get its notifications.</T>
      <Btn kind="p" height={46} size={16} label={`Join ${label}`} busy={busy} onPress={onJoin} />
    </View>
  );
}
