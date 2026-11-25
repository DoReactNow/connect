import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, TextInput, View } from "react-native";
import { Btn } from "@/components/kit";
import { DateGrid, todayIn, ymd } from "@/components/date-grid";
import { Card, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";

// The server's own default auto-reply (sent in English when the box is left empty), so it stays English here
const DEFAULT_OOO = "I'm out of office until {date} and will reply when I'm back.";

/** Last day away (YYYY-MM-DD) from the server's end-of-day moment, in my time zone. */
function dayOf(iso: string, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(new Date(iso).getTime() - 1)).map((x) => [x.type, x.value]));
  return ymd(Number(p.year), Number(p.month) - 1, Number(p.day));
}

/**
 * You → Status → Out of office (same as the website's status menu): the last day away (required, my time zone) and an
 * optional auto-reply. People who message me directly get it once a day; my name shows "Out of office until 28 Nov".
 */
export default function OutOfOffice() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const cur = me?.status;
  const [day, setDay] = useState<string | null>(cur?.oooUntil ? dayOf(cur.oooUntil, tz) : null);
  const [msg, setMsg] = useState(cur?.oooMessage ?? "");
  const [busy, setBusy] = useState<"save" | "end" | null>(null);
  const fail = (e: unknown) => Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain"));
  const save = async () => {
    if (!day) return Alert.alert(t("status.pickDate"), t("status.pickDateBody"));
    setBusy("save");
    try {
      await rpc("me.ooo", { until: day, message: msg.trim() || null });
      await reload();
      router.back();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const end = async () => {
    setBusy("end");
    try {
      await rpc("me.oooClear");
      await reload();
      router.back();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const label = day ? fmtDate(new Date(`${day}T12:00:00Z`), { day: "numeric", month: "short" }, "UTC") : null;
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t("status.ooo"), headerBackTitle: t("common.back") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
        {cur?.oooLabel ? <T tone="text2" size={14}>{t("status.oooUntilYou", { date: cur.oooLabel })}</T> : null}
        <Card style={{ gap: 10 }}>
          <T size={16} weight="700">{t("status.awayUntil")}</T>
          <T tone="text2" size={13}>{label ? t("status.lastDay", { date: label }) : t("status.pickLastDay")}</T>
          <DateGrid value={day} onChange={setDay} min={todayIn(tz)} />
        </Card>
        <Card style={{ gap: 8 }}>
          <T size={16} weight="700">{t("status.autoReply")}</T>
          <T tone="text2" size={13}>{t("status.autoReplyHint")}</T>
          <TextInput accessibilityLabel={t("status.autoReply")} value={msg} onChangeText={setMsg} placeholder={DEFAULT_OOO} placeholderTextColor={c.muted} multiline maxLength={500}
            style={{ minHeight: 88, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, textAlignVertical: "top" }} />
        </Card>
        <View style={{ gap: 10 }}>
          <Btn label={cur?.oooLabel ? t("status.saveChanges") : t("status.turnOnOoo")} kind="p" height={48} size={15} busy={busy === "save"} disabled={!!busy} onPress={() => void save()} />
          {cur?.oooLabel ? <Btn label={t("status.endOoo")}
 kind="danger" height={44} busy={busy === "end"} disabled={!!busy} onPress={() => void end()} /> : null}
        </View>
      </ScrollView>
    </Screen>
  );
}
