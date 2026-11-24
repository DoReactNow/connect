import { RealtimeEvent } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Alert, RefreshControl, SectionList, View } from "react-native";
import { Pressable } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { OrgBadge } from "@/components/kit";
import { QuickAdd } from "@/components/quick-add";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDue, tomorrowLocal } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";

export type TaskRow = { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; projectName: string | null; projectColor?: string | null; completedAt: string | null; checklistDone: number; checklistTotal: number; comments: number; blockedBy: number };

/** My tasks (design MTasks): swipe right = done, swipe left = tomorrow. */
export default function Tasks() {
  const c = useTheme();
  const { me } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const { data, loading, refreshing, reload: load, refresh, error } = useApi<{ tasks: TaskRow[] }>("/api/tasks?scope=my");
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<"today" | "upcoming" | "overdue">("today");
  const reload = () => load().then(() => setNow(Date.now()));
  useRealtime(RealtimeEvent.TaskChanged, () => void refresh().then(() => setNow(Date.now())));
  const sections = useMemo(() => {
    const today = dayKey(new Date(), tz);
    const g = { Overdue: [] as TaskRow[], Today: [] as TaskRow[], Upcoming: [] as TaskRow[], "No date": [] as TaskRow[] };
    for (const t of data?.tasks ?? []) {
      if (t.completedAt) continue;
      if (!t.dueAt) g["No date"].push(t);
      else if (dayKey(new Date(t.dueAt), tz) === today && (t.dueAllDay || new Date(t.dueAt).getTime() >= now)) g.Today.push(t);
      else if (new Date(t.dueAt).getTime() < now) g.Overdue.push(t);
      else g.Upcoming.push(t);
    }
    const keep = view === "today" ? ["Overdue", "Today"] : view === "upcoming" ? ["Upcoming", "No date"] : ["Overdue"];
    return Object.entries(g).filter(([k, v]) => v.length && keep.includes(k)).map(([title, data]) => ({ title, data }));
  }, [data, tz, now, view]);
  const overdueN = useMemo(() => (data?.tasks ?? []).filter((t) => !t.completedAt && t.dueAt && new Date(t.dueAt).getTime() < now && !(t.dueAllDay && dayKey(new Date(t.dueAt), tz) === dayKey(new Date(), tz))).length, [data, now, tz]);
  const act = (fn: () => Promise<unknown>) =>
    void fn().then(() => reload()).catch((e: unknown) => Alert.alert("Couldn't update", e instanceof Error ? e.message : "Try again"));
  const done = (t: TaskRow) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    act(() => rpc("task.status", t.id, "done"));
  };
  const tomorrow = (t: TaskRow) => act(() => rpc("task.update", t.id, { due: tomorrowLocal(t.dueAt, t.dueAllDay, tz), dueTz: tz }));
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* Design board "Mobile · My Tasks": org badge + title, Today / Upcoming / Overdue switch */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.three }}>
          <OrgBadge name={me?.org.name} />
          <T size={28} weight="700" style={{ flex: 1 }}>My Tasks</T>
        </View>
        <View style={{ flexDirection: "row", marginHorizontal: Spacing.four, marginBottom: Spacing.three, padding: 3, borderRadius: 12, backgroundColor: c.hover }}>
          {(["today", "upcoming", "overdue"] as const).map((v) => (
            <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }} style={{ flex: 1, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: view === v ? c.surface : "transparent" }}>
              <T size={14} weight="600" tone={view === v ? "text" : "text2"}>{v === "today" ? "Today" : v === "upcoming" ? "Upcoming" : `Overdue${overdueN ? ` · ${overdueN}` : ""}`}</T>
            </Pressable>
          ))}
        </View>
        <QuickAdd onAdded={() => void reload()} />
        <SectionList
          style={{ marginTop: Spacing.two }}
          sections={sections}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
          ListEmptyComponent={!loading ? <Empty title={error ? "Couldn't load tasks" : "Nothing here 🎉"} body={error ?? undefined} /> : undefined}
          ListFooterComponent={sections.length ? <T size={13} tone="muted" style={{ textAlign: "center", paddingVertical: Spacing.four }}>Swipe right to complete · left to move to tomorrow</T> : undefined}
          renderSectionHeader={({ section }) => (
            <T size={12} weight="700" tone="text2" style={{ backgroundColor: c.bg, paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: 6, letterSpacing: 0.6 }}>
              {section.title.toUpperCase()}
            </T>
          )}
          renderItem={({ item, section }) => <SwipeRow item={item} overdue={section.title === "Overdue"} tz={tz} onDone={done} onTomorrow={tomorrow} />}
        />
      </SafeAreaView>
    </Screen>
  );
}

/** One task row: swipe right = done, swipe left = tomorrow; the row snaps back after the action. */
function SwipeRow({ item, overdue, tz, onDone, onTomorrow }: { item: TaskRow; overdue: boolean; tz: string; onDone: (t: TaskRow) => void; onTomorrow: (t: TaskRow) => void }) {
  const c = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={2}
      leftThreshold={70}
      rightThreshold={70}
      renderLeftActions={() => <View style={{ flex: 1, backgroundColor: c.success, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: Spacing.four }}><Icon name="check" size={20} color="#FFFFFF" strokeWidth={2.4} /><T weight="700" style={{ color: "#fff" }}>Done</T></View>}
      renderRightActions={() => <View style={{ flex: 1, backgroundColor: c.warning, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingRight: Spacing.four }}><T weight="700" style={{ color: "#fff" }}>Tomorrow</T><Icon name="clock" size={20} color="#FFFFFF" strokeWidth={2} /></View>}
      onSwipeableOpen={(dir) => {
        ref.current?.close();
        if (dir === "right") onDone(item);
        else onTomorrow(item);
      }}
    >
      <Pressable
        onPress={() => router.push(`/task/${item.key}`)}
        accessibilityRole="button"
        accessibilityActions={[{ name: "done", label: "Mark done" }, { name: "tomorrow", label: "Move to tomorrow" }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === "done" ? onDone(item) : onTomorrow(item))}
        style={{ backgroundColor: c.surface, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: Spacing.four, paddingVertical: 14, borderBottomWidth: 1, borderColor: c.border }}
      >
        <Pressable onPress={() => onDone(item)} accessibilityRole="checkbox" accessibilityLabel={`Complete ${item.title}`} hitSlop={10} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: item.status === "in_review" ? c.warning : c.border2 }} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T size={16} weight="600" numberOfLines={2}>{item.title}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{item.key}</T>
            {item.projectName ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: c.hover, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, flexShrink: 1 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: item.projectColor ?? c.brand }} />
                <T size={12} tone="text2" numberOfLines={1}>{item.projectName}</T>
              </View>
            ) : null}
            {item.blockedBy ? <T size={12} tone="danger" weight="600">blocked</T> : null}
          </View>
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {item.dueAt ? (
            <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: overdue ? c.dangerTint : c.warnTint }}>
              <T size={12} weight="700" style={{ color: overdue ? c.danger : c.warning }}>{fmtDue(item.dueAt, item.dueAllDay, tz)}</T>
            </View>
          ) : null}
          {item.priority !== "none" && item.priority ? <Icon name="flag" size={15} color={item.priority === "urgent" || item.priority === "high" ? c.danger : item.priority === "medium" ? c.warning : c.muted} strokeWidth={2} /> : null}
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}
