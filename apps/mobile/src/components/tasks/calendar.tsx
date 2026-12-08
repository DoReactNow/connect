// Project calendar on the phone (phone parity B1, 2026-12-09). The website's month view (task-calendar.tsx) puts task
// chips in each day; a phone cell is too small, so days get coloured dots (same colours as the website) and tapping a
// day lists its tasks below the month. With no day picked, tasks without a date are listed under "No date".
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, daysIntoWeek, fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { ProjectTaskRow, dueState, type PTask } from "./task-row";

const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export function ProjectCalendar({ tasks, tz, onChanged }: { tasks: PTask[]; tz: string; onChanged: () => void }) {
  const c = useTheme();
  const tr = useT();
  const todayKey = dayKey(new Date(), tz);
  const [y0, m0] = todayKey.split("-").map(Number) as [number, number];
  const [ym, setYm] = useState({ y: y0, m: m0 - 1 });
  const [picked, setPicked] = useState<string | null>(null);
  // Same look as the date picker (components/date-grid.tsx): week starts on Monday or Sunday (Settings → Appearance)
  const first = new Date(Date.UTC(ym.y, ym.m, 1)).getUTCDay();
  const lead = daysIntoWeek((first + 6) % 7);
  const days = new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate();
  const heads = (daysIntoWeek(6) === 0 ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]).map((i) => fmtDate(new Date(Date.UTC(2024, 0, 1 + i)), { weekday: "narrow" }, "UTC"));
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const monthLabel = fmtDate(new Date(Date.UTC(ym.y, ym.m, 15)), { month: "long", year: "numeric" }, "UTC");
  const byDay = new Map<string, PTask[]>();
  for (const t of tasks) if (t.dueAt) {
    const k = dayKey(new Date(t.dueAt), tz);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  // Website task-calendar dot(): done green, late red, in review amber, in progress blue, else grey
  const dotColor = (t: PTask) => (t.status === "done" ? c.online : dueState(t, tz)?.late ? c.danger : t.status === "in_review" ? c.away : t.status === "in_progress" ? c.info : c.offline);
  const move = (n: number) => {
    const d = new Date(Date.UTC(ym.y, ym.m + n, 1));
    setYm({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  };
  const list = picked ? byDay.get(picked) ?? [] : tasks.filter((t) => !t.dueAt);
  const isThisMonth = ym.y === y0 && ym.m === m0 - 1;
  return (
    <View>
      <View style={{ backgroundColor: c.surface, marginHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 10, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("time.prevMonth")} onPress={() => move(-1)} hitSlop={8} style={{ padding: 8 }}>
            <View style={{ transform: [{ rotate: "180deg" }] }}><Icon name="right" size={18} color={c.text2} /></View>
          </Pressable>
          <Text style={{ flex: 1, textAlign: "center", color: c.text, fontSize: 15, fontWeight: "700" }}>{monthLabel}</Text>
          {!isThisMonth ? (
            <Pressable accessibilityRole="button" onPress={() => { setYm({ y: y0, m: m0 - 1 }); setPicked(todayKey); }} hitSlop={6} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
              <T size={13} weight="600" tone="brandText">{tr("projects.today")}</T>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={tr("time.nextMonth")} onPress={() => move(1)} hitSlop={8} style={{ padding: 8 }}>
            <Icon name="right" size={18} color={c.text2} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row" }}>
          {heads.map((h, i) => <Text key={i} style={{ flex: 1, textAlign: "center", color: c.muted, fontSize: 12, fontWeight: "700" }}>{h}</Text>)}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={{ flexDirection: "row" }}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} style={{ flex: 1, height: 48 }} />;
              const k = ymd(ym.y, ym.m, d);
              const items = byDay.get(k) ?? [];
              const on = k === picked;
              const today = k === todayKey;
              return (
                <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={items.length ? tr("projects.dayA11y", { day: `${d} ${monthLabel}`, count: items.length }) : `${d} ${monthLabel}`}
                  onPress={() => setPicked(on ? null : k)} style={{ flex: 1, height: 48, alignItems: "center", paddingTop: 3, gap: 3 }}>
                  <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.brand : today ? c.tint : "transparent" }}>
                    <Text style={{ color: on ? c.onBrand : today ? c.brandText : c.text, fontSize: 15, fontWeight: on || today ? "700" : "500" }}>{d}</Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 2, height: 6 }}>
                    {items.slice(0, 3).map((t) => <View key={t.id} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: dotColor(t) }} />)}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <T size={12} tone="muted" style={{ paddingHorizontal: 20, paddingTop: 6 }}>{tr("projects.calendarTz")}</T>
      <T size={12} weight="700" tone="text2" style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6, letterSpacing: 0.6 }}>
        {(picked ? fmtDate(new Date(`${picked}T12:00:00Z`), { weekday: "long", day: "numeric", month: "long" }, "UTC") : tr("projects.noDate")).toUpperCase()}
      </T>
      {list.map((t) => <ProjectTaskRow key={t.id} t={t} tz={tz} onChanged={onChanged} />)}
      {!list.length ? <T size={14} tone="muted" style={{ textAlign: "center", paddingVertical: 18, paddingHorizontal: 16 }}>{picked ? tr("projects.nothingThisDay") : tr("projects.allDated")}</T> : null}
    </View>
  );
}
