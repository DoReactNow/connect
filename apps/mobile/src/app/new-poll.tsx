import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { rpc } from "@/lib/rpc";
import { useT } from "@/lib/i18n";

const MAX = 10;
const HOURS = [["", "chat.closeNo"], ["1", "chat.close1h"], ["24", "chat.close1d"], ["72", "chat.close3d"], ["168", "chat.close1w"]] as const;

/** Create a poll (attach sheet → Poll, decision R2-2): question, 2–10 answers, several answers, anonymous, closing time. */
export default function NewPoll() {
  const c = useTheme();
  const t = useT();
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [closeIn, setCloseIn] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ok = !!question.trim() && filled.length >= 2;
  const post = async () => {
    setBusy(true);
    try {
      await rpc("chat.pollCreate", { conversationId, question, options: filled, multiple, anonymous, closesAt: closeIn ? new Date(Date.now() + Number(closeIn) * 3600_000).toISOString() : null });
      router.back();
    } catch (e) {
      Alert.alert(t("chat.pollNotPosted"), e instanceof Error ? e.message : t("common.tryAgain"));
      setBusy(false);
    }
  };
  const field = { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14, fontSize: 16, color: c.text } as const;
  const toggle = (label: string, hint: string, value: boolean, set: (v: boolean) => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1 }}>
        <T size={15} weight="600">{label}</T>
        <T size={12} tone="muted">{hint}</T>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={set} trackColor={{ true: c.brand }} />
    </View>
  );
  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen options={{ headerShown: true, title: t("chat.newPoll"), headerBackTitle: t("chat.backChat") }} />
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
          <View style={{ gap: 6 }}>
            <T size={13} weight="700" tone="text2">{t("chat.questionLabel")}</T>
            <TextInput value={question} onChangeText={setQuestion} maxLength={300} placeholder={t("chat.pollQuestionPh")} placeholderTextColor={c.muted} accessibilityLabel={t("chat.question")} style={field} multiline />
          </View>
          <View style={{ gap: 6 }}>
            <T size={13} weight="700" tone="text2">{t("chat.answersLabel")}</T>
            {options.map((o, i) => (
              <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <TextInput value={o} onChangeText={(v) => setOptions((l) => l.map((x, j) => (j === i ? v : x)))} maxLength={120} placeholder={t("chat.answerN", { n: i + 1 })} placeholderTextColor={c.muted} accessibilityLabel={t("chat.answerN", { n: i + 1 })} style={[field, { flex: 1 }]}
                  returnKeyType={i === options.length - 1 && options.length < MAX ? "next" : "done"} onSubmitEditing={() => i === options.length - 1 && o.trim() && options.length < MAX && setOptions((l) => [...l, ""])} />
                {options.length > 2 ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={t("chat.removeAnswer", { n: i + 1 })} hitSlop={8} onPress={() => setOptions((l) => l.filter((_, j) => j !== i))} style={{ padding: 8 }}>
                    <Icon name="x" size={18} color={c.muted} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {options.length < MAX ? <Btn label={t("chat.addAnswer")} icon="plus" kind="g" height={36} onPress={() => setOptions((l) => [...l, ""])} /> : null}
          </View>
          <View style={{ borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, paddingVertical: 4 }}>
            {toggle(t("chat.allowSeveral"), t("chat.allowSeveralHint"), multiple, setMultiple)}
            {toggle(t("chat.anonymousVotes"), t("chat.anonymousHint"), anonymous, setAnonymous)}
          </View>
          <View style={{ gap: 6 }}>
            <T size={13} weight="700" tone="text2">{t("chat.closeAutoLabel")}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {HOURS.map(([v, l]) => (
                <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: closeIn === v }} onPress={() => setCloseIn(v)}
                  style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: "center", backgroundColor: closeIn === v ? c.tint : c.surface, borderWidth: 1, borderColor: closeIn === v ? c.brand : c.border }}>
                  <T size={13} weight="600" tone={closeIn === v ? "brandText" : "text"}>{t(l)}</T>
                </Pressable>
              ))}
            </View>
          </View>
          <Btn label={t("chat.postPoll")}
 kind="p" height={48} onPress={() => void post()} disabled={!ok || busy} busy={busy} />
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
