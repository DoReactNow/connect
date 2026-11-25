import type { ChatMessagePayload } from "@connect/shared";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { plainLine } from "@/components/chat/message-text";
import { Icon } from "@/components/icon";
import { Avatar } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { toggleSaved } from "@/lib/chat-extras";
import { fmtDateTime } from "@/lib/dates";
import { useMe, usePeople } from "@/lib/me";
import { useApi } from "@/lib/use-api";

type Item = { message: ChatMessagePayload; conversation: { id: string; name: string | null; kind: string } };

/** Saved messages (long-press → Save for later), newest first. Same list as the website's Saved filter. */
export default function Saved() {
  const c = useTheme();
  const { me } = useMe();
  const people = usePeople();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ items: Item[] }>("/api/chat/saved");
  useFocusEffect(useCallback(() => void refresh(), [refresh])); // removed from Saved inside a chat → gone here too
  const [removed, setRemoved] = useState<string[]>([]);
  const items = (data?.items ?? []).filter((x) => !removed.includes(x.message.id));
  const where = (cv: Item["conversation"]) => (cv.kind === "channel" || cv.kind === "private" ? `#${cv.name}` : "Direct message");
  const open = ({ message: m, conversation: cv }: Item) => {
    if (m.threadRootId) router.push({ pathname: "/thread/[id]", params: { id: m.threadRootId } });
    else router.push({ pathname: "/chat/[id]", params: { id: cv.id, m: m.id, ...(cv.kind === "channel" || cv.kind === "private" ? { title: `# ${cv.name}` } : {}) } });
  };
  const remove = (id: string) =>
    void toggleSaved(id)
      .then(() => setRemoved((r) => [...r, id]))
      .catch((e: unknown) => Alert.alert("Couldn't remove it", e instanceof Error ? e.message : "Try again"));
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: "Saved messages", headerBackTitle: "Chats" }} />
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} contentContainerStyle={{ paddingBottom: 40 }}>
        {items.map((it) => {
          const m = it.message;
          const text = plainLine(m.body, people.name) || (m.attachments.length ? `📎 ${m.attachments.map((a) => a.name).join(", ")}` : "Message");
          return (
            <Pressable key={m.id} onPress={() => open(it)} accessibilityRole="button" accessibilityLabel={`${people.name(m.authorId)} in ${where(it.conversation)}: ${text}`}
              style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
              <Avatar id={m.authorId} name={people.name(m.authorId)} size={36} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                  <T size={14} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{m.authorId === me?.user.id ? "You" : people.name(m.authorId)}</T>
                  <T size={12} tone="muted" numberOfLines={1} style={{ flex: 1 }}>{where(it.conversation)}</T>
                  <T size={12} tone="muted">{fmtDateTime(m.createdAt, { day: "numeric", month: "short" })}</T>
                </View>
                <T size={14} tone="text2" numberOfLines={3}>{text}</T>
              </View>
              <Pressable onPress={() => remove(m.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove from saved" style={{ padding: 6, alignSelf: "center" }}>
                <Icon name="x" size={18} color={c.muted} />
              </Pressable>
            </Pressable>
          );
        })}
        {loading && !data ? <ListSkeleton rows={5} avatar={36} label="Loading saved messages" /> : null}
        {!loading && !items.length && (error && !data ? <Empty title="Couldn't load saved messages" body={error} action={{ label: "Try again", onPress: () => void reload() }} /> : <Empty title="Nothing saved yet" body="Long-press a message → Save for later." />)}
      </ScrollView>
    </Screen>
  );
}
