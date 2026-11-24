import { RealtimeEvent } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Alert, RefreshControl, SectionList, View } from "react-native";
import { Pressable } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView } from "react-native-safe-area-context";
import { QuickAdd } from "@/components/quick-add";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDue, tomorrowLocal } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";

export type TaskRow = { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; projectName: string | null; completedAt: string | null; checklistDone: number; checklistTotal: number; comments: number; blockedBy: number };
const PRI: Record<string, string> = { urgent: "🔴", high: "🟠", medium: "🔵", low: "⚪" };

/** My tasks (design MTasks): swipe right = done, swipe left = tomorrow. */
export default function Tasks() {
  const c = useTheme();
  const { me } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const { data, loading, refreshing, reload: load, refresh, error } = useApi<{ tasks: TaskRow[] }>("/api/tasks?scope=my");
  const [now, setNow] = useState(() => Date.now());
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
    return Object.entries(g).filter(([, v]) => v.length).map(([title, data]) => ({ title, data }));
  }, [data, tz, now]);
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
        <T size={30} weight="700" style={{ paddingHorizontal: Spacing.four, paddingVertical: Spacing.two }}>My tasks</T>
        <QuickAdd onAdded={() => void reload()} />
        <SectionList
          style={{ marginTop: Spacing.two }}
          sections={sections}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
          ListEmptyComponent={!loading ? <Empty title={error ? "Couldn't load tasks" : "Nothing on your list 🎉"} body={error ?? "Swipe right to finish a task, left to move it to tomorrow."} /> : undefined}
          renderSectionHeader={({ section }) => (
            <T size={13} weight="700" tone={section.title === "Overdue" ? "danger" : "text2"} style={{ backgroundColor: c.bg, paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: 4 }}>
              {section.title.toUpperCase()} · {section.data.length}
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
      renderLeftActions={() => <View style={{ flex: 1, backgroundColor: c.success, justifyContent: "center", paddingLeft: Spacing.four }}><T weight="700" style={{ color: "#fff" }}>✓ Done</T></View>}
      renderRightActions={() => <View style={{ flex: 1, backgroundColor: c.info, justifyContent: "center", alignItems: "flex-end", paddingRight: Spacing.four }}><T weight="700" style={{ color: "#fff" }}>Tomorrow →</T></View>}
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
        style={{ backgroundColor: c.bg, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: 2, borderBottomWidth: 1, borderColor: c.border }}
      >
        <T weight="600" numberOfLines={2}>{PRI[item.priority] ? `${PRI[item.priority]} ` : ""}{item.title}</T>
        <T tone={overdue ? "danger" : "text2"} size={13}>
          {[item.key, item.projectName, item.dueAt ? fmtDue(item.dueAt, item.dueAllDay, tz) : null, item.checklistTotal ? `☑ ${item.checklistDone}/${item.checklistTotal}` : null, item.blockedBy ? "blocked" : null, item.status === "in_review" ? "in review" : null].filter(Boolean).join(" · ")}
        </T>
      </Pressable>
    </ReanimatedSwipeable>
  );
}
