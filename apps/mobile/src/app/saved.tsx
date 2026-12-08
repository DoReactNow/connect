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
import { openChatAt } from "@/lib/open-url";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";

type Item = { message: ChatMessagePayload; conversation: { id: string; name: string | null; kind: string } };

/** Saved messages (long-press → Save for later), newest first. Same list as the website's Saved filter. */
export default function Saved() {
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const people = usePeople();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ items: Item[] }>("/api/chat/saved");
  useFocusEffect(useCallback(() => void refresh(), [refresh])); // removed from Saved inside a chat → gone here too
  const [removed, setRemoved] = useState<string[]>([]);
  const items = (data?.items ?? []).filter((x) => !removed.includes(x.message.id));
  const where = (cv: Item["conversation"]) => (cv.kind === "channel" || cv.kind === "private" ? `#${cv.name}` : t("thread.directMessage"));
  const open = ({ message: m, conversation: cv }: Item) => {
    if (m.threadRootId) router.push({ pathname: "/thread/[id]", params: { id: m.threadRootId } });
    else openChatAt(cv.id, m.id, cv.kind === "channel" || cv.kind === "private" ? { title: `# ${cv.name}` } : {}, m.seq); // scrolled to it, highlighted
  };
  const remove = (id: string) =>
    void toggleSaved(id)
      .then(() => setRemoved((r) => [...r, id]))
      .catch((e: unknown) => Alert.alert(t("chat.couldntRemove"), e instanceof Error ? e.message : t("common.tryAgain")));
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chats.savedMessages"), headerBackTitle: t("tabs.chats") }} />
      <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} contentContainerStyle={{ paddingBottom: 40 }}>
        {items.map((it) => {
          const m = it.message;
          const text = plainLine(m.body, people.name) || (m.attachments.length ? `📎 ${m.attachments.map((a) => a.name).join(", ")}` : t("chat.message"));
          return (
            <Pressable key={m.id} onPress={() => open(it)} accessibilityRole="button" accessibilityLabel={t("chat.hitA11y", { name: people.name(m.authorId), chat: where(it.conversation), text })}
              style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
              <Avatar id={m.authorId} name={people.name(m.authorId)} size={36} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                  <T size={14} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{m.authorId === me?.user.id ? t("common.you") : people.name(m.authorId)}</T>
                  <T size={12} tone="muted" numberOfLines={1} style={{ flex: 1 }}>{where(it.conversation)}</T>
                  <T size={12} tone="muted">{fmtDateTime(m.createdAt, { day: "numeric", month: "short" })}</T>
                </View>
                <T size={14} tone="text2" numberOfLines={3}>{text}</T>
              </View>
              <Pressable onPress={() => remove(m.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("messageMenu.removeSaved")} style={{ padding: 6, alignSelf: "center" }}>
                <Icon name="x" size={18} color={c.muted} />
              </Pressable>
            </Pressable>
          );
        })}
        {loading && !data ? <ListSkeleton rows={5} avatar={36} label={t("chat.loadingSaved")} /> : null}
        {!loading && !items.length && (error && !data ? <Empty title={t("chat.couldntLoadSaved")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /> : <Empty title={t("chat.nothingSaved")} body={t("chat.nothingSavedBody")} />)}

      </ScrollView>
    </Screen>
  );
}
