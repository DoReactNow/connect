import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { scheduleTimePicked } from "@/components/chat/round2";
import { DateGrid, todayIn } from "@/components/date-grid";
import { Btn } from "@/components/kit";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDate, timePrefs } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useMe } from "@/lib/me";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Pick any date and time: a month calendar and a time in 15-minute steps (optionally "No time" for all-day task
 * due dates). Used by Schedule send, task due dates, "Remind me" and lead follow-ups (Amit 2026-12-09: the phone
 * only had presets). Answers "local:YYYY-MM-DDTHH:mm", or "local:YYYY-MM-DD" with No time — in my profile time zone.
 */
export default function ScheduleTime() {
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const { title, action, allDay, initial } = useLocalSearchParams<{ title?: string; action?: string; allDay?: string; initial?: string }>();
  const today = todayIn(tz);
  const start = initial && /^\d{4}-\d{2}-\d{2}/.test(initial) ? initial : null;
  const [day, setDay] = useState(start ? start.slice(0, 10) : today);
  const [hour, setHour] = useState(start && start.length >= 16 ? Number(start.slice(11, 13)) : 9);
  const [minute, setMinute] = useState(start && start.length >= 16 ? Math.floor(Number(start.slice(14, 16)) / 15) * 15 : 0);
  const [noTime, setNoTime] = useState(allDay === "1" && !!start && start.length === 10);
  const h12 = timePrefs().clock !== "24h";
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const dayText = day === today ? t("time.today") : fmtDate(new Date(Date.UTC(y, m - 1, d, 12)), { weekday: "short", day: "numeric", month: "short" }, "UTC");
  const timeText = h12 ? `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? "AM" : "PM"}` : `${pad(hour)}:${pad(minute)}`;
  const label = noTime ? dayText : `${dayText}, ${timeText}`;
  const done = () => {
    scheduleTimePicked(noTime ? `local:${day}` : `local:${day}T${pad(hour)}:${pad(minute)}`, label);
    router.back();
  };
  const chip = (key: string | number, text: string, on: boolean, onPress: () => void, width?: number) => (
    <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={{ height: 38, minWidth: width, paddingHorizontal: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.brand : c.surface, borderWidth: 1, borderColor: on ? c.brand : c.border }}>
      <T size={14} weight="600" style={{ color: on ? c.onBrand : c.text }}>{text}</T>
    </Pressable>
  );
  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen options={{ headerShown: true, title: title || t("composer.sendAt"), headerBackTitle: t("common.back") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <View style={{ padding: 12, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
          <DateGrid value={day} onChange={setDay} min={today} />
        </View>
        {allDay === "1" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <T size={15} weight="600" style={{ flex: 1 }}>{t("time.noTime")}</T>
            <Switch accessibilityLabel={t("time.noTime")} value={noTime} onValueChange={setNoTime} />
          </View>
        ) : null}
        {!noTime ? (
          <>
            <View style={{ gap: 8 }}>
              <T size={13} weight="700" tone="text2">{t("chat.hourLabel")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {Array.from({ length: 24 }, (_, hh) => chip(hh, h12 ? `${hh % 12 || 12} ${hh < 12 ? "AM" : "PM"}` : pad(hh), hour === hh, () => setHour(hh), 64))}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <T size={13} weight="700" tone="text2">{t("chat.minuteLabel")}</T>
              <View style={{ flexDirection: "row", gap: 6 }}>{[0, 15, 30, 45].map((mm) => chip(mm, `:${pad(mm)}`, minute === mm, () => setMinute(mm), 64))}</View>
            </View>
          </>
        ) : null}
        <Btn label={action ? `${action} · ${label}` : t("chat.scheduleFor", { label })} kind="p" height={48} onPress={done} />
      </ScrollView>
    </Screen>
  );
}
