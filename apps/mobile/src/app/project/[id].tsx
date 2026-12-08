import { RealtimeEvent } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icon";
import { Fab, IconButton, Pill, priorityLabel, taskStatusLabel } from "@/components/kit";
import { ProjectBoard } from "@/components/tasks/board";
import { ProjectCalendar } from "@/components/tasks/calendar";
import { Faces, ProjectTaskRow, STATUS_ORDER, useStatusColor, type PTask } from "@/components/tasks/task-row";
import { DetailSkeleton, Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import type { ProjectListItem, ProjectsFeed } from "../projects";

export type ProjectField = { id: string; name: string; type: "text" | "number" | "select" | "date"; options?: string[] };
export type ProjectDetail = { project: Omit<ProjectListItem, "open" | "done">; memberIds: string[]; fields: ProjectField[] | null; canAdmin: boolean };
type View3 = "list" | "board" | "calendar";
type Sort = "manual" | "due" | "priority" | "newest";
const PRI_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

/**
 * One project (phone parity B1, 2026-12-09) — the website's project page (project-view.tsx): progress, members,
 * List / Board / Calendar, Filter (person, priority, label, status, show all done) and Sort for the list; ★, settings,
 * archive and the project's channel in the header. + adds a task in this project.
 */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const tr = useT();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const people = usePeople();
  const dot = useStatusColor();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const detail = useApi<ProjectDetail>(id ? `/api/m/projects/${id}` : null);
  const feed = useApi<ProjectsFeed>("/api/m/projects");
  const [view, setView] = useState<View3>("list");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("");
  const [label, setLabel] = useState("");
  const [status, setStatus] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [sort, setSort] = useState<Sort>("manual");
  const [closed, setClosed] = useState<Record<string, boolean>>({ done: true }); // Done starts folded, like the website
  // Same query as the website: the board and calendar need every done task; the list shows the last 3 days unless asked
  const q = `/api/tasks?scope=project&projectId=${id}${assignee ? `&assignee=${assignee}` : ""}${priority ? `&priority=${priority}` : ""}${view !== "list" || showDone ? "&includeDone=1" : "&doneDays=3"}`;
  const tasksApi = useApi<{ tasks: PTask[] }>(id ? q : null);
  // Board moves show straight away; cleared when the server's list arrives
  const [movedState, setMoved] = useState<{ for: unknown; map: Record<string, { status: string; position: number }> }>({ for: null, map: {} });
  const moved = movedState.for === tasksApi.data ? movedState.map : null;
  // ★ shows straight away; the server's next projects list replaces it
  const [favState, setFavState] = useState<{ for: unknown; on: boolean } | null>(null);
  useRealtime(RealtimeEvent.TaskChanged, () => void tasksApi.refresh());
  const refreshDetail = detail.refresh;
  useFocusEffect(useCallback(() => void refreshDetail(), [refreshDetail])); // back from Project settings

  const loaded = useMemo(() => (tasksApi.data?.tasks ?? []).map((t) => (moved?.[t.id] ? { ...t, ...moved[t.id] } : t)), [tasksApi.data, moved]);
  const labels = useMemo(() => [...new Set(loaded.flatMap((t) => t.labels))].sort(), [loaded]);
  const all = useMemo(
    () =>
      loaded
        .filter((t) => (!label || t.labels.includes(label)) && (!status || view === "board" || t.status === status))
        .sort((a, b) =>
          sort === "due" ? (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999")
          : sort === "priority" ? (PRI_RANK[a.priority] ?? 9) - (PRI_RANK[b.priority] ?? 9)
          : sort === "newest" ? b.number - a.number
          : a.position - b.position),
    [loaded, label, status, sort, view],
  );
  // List sections in board order; empty ones are left out (website TaskGroup), folded ones keep their count
  const sections = useMemo(
    () => STATUS_ORDER.map((s) => ({ key: s as string, items: all.filter((t) => t.status === s) })).filter((s) => s.items.length).map((s) => ({ ...s, data: closed[s.key] ? [] : s.items })),
    [all, closed],
  );

  const p = detail.data?.project;
  const title = p?.name ?? feed.data?.projects.find((x) => x.id === id)?.name ?? "";
  if (detail.error && !detail.data) {
    const gone = /not found/i.test(detail.error);
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title, headerBackTitle: tr("common.back") }} />
        <Empty title={gone ? tr("projects.notShared") : tr("projects.couldntLoadProject")} body={gone ? undefined : detail.error} action={gone ? undefined : { label: tr("common.tryAgain"), onPress: () => void detail.reload() }} />
      </Screen>
    );
  }
  if (!p || !detail.data) return <Screen><Stack.Screen options={{ headerShown: true, title, headerBackTitle: tr("common.back") }} /><DetailSkeleton label={tr("projects.loadingProject")} /></Screen>;

  const { canAdmin, memberIds } = detail.data;
  const isFav = favState && favState.for === feed.data ? favState.on : (feed.data?.favourites ?? []).includes(p.id);
  const doneN = all.filter((t) => t.status === "done").length;
  const pct = all.length ? Math.round((doneN / all.length) * 100) : 0;
  const filterN = (assignee ? 1 : 0) + (priority ? 1 : 0) + (label ? 1 : 0) + (status && view !== "board" ? 1 : 0);
  const reloadAll = () => Promise.all([detail.reload(), tasksApi.reload()]);
  const afterChange = () => void tasksApi.refresh();

  const toggleFav = () => {
    const on = !isFav;
    void Haptics.selectionAsync();
    setFavState({ for: feed.data, on });
    rpc("project.favourite", p.id, on)
      .then(() => feed.refresh())
      .catch((e: unknown) => {
        setFavState(null);
        Alert.alert(tr("projects.favFailed"), e instanceof Error ? e.message : tr("common.tryAgain"));
      });
  };
  const archive = () =>
    Alert.alert(p.archived ? tr("projects.unarchiveQ") : tr("projects.archiveQ"), p.archived ? undefined : tr("projects.archiveBody"), [
      { text: tr("common.cancel"), style: "cancel" },
      {
        text: p.archived ? tr("projects.unarchiveBtn") : tr("projects.archiveBtn"),
        style: p.archived ? "default" : "destructive",
        onPress: () =>
          void rpc("project.archive", p.id, !p.archived)
            .then(() => Promise.all([detail.refresh(), feed.refresh()]))
            .catch((e: unknown) => Alert.alert(tr("common.couldntUpdate"), e instanceof Error ? e.message : tr("common.tryAgain"))),
      },
    ]);
  const menu = [
    ...(canAdmin ? [{ label: tr("projects.settings"), icon: "settings" as IconName, onPress: () => router.push({ pathname: "/project-edit", params: { id: p.id } }) }] : []),
    ...(p.channelId ? [{ label: tr("projects.openChannel"), icon: "hash" as IconName, onPress: () => router.push(`/chat/${p.channelId}`) }] : []),
    ...(canAdmin ? [{ label: p.archived ? tr("projects.unarchive") : tr("projects.archive"), icon: "inbox" as IconName, destructive: !p.archived, onPress: archive }] : []),
  ];

  // ---- Filter (website: Person, Priority, Label, Status (not on the board), Show all done (list only)) ----
  const pick = (head: string, anyLabel: string, cur: string, opts: { value: string; label: string }[], set: (v: string) => void) =>
    showSheet(head, [{ label: anyLabel, checked: !cur, onPress: () => set("") }, ...opts.map((o) => ({ label: o.label, checked: cur === o.value, onPress: () => set(o.value) }))]);
  const filters = () =>
    showSheet(tr("projects.filter"), [
      { label: tr("projects.person"), icon: "users", right: assignee ? people.name(assignee) : tr("projects.everyone"), onPress: () => pick(tr("projects.person"), tr("projects.everyone"), assignee, people.list.map((x) => ({ value: x.id, label: x.name || x.email })), setAssignee) },
      { label: tr("projects.priority"), icon: "flag", right: priority ? priorityLabel(priority) ?? priority : tr("projects.anyPriority"), onPress: () => pick(tr("projects.priority"), tr("projects.anyPriority"), priority, ["urgent", "high", "medium", "low"].map((k) => ({ value: k, label: priorityLabel(k)! })), setPriority) },
      ...(labels.length ? [{ label: tr("projects.label"), icon: "hash" as IconName, right: label || tr("projects.anyLabel"), onPress: () => pick(tr("projects.label"), tr("projects.anyLabel"), label, labels.map((l) => ({ value: l, label: l })), setLabel) }] : []),
      ...(view !== "board" ? [{ label: tr("projects.status"), icon: "circlecheck" as IconName, right: status ? taskStatusLabel(status) : tr("projects.anyStatus"), onPress: () => pick(tr("projects.status"), tr("projects.anyStatus"), status, STATUS_ORDER.map((s) => ({ value: s, label: taskStatusLabel(s) })), setStatus) }] : []),
      ...(view === "list" ? [{ label: tr("projects.showAllDone"), icon: "checks" as IconName, checked: showDone, onPress: () => setShowDone((v) => !v) }] : []),
      ...(filterN ? [{ label: tr("projects.clearFilters"), icon: "x" as IconName, destructive: true, onPress: () => { setAssignee(""); setPriority(""); setLabel(""); setStatus(""); } }] : []),
    ]);
  const SORTS: Record<Sort, string> = { manual: tr("projects.sorts.manual"), due: tr("projects.sorts.due"), priority: tr("projects.sorts.priority"), newest: tr("projects.sorts.newest") };
  const sortSheet = () => showSheet(tr("projects.sort"), (Object.keys(SORTS) as Sort[]).map((k) => ({ label: SORTS[k], checked: sort === k, onPress: () => setSort(k) })));

  const fabBottom = insets.bottom + 16;
  const listPad = p.archived ? insets.bottom + 24 : fabBottom + 56 + 24;
  const loadingTasks = tasksApi.loading && !tasksApi.data;
  const tasksError = tasksApi.error && !tasksApi.data ? tasksApi.error : null;
  const empty = loadingTasks ? (
    <ListSkeleton rows={5} avatar={22} label={tr("tasks.loading")} />
  ) : tasksError ? (
    <Empty title={tr("tasks.couldntLoad")} body={tasksError} action={{ label: tr("common.tryAgain"), onPress: () => void tasksApi.reload() }} />
  ) : filterN ? (
    <Empty title={tr("projects.noMatch")} action={{ label: tr("projects.clearFilters"), onPress: () => { setAssignee(""); setPriority(""); setLabel(""); setStatus(""); } }} />
  ) : (
    <Empty title={tr("projects.noTasks")} body={p.archived ? undefined : tr("projects.noTasksBody")} />
  );

  const segBtn = (v: View3, text: string, icon: IconName) => (
    <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }}
      style={{ flex: 1, height: 34, borderRadius: 10, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center", backgroundColor: view === v ? c.surface : "transparent" }}>
      <Icon name={icon} size={15} color={view === v ? c.text : c.text2} />
      <T size={13} weight="600" tone={view === v ? "text" : "text2"} numberOfLines={1}>{text}</T>
    </Pressable>
  );
  const header = (
    <View style={{ backgroundColor: c.surface, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: p.color, alignItems: "center", justifyContent: "center" }}>
          <Icon name="tasks" size={18} color="#FFFFFF" strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <T size={13} tone="text2">{tr("projects.progress", { count: all.length, pct })}</T>
            {p.archived ? <Pill label={tr("projects.archived")} /> : null}
          </View>
          {p.description ? <T size={13} tone="text2" numberOfLines={2}>{p.description}</T> : null}
        </View>
        <View accessible accessibilityLabel={tr("projects.membersA11y", { count: memberIds.length })}><Faces ids={memberIds} size={26} max={4} /></View>
      </View>
      {all.length ? (
        <View style={{ height: 4, borderRadius: 2, backgroundColor: c.hover, overflow: "hidden" }}>
          <View style={{ width: `${pct}%`, height: 4, backgroundColor: c.online }} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View accessibilityRole="tablist" accessibilityLabel={tr("projects.view")} style={{ flex: 1, flexDirection: "row", padding: 3, borderRadius: 12, backgroundColor: c.hover }}>
          {segBtn("list", tr("projects.viewList"), "list")}
          {segBtn("board", tr("projects.viewBoard"), "apps")}
          {segBtn("calendar", tr("projects.viewCalendar"), "calendar")}
        </View>
        <IconButton icon="settings" label={filterN ? tr("projects.filterN", { count: filterN }) : tr("projects.filter")} onPress={filters} color={filterN ? c.brandText : undefined} filled={filterN ? "hover" : undefined} />
        {view === "list" ? <IconButton icon="list" label={sort !== "manual" ? tr("projects.sortBy", { sort: SORTS[sort] }) : tr("projects.sort")} onPress={sortSheet} color={sort !== "manual" ? c.brandText : undefined} filled={sort !== "manual" ? "hover" : undefined} /> : null}
      </View>
    </View>
  );

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: p.name,
          headerBackTitle: tr("common.back"),
          headerRight: () => (
            <View style={{ flexDirection: "row" }}>
              <IconButton icon="star" label={isFav ? tr("projects.removeFav") : tr("projects.addFav")} onPress={toggleFav} color={isFav ? c.warning : undefined} />
              {menu.length ? <IconButton icon="more" label={tr("common.more")} onPress={() => showSheet(p.name, menu)} /> : null}
            </View>
          ),
        }}
      />
      {header}
      {view === "list" ? (
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.id}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={tasksApi.refreshing || detail.refreshing} onRefresh={() => void reloadAll()} />}
          contentContainerStyle={{ paddingBottom: listPad }}
          ListEmptyComponent={empty}
          renderSectionHeader={({ section }) => {
            const open = !closed[section.key];
            return (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setClosed((x) => ({ ...x, [section.key]: open }))}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
                <Icon name={open ? "down" : "right"} size={15} color={c.text2} strokeWidth={2} />
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot(section.key) }} />
                <T size={13} weight="700" tone="text">{taskStatusLabel(section.key)}</T>
                <T size={13} weight="600" tone="muted">{section.items.length}</T>
              </Pressable>
            );
          }}
          renderItem={({ item }) => <ProjectTaskRow t={item} tz={tz} onChanged={afterChange} />}
        />
      ) : view === "board" ? (
        loadingTasks || tasksError ? empty : (
          <View style={{ flex: 1, paddingTop: 8 }}>
            <T size={12} tone="muted" style={{ textAlign: "center", paddingHorizontal: 16, paddingBottom: 8 }}>{tr("projects.boardHint")}</T>
            <ProjectBoard tasks={all} tz={tz} projectId={p.id} archived={p.archived} onChanged={afterChange} refreshing={tasksApi.refreshing} onRefresh={() => void reloadAll()} bottomPad={listPad}
              onMoved={(tid, st, position) => setMoved({ for: tasksApi.data, map: { ...(moved ?? {}), [tid]: { status: st, position } } })} />
          </View>
        )
      ) : (
        <ScrollView refreshControl={<RefreshControl refreshing={tasksApi.refreshing} onRefresh={() => void reloadAll()} />} contentContainerStyle={{ paddingTop: 12, paddingBottom: listPad }}>
          {loadingTasks || tasksError ? empty : <ProjectCalendar tasks={all} tz={tz} onChanged={afterChange} />}
        </ScrollView>
      )}
      {!p.archived ? <Fab icon="plus" label={tr("projects.newTask")} bottom={fabBottom} onPress={() => router.push({ pathname: "/new-task", params: { projectId: p.id } })} /> : null}
    </Screen>
  );
}
