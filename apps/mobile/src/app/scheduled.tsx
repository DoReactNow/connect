import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { MessageText } from "@/components/chat/message-text";
import { fromMentions, toMentions, toTeamMentions } from "@/components/chat/composer";
import { pickScheduleTime, SCHEDULE_PRESETS, type ScheduledItem } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { Btn } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { getTeams } from "@/lib/chat-extras";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { openChatAt } from "@/lib/open-url";
import { RealtimeEvent } from "@connect/shared";
import { useT } from "@/lib/i18n";

/** Scheduled messages (Chats ⋯ → Scheduled messages, decision R2-1): edit text or time, send now, cancel. */
export default function Scheduled() {
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const people = usePeople();
  const [items, setItems] = useState<ScheduledItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const load = useCallback(async () => {
    try {
      setItems(await rpc<ScheduledItem[]>("chat.scheduled"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("chat.couldntLoadThem"));
    }
  }, [t]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useRealtime<{ scheduled?: boolean }>(RealtimeEvent.ChatConversation, (p) => p?.scheduled && void load());
  const fail = (e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
  const changeTime = (it: ScheduledItem) =>
    showSheet(t("chat.sendIt"), [
      ...SCHEDULE_PRESETS.map(([k, l]) => ({ label: t(l), icon: "clock" as const, onPress: () => void rpc("chat.scheduleUpdate", it.id, { when: k }).then(load).catch(fail) })),
      { label: t("composer.customTime"), icon: "calendar" as const, onPress: () => pickScheduleTime((w) => void rpc("chat.scheduleUpdate", it.id, { when: w }).then(load).catch(fail)) },
    ]);
  const menu = (it: ScheduledItem) =>
    showSheet(it.status === "failed" ? t("chat.notSent") : t("chat.sends", { label: it.label }), [
      { label: t("chat.editText"), icon: "edit", onPress: () => setEditing({ id: it.id, text: fromMentions(it.body, people.name) }) },
      { label: it.status === "failed" ? t("chat.pickNewTime") : t("chat.changeTime"), icon: "clock", onPress: () => changeTime(it) },
      { label: t("chat.sendNow"), icon: "send", onPress: () => void rpc("chat.scheduleSendNow", it.id).then(load).catch(fail) },
      { label: t("chat.openChat"), icon: "chat", onPress: () => openChatAt(it.conversationId, it.threadRootId) },
      {
        label: t("chat.cancelMessage"),
        icon: "x",
        destructive: true,
        onPress: () => Alert.alert(t("chat.cancelScheduledAsk"), t("chat.wontBeSent"), [{ text: t("chat.keepIt"), style: "cancel" }, { text: t("chat.cancelMessage"), style: "destructive", onPress: () => void rpc("chat.scheduleCancel", it.id).then(load).catch(fail) }]),
      },
    ], { subtitle: it.where });
  const saveText = () => {
    if (!editing) return;
    const body = toTeamMentions(toMentions(editing.text.trim(), people.list), getTeams());
    void rpc("chat.scheduleUpdate", editing.id, { body }).then(() => { setEditing(null); void load(); }).catch(fail);
  };
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chat.scheduledTitle"), headerBackTitle: t("tabs.chats") }} />
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} />} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {items?.map((it) => (
          <Pressable key={it.id} onPress={() => menu(it)} accessibilityRole="button" accessibilityHint={t("chat.scheduledHint")}
            style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name={it.status === "failed" ? "alert" : "clock"} size={14} color={it.status === "failed" ? c.danger : c.brandText} />
              <T size={13} weight="700" tone={it.status === "failed" ? "danger" : "text"}>{it.status === "failed" ? t("chat.notSent") : it.label}</T>
              <T size={13} tone="muted" numberOfLines={1} style={{ flex: 1 }}>· {it.where}{it.threadRootId ? t("chat.threadTag") : ""}</T>
            </View>
            {it.status === "failed" && it.error ? <T size={12} tone="danger">{it.error}</T> : null}
            {editing?.id === it.id ? (
              <View style={{ gap: 8 }}>
                <TextInput value={editing.text} onChangeText={(v) => setEditing({ id: it.id, text: v })} multiline autoFocus accessibilityLabel={t("chat.message")}
                  style={{ minHeight: 60, borderRadius: 10, borderWidth: 1, borderColor: c.brand, backgroundColor: c.well, padding: 10, fontSize: 15, color: c.text }} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Btn label={t("common.cancel")} onPress={() => setEditing(null)} flex={1} height={36} />
                  <Btn label={t("common.save")} kind="p" onPress={saveText} flex={1} height={36} disabled={!editing.text.trim()} />
                </View>
              </View>
            ) : (
              <MessageText body={it.body} name={people.name} me={me?.user.id} own={false} />
            )}
          </Pressable>
        ))}
        {!items && !error ? <ListSkeleton rows={4} avatar={0} label={t("chat.loadingScheduled")} /> : null}
        {error && !items ? <Empty title={t("chat.couldntLoadScheduled")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void load() }} /> : null}
        {items && !items.length ? <Empty title={t("chat.nothingScheduled")} body={t("chat.nothingScheduledBody")} /> : null}

      </ScrollView>
    </Screen>
  );
}
