import { parseQuickAdd } from "@connect/db/quickadd";
import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { T } from "./ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";

/** Quick add (design MQuickAdd): "Call Sarah @Ravi #Sales !high tomorrow 10am +callback" with chips before saving. */
export function QuickAdd({ onAdded }: { onAdded?: (key: string) => void }) {
  const c = useTheme();
  const { me, meta } = useMe();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(
    () => (text.trim() ? parseQuickAdd(text, { people: (meta?.people ?? []).map((p) => ({ id: p.id, name: p.name })), projects: (meta?.projects ?? []).map((p) => ({ id: p.id, name: p.name })), timezone: me?.timezone ?? "Asia/Kolkata" }) : null),
    [text, meta, me?.timezone],
  );
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const r = await rpc<{ key: string }>("task.quickAdd", text, { assignToMe: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setText("");
      onAdded?.(r.key);
    } catch (e) {
      Alert.alert("Couldn't add the task", e instanceof Error ? e.message : "Try again");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ paddingHorizontal: Spacing.four, gap: 6 }}>
      <View style={{ flexDirection: "row", gap: Spacing.two }}>
        <TextInput accessibilityLabel="Quick add a task" value={text} onChangeText={setText} onSubmitEditing={() => void add()} returnKeyType="done" placeholder="Add a task — try “Send the quote @name tomorrow 10am”" placeholderTextColor={c.muted} style={{ flex: 1, height: 44, borderRadius: Radius.md, borderWidth: 1, borderColor: c.border2, paddingHorizontal: Spacing.three, color: c.text, backgroundColor: c.surface, fontSize: 15, letterSpacing: 0 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Add task" onPress={() => void add()} style={{ height: 44, paddingHorizontal: Spacing.three, borderRadius: Radius.md, backgroundColor: c.brand, justifyContent: "center", opacity: text.trim() ? 1 : 0.5 }}>
          <T weight="700" style={{ color: c.onBrand }}>{busy ? "…" : "Add"}</T>
        </Pressable>
      </View>
      {parsed && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <T size={12} tone="text2">“{parsed.title || "…"}”</T>
          {parsed.chips.map((ch, i) => (
            <View key={i} style={{ paddingHorizontal: 8, borderRadius: 10, backgroundColor: c.tint }}>
              <T size={12} tone="brandText">{ch.kind === "person" ? "@" : ch.kind === "project" ? "#" : ch.kind === "priority" ? "!" : ch.kind === "label" ? "+" : "📅 "}{ch.text}</T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
