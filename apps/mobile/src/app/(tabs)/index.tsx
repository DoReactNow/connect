import { FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useApi } from "@/lib/use-api";

type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; unread: number; last_body: string | null; last_author: string | null; last_message_at: string | null; member_ids: string[] | null };
type Person = { id: string; name: string };

const plain = (b: string | null) => (b ?? "").replace(/<@[^>]+>/g, "@someone").replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim();

/** Chats (4.1 shell — opening a conversation comes in 4.3). */
export default function Chats() {
  const c = useTheme();
  const { data, loading, reload, error } = useApi<{ conversations: Conv[] }>("/api/chat/conversations");
  const dir = useApi<{ people: Person[]; me?: { id: string } }>("/api/tasks/meta");
  const names = new Map((dir.data?.people ?? []).map((p) => [p.id, p.name]));
  const me = dir.data?.me?.id;
  const title = (cv: Conv) =>
    cv.kind === "channel" ? `# ${cv.name}` : cv.kind === "private" ? `🔒 ${cv.name}` : (cv.member_ids ?? []).filter((id) => id !== me).map((id) => names.get(id) ?? "Someone").join(", ") || "Note to self";
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <T size={30} weight="700" style={{ paddingHorizontal: Spacing.four, paddingVertical: Spacing.two }}>Chats</T>
        <FlatList
          data={data?.conversations ?? []}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
          ListEmptyComponent={!loading ? <Empty title={error ? "Couldn't load chats" : "No conversations yet"} body={error ?? undefined} /> : undefined}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: Spacing.four }} />}
          renderItem={({ item }) => (
            <View accessible accessibilityLabel={`${title(item)}${item.unread ? `, ${item.unread} unread` : ""}`} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: Spacing.three }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight={item.unread ? "700" : "600"} numberOfLines={1}>{title(item)}</T>
                <T tone="text2" size={14} numberOfLines={1}>{item.last_author ? `${item.last_author === me ? "You" : (names.get(item.last_author) ?? "Someone").split(" ")[0]}: ` : ""}{plain(item.last_body) || "No messages yet"}</T>
              </View>
              {item.unread > 0 && (
                <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
                  <T size={12} weight="700" style={{ color: c.onBrand }}>{item.unread}</T>
                </View>
              )}
            </View>
          )}
        />
      </SafeAreaView>
    </Screen>
  );
}
