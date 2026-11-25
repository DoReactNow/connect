import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";

type Section = { id: string; name: string; position: number };

/**
 * Edit sections (Chats → ⋯ → Edit sections, or long-press a chat → Move to section → New section…): your own groups in
 * the chat list, e.g. "Night shift" or "Clients". Same sections on the website and desktop app.
 * ?assign=<conversationId>: put that chat in the new section straight away.
 */
export default function Sections() {
  const c = useTheme();
  const t = useT();
  const { assign } = useLocalSearchParams<{ assign?: string }>();
  const { data, reload } = useApi<{ sections?: Section[] }>("/api/chat/conversations");
  const sections = data?.sections ?? [];
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const fail = (e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const s = await rpc<{ id: string }>("chat.sectionCreate", name.trim());
      setName("");
      if (assign && s?.id) {
        await rpc("chat.setSection", assign, s.id);
        router.back();
        return;
      }
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const act = (p: Promise<unknown>) => void p.then(() => reload()).catch(fail);
  const remove = (s: Section) =>
    Alert.alert(t("chats.deleteSectionAsk", { name: s.name }), t("chats.deleteSectionBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.delete"), style: "destructive", onPress: () => act(rpc("chat.sectionDelete", s.id)) },
    ]);
  const field = { flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14, fontSize: 16, color: c.text } as const;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: assign ? t("chats.newSectionTitle") : t("chats.sections"), headerBackTitle: t("tabs.chats") }} />
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16 }}>
          <View style={{ gap: 8 }}>
            <T size={14} weight="600">{assign ? t("chats.nameSectionAssign") : t("chats.addSection")}</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput value={name} onChangeText={setName} placeholder={t("chats.sectionPh")} placeholderTextColor={c.muted} accessibilityLabel={t("chats.sectionName")} maxLength={40} autoFocus={Boolean(assign)}
                returnKeyType="done" onSubmitEditing={() => void add()} style={field} />
              <Btn kind="p" height={46} label={t("common.add")} disabled={!name.trim()} busy={busy} onPress={() => void add()} />
            </View>
          </View>
          {!assign && (
            <View style={{ borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden" }}>
              {sections.map((s, i) => (
                <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 14, paddingRight: 6, minHeight: 52, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
                  {renaming?.id === s.id ? (
                    <TextInput autoFocus value={renaming.name} onChangeText={(v) => setRenaming({ id: s.id, name: v })} accessibilityLabel={t("chats.newSectionName")} maxLength={40} returnKeyType="done"
                      onSubmitEditing={() => { act(rpc("chat.sectionRename", s.id, renaming.name)); setRenaming(null); }} onBlur={() => setRenaming(null)}
                      style={{ flex: 1, fontSize: 16, color: c.text, paddingVertical: 10 }} />
                  ) : (
                    <Pressable style={{ flex: 1, paddingVertical: 14 }} accessibilityRole="button" accessibilityHint={t("chats.rename")} onPress={() => setRenaming({ id: s.id, name: s.name })}>
                      <T size={16}>{s.name}</T>
                    </Pressable>
                  )}
                  <Pressable hitSlop={6} disabled={i === 0} onPress={() => act(rpc("chat.sectionMove", s.id, -1))} accessibilityRole="button" accessibilityLabel={t("chats.moveUp", { name: s.name })} style={{ padding: 8, opacity: i === 0 ? 0.3 : 1 }}>
                    <View style={{ transform: [{ rotate: "180deg" }] }}><Icon name="down" size={18} color={c.text2} strokeWidth={2} /></View>
                  </Pressable>
                  <Pressable hitSlop={6} disabled={i === sections.length - 1} onPress={() => act(rpc("chat.sectionMove", s.id, 1))} accessibilityRole="button" accessibilityLabel={t("chats.moveDown", { name: s.name })} style={{ padding: 8, opacity: i === sections.length - 1 ? 0.3 : 1 }}>
                    <Icon name="down" size={18} color={c.text2} strokeWidth={2} />
                  </Pressable>
                  <Pressable hitSlop={6} onPress={() => remove(s)} accessibilityRole="button" accessibilityLabel={t("chats.deleteName", { name: s.name })} style={{ padding: 8 }}>
                    <Icon name="x" size={18} color={c.danger} strokeWidth={2} />
                  </Pressable>
                </View>
              ))}
              {!sections.length && <Empty title={t("chats.noSections")} body={t("chats.noSectionsBody")} />}
            </View>
          )}
          {!assign && sections.length > 0 && <T size={13} tone="text2">{t("chats.sectionsHelp")}</T>}

        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
