import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, Btn, SectionLabel } from "@/components/kit";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { availablePeopleToAdd, toggleMemberSelection } from "@/lib/add-members";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { usePresence } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useT } from "@/lib/i18n";

/** Add people to an existing group chat or channel (chat options → Add people). */
export default function AddMembers() {
  const { id, title, members: initialMembers } = useLocalSearchParams<{ id: string; title?: string; members?: string }>();
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const people = usePeople();
  const presenceOf = usePresence();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>(() => (initialMembers ? initialMembers.split(",").filter(Boolean) : []));

  useEffect(() => {
    if (!id) return;
    void api<{ memberIds?: string[] }>(`/api/chat/conversations/${id}/messages`)
      .then((r) => {
        if (r.memberIds?.length) setMemberIds(r.memberIds);
      })
      .catch(() => {});
  }, [id]);

  const uid = me?.user.id;
  const exclude = useMemo(() => (uid ? [...new Set([...memberIds, uid])] : memberIds), [memberIds, uid]);
  const list = useMemo(() => availablePeopleToAdd(people.list, exclude, q), [people.list, exclude, q]);
  const toggle = (uid: string) => setPicked((prev) => toggleMemberSelection(prev, uid));

  const submit = async () => {
    if (!id || !picked.length || busy) return;
    setBusy(true);
    try {
      await rpc("chat.addMembers", id, picked);
      router.back();
    } catch (e) {
      Alert.alert(t("chat.couldntAddPeople"), e instanceof Error ? e.message : t("common.tryAgain"));
      setBusy(false);
    }
  };

  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: title ? `${t("chat.addPeople")} · ${title}` : t("chat.addPeople"), headerBackTitle: t("common.back") }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t("chats.searchPeople")}
            placeholderTextColor={c.muted}
            accessibilityLabel={t("chats.searchPeople")}
            autoCorrect={false}
            style={{ flex: 1, fontSize: 15, color: c.text }}
          />
          {q ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("search.clear")} hitSlop={8} onPress={() => setQ("")}>
              <Icon name="x" size={18} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 }}>
        <SectionLabel>{picked.length ? t("chats.peopleSelected", { count: picked.length }) : t("chats.people")}</SectionLabel>
        {list.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Pressable
              key={p.id}
              onPress={() => toggle(p.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={p.name}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? c.hover : "transparent" })}
            >
              <Avatar id={p.id} name={p.name} size={40} presence={presenceOf(p.id)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={16} numberOfLines={1}>{p.name}</T>
                {p.email ? <T size={12} tone="muted" numberOfLines={1}>{p.email}</T> : null}
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: on ? 0 : 2, borderColor: c.border2, backgroundColor: on ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                {on ? <Icon name="check" size={15} color="#fff" strokeWidth={3} /> : null}
              </View>
            </Pressable>
          );
        })}
        {!list.length ? <Empty title={q.trim() ? t("chats.noOneMatches", { q: q.trim() }) : t("chat.everyoneAdded")} /> : null}
      </ScrollView>
      {picked.length > 0 ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 4, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
          <Btn kind="p" height={48} size={16} busy={busy} label={t("chat.addCount", { count: picked.length })} onPress={() => void submit()} />
        </View>
      ) : null}
    </Screen>
  );
}

