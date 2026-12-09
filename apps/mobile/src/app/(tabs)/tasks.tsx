import { RealtimeEvent } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, RefreshControl, ScrollView, SectionList, TextInput, View } from "react-native";
import { Pressable } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Chip, Fab, FAB_CLEARANCE, IconButton, Pill, PriorityBadge, priorityLabel, ProjectChip, TopBar } from "@/components/kit";
import { bucket, GROUPS, inTab, isOverdue, sectionsFor, type GroupBy, type Scope, type Tab, type TaskRow } from "@/components/tasks/views/sections";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { Colors, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { fmtDue, tomorrowLocal } from "@/lib/dates";
import { useCan, useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { useDebounced } from "@/lib/debounce";
import { useT } from "@/lib/i18n";

export type { TaskRow };

type Priority = "" | "urgentHigh" | "urgent" | "high" | "medium" | "low";

/**
 * Tasks tab (design MTasks): views My tasks / Assigned by me / To review (+ Projects), Today / Upcoming / Overdue / Done,
 * search, filter + group by; swipe right = done, swipe left = snooze to tomorrow, + opens New task.
 * Phone parity B2/B3 (2026-12-09): same lists as the website's My tasks / Assigned by me / Waiting for review.
 */
export default function Tasks() {
  const c = useTheme();
  const tr = useT();
  const { me, meta } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  // Settings → Roles: "See the manager dashboards" / "Set up task automations" (2026-12-09)
  const can = useCan();
  const canDashboard = can("view_dashboard");
  const canAutomate = can("manage_automations");
  const canManage = canDashboard || canAutomate;
  const [scope, setScope] = useState<Scope>("my");
  const [view, setView] = useState<Tab>("today");
  const [group, setGroup] = useState<GroupBy>("due");
  const [project, setProject] = useState<string | null>(null); // project id, "none" = no project
  const [priority, setPriority] = useState<Priority>("");
  // Search: typed text, sent to the server 300 ms after the last key
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const path = `/api/tasks?scope=${scope}&doneDays=7${dq ? `&q=${encodeURIComponent(dq)}` : ""}`;
  const { data, loading, refreshing, reload: load, refresh, error } = useApi<{ tasks: TaskRow[] }>(path, { cache: !dq });
  // Open-task counts beside the views (like the website's Tasks menu). Same addresses as the lists themselves, so
  // the list on screen and its count are one request (shared + cached), and the count of the view on screen comes
  // from the list already loaded.
  const nMy = useApi<{ tasks: TaskRow[] }>("/api/tasks?scope=my&doneDays=7");
  const nAssigned = useApi<{ tasks: TaskRow[] }>("/api/tasks?scope=assigned_by_me&doneDays=7");
  const nReview = useApi<{ tasks: TaskRow[] }>("/api/tasks?scope=review&doneDays=7");
  const counters = { my: nMy, assigned_by_me: nAssigned, review: nReview } as const;
  const [now, setNow] = useState(() => Date.now());
  const others = () => (Object.keys(counters) as Scope[]).filter((s) => s !== scope).map((s) => counters[s].refresh());
  const reload = () => Promise.all([load(), ...others()]).then(() => setNow(Date.now()));
  // A task changed somewhere in the organisation (QA 2026-12-10: this reloaded 4 full lists every time): one
  // reload of the list on screen shortly after a burst of changes; the other two counts catch up a little later.
  const soonList = useDebounced(() => refresh().then(() => setNow(Date.now())), 800);
  const soonCounts = useDebounced(() => Promise.all(others()), 15_000);
  useRealtime(RealtimeEvent.TaskChanged, () => {
    soonList();
    soonCounts();
  });

  const tasks = useMemo(
    () =>
      (data?.tasks ?? []).filter((t) => {
        if (project && (project === "none" ? t.projectId : t.projectId !== project)) return false;
        if (priority === "urgentHigh") return t.priority === "urgent" || t.priority === "high";
        return !priority || t.priority === priority;
      }),
    [data, project, priority],
  );
  const b = useMemo(() => bucket(tasks, tz, now), [tasks, tz, now]);
  const sections = useMemo(() => sectionsFor(b, view, group, tr), [b, view, group, tr]);
  const shown = inTab(b, view).length;

  const act = (fn: () => Promise<unknown>) =>
    void fn().then(() => reload()).catch((e: unknown) => Alert.alert(tr("common.couldntUpdate"), e instanceof Error ? e.message : tr("common.tryAgain")));
  const done = (t: TaskRow) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    act(() => rpc("task.status", t.id, "done"));
  };
  const reopen = (t: TaskRow) => act(() => rpc("task.status", t.id, "todo"));
  const tomorrow = (t: TaskRow) => act(() => rpc("task.update", t.id, { due: tomorrowLocal(t.dueAt, t.dueAllDay, tz), dueTz: tz }));

  // Projects to filter by: the organisation's list, plus any project a task here belongs to
  const projects = useMemo(() => {
    const m = new Map((meta?.projects ?? []).map((p) => [p.id, p.name]));
    for (const t of data?.tasks ?? []) if (t.projectId && t.projectName && !m.has(t.projectId)) m.set(t.projectId, t.projectName);
    return [...m].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name));
  }, [meta, data]);
  const projectName = project === "none" ? tr("taskViews.noProject") : project ? (projects.find((p) => p.id === project)?.name ?? tr("taskViews.project")) : null;
  const priorityName = priority === "urgentHigh" ? tr("tasks.urgentHighShort") : priority ? priorityLabel(priority) : null;
  const groupName = (g: GroupBy) => tr(`taskViews.group.${g}`);
  const filtered = !!project || !!priority;

  const pickPriority = () =>
    showSheet(tr("taskViews.priority"), [
      { label: tr("taskViews.anyPriority"), checked: !priority, onPress: () => setPriority("") },
      { label: tr("tasks.urgentHigh"), icon: "flag", checked: priority === "urgentHigh", onPress: () => setPriority("urgentHigh") },
      ...(["urgent", "high", "medium", "low"] as const).map((p) => ({ label: priorityLabel(p)!, icon: "flag" as const, checked: priority === p, onPress: () => setPriority(p) })),
    ]);
  const pickProject = () =>
    showSheet(tr("taskViews.project"), [
      { label: tr("taskViews.anyProject"), checked: !project, onPress: () => setProject(null) },
      { label: tr("taskViews.noProject"), checked: project === "none", onPress: () => setProject("none") },
      ...projects.map((p) => ({ label: p.name, icon: "hash" as const, checked: project === p.id, onPress: () => setProject(p.id) })),
    ]);
  const pickGroup = () => showSheet(tr("taskViews.groupBy"), GROUPS.map((g) => ({ label: groupName(g), checked: group === g, onPress: () => setGroup(g) })));
  const filters = () =>
    showSheet(tr("taskViews.filterSheet"), [
      { label: tr("taskViews.allTasks"), icon: "tasks", checked: !filtered, onPress: () => { setProject(null); setPriority(""); } },
      { label: tr("taskViews.priority"), icon: "flag", right: priorityName ?? tr("taskViews.anyPriority"), onPress: pickPriority },
      { label: tr("taskViews.project"), icon: "hash", right: projectName ?? tr("taskViews.anyProject"), onPress: pickProject },
      { label: tr("taskViews.groupBy"), icon: "list", right: groupName(group), onPress: pickGroup },
    ]);
  const more = () =>
    showSheet(undefined, [
      ...(canDashboard ? [{ label: tr("taskViews.managerDashboard"), icon: "monitor" as const, onPress: () => router.push("/task-dashboard") }] : []),
      ...(canAutomate ? [{ label: tr("taskViews.automations"), icon: "zap" as const, onPress: () => router.push("/automations") }] : []),
      { label: tr("taskViews.projects"), icon: "list", onPress: () => router.push("/projects") },
    ]);
  const closeSearch = () => {
    setSearchOpen(false);
    setQ("");
    setDq("");
  };
  const switchScope = (s: Scope) => {
    // Another view starts on Today, like opening another page of the website's Tasks menu
    if (s !== scope) setView("today");
    setScope(s);
  };

  const subtitle = [projectName, priorityName, group !== "due" ? tr("taskViews.groupBy") + ": " + groupName(group) : null].filter(Boolean).join(" · ") || undefined;
  // Open (not completed) tasks in a view; the view on screen counts from its own list (fresh after each change)
  const open = (l: TaskRow[] | undefined) => (l ?? []).filter((x) => !x.completedAt).length;
  const count = (s: Scope) => (s === scope && !dq && data ? open(data.tasks) : open(counters[s].data?.tasks));
  const empty =
    loading && !data ? (
      <ListSkeleton rows={5} avatar={22} label={tr("tasks.loading")} />
    ) : error && !data ? (
      <Empty title={tr("tasks.couldntLoad")} body={error} action={{ label: tr("common.tryAgain"), onPress: () => void reload() }} />
    ) : (dq || filtered) && !tasks.length ? (
      <Empty title={tr("taskViews.noMatch")} body={tr("taskViews.noMatchBody")} />
    ) : !tasks.length && scope === "review" ? (
      <Empty title={tr("taskViews.nothingToReview")} body={tr("taskViews.nothingToReviewBody")} />
    ) : !tasks.length && scope === "assigned_by_me" ? (
      <Empty title={tr("taskViews.nothingAssigned")} body={tr("taskViews.nothingAssignedBody")} />
    ) : view === "overdue" ? (
      <Empty title={tr("tasks.nothingOverdue")} />
    ) : view === "done" ? (
      <Empty title={tr("taskViews.nothingCompleted")} />
    ) : view === "upcoming" ? (
      <Empty title={tr("taskViews.nothingComingUp")} />
    ) : (
      <Empty title={tr("common.nothingHere")} body={scope === "my" ? tr("tasks.noneToday") : undefined} />
    );

  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* Design board "Mobile · My Tasks": org badge + title + Search / Filter (+ More for managers) */}
        <TopBar
          title={tr("taskViews.title")}
          org={me?.org.name}
          subtitle={subtitle}
          right={
            <View style={{ flexDirection: "row" }}>
              <IconButton icon="search" label={searchOpen ? tr("taskViews.closeSearch") : tr("taskViews.search")} onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))} color={searchOpen ? c.brandText : undefined} filled={searchOpen ? "hover" : undefined} />
              <IconButton icon="settings" label={tr("taskViews.filterSheet")} onPress={filters} color={filtered || group !== "due" ? c.brandText : undefined} filled={filtered || group !== "due" ? "hover" : undefined} />
              {canManage ? <IconButton icon="more" label={tr("taskViews.more")} onPress={more} /> : null}
            </View>
          }
        />
        {searchOpen ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: Spacing.four, marginBottom: Spacing.three, paddingHorizontal: 12, height: 40, borderRadius: 12, backgroundColor: c.hover }}>
            <Icon name="search" size={17} color={c.muted} />
            <TextInput
              autoFocus
              value={q}
              onChangeText={setQ}
              placeholder={tr("taskViews.searchPh")}
              placeholderTextColor={c.muted}
              accessibilityLabel={tr("taskViews.search")}
              returnKeyType="search"
              autoCorrect={false}
              style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 0 }}
            />
            {q ? (
              <Pressable onPress={() => { setQ(""); setDq(""); }} accessibilityRole="button" accessibilityLabel={tr("taskViews.clearSearch")} hitSlop={10}>
                <Icon name="x" size={17} color={c.text2} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {/* Views (website Tasks menu): counts of open tasks; Projects opens the projects list */}
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={tr("taskViews.views")} contentContainerStyle={{ gap: 8, paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.three }}>
            <Chip label={tr("taskViews.my")} icon="inbox" count={count("my")} on={scope === "my"} onPress={() => switchScope("my")} />
            <Chip label={tr("taskViews.assignedByMe")} icon="send" count={count("assigned_by_me")} on={scope === "assigned_by_me"} onPress={() => switchScope("assigned_by_me")} />
            <Chip label={tr("taskViews.toReview")} icon="checks" count={count("review")} on={scope === "review"} onPress={() => switchScope("review")} />
            <Chip label={tr("taskViews.projects")} icon="list" on={false} onPress={() => router.push("/projects")} />
          </ScrollView>
        </View>
        <View accessibilityRole="tablist" accessibilityLabel={tr("taskViews.tabsA11y")} style={{ flexDirection: "row", marginHorizontal: Spacing.four, marginBottom: Spacing.three, padding: 3, borderRadius: 12, backgroundColor: c.hover }}>
          {(["today", "upcoming", "overdue", "done"] as const).map((v) => (
            <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }} style={{ flex: 1, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, backgroundColor: view === v ? c.surface : "transparent" }}>
              <T size={14} weight="600" tone={view === v ? "text" : v === "overdue" && b.overdue.length ? "danger" : "text2"} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {v === "today" ? tr("tasks.today") : v === "upcoming" ? tr("tasks.upcoming") : v === "done" ? tr("taskViews.doneTab") : b.overdue.length ? tr("tasks.overdueN", { count: b.overdue.length }) : tr("tasks.overdue")}
              </T>
            </Pressable>
          ))}
        </View>
        <SectionList keyboardShouldPersistTaps="handled"
          style={{ marginTop: Spacing.two }}
          sections={sections}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />}
          ListEmptyComponent={empty}
          ListFooterComponent={shown ? <T size={12} tone="muted" style={{ textAlign: "center", paddingTop: Spacing.three, paddingBottom: FAB_CLEARANCE - 40 }}>{view === "done" ? tr("taskViews.reopenHelp") : tr("tasks.swipeHelp")}</T> : undefined}
          renderSectionHeader={({ section }) => (
            <T size={12} weight="700" tone={section.danger ? "danger" : "text2"} style={{ backgroundColor: c.bg, paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: 6, letterSpacing: 0.6 }}>
              {section.title.toUpperCase()}
            </T>
          )}
          renderItem={({ item }) => <SwipeRow item={item} tz={tz} now={now} onDone={done} onTomorrow={tomorrow} onReopen={reopen} />}
        />
        <Fab icon="plus" label={tr("tasks.addTask")} onPress={() => router.push("/new-task")} />
      </SafeAreaView>
    </Screen>
  );
}

/**
 * One task row: swipe right = done, swipe left = tomorrow; the row snaps back after the action.
 * Finished tasks (Done tab) don't swipe: the ticked circle reopens them.
 */
function SwipeRow({ item, tz, now, onDone, onTomorrow, onReopen }: { item: TaskRow; tz: string; now: number; onDone: (t: TaskRow) => void; onTomorrow: (t: TaskRow) => void; onReopen: (t: TaskRow) => void }) {
  const c = useTheme();
  const tr = useT();
  const ref = useRef<SwipeableMethods>(null);
  const finished = !!item.completedAt;
  const overdue = isOverdue(item, tz, now);
  return (
    <ReanimatedSwipeable
      ref={ref}
      enabled={!finished}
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
        accessibilityActions={finished ? [{ name: "reopen", label: tr("task.reopen") }] : [{ name: "done", label: tr("tasks.markDone") }, { name: "tomorrow", label: tr("tasks.snoozeTomorrow") }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === "reopen" ? onReopen(item) : e.nativeEvent.actionName === "done" ? onDone(item) : onTomorrow(item))}
        style={{ backgroundColor: c.surface, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: Spacing.four, paddingVertical: 14, borderBottomWidth: 1, borderColor: c.border }}
      >
        {finished ? (
          <Pressable onPress={() => onReopen(item)} accessibilityRole="checkbox" accessibilityState={{ checked: true }} accessibilityLabel={tr("taskViews.reopenA11y", { title: item.title })} hitSlop={10} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.success, alignItems: "center", justifyContent: "center" }}>
            <Icon name="check" size={14} color="#FFFFFF" strokeWidth={2.6} />
          </Pressable>
        ) : (
          <Pressable onPress={() => onDone(item)} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={tr("tasks.completeA11y", { title: item.title })} hitSlop={10} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: item.status === "in_review" ? c.warning : c.border2 }} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T size={16} weight="600" numberOfLines={2} tone={finished ? "text2" : "text"} style={finished ? { textDecorationLine: "line-through" } : undefined}>{item.title}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{item.key}</T>
            {item.projectName ? <ProjectChip name={item.projectName} color={item.projectColor} /> : null}
            {item.blockedBy ? <T size={12} tone="danger" weight="600">{tr("tasks.blocked")}</T> : null}
          </View>
          {!finished && item.status === "in_review" ? <Pill label={tr("taskViews.inReview")} tone="warning" icon="checks" size={11} /> : null}
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {finished ? (
            <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: c.successTint }}>
              <T size={12} weight="700" style={{ color: c.success }}>{tr("taskViews.doneOn", { when: fmtDue(item.completedAt!, true, tz) })}</T>
            </View>
          ) : item.dueAt ? (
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
