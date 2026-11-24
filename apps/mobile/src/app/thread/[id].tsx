import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { Composer } from "@/components/chat/composer";
import { MessageRow, TypingLine } from "@/components/chat/message";
import { messageMenu } from "@/components/chat/message-actions";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime, useTyping } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";

/**
 * Thread (design MThread): header "Thread" with the #channel under it, the first message on white, "N replies",
 * then the replies as bubbles; typing line; compact "Reply…" composer.
 * (The board's Following toggle and "Also send to #channel" aren't built: Connect has no API for them yet.)
 */
export default function Thread() {
  const { id, channel } = useLocalSearchParams<{ id: string; channel?: string }>();
  const c = useTheme();
  const { me } = useMe();
  const uid = me?.user.id;
  const people = usePeople();
  const presenceOf = usePresence();
  const [root, setRoot] = useState<ChatMessagePayload | null>(null);
  const [replies, setReplies] = useState<ChatMessagePayload[]>([]);
  const [editing, setEditing] = useState<ChatMessagePayload | null>(null);
  const [where, setWhere] = useState<string | null>(channel ?? null);
  const { typingIds, ping } = useTyping(root?.conversationId, uid, id);
  useEffect(() => {
    void api<{ root: ChatMessagePayload; replies: ChatMessagePayload[] }>(`/api/chat/threads/${id}`).then((r) => {
      setRoot(r.root);
      setReplies(r.replies);
    });
  }, [id]);
  // Opened from a notification: look up the channel name for the subtitle.
  useEffect(() => {
    if (where || !root) return;
    void api<{ conversations: { id: string; kind: string; name: string | null }[] }>("/api/chat/conversations").then((r) => {
      const cv = r.conversations.find((x) => x.id === root.conversationId);
      if (cv) setWhere(cv.kind === "channel" || cv.kind === "private" ? `# ${cv.name}` : "Direct message");
    }).catch(() => {});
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
  const isAdmin = ["owner", "admin"].includes(me?.role ?? "");
  const isChannel = (where ?? "").startsWith("#");
  const menu = (m: ChatMessagePayload) => messageMenu(m, { me: uid, isAdmin, name: people.name, inThread: true, channel: isChannel, onEdit: setEditing });
  const react = (m: ChatMessagePayload, e: string) => void rpc("chat.react", m.id, e).catch(() => {});
  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Thread",
          headerTitle: () => (
            <View style={{ alignItems: Platform.OS === "ios" ? "center" : "flex-start" }}>
              <T size={17} weight="700">Thread</T>
              {where ? <T size={12} tone="text2" numberOfLines={1}>{where.replace(/^# /, "#")}</T> : null}
            </View>
          ),
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
        <FlatList
          data={replies}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingBottom: 10 }}
          ListHeaderComponent={root ? (
            <View>
              <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.border, paddingTop: 4, paddingBottom: 10 }}>
                <MessageRow m={root} me={uid} name={people.name} presence={root.authorId ? presenceOf(root.authorId) : null} onReact={react} onLongPress={menu} />
              </View>
              <T tone="text2" size={13} weight="700" style={{ paddingHorizontal: 16, paddingTop: 10 }}>{replies.length} {replies.length === 1 ? "reply" : "replies"}</T>
            </View>
          ) : undefined}
          ListFooterComponent={<TypingLine names={typingIds.map((u) => people.name(u).split(" ")[0]!)} />}
          renderItem={({ item, index }) => {
            const prev = replies[index - 1];
            const compact = !!prev && prev.authorId === item.authorId && new Date(item.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
            return <MessageRow m={item} me={uid} name={people.name} compact={compact} presence={item.authorId ? presenceOf(item.authorId) : null} onReact={react} onLongPress={menu} />;
          }}
        />
        {root && (
          <Composer
            key={editing?.id ?? "new"}
            conversationId={root.conversationId}
            placeholder="Reply…"
            editing={editing}
            allowTask={false}
            onTyping={ping}
            onCancelEdit={() => setEditing(null)}
            onSend={async (body, attachmentIds) => {
              if (editing) {
                await rpc("chat.edit", editing.id, body);
                setEditing(null);
              } else await rpc("chat.send", { conversationId: root.conversationId, body, attachmentIds, threadRootId: root.id, clientId: `t${Date.now()}` });
            }}
          />
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}
