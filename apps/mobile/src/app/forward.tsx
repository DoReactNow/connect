import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, Btn } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe, usePeople } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";

type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; member_ids: string[] | null };

/** Forward a message (long-press → Forward…): pick up to 10 chats, add a note if you like. Same as the website. */
export default function Forward() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const people = usePeople();
  const uid = me?.user.id;
  const { data } = useApi<{ conversations: Conv[] }>("/api/chat/conversations");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const title = (cv: Conv) => (cv.kind === "channel" || cv.kind === "private" ? `#${cv.name}` : (cv.member_ids ?? []).filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || t("common.noteToSelf"));
  const list = useMemo(
    () => (data?.conversations ?? []).filter((cv) => !q.trim() || title(cv).toLowerCase().includes(q.trim().toLowerCase())),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, q, uid, people.list.length],
  );
  const toggle = (cid: string) => setPicked((x) => (x.includes(cid) ? x.filter((y) => y !== cid) : x.length >= 10 ? (Alert.alert(t("chat.upTo10")), x) : [...x, cid]));
  const send = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ count: number }>("chat.forward", { messageId: id, conversationIds: picked, note: note.trim() || undefined });
      router.back();
      setTimeout(() => Alert.alert(r?.count === 1 || picked.length === 1 ? t("chat.forwarded") : t("chat.forwardedToN", { count: picked.length })), 300);
    } catch (e) {
      Alert.alert(t("chat.couldntForward"), e instanceof Error ? e.message : t("common.tryAgain"));
      setBusy(false);
    }
  };
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chat.forwardTo"), headerBackTitle: t("common.back") }} />
      <KeyboardLift iosOffset={100}>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
            <Icon name="search" size={18} color={c.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t("chat.searchChats")} placeholderTextColor={c.muted} accessibilityLabel={t("chat.searchChats")} autoCorrect={false} style={{ flex: 1, fontSize: 15, color: c.text }} />
          </View>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
          {list.map((cv) => {
            const on = picked.includes(cv.id);
            const isChannel = cv.kind === "channel" || cv.kind === "private";
            const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : null;
            return (
              <Pressable key={cv.id} onPress={() => toggle(cv.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={title(cv)}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? c.hover : "transparent" })}>
                {isChannel ? (
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={cv.kind === "private" ? "lock" : "hash"} size={18} color={c.brandText} strokeWidth={2} />
                  </View>
                ) : (
                  <Avatar id={other ?? cv.id} name={title(cv)} size={40} />
                )}
                <T size={16} style={{ flex: 1 }} numberOfLines={1}>{title(cv)}</T>
                <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: on ? 0 : 2, borderColor: c.border2, backgroundColor: on ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                  {on ? <Icon name="check" size={15} color="#fff" strokeWidth={3} /> : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={{ borderTopWidth: 1, borderTopColor: c.border, padding: 12, paddingBottom: Math.max(insets.bottom, 12), gap: 10 }}>
          <TextInput value={note} onChangeText={setNote} placeholder={t("chat.addNote")} placeholderTextColor={c.muted} accessibilityLabel={t("chat.note")} multiline maxLength={2000}
            style={{ minHeight: 42, maxHeight: 100, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: c.text }} />
          <Btn kind="p" height={48} size={16} busy={busy} disabled={!picked.length} label={picked.length > 1 ? t("chat.forwardToN", { count: picked.length }) : t("chat.forward")}
 onPress={() => void send()} />
        </View>
      </KeyboardLift>
    </Screen>
  );
}
