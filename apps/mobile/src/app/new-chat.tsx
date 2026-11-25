import { Stack, router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icon";
import { Avatar, Btn, SectionLabel } from "@/components/kit";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe, usePeople } from "@/lib/me";
import { usePresence } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useT } from "@/lib/i18n";

/**
 * New chat (Chats → New chat): pick one person for a direct message or up to 8 for a group, or jump to
 * Browse channels / New channel. Same rules as the website (guests can't be messaged from here).
 */
export default function NewChat() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const people = usePeople();
  const presenceOf = usePresence();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const uid = me?.user.id;
  const list = useMemo(
    () => people.list.filter((p) => p.id !== uid && p.role !== "guest" && (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)),
    [people.list, uid, q],
  );
  const toggle = (id: string) =>
    setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= 8 ? (Alert.alert(t("chats.upTo8"), t("chats.upTo8Body")), x) : [...x, id]));
  const start = async () => {
    if (!picked.length) return;
    setBusy(true);
    try {
      const r = await rpc<{ id: string }>("chat.openDirect", picked);
      const title = picked.map((id) => (picked.length > 1 ? people.name(id).split(" ")[0] : people.name(id))).join(", ");
      router.replace({ pathname: "/chat/[id]", params: { id: r.id, title, ...(picked.length === 1 ? { other: picked[0] } : { members: String(picked.length + 1) }) } });
    } catch (e) {
      Alert.alert(t("chats.couldntStart"), e instanceof Error ? e.message : t("common.tryAgain"));
      setBusy(false);
    }
  };
  const isGuest = me?.role === "guest";
  const shortcut = (icon: IconName, label: string, hint: string, path: "/browse-channels" | "/new-channel") => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(path)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
      <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={20} color={c.brandText} strokeWidth={2} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={16} weight="600" numberOfLines={1}>{label}</T>
        <T size={13} tone="text2" numberOfLines={2}>{hint}</T>
      </View>
      <Icon name="right" size={18} color={c.muted} />
    </Pressable>
  );
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chats.newMessage"), headerBackTitle: t("tabs.chats") }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t("chats.searchPeople")} placeholderTextColor={c.muted} accessibilityLabel={t("chats.searchPeople")} autoCorrect={false} style={{ flex: 1, fontSize: 15, color: c.text }} />
          {q ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("search.clear")} hitSlop={8} onPress={() => setQ("")}>
              <Icon name="x" size={18} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 }}>
        {!q && !isGuest && (
          <>
            {shortcut("hash", t("chats.browseChannels"), t("chats.browseHint"), "/browse-channels")}
            {shortcut("plus", t("chats.newChannel"), t("chats.newChannelHint"), "/new-channel")}
          </>
        )}
        <SectionLabel>{picked.length ? t("chats.peopleSelected", { count: picked.length }) : t("chats.people")}</SectionLabel>
        {list.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Pressable key={p.id} onPress={() => toggle(p.id)} onLongPress={() => router.push({ pathname: "/person/[id]" as never, params: { id: p.id, name: p.name } as never })} delayLongPress={350} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? c.hover : "transparent" })}>
              <Avatar id={p.id} name={p.name} size={40} presence={presenceOf(p.id)} />
              <T size={16} style={{ flex: 1 }} numberOfLines={1}>{p.name}</T>
              <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: on ? 0 : 2, borderColor: c.border2, backgroundColor: on ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                {on ? <Icon name="check" size={15} color="#fff" strokeWidth={3} /> : null}
              </View>
            </Pressable>
          );
        })}
        {!list.length && <T tone="muted" style={{ textAlign: "center", padding: 24 }}>{t("chats.noOneMatches", { q })}</T>}
      </ScrollView>
      {picked.length > 0 && (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 4, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
          <Btn kind="p" height={48} size={16} busy={busy} label={picked.length === 1 ? t("chats.messageName", { name: people.name(picked[0]).split(" ")[0] }) : t("chats.startGroup", { count: picked.length + 1 })}
 onPress={() => void start()} />
        </View>
      )}
    </Screen>
  );
}
