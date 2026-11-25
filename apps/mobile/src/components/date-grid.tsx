import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { useTheme } from "@/hooks/use-theme";
import { daysIntoWeek, fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";

/** YYYY-MM-DD for a calendar day (no time zone maths: the server reads it in the person's zone). */
export const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Today's YYYY-MM-DD in a time zone. */
export function todayIn(tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** "November" / "नवंबर" — in the person's language. */
const monthName = (m: number) => fmtDate(new Date(Date.UTC(2024, m, 15)), { month: "long" }, "UTC");
/** Narrow weekday letter, 0 = Monday (1 Jan 2024 was a Monday). */
const dayLetter = (monFirst: number) => fmtDate(new Date(Date.UTC(2024, 0, 1 + monFirst)), { weekday: "narrow" }, "UTC");

/**
 * Month calendar for picking a day (no native date picker needed). Days before `min` are disabled.
 * Week starts on Monday or Sunday, following Settings → Appearance.
 */
export function DateGrid({ value, onChange, min }: { value: string | null; onChange: (d: string) => void; min: string }) {
  const c = useTheme();
  const t = useT();
  const start = (value ?? min).split("-").map(Number) as [number, number, number];
  const [y, setY] = useState(start[0]);
  const [m, setM] = useState(start[1] - 1);
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); // 0 = Sunday
  const lead = daysIntoWeek((first + 6) % 7); // blank cells before the 1st
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const heads = (daysIntoWeek(6) === 0 ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]).map(dayLetter);
  const MONTH = monthName(m);
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const minYm = min.slice(0, 7);
  const canBack = ymd(y, m, 1).slice(0, 7) > minYm;
  const move = (d: number) => {
    const n = new Date(Date.UTC(y, m + d, 1));
    setY(n.getUTCFullYear());
    setM(n.getUTCMonth());
  };
  return (
    <View accessibilityLabel={t("time.calendar")} style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("time.prevMonth")} disabled={!canBack} onPress={() => move(-1)} hitSlop={8} style={{ padding: 8, opacity: canBack ? 1 : 0.3 }}>
          <View style={{ transform: [{ rotate: "180deg" }] }}><Icon name="right" size={18} color={c.text2} /></View>
        </Pressable>
        <Text style={{ flex: 1, textAlign: "center", color: c.text, fontSize: 15, fontWeight: "700" }}>{MONTH} {y}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("time.nextMonth")} onPress={() => move(1)} hitSlop={8} style={{ padding: 8 }}>
          <Icon name="right" size={18} color={c.text2} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row" }}>
        {heads.map((h, i) => <Text key={i} style={{ flex: 1, textAlign: "center", color: c.muted, fontSize: 12, fontWeight: "700" }}>{h}</Text>)}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={{ flexDirection: "row" }}>
          {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={{ flex: 1, height: 40 }} />;
            const k = ymd(y, m, d);
            const off = k < min;
            const on = k === value;
            return (
              <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: on, disabled: off }} accessibilityLabel={`${d} ${MONTH}`}
 disabled={off} onPress={() => onChange(k)}
                style={{ flex: 1, height: 40, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.brand : "transparent" }}>
                  <Text style={{ color: on ? c.onBrand : off ? c.muted : c.text, fontSize: 15, fontWeight: on ? "700" : "500", opacity: off ? 0.5 : 1 }}>{d}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
