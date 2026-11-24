import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Composer } from "@/components/chat/composer";
import { MessageRow } from "@/components/chat/message";
import { messageMenu } from "@/components/chat/message-actions";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";

type Conv = { id: string; kind: string; name: string | null; member_ids: string[] | null };

/** A conversation (design MConversation): live messages, threads, long-press menu, attachments. */
export default function Conversation() {
  const { id, title, other } = useLocalSearchParams<{ id: string; title?: string; other?: string }>();
  const c = useTheme();
  const dot = usePresence()(other);
  const dotLabel = dot === "online" ? "Online" : dot === "away" ? "Away" : dot === "busy" ? "Do not disturb" : dot === "offline" ? "Offline" : null;
  const { me } = useMe();
  const people = usePeople();
  const [msgs, setMsgs] = useState<ChatMessagePayload[] | null>(null);
  const [editing, setEditing] = useState<ChatMessagePayload | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const done = useRef(false);
  const lastRead = useRef(0);

  const markRead = useCallback((list: ChatMessagePayload[]) => {
    const seq = list.reduce((m, x) => Math.max(m, x.seq), 0);
    if (seq > lastRead.current) {
      lastRead.current = seq;
      void rpc("chat.read", id, seq).catch(() => {});
    }
  }, [id]);

  useEffect(() => {
    void api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages`).then((r) => {
      setMsgs(r.messages);
      markRead(r.messages);
    }).catch(() => setMsgs([]));
  }, [id, markRead]);

  const upsert = (m: ChatMessagePayload) =>
    setMsgs((list) => {
      if (!list) return list;
      const i = list.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
      if (i >= 0) return list.map((x, j) => (j === i ? m : x));
      return [...list, m].sort((a, b) => a.seq - b.seq);
    });
  useRealtime<ChatMessagePayload>(RealtimeEvent.ChatMessage, (m) => {
    if (m.conversationId !== id || m.threadRootId) return;
    upsert(m);
    markRead([m]);
  });
  useRealtime<{ id: string; conversationId: string }>(RealtimeEvent.ChatMessageDeleted, (p) => {
    if (p.conversationId === id) setMsgs((l) => l?.map((x) => (x.id === p.id ? { ...x, deletedAt: new Date().toISOString(), body: "" } : x)) ?? l);
  });
  useRealtime<{ messageId: string; conversationId: string; reactions: ChatMessagePayload["reactions"] }>(RealtimeEvent.ChatReactions, (p) => {
    if (p.conversationId === id) setMsgs((l) => l?.map((x) => (x.id === p.messageId ? { ...x, reactions: p.reactions } : x)) ?? l);
  });

  const older = async () => {
    if (!msgs?.length || loadingOlder || done.current) return;
    setLoadingOlder(true);
    const r = await api<{ messages: ChatMessagePayload[] }>(`/api/chat/conversations/${id}/messages?before=${msgs[0]!.seq}`).catch(() => ({ messages: [] }));
    if (!r.messages.length) done.current = true;
    setMsgs((l) => [...r.messages, ...(l ?? [])]);
    setLoadingOlder(false);
  };

  // Normal (not inverted) list that starts at the newest message — inverted lists trip the iOS 26 edge blur.
  const data = useMemo(() => msgs ?? [], [msgs]);
  const listRef = useRef<FlatList<ChatMessagePayload>>(null);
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
    const r = await rpc<ChatMessagePayload>("chat.send", { conversationId: id, body, attachmentIds, clientId: `m${Date.now()}` });
    if (r && (r as ChatMessagePayload).id) upsert(r as ChatMessagePayload);
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: title ?? "Conversation",
          headerBackTitle: "Chats",
          // Direct messages: show whether the other person is around, with the same dot colours as their avatar.
          ...(dotLabel
            ? {
                headerTitle: () => (
                  <View style={{ alignItems: "center" }}>
                    <T size={16} weight="700" numberOfLines={1}>{title}</T>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot === "online" ? c.online : dot === "away" ? c.away : dot === "busy" ? c.busy : c.offline }} />
                      <T size={12} tone="text2">{dotLabel}</T>
                    </View>
                  </View>
                ),
              }
            : {}),
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
        <FlatList
          ref={listRef}
          data={data}
          keyExtractor={(m) => m.id}
          onScroll={onScroll}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (nearBottom.current) setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 60);
          }}
          contentContainerStyle={{ paddingBottom: 12 }}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onStartReached={() => void older()}
          onStartReachedThreshold={0.2}
          ListEmptyComponent={msgs ? <Empty title="No messages yet" body="Say hello 👋" /> : undefined}
          renderItem={({ item, index }) => {
            const prev = data[index - 1];
            const compact = !!prev && prev.authorId === item.authorId && prev.kind === "text" && item.kind === "text" && new Date(item.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
            return <MessageRow m={item} me={me?.user.id} name={people.name} compact={compact} onOpenThread={(m) => router.push(`/thread/${m.id}`)} onLongPress={(m) => messageMenu(m, { me: me?.user.id, isAdmin, name: people.name, onEdit: setEditing })} />;
          }}
        />
        <Composer key={editing?.id ?? "new"} conversationId={id} placeholder={title ? `Message ${title}` : "Message"} onSend={send} editing={editing} onCancelEdit={() => setEditing(null)} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
export type { Conv };
