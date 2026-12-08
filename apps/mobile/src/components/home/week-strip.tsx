import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDate, fmtTime } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";

export type WeekTask = { id: string; key: string; title: string; dueAt: string | null; dueAllDay: boolean; completedAt: string | null; priority?: string | null };
export type WeekDay = { start: string; count: number; tasks: WeekTask[] };

/**
 * Home → This week (phone parity C1, 2026-12-09; website WeekStrip): 7 days from the person's week start (the server
 * applies Mon / Sun), ‹ › to move a week, dots for tasks due; tap a day to list its tasks. Today also lists what's
 * overdue from before. `card` is Home's card style.
 */
export function WeekStrip({ initial, tz, overdue, now, card }: { initial: WeekDay[]; tz: string; overdue: WeekTask[]; now: number; card: object }) {
  const c = useTheme();
  const t = useT();
  // Another week picked with ‹ ›; this week comes from Home's data, so a Home reload shows the new numbers
  const [other, setOther] = useState<{ offset: number; days: WeekDay[] } | null>(null);
  const offset = other?.offset ?? 0;
  const days = other?.days ?? initial;
  const [busy, setBusy] = useState(false);
  const todayKey = dayKey(new Date(now), tz);
  const keyOf = (iso: string) => dayKey(new Date(iso), tz);
  const pickIn = (d: WeekDay[]) => (d.some((x) => keyOf(x.start) === todayKey) ? todayKey : keyOf(d[0]?.start ?? new Date(now).toISOString()));
  const [sel, setSel] = useState(() => pickIn(initial));
  const go = async (n: number) => {
    setBusy(true);
    try {
      const next = offset + n;
      const d = next === 0 ? initial : await rpc<WeekDay[]>("home.week", next);
      setOther(next === 0 ? null : { offset: next, days: d });
      setSel(pickIn(d));
    } catch (e) {
      Alert.alert(t("homeExtras.couldntLoadWeek"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  if (!days.length) return null;
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => fmtDate(iso, o, tz);
  const title = offset === 0 ? t("homeExtras.thisWeek") : offset === 1 ? t("homeExtras.nextWeek") : offset === -1 ? t("homeExtras.lastWeek") : t("homeExtras.weekOf", { date: f(days[0]!.start, { day: "numeric", month: "short" }) });
  const day = days.find((d) => keyOf(d.start) === sel);
  const extra = offset === 0 && sel === todayKey ? overdue.filter((o) => !(day?.tasks ?? []).some((x) => x.id === o.id)) : [];
  const list = [...extra, ...(day?.tasks ?? [])].sort((a, b) => Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)) || (a.dueAt ?? "").localeCompare(b.dueAt ?? ""));
  const open = list.filter((x) => !x.completedAt).length;
  const shown = list.slice(0, 6);
  const arrow = (dir: -1 | 1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={t(dir < 0 ? "homeExtras.previousWeek" : "homeExtras.nextWeek")} disabled={busy} onPress={() => void go(dir)} hitSlop={6}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.hover : "transparent", opacity: busy ? 0.5 : 1 })}>
      <View style={dir < 0 ? { transform: [{ rotate: "180deg" }] } : undefined}><Icon name="right" size={18} color={c.text2} strokeWidth={2} /></View>
    </Pressable>
  );
  return (
    <View style={card}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 16, paddingRight: 8, paddingTop: 12, paddingBottom: 8 }}>
        <T size={19} weight="700" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">{title}</T>
        {arrow(-1)}
        {arrow(1)}
      </View>
      <View style={{ flexDirection: "row", gap: 2, paddingHorizontal: 10, opacity: busy ? 0.6 : 1 }}>
        {days.map((d) => {
          const k = keyOf(d.start);
          const on = k === sel;
          const isToday = k === todayKey;
          return (
            <Pressable key={d.start} onPress={() => setSel(k)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t("homeExtras.dayA11y", { day: f(d.start, { weekday: "long", day: "numeric" }), count: d.count })}
              style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 3, paddingVertical: 8, borderRadius: 12, backgroundColor: on ? c.brand : pressed ? c.hover : "transparent", borderWidth: isToday && !on ? 1 : 0, borderColor: c.brand })}>
              <T size={11} weight="600" numberOfLines={1} style={{ color: on ? c.onBrand : c.text2 }}>{f(d.start, { weekday: "short" })}</T>
              <T size={16} weight="700" style={{ color: on ? c.onBrand : isToday ? c.brandText : c.text }}>{f(d.start, { day: "numeric" })}</T>
              <View style={{ flexDirection: "row", gap: 2, height: 5 }}>
                {Array.from({ length: Math.min(d.count, 3) }).map((_, i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: on ? c.onBrand : c.brand }} />)}
              </View>
            </Pressable>
          );
        })}
      </View>
      <T size={12} weight="700" tone="text2" style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, letterSpacing: 0.5, textTransform: "uppercase" }}>
        {`${sel === todayKey ? t("homeExtras.today") : day ? f(day.start, { weekday: "short", day: "numeric", month: "short" }) : ""} · ${t("homeExtras.dueCount", { count: open })}`}
      </T>
      {shown.map((task) => {
        const late = !task.completedAt && task.dueAt && Date.parse(task.dueAt) < now;
        const label = task.completedAt ? t("homeExtras.done") : late ? t("homeExtras.overdue") : task.dueAllDay || !task.dueAt ? t("homeExtras.allDay") : fmtTime(task.dueAt, tz);
        return (
          <Pressable key={task.id} onPress={() => router.push({ pathname: "/task/[key]", params: { key: task.key } })} accessibilityRole="button" accessibilityLabel={`${task.title}, ${label}`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
            <T size={13} weight="600" numberOfLines={1} style={{ width: 72, color: late ? c.danger : task.completedAt ? c.success : c.text2 }}>{label}</T>
            <T size={15} weight="600" numberOfLines={1} style={{ flex: 1, color: task.completedAt ? c.text2 : c.text, textDecorationLine: task.completedAt ? "line-through" : "none" }}>{task.title}</T>
          </Pressable>
        );
      })}
      {list.length > shown.length ? (
        <Pressable onPress={() => router.push("/tasks")} accessibilityRole="button" style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border }}>
          <T size={14} weight="700" tone="brandText">{t("homeExtras.moreTasks", { count: list.length - shown.length })}</T>
        </Pressable>
      ) : null}
      {!list.length ? <T tone="muted" size={14} style={{ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.border }}>{sel === todayKey ? t("homeExtras.nothingDueToday") : t("homeExtras.nothingDue")}</T> : null}
      <View style={{ height: 6 }} />
    </View>
  );
}
