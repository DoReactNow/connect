import { RealtimeEvent } from "@connect/shared";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Icon } from "@/components/icon";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { deviceTz, fmtListWhen } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useRealtime } from "@/lib/realtime";
import { useApi } from "@/lib/use-api";

type Thread = { rootId: string; conversationId: string; conversationName: string; body: string; newCount: number; authors: { id: string; name: string }[]; lastReplyAt: string };

/** Threads I follow with new replies (website: Chats → Threads, Home → Threads you follow). Amit 2026-12-09: parity. */
export default function Threads() {
  const c = useTheme();
  const t = useT();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ threads: Thread[] }>("/api/chat/threads");
  useRealtime(RealtimeEvent.ChatMessage, () => void refresh());
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t("threadsInbox.title"), headerBackTitle: t("tabs.chats") }} />
      <FlatList keyboardShouldPersistTaps="handled"
        data={data?.threads ?? []}
        keyExtractor={(x) => x.rootId}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />}
        ListEmptyComponent={loading && !data ? <ListSkeleton rows={4} label={t("threadsInbox.title")} /> : error && !data ? <Empty title={t("threadsInbox.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /> : <Empty title={t("threadsInbox.none")} body={t("threadsInbox.noneBody")} />}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: 16 }} />}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/thread/[id]", params: { id: item.rootId } })} style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? c.hover : "transparent" })}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Icon name="thread" size={18} color={c.brandText} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <T size={13} weight="700" tone="text2" style={{ flex: 1 }} numberOfLines={1}>{item.conversationName}</T>
                <T size={12} tone="muted">{fmtListWhen(item.lastReplyAt, deviceTz())}</T>
              </View>
              <T size={15} numberOfLines={2}>{item.body}</T>
              {item.newCount > 0 ? (
                <T size={13} weight="700" tone="brandText" numberOfLines={1}>{t("threadsInbox.newReplies", { count: item.newCount, names: item.authors.map((a) => a.name.split(" ")[0]).join(", ") })}</T>
              ) : null}
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}
