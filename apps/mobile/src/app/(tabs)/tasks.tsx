import { RealtimeEvent } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Alert, RefreshControl, SectionList, View } from "react-native";
import { Pressable } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Fab, FAB_CLEARANCE, IconButton, PriorityBadge, ProjectChip, TopBar } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { Colors, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDue, tomorrowLocal } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { useT, type TKey } from "@/lib/i18n";

/** Section ids stay English (used in code); shown in the person's language. */
const SECTION: Record<string, TKey> = { Overdue: "tasks.overdue", Today: "tasks.today", Upcoming: "tasks.upcoming", "No date": "tasks.noDate" };

export type TaskRow = { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; projectName: string | null; projectColor?: string | null; completedAt: string | null; checklistDone: number; checklistTotal: number; comments: number; blockedBy: number };

/** My tasks (design MTasks): Filter, Today / Upcoming / Overdue, swipe right = done, swipe left = snooze to tomorrow, + opens New task. */
export default function Tasks() {
  const c = useTheme();
  const tr = useT();
  const { me } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const { data, loading, refreshing, reload: load, refresh, error } = useApi<{ tasks: TaskRow[] }>("/api/tasks?scope=my");
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<"today" | "upcoming" | "overdue">("today");
  const [project, setProject] = useState<string | null>(null);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const reload = () => load().then(() => setNow(Date.now()));
  useRealtime(RealtimeEvent.TaskChanged, () => void refresh().then(() => setNow(Date.now())));
  const sections = useMemo(() => {
    const today = dayKey(new Date(), tz);
    const g = { Overdue: [] as TaskRow[], Today: [] as TaskRow[], Upcoming: [] as TaskRow[], "No date": [] as TaskRow[] };
    for (const t of data?.tasks ?? []) {
      if (t.completedAt) continue;
      if (project && t.projectName !== project) continue;
      if (urgentOnly && t.priority !== "urgent" && t.priority !== "high") continue;
      if (!t.dueAt) g["No date"].push(t);
      else if (dayKey(new Date(t.dueAt), tz) === today && (t.dueAllDay || new Date(t.dueAt).getTime() >= now)) g.Today.push(t);
      else if (new Date(t.dueAt).getTime() < now) g.Overdue.push(t);
      else g.Upcoming.push(t);
    }
    const keep = view === "today" ? ["Overdue", "Today"] : view === "upcoming" ? ["Upcoming", "No date"] : ["Overdue"];
    return Object.entries(g).filter(([k, v]) => v.length && keep.includes(k)).map(([title, data]) => ({ title, data }));
  }, [data, tz, now, view, project, urgentOnly]);
  const overdueN = useMemo(() => (data?.tasks ?? []).filter((t) => !t.completedAt && t.dueAt && new Date(t.dueAt).getTime() < now && !(t.dueAllDay && dayKey(new Date(t.dueAt), tz) === dayKey(new Date(), tz))).length, [data, now, tz]);
  const act = (fn: () => Promise<unknown>) =>
    void fn().then(() => reload()).catch((e: unknown) => Alert.alert(tr("common.couldntUpdate"), e instanceof Error ? e.message : tr("common.tryAgain")));
  const done = (t: TaskRow) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    act(() => rpc("task.status", t.id, "done"));
  };
  const projects = [...new Set((data?.tasks ?? []).filter((t) => !t.completedAt && t.projectName).map((t) => t.projectName!))].sort();
  const filters = () =>
    showSheet(tr("tasks.filter"), [
      { label: tr("tasks.allMine"), icon: "tasks", checked: !project && !urgentOnly, onPress: () => { setProject(null); setUrgentOnly(false); } },
      { label: tr("tasks.urgentHigh"), icon: "flag", checked: urgentOnly, onPress: () => setUrgentOnly((v) => !v) },
      ...projects.map((p) => ({ label: p, icon: "hash" as const, checked: project === p, onPress: () => setProject(project === p ? null : p) })),
    ]);
  const filtered = !!project || urgentOnly;
  const tomorrow = (t: TaskRow) => act(() => rpc("task.update", t.id, { due: tomorrowLocal(t.dueAt, t.dueAllDay, tz), dueTz: tz }));
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* Design board "Mobile · My Tasks": org badge + title + Filter, Today / Upcoming / Overdue switch */}
        <TopBar title={tr("tasks.title")} org={me?.org.name} subtitle={filtered ? [project, urgentOnly ? tr("tasks.urgentHighShort") : null].filter(Boolean).join(" · ") : undefined} right={<IconButton icon="settings" label={tr("tasks.filter")} onPress={filters} color={filtered ? c.brandText : undefined} filled={filtered ? "hover" : undefined} />} />
        <View style={{ flexDirection: "row", marginHorizontal: Spacing.four, marginBottom: Spacing.three, padding: 3, borderRadius: 12, backgroundColor: c.hover }}>
          {(["today", "upcoming", "overdue"] as const).map((v) => (
            <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }} style={{ flex: 1, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: view === v ? c.surface : "transparent" }}>
              <T size={14} weight="600" tone={view === v ? "text" : "text2"} numberOfLines={1}>{v === "today" ? tr("tasks.today") : v === "upcoming" ? tr("tasks.upcoming") : overdueN ? tr("tasks.overdueN", { count: overdueN }) : tr("tasks.overdue")}</T>
            </Pressable>
          ))}
        </View>
        <SectionList keyboardShouldPersistTaps="handled"
          style={{ marginTop: Spacing.two }}
          sections={sections}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
          ListEmptyComponent={loading && !data ? <ListSkeleton rows={5} avatar={22} label={tr("tasks.loading")} /> : error && !data ? <Empty title={tr("tasks.couldntLoad")} body={error} action={{ label: tr("common.tryAgain"), onPress: () => void reload() }} /> : <Empty title={view === "overdue" ? tr("tasks.nothingOverdue") : tr("common.nothingHere")} body={view === "today" ? tr("tasks.noneToday") : undefined} />}
          ListFooterComponent={sections.length ? <T size={12} tone="muted" style={{ textAlign: "center", paddingTop: Spacing.three, paddingBottom: FAB_CLEARANCE - 40 }}>{tr("tasks.swipeHelp")}</T> : undefined}
          renderSectionHeader={({ section }) => (
            <T size={12} weight="700" tone="text2" style={{ backgroundColor: c.bg, paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: 6, letterSpacing: 0.6 }}>
              {(SECTION[section.title] ? tr(SECTION[section.title]!) : section.title).toUpperCase()}
            </T>
          )}
          renderItem={({ item, section }) => <SwipeRow item={item} overdue={section.title === "Overdue"} tz={tz} onDone={done} onTomorrow={tomorrow} />}
        />
        <Fab icon="plus" label={tr("tasks.addTask")} onPress={() => router.push("/new-task")} />
      </SafeAreaView>
    </Screen>
  );
}

/** One task row: swipe right = done, swipe left = tomorrow; the row snaps back after the action. */
function SwipeRow({ item, overdue, tz, onDone, onTomorrow }: { item: TaskRow; overdue: boolean; tz: string; onDone: (t: TaskRow) => void; onTomorrow: (t: TaskRow) => void }) {
  const c = useTheme();
  const tr = useT();
  const ref = useRef<SwipeableMethods>(null);
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={2}
      leftThreshold={70}
      rightThreshold={70}
      renderLeftActions={() => <View style={{ flex: 1, backgroundColor: c.online, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: Spacing.four }}><Icon name="check" size={20} color="#FFFFFF" strokeWidth={2.4} /><T weight="700" style={{ color: "#FFFFFF" }}>{tr("tasks.done")}</T></View>}
      renderRightActions={() => <View style={{ flex: 1, backgroundColor: c.away, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingRight: Spacing.four }}><T weight="700" style={{ color: Colors.light.text }}>{tr("tasks.snooze")}</T><Icon name="clock" size={20} color={Colors.light.text} strokeWidth={2.2} /></View>}
      onSwipeableOpen={(dir) => {
        ref.current?.close();
        if (dir === "right") onDone(item);
        else onTomorrow(item);
      }}
    >
      <Pressable
        onPress={() => router.push(`/task/${item.key}`)}
        accessibilityRole="button"
        accessibilityActions={[{ name: "done", label: tr("tasks.markDone") }, { name: "tomorrow", label: tr("tasks.snoozeTomorrow") }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === "done" ? onDone(item) : onTomorrow(item))}
        style={{ backgroundColor: c.surface, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: Spacing.four, paddingVertical: 14, borderBottomWidth: 1, borderColor: c.border }}
      >
        <Pressable onPress={() => onDone(item)} accessibilityRole="checkbox" accessibilityLabel={tr("tasks.completeA11y", { title: item.title })} hitSlop={10} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: item.status === "in_review" ? c.warning : c.border2 }} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T size={16} weight="600" numberOfLines={2}>{item.title}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{item.key}</T>
            {item.projectName ? <ProjectChip name={item.projectName} color={item.projectColor} /> : null}
            {item.blockedBy ? <T size={12} tone="danger" weight="600">{tr("tasks.blocked")}</T>
 : null}
          </View>
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {item.dueAt ? (
            <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: overdue ? c.dangerTint : c.warnTint }}>
              <T size={12} weight="700" style={{ color: overdue ? c.danger : c.warning }}>{fmtDue(item.dueAt, item.dueAllDay, tz)}</T>
            </View>
          ) : null}
          <PriorityBadge priority={item.priority} />
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}
