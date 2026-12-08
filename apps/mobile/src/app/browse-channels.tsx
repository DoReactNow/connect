import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { Fab, Pill } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useCan, useMe } from "@/lib/me";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";

type Channel = { id: string; name: string | null; topic: string | null; members: number; joined: boolean };

/** Browse channels (same list as the website's Browse channels): open one to read it, then Join to post. */
export default function BrowseChannels() {
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const can = useCan(); // Settings → Roles (2026-12-09)
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ channels: Channel[] }>("/api/chat/channels");
  useFocusEffect(useCallback(() => void refresh(), [refresh])); // joined / left a channel → the "Joined" pill updates
  const [q, setQ] = useState("");
  const shown = useMemo(() => (data?.channels ?? []).filter((ch) => !q.trim() || `${ch.name} ${ch.topic ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())), [data, q]);
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chats.browseChannels"), headerBackTitle: t("common.back") }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t("chats.searchChannels")} placeholderTextColor={c.muted} accessibilityLabel={t("chats.searchChannels")} autoCorrect={false} autoCapitalize="none" style={{ flex: 1, fontSize: 15, color: c.text }} />
        </View>
        <T size={13} tone="text2" style={{ marginTop: 8 }}>{t("chats.browseIntro", { org: me?.org.name ?? t("chats.yourOrg") })}</T>
      </View>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 140 }}>
        {shown.map((ch) => (
          <Pressable key={ch.id} accessibilityRole="button" accessibilityLabel={`${t("chats.channelA11y", { name: ch.name, members: t("common.members", { count: ch.members }) })}${ch.joined ? t("chats.joinedA11y") : ""}`}
            onPress={() => router.push({ pathname: "/chat/[id]", params: { id: ch.id, title: `# ${ch.name}`, members: String(ch.members) } })}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
              <Icon name="hash" size={20} color={c.brandText} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={16} weight="600" numberOfLines={1}>{ch.name}</T>
              <T size={13} tone="text2" numberOfLines={1}>{ch.topic ? `${t("common.members", { count: ch.members })} · ${ch.topic}` : t("common.members", { count: ch.members })}</T>
            </View>
            {ch.joined ? <Pill label={t("chats.joined")} tone="success" /> : null}
          </Pressable>
        ))}
        {loading && !data ? <ListSkeleton rows={6} avatar={42} label={t("chats.loadingChannels")} /> : null}
        {!loading && !shown.length && (error && !data ? <Empty title={t("chats.couldntLoadChannels")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /> : <Empty title={q ? t("chats.noChannelsMatch") : t("chats.noPublicChannels")} />)}
      </ScrollView>
      {can("create_channels") && <Fab icon="plus" label={t("chats.newChannel")}
 extended bottom={32} onPress={() => router.push("/new-channel")} />}
    </Screen>
  );
}
