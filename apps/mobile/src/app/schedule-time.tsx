import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { scheduleTimePicked } from "@/components/chat/round2";
import { Btn } from "@/components/kit";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDate, timePrefs } from "@/lib/dates";
import { useT } from "@/lib/i18n";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Custom date and time for Schedule send: a day (today … 30 days ahead) and a time in 15-minute steps.
 * The answer ("local:YYYY-MM-DDTHH:mm") is read by the server in my own time zone (My profile).
 */
export default function ScheduleTime() {
  const c = useTheme();
  const t = useT();
  const { title } = useLocalSearchParams<{ title?: string }>();
  const [days] = useState(() => Array.from({ length: 31 }, (_, i) => new Date(Date.now() + i * 864e5)));
  const [day, setDay] = useState(1);
  const [hour, setHour] = useState(9);
  const [minute, setMinute] = useState(0);
  const h12 = timePrefs().clock !== "24h";
  const d = days[day]!;
  const label = `${fmtDate(d, { weekday: "short", day: "numeric", month: "short" })}, ${h12 ? `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? "AM" : "PM"}` : `${pad(hour)}:${pad(minute)}`}`;
  const done = () => {
    scheduleTimePicked(`local:${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:${pad(minute)}`, label);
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
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <View style={{ gap: 8 }}>
          <T size={13} weight="700" tone="text2">{t("chat.dayLabel")}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {days.map((x, i) => chip(i, i === 0 ? t("time.today") : i === 1 ? t("time.tomorrow") : fmtDate(x, { weekday: "short", day: "numeric", month: "short" }), day === i, () => setDay(i)))}
          </ScrollView>
        </View>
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
        <T size={13} tone="text2">{t("chat.sendsIn", { label })}</T>
        <Btn label={t("chat.scheduleFor", { label })}
 kind="p" height={48} onPress={done} />
      </ScrollView>
    </Screen>
  );
}
