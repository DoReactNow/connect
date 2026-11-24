import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; unread: number; muted: boolean; last_body: string | null; last_author: string | null; last_message_at: string | null; member_ids: string[] | null };
const plain = (b: string | null, name: (id: string) => string) => (b ?? "").replace(/<@([^>]+)>/g, (_, id: string) => `@${name(id)}`).replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim();

/** Chats (design MChats). */
export default function Chats() {
  const c = useTheme();
  const { me } = useMe();
  const people = usePeople();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ conversations: Conv[] }>("/api/chat/conversations");
  useRealtime(RealtimeEvent.ChatMessage, () => void refresh());
  useRealtime(RealtimeEvent.ChatConversation, () => void refresh());
  useRealtime(RealtimeEvent.ChatRead, () => void refresh());
  const uid = me?.user.id;
  const title = (cv: Conv) =>
    cv.kind === "channel" ? `# ${cv.name}` : cv.kind === "private" ? `🔒 ${cv.name}` : (cv.member_ids ?? []).filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || "Note to self";
  const newDm = () =>
    showSheet(
      "New message to…",
      people.list.filter((p) => p.id !== uid && p.role !== "guest").map((p) => ({
        label: p.name,
        onPress: () => void rpc<{ id: string }>("chat.openDirect", [p.id]).then((r) => router.push({ pathname: "/chat/[id]", params: { id: r.id, title: p.name } })),
      })),
    );
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.four, paddingVertical: Spacing.two }}>
          <T size={30} weight="700" style={{ flex: 1 }}>Chats</T>
          <Pressable accessibilityRole="button" accessibilityLabel="New message" onPress={newDm} hitSlop={10}><T tone="brandText" weight="700" size={16}>New</T></Pressable>
        </View>
        <FlatList
          data={data?.conversations ?? []}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
          ListEmptyComponent={!loading ? <Empty title={error ? "Couldn't load chats" : "No conversations yet"} body={error ?? undefined} /> : undefined}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: Spacing.four }} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.id, title: title(item) } })}
              accessibilityRole="button"
              accessibilityLabel={`${title(item)}${item.unread ? `, ${item.unread} unread` : ""}`}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: Spacing.three, backgroundColor: pressed ? c.hover : "transparent" })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <T weight={item.unread ? "700" : "600"} numberOfLines={1}>{title(item)}{item.muted ? " 🔕" : ""}</T>
                <T tone="text2" size={14} numberOfLines={1}>{item.last_author ? `${item.last_author === uid ? "You" : people.name(item.last_author).split(" ")[0]}: ` : ""}{plain(item.last_body, people.name) || "No messages yet"}</T>
              </View>
              {item.unread > 0 && (
                <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: item.muted ? c.muted : c.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
                  <T size={12} weight="700" style={{ color: c.onBrand }}>{item.unread}</T>
                </View>
              )}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Screen>
  );
}
