import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Platform, Pressable, View } from "react-native";
import { Composer } from "@/components/chat/composer";
import { MessageRow, TypingLine } from "@/components/chat/message";
import { Icon } from "@/components/icon";
import { Chip } from "@/components/kit";
import { messageMenu } from "@/components/chat/message-actions";
import { pickEmoji } from "@/lib/emoji-pick";
import { mobileQuotePreview } from "@/lib/message-menu-helper";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useCan, useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime, useTyping } from "@/lib/realtime";
import { clearActiveNotificationTarget, dismissThreadPush, setActiveNotificationTarget } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { KeyboardLift } from "@/components/keyboard-lift";
import { useT } from "@/lib/i18n";


/**
 * Thread (design MThread): header "Thread" with the #channel under it, the first message on white, "N replies",
 * then the replies as bubbles; typing line; "Also send to #channel" checkbox and a compact "Reply…" composer.
 * Header "Following" chip = the web thread panel's Follow toggle (thread_follows): new replies notify you.
 */
export default function Thread() {
  const { id, channel } = useLocalSearchParams<{ id: string; channel?: string }>();
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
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
  const { typingIds, ping } = useTyping(root?.conversationId, uid, id);
  useEffect(() => {
    void api<{ root: ChatMessagePayload; replies: ChatMessagePayload[]; following?: boolean }>(`/api/chat/threads/${id}`).then((r) => {
      setRoot(r.root);
      setReplies(r.replies);
      setFollowing(r.following ?? null);
      setLoadError(null);
      void dismissThreadPush(id);
    }).catch((e: unknown) => setLoadError(e instanceof Error && !/not found|deleted or moved/i.test(e.message) ? e.message : t("thread.gone")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);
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
    setReplies((l) => (l.some((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId)) ? l.map((x) => (x.id === m.id || (m.clientId && x.clientId === m.clientId) ? m : x)) : [...l, m]));
  });
  useRealtime<{ messageId: string; reactions: ChatMessagePayload["reactions"] }>(RealtimeEvent.ChatReactions, (p) => {
    setReplies((l) => l.map((x) => (x.id === p.messageId ? { ...x, reactions: p.reactions } : x)));
    setRoot((r) => (r && r.id === p.messageId ? { ...r, reactions: p.reactions } : r));
  });
  useRealtime<{ id: string }>(RealtimeEvent.ChatMessageDeleted, (p) => {
    setReplies((l) => l.map((x) => (x.id === p.id ? { ...x, deletedAt: new Date().toISOString(), body: "" } : x)));
  });
  const isAdmin = can("delete_any_message"); // Settings → Roles: delete other people's messages (2026-12-09)
  const isChannel = (where ?? "").startsWith("#");
  const menu = (m: ChatMessagePayload) => messageMenu(m, { me: uid, isAdmin, name: people.name, inThread: true, channel: isChannel, onEdit: setEditing, onQuote: setQuoting, onMarkedUnread: () => router.back() });
  const react = (m: ChatMessagePayload, e: string) => void rpc("chat.react", m.id, e).catch(() => {});
  const toggleFollow = () => {
    if (following === null) return;
    const next = !following;
    setFollowing(next);
    rpc("chat.followThread", id, next).catch(() => setFollowing(!next));
  };
  // Same wording as the web: the channel's name, or "the conversation" in a DM / group
  const alsoLabel = where ? (isChannel ? where.replace(/^# /, "#") : t("thread.theConversation")) : null;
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
        <FlatList keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          data={replies}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingBottom: 10 }}
          ListEmptyComponent={!root && loadError ? <Empty title={t("thread.couldntOpen")} body={loadError} action={{ label: t("common.tryAgain"), onPress: () => setAttempt((n) => n + 1) }} /> : undefined}
          ListHeaderComponent={root ? (
            <View>
              <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.border, paddingTop: 4, paddingBottom: 10 }}>
                <MessageRow m={root} me={uid} name={people.name} presence={root.authorId ? presenceOf(root.authorId) : null} onReact={react} onAddReaction={(x) => pickEmoji(t("messageMenu.react"), (e) => void react(x, e), { custom: true })} onQuote={setQuoting} onLongPress={menu} />
              </View>
              <T tone="text2" size={13} weight="700" style={{ paddingHorizontal: 16, paddingTop: 10 }}>{t("chat.replies", { count: replies.length })}</T>
            </View>
          ) : undefined}
          ListFooterComponent={<TypingLine names={typingIds.map((u) => people.name(u).split(" ")[0]!)} />}
          renderItem={({ item, index }) => {
            const prev = replies[index - 1];
            const compact = !!prev && prev.authorId === item.authorId && new Date(item.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
            return <MessageRow m={item} me={uid} name={people.name} compact={compact} presence={item.authorId ? presenceOf(item.authorId) : null} onReact={react} onAddReaction={(x) => pickEmoji(t("messageMenu.react"), (e) => void react(x, e), { custom: true })} onQuote={setQuoting} onLongPress={menu} />;
          }}
        />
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
            onSend={async (body, attachmentIds) => {
              if (editing) {
                await rpc("chat.edit", editing.id, body);
                setEditing(null);
              } else {
                const also = alsoSend && !!alsoLabel;
                await rpc("chat.send", { conversationId: root.conversationId, body, attachmentIds, threadRootId: root.id, clientId: `t${Date.now()}`, alsoToChannel: also, quoteId: quoting?.id ?? null });
                setQuoting(null);
                setAlsoSend(false);
                if (following === false) setFollowing(true); // replying follows the thread (as on the web)
              }
            }}
          />
        )}
      </KeyboardLift>
    </Screen>
  );
}
