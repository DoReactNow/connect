import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useNetworkState } from "expo-network";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Composer } from "@/components/chat/composer";
import { MessageRow, TypingLine } from "@/components/chat/message";
import { QueuedRow, queuedMenu } from "@/components/chat/queued-row";
import { Icon } from "@/components/icon";
import { Chip } from "@/components/kit";
import { messageMenu } from "@/components/chat/message-actions";
import { pickEmoji } from "@/lib/emoji-pick";
import { mobileQuotePreview } from "@/lib/message-menu-helper";
import { ChatSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useCan, useMe, usePeople } from "@/lib/me";
import { canRetry, retryPause } from "@/lib/use-api";
import { delivered, enqueue, isOfflineError, onQueuedSent, useOutbox, type Outgoing } from "@/lib/outbox";
import { usePresence, useRealtime, useTyping } from "@/lib/realtime";
import { onResync } from "@/lib/resync";
import { clearActiveNotificationTarget, dismissThreadPush, setActiveNotificationTarget } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { KeyboardLift } from "@/components/keyboard-lift";
import { useT } from "@/lib/i18n";

type ThreadPage = { root: ChatMessagePayload; replies: ChatMessagePayload[]; following?: boolean };
type Row = { k: string; type: "msg"; m: ChatMessagePayload; compact: boolean } | { k: string; type: "pending"; o: Outgoing };
/** A send with no answer after this long shows as "Waiting for connection…" (same as the chat screen). */
const SEND_WAIT = 10_000;

/** Add or replace one reply (matched by id, or by clientId for my own reply arriving from the server). */
function upsertIn(list: ChatMessagePayload[], m: ChatMessagePayload) {
  const i = list.findIndex((x) => x.id === m.id || (!!m.clientId && x.clientId === m.clientId));
  if (i >= 0) return list.map((x, j) => (j === i ? m : x));
  return [...list, m].sort((a, b) => a.seq - b.seq);
}

/**
 * Thread (design MThread): header "Thread" with the #channel under it, the first message on white, "N replies",
 * then the replies as bubbles; typing line; "Also send to #channel" checkbox and a compact "Reply…" composer.
 * Header "Following" chip = the web thread panel's Follow toggle (thread_follows): new replies notify you.
 * QA 2026-12-10: works like a chat — upside-down list that opens at the newest reply and keeps new ones in view,
 * catch-up after the phone slept, and replies written offline wait in the send queue instead of getting lost.
 */
export default function Thread() {
  const { id, channel } = useLocalSearchParams<{ id: string; channel?: string }>();
  const c = useTheme();
  const t = useT();
  const { me, reload: reloadMe } = useMe();
  const can = useCan(); // Settings → Roles (2026-12-09)
  const uid = me?.user.id;
  const people = usePeople();
  const presenceOf = usePresence();
  const [root, setRoot] = useState<ChatMessagePayload | null>(null);
  const [replies, setReplies] = useState<ChatMessagePayload[]>([]);
  const [editing, setEditing] = useState<ChatMessagePayload | null>(null);
  const [quoting, setQuoting] = useState<ChatMessagePayload | null>(null);
  const [where, setWhere] = useState<string | null>(channel ?? null);
  const [following, setFollowing] = useState<boolean | null>(null);
  const [alsoSend, setAlsoSend] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const tries = useRef(0);
  const { typingIds, ping } = useTyping(root?.conversationId, uid, id);
  const upsert = useCallback((m: ChatMessagePayload) => setReplies((l) => upsertIn(l, m)), []);
  const apply = useCallback((r: ThreadPage, replace: boolean) => {
    setRoot(r.root);
    // A catch-up keeps what's on screen and adds / updates what the server has
    setReplies((l) => (replace ? r.replies : r.replies.reduce(upsertIn, l)));
    if (r.following != null) setFollowing(r.following);
    setLoadError(null);
    void dismissThreadPush(id);
  }, [id]);
  useEffect(() => {
    let current = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    void api<ThreadPage>(`/api/chat/threads/${id}`)
      .then((r) => current && apply(r, true))
      .catch((e: unknown) => {
        if (!current) return;
        setLoadError(e instanceof Error && !/not found|deleted or moved/i.test(e.message) ? e.message : t("thread.gone"));
        if (canRetry(e)) retry = setTimeout(() => setAttempt((n) => n + 1), retryPause(tries.current++)); // fills in by itself
      });
    return () => {
      current = false;
      clearTimeout(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);
  // Phone woke up / connection came back: fetch what was said meanwhile
  useEffect(() => onResync(() => void api<ThreadPage>(`/api/chat/threads/${id}`).then((r) => apply(r, false)).catch(() => {})), [id, apply]);
  const rootConvId = root?.conversationId;
  useFocusEffect(
    useCallback(() => {
      if (!rootConvId || !id) return;
      setActiveNotificationTarget({ conversationId: rootConvId, threadRootId: id });
      return () => clearActiveNotificationTarget({ conversationId: rootConvId, threadRootId: id });
    }, [rootConvId, id]),
  );
  // Opened from a notification: look up the channel name for the subtitle.
  useEffect(() => {
    if (where || !root) return;
    void api<{ conversations: { id: string; kind: string; name: string | null }[] }>("/api/chat/conversations").then((r) => {
      const cv = r.conversations.find((x) => x.id === root.conversationId);
      if (cv) setWhere(cv.kind === "channel" || cv.kind === "private" ? `# ${cv.name}` : t("thread.directMessage"));
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where, root]);
  useRealtime<ChatMessagePayload>(RealtimeEvent.ChatMessage, (m) => {
    if (m.id === id) setRoot(m);
    if (m.threadRootId !== id) return;
    upsert(m);
  });
  useRealtime<{ messageId: string; reactions: ChatMessagePayload["reactions"] }>(RealtimeEvent.ChatReactions, (p) => {
    setReplies((l) => l.map((x) => (x.id === p.messageId ? { ...x, reactions: p.reactions } : x)));
    setRoot((r) => (r && r.id === p.messageId ? { ...r, reactions: p.reactions } : r));
  });
  useRealtime<{ id: string }>(RealtimeEvent.ChatMessageDeleted, (p) => {
    setReplies((l) => l.map((x) => (x.id === p.id ? { ...x, deletedAt: new Date().toISOString(), body: "" } : x)));
  });

  // Replies written offline wait here and go out by themselves when the connection is back
  const net = useNetworkState();
  const queued = useOutbox(rootConvId, id);
  useEffect(() => onQueuedSent((m) => m.threadRootId === id && upsert(m)), [id, upsert]);
  useEffect(() => {
    queued.forEach((o) => replies.some((x) => x.clientId === o.clientId) && delivered(o.clientId)); // the live echo got here first
  }, [queued, replies]);

  // Upside down (like the chat): row 0 is the newest reply and sits just above the message box, so the thread opens
  // at the newest reply and new ones stay in view (also with the keyboard open). "Bottom" is scroll position 0.
  const listRef = useRef<FlatList<Row>>(null);
  const nearBottom = useRef(true);
  const toBottom = (animated = false) => listRef.current?.scrollToOffset({ offset: 0, animated });
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    nearBottom.current = e.nativeEvent.contentOffset.y < 120;
  };
  const rows = useMemo(() => {
    const out: Row[] = replies.map((m, i) => {
      const prev = replies[i - 1];
      const compact = !!prev && prev.authorId === m.authorId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
      return { k: m.id, type: "msg", m, compact };
    });
    const sent = new Set(replies.map((m) => m.clientId).filter(Boolean));
    queued.forEach((o) => !sent.has(o.clientId) && out.push({ k: `q-${o.clientId}`, type: "pending", o }));
    return out.reverse();
  }, [replies, queued]);

  const isAdmin = can("delete_any_message"); // Settings → Roles: delete other people's messages (2026-12-09)
  const isChannel = (where ?? "").startsWith("#");
  const menu = (m: ChatMessagePayload) => messageMenu(m, { me: uid, isAdmin, name: people.name, inThread: true, channel: isChannel, onEdit: setEditing, onQuote: setQuoting, onMarkedUnread: () => router.back(), onBlocked: reloadMe });
  const react = (m: ChatMessagePayload, e: string) => void rpc("chat.react", m.id, e).catch(() => {});
  const toggleFollow = () => {
    if (following === null) return;
    const next = !following;
    setFollowing(next);
    rpc("chat.followThread", id, next).catch(() => setFollowing(!next));
  };
  // Same wording as the web: the channel's name, or "the conversation" in a DM / group
  const alsoLabel = where ? (isChannel ? where.replace(/^# /, "#") : t("thread.theConversation")) : null;

  const send = async (body: string, attachmentIds: string[]) => {
    if (!root) return;
    if (editing) {
      const edited = await rpc<ChatMessagePayload>("chat.edit", editing.id, body);
      if (edited && edited.id) {
        if (edited.id === root.id) setRoot(edited);
        else upsert(edited);
      }
      setEditing(null);
      return;
    }
    nearBottom.current = true;
    toBottom(true);
    // One clientId per reply, kept through retries and the send queue: a reply that did reach the server isn't
    // posted twice when the answer got lost.
    const msg = {
      conversationId: root.conversationId, body, attachmentIds, threadRootId: root.id, quoteId: quoting?.id ?? null,
      clientId: `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`, alsoToChannel: alsoSend && !!alsoLabel,
    };
    const sentOk = () => {
      setQuoting(null);
      setAlsoSend(false);
      if (following === false) setFollowing(true); // replying follows the thread (as on the web)
    };
    const queue = (inFlight?: Promise<ChatMessagePayload>) => {
      enqueue(msg, inFlight);
      sentOk();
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
    sentOk();
    if (r && r.id) upsert(r); // shows at once, even if the live update is slow or the connection dropped
  };

  const rootBlock = root ? (
    <View>
      <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.border, paddingTop: 4, paddingBottom: 10 }}>
        <MessageRow m={root} me={uid} name={people.name} presence={root.authorId ? presenceOf(root.authorId) : null} onReact={react} onAddReaction={(x) => pickEmoji(t("messageMenu.react"), (e) => void react(x, e), { custom: true })} onQuote={setQuoting} onLongPress={menu} />
      </View>
      <T tone="text2" size={13} weight="700" style={{ paddingHorizontal: 16, paddingTop: 10 }}>{t("chat.replies", { count: replies.length })}</T>
    </View>
  ) : undefined;
  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t("thread.title"),
          headerTitle: () => (
            <View style={{ alignItems: Platform.OS === "ios" ? "center" : "flex-start" }}>
              <T size={17} weight="700">{t("thread.title")}</T>
              {where ? <T size={12} tone="text2" numberOfLines={1}>{where.replace(/^# /, "#")}</T> : null}
            </View>
          ),
          headerRight: following === null ? undefined : () => <Chip label={following ? t("thread.following") : t("thread.follow")} icon="bell" on={following} onPress={toggleFollow} />,
        }}
      />
      <KeyboardLift iosOffset={100} insetInside>
        {!root && loadError ? (
          <Empty title={t("thread.couldntOpen")} body={loadError} action={{ label: t("common.tryAgain"), onPress: () => setAttempt((n) => n + 1) }} />
        ) : (
          <FlatList keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
            ref={listRef}
            inverted
            data={rows}
            keyExtractor={(x) => x.k}
            onScroll={onScroll}
            scrollEventThrottle={100}
            onContentSizeChange={() => {
              if (nearBottom.current) toBottom(); // a new reply while at the bottom: keep it in view
            }}
            // Upside down: the header is at the bottom (typing line), the footer at the top (the first message)
            contentContainerStyle={{ paddingTop: 10 }}
            ListHeaderComponent={<TypingLine names={typingIds.map((u) => people.name(u).split(" ")[0]!)} />}
            ListFooterComponent={rootBlock ?? <ChatSkeleton label={t("common.loading")} />}
            renderItem={({ item }) =>
              item.type === "pending" ? (
                <QueuedRow o={item.o} me={uid} name={people.name} onPress={() => queuedMenu(item.o)} />
              ) : (
                <MessageRow m={item.m} me={uid} name={people.name} compact={item.compact} presence={item.m.authorId ? presenceOf(item.m.authorId) : null} onReact={react} onAddReaction={(x) => pickEmoji(t("messageMenu.react"), (e) => void react(x, e), { custom: true })} onQuote={setQuoting} onLongPress={menu} />
              )
            }
          />
        )}
        {root && !editing && alsoLabel ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: alsoSend }} onPress={() => setAlsoSend((v) => !v)}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 8, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
            <View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: alsoSend ? 0 : 1.5, borderColor: c.border2, backgroundColor: alsoSend ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
              {alsoSend ? <Icon name="check" size={12} color={c.onBrand} strokeWidth={2.6} /> : null}
            </View>
            <T size={13} tone="text2" numberOfLines={1} style={{ flexShrink: 1 }}>{t("thread.alsoSendTo")}<T size={13} weight="600">{alsoLabel}</T></T>
          </Pressable>
        ) : null}
        {root && (
          <Composer
            key={editing?.id ?? "new"}
            conversationId={root.conversationId}
            threadRootId={root.id}
            placeholder={t("thread.replyPlaceholder")}
            editing={editing}
            allowTask={false}
            onTyping={ping}
            onCancelEdit={() => setEditing(null)}
            quote={quoting ? { author: quoting.authorId ? people.name(quoting.authorId) : t("common.bot"), text: mobileQuotePreview(quoting, people.name) } : null}
            onCancelQuote={() => setQuoting(null)}
            onSend={send}
          />
        )}
      </KeyboardLift>
    </Screen>
  );
}
