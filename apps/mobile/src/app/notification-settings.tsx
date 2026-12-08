import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn, Chip } from "@/components/kit";
import { Card, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe, type Alerts } from "@/lib/me";
import { registerForPush, type PushHealth } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { KeywordChips } from "@/components/account/keyword-chips";

/**
 * You → Notifications: whether this phone gets push, and which chat / task alerts to send (same settings as the website).
 * Phone parity C5 (2026-12-09): + Keyword alerts (chips) and "Email me a summary of missed messages".
 */
export default function NotificationSettings() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const [health, setHealth] = useState<PushHealth | null>(null);
  useEffect(() => {
    void registerForPush().then(setHealth);
  }, []);
  if (!me) return <Screen />;
  const setAlert = (k: keyof Alerts, v: boolean) => {
    const a = { ...me.alerts, [k]: v };
    const task = k.startsWith("task");
    // Chat types are per device on the server (Settings → Notifications grid): these switches are "on this phone".
    // (They used to go to me.chatAlerts, which only saves quiet hours — so they never stuck.)
    const cell = k === "dms" || k === "mentions" || k === "threadReplies" || k === "allChannelMessages";
    void (task
      ? rpc("me.taskAlerts", { taskAssigned: a.taskAssigned, taskDueSoon: a.taskDueSoon, taskOverdue: a.taskOverdue, taskComments: a.taskComments, taskReview: a.taskReview })
      : cell
        ? rpc("me.notifyCell", k, "mobile", v)
        : rpc("me.notifyFlag", k, v))
      .then(() => reload())
      .catch((e: unknown) => Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain")));
  };
  const sw = (label: string, k: keyof Alerts, hint?: string, last?: boolean) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 6, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={16}>{label}</T>
        {hint ? <T tone="text2" size={12}>{hint}</T> : null}
      </View>
      <Switch accessibilityLabel={label} value={Boolean(me.alerts[k])} onValueChange={(v) => setAlert(k, v)} trackColor={{ true: c.brand }} />
    </View>
  );
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t("notifications.title"), headerBackTitle: t("tabs.you") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
        <Card style={{ gap: 10 }}>
          <T size={16} weight="700">{t("notifications.thisPhone")}</T>
          {health && <T tone={health.registered ? "success" : "danger"} size={14}>{health.registered ? t("notifications.pushOk") : t("notifications.pushNot", { reason: health.reason ?? health.permission })}</T>}
          {health && !health.registered && health.permission !== "granted" && <Btn label={t("notifications.openSettings")} onPress={() => void Linking.openSettings()} />}
          {Platform.OS === "android" && (
            <>
              <T tone="text2" size={13}>{t("notifications.androidHint")}</T>
              <Btn label={t("notifications.openAppSettings")} onPress={() => void Linking.openSettings()} />
            </>
          )}
        </Card>
        <Card style={{ paddingVertical: 4 }}>
          <T size={13} weight="700" tone="text2" style={{ paddingTop: 10, letterSpacing: 0.5 }}>{t("notifications.chat")}</T>
          {sw(t("notifications.dms"), "dms")}
          {sw(t("notifications.mentions"), "mentions", t("notifications.mentionsHint"))}
          {sw(t("notifications.threadReplies"), "threadReplies", undefined, true)}
        </Card>
        <Card style={{ paddingVertical: 4 }}>
          <T size={13} weight="700" tone="text2" style={{ paddingTop: 10, letterSpacing: 0.5 }}>{t("notifications.tasks")}</T>
          {sw(t("notifications.taskAssigned"), "taskAssigned")}
          {sw(t("notifications.taskDueSoon"), "taskDueSoon")}
          {sw(t("notifications.taskOverdue"), "taskOverdue")}
          {sw(t("notifications.taskComments"), "taskComments")}
          {sw(t("notifications.taskReview"), "taskReview", undefined, true)}
        </Card>
        <Card style={{ gap: 8 }}>
          <T size={16} weight="700">{t("account.keywords")}</T>
          <T tone="text2" size={12}>{t("account.keywordsDesc")}</T>
          <KeywordChips initial={me.alerts.keywords ?? []} onSaved={reload} />
        </Card>
        <Card style={{ paddingVertical: 4 }}>
          <T size={13} weight="700" tone="text2" style={{ paddingTop: 10, letterSpacing: 0.5 }}>{t("account.email")}</T>
          {sw(t("account.emailSummary"), "emailMissed", t("account.emailSummaryDesc"), true)}
        </Card>
        <QuietHours />
        <T tone="muted" size={12}>{t("notifications.footer")}</T>
      </ScrollView>
    </Screen>
  );
}

/** 1 = Monday … 7 = Sunday; the short day name in the person's language (1 Jan 2024 was a Monday). */
const DAYS = [1, 2, 3, 4, 5, 6, 7];
const dayName = (d: number) => fmtDate(new Date(Date.UTC(2024, 0, d)), { weekday: "short" }, "UTC");
const STEP = 30; // minutes
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return ((h ?? 0) * 60 + (m ?? 0)) % (24 * 60);
};
const toHHMM = (min: number) => {
  const v = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};

/**
 * Quiet hours (same fields as the website: dndEnabled, dndStart, dndEnd, dndDays): no pushes during those hours,
 * except new-lead alerts. The days are the days quiet hours START on (22:00 Friday → 08:00 Saturday counts as Friday).
 */
function QuietHours() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const a = me?.alerts;
  const [start, setStart] = useState(a?.dndStart ?? "22:00");
  const [end, setEnd] = useState(a?.dndEnd ?? "08:00");
  const [days, setDays] = useState<number[]>(a?.dndDays ?? [1, 2, 3, 4, 5, 6, 7]);
  const [on, setOn] = useState(!!a?.dndEnabled);
  const [saving, setSaving] = useState(false);
  // When the saved settings change (e.g. on the website), show them — adjusted during render, not in an effect
  const savedKey = a ? `${a.dndStart}|${a.dndEnd}|${a.dndDays.join(",")}|${a.dndEnabled}` : "";
  const [seenKey, setSeenKey] = useState(savedKey);
  if (a && savedKey !== seenKey) {
    setSeenKey(savedKey);
    setStart(a.dndStart);
    setEnd(a.dndEnd);
    setDays(a.dndDays);
    setOn(a.dndEnabled);
  }
  if (!a) return null;
  const h12 = me?.clock !== "24h";
  const show = (hhmm: string) => {
    if (!h12) return hhmm;
    const m = toMin(hhmm);
    const h = Math.floor(m / 60);
    return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  const fail = (e: unknown) => Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain"));
  const toggle = (v: boolean) => {
    setOn(v);
    void rpc("me.notifyFlag", "dndEnabled", v).then(() => reload()).catch((e: unknown) => { setOn(!v); fail(e); });
  };
  const dirty = start !== a.dndStart || end !== a.dndEnd || days.slice().sort().join(",") !== a.dndDays.slice().sort().join(",");
  const save = () => {
    if (!days.length) return Alert.alert(t("notifications.pickDay"));
    setSaving(true);
    void rpc("me.chatAlerts", { dndStart: start, dndEnd: end, dndDays: days })
      .then(() => reload())
      .catch(fail)
      .finally(() => setSaving(false));
  };
  const stepper = (label: string, v: string, set: (s: string) => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52 }}>
      <T size={16} style={{ flex: 1 }} numberOfLines={1}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={t("notifications.earlier", { label })} hitSlop={6} onPress={() => set(toHHMM(toMin(v) - STEP))}
        style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.hover : c.well })}>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: "700" }}>−</Text>
      </Pressable>
      <Text accessibilityLabel={`${label} ${show(v)}`} style={{ minWidth: 92, textAlign: "center", color: c.text, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{show(v)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t("notifications.later", { label })} hitSlop={6} onPress={() => set(toHHMM(toMin(v) + STEP))}
        style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.hover : c.well })}>
        <Icon name="plus" size={18} color={c.text} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
  return (
    <Card style={{ paddingVertical: 4 }}>
      <T size={13} weight="700" tone="text2" style={{ paddingTop: 10, letterSpacing: 0.5 }}>{t("notifications.quietHours")}</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 6, borderBottomWidth: on ? 1 : 0, borderBottomColor: c.border }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16}>{t("notifications.quietTitle")}</T>
          <T tone="text2" size={12}>{t("notifications.quietHint")}</T>
        </View>
        <Switch accessibilityLabel={t("notifications.quietA11y")} value={on} onValueChange={toggle} trackColor={{ true: c.brand }} />
      </View>
      {on ? (
        <View style={{ paddingBottom: 12, gap: 4 }}>
          {stepper(t("notifications.from"), start, setStart)}
          {stepper(t("notifications.until"), end, setEnd)}
          <T tone="text2" size={12} style={{ marginTop: 6, marginBottom: 6 }}>{t("notifications.onDays")}{toMin(end) <= toMin(start) ? t("notifications.nextMorning") : ""}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {DAYS.map((d) => <Chip key={d} label={dayName(d)} on={days.includes(d)} onPress={() => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort()))} />)}
          </View>
          {dirty ? <View style={{ marginTop: 12 }}><Btn label={t("notifications.saveQuiet")}
 kind="p" busy={saving} onPress={save} /></View> : null}
        </View>
      ) : null}
    </Card>
  );
}
