import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { Composer } from "@/components/chat/composer";
import { MessageRow } from "@/components/chat/message";
import { messageMenu } from "@/components/chat/message-actions";
import { Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";

/** Thread (design MThread): the message and its replies. */
export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const { me } = useMe();
  const people = usePeople();
  const [root, setRoot] = useState<ChatMessagePayload | null>(null);
  const [replies, setReplies] = useState<ChatMessagePayload[]>([]);
  const [editing, setEditing] = useState<ChatMessagePayload | null>(null);
  useEffect(() => {
    void api<{ root: ChatMessagePayload; replies: ChatMessagePayload[] }>(`/api/chat/threads/${id}`).then((r) => {
      setRoot(r.root);
      setReplies(r.replies);
    });
  }, [id]);
  useRealtime<ChatMessagePayload>(RealtimeEvent.ChatMessage, (m) => {
    if (m.id === id) setRoot(m);
    if (m.threadRootId !== id) return;
    setReplies((l) => (l.some((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId)) ? l.map((x) => (x.id === m.id || (m.clientId && x.clientId === m.clientId) ? m : x)) : [...l, m]));
  });
  useRealtime<{ messageId: string; reactions: ChatMessagePayload["reactions"] }>(RealtimeEvent.ChatReactions, (p) => {
    setReplies((l) => l.map((x) => (x.id === p.messageId ? { ...x, reactions: p.reactions } : x)));
    setRoot((r) => (r && r.id === p.messageId ? { ...r, reactions: p.reactions } : r));
  });
  const isAdmin = ["owner", "admin"].includes(me?.role ?? "");
  const menu = (m: ChatMessagePayload) => messageMenu(m, { me: me?.user.id, isAdmin, name: people.name, inThread: true, onEdit: setEditing });
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "Thread" }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
        <FlatList
          data={replies}
          keyExtractor={(m) => m.id}
          ListHeaderComponent={root ? (
            <View style={{ borderBottomWidth: 1, borderColor: c.border, paddingBottom: Spacing.two, marginBottom: Spacing.two }}>
              <MessageRow m={root} me={me?.user.id} name={people.name} onLongPress={menu} />
              <T tone="muted" size={13} style={{ paddingHorizontal: Spacing.four }}>{replies.length} {replies.length === 1 ? "reply" : "replies"}</T>
            </View>
          ) : undefined}
          renderItem={({ item }) => <MessageRow m={item} me={me?.user.id} name={people.name} onLongPress={menu} />}
        />
        {root && (
          <Composer
            key={editing?.id ?? "new"}
            conversationId={root.conversationId}
            placeholder="Reply…"
            editing={editing}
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
