import { router, Stack } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Icon } from "@/components/icon";
import { agoText, fmtDuration, StatChip, Tile } from "@/components/insights/bits";
import { Avatar, Chip } from "@/components/kit";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

type Row = {
  userId: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  department: string | null;
  location: string | null;
  teams: string[];
  open: number;
  overdue: number;
  inReview: number;
  doneWeek: number;
  leadsOpen: number;
  leadsReplied: number;
  leadsMissed: number;
  avgReplySecs: number | null;
  lastActive: string | null;
};
type Team = { mode: "everyone" | "reports" | "none"; since: string; leadsOn: boolean; people: Row[] };
type Sort = "name" | "overdue" | "done" | "active";
const SORTS: Sort[] = ["name", "overdue", "done", "active"];
const NONE = "__none"; // "No department"

/**
 * Team dashboard (website /team) — phone parity C4 (2026-12-09). Owners and admins see everyone; managers see the people
 * in teams they manage. Totals, then one card per person: tasks open / overdue / in review / done this week, leads
 * (when switched on) and last active. Sort and department filter as on the website; tap a person for their profile.
 */
export default function TeamDashboard() {
  const c = useTheme();
  const t = useT();
  const [sort, setSort] = useState<Sort>("name");
  const [dept, setDept] = useState("");
  const { data, loading, error, reload, refreshing } = useApi<Team>("/api/m/team");
  const [now, setNow] = useState(() => Date.now());

  const header = <Stack.Screen options={{ headerShown: true, title: t("insights.team.title"), headerBackTitle: t("common.back") }} />;
  if (!data) {
    return (
      <Screen>
        {header}
        {loading || !error ? <DetailSkeleton label={t("insights.team.loading")} /> : <Empty title={t("insights.team.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} />}
      </Screen>
    );
  }

  const all = data.people;
  const departments = [...new Set(all.map((r) => r.department).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b));
  const hasNoDept = all.some((r) => !r.department);
  const deptNow = dept && (dept === NONE || departments.includes(dept)) ? dept : "";
  const filtered = deptNow ? all.filter((r) => (deptNow === NONE ? !r.department : r.department === deptNow)) : all;
  const at = (r: Row) => (r.lastActive ? Date.parse(r.lastActive) : 0);
  const rows = [...filtered].sort((a, b) => (sort === "overdue" ? b.overdue - a.overdue : sort === "done" ? b.doneWeek - a.doneWeek : sort === "active" ? at(b) - at(a) : a.name.localeCompare(b.name)));
  const sum = (k: "open" | "overdue" | "doneWeek") => rows.reduce((a, r) => a + r[k], 0);
  const replied = rows.filter((r) => r.avgReplySecs != null);
  const repliedN = replied.reduce((a, r) => a + r.leadsReplied, 0);
  const teamAvg = replied.length ? Math.round(replied.reduce((a, r) => a + r.avgReplySecs! * r.leadsReplied, 0) / Math.max(1, repliedN)) : null;
  const deptName = (k: string) => (k === NONE ? t("insights.team.noDepartment") : k || t("insights.team.allDepartments"));
  const pickSort = () => showSheet(t("insights.team.sort"), SORTS.map((s) => ({ label: t(`insights.team.sorts.${s}`), checked: sort === s, onPress: () => setSort(s) })));
  const pickDept = () =>
    showSheet(t("insights.team.department"), ["", ...departments, ...(hasNoDept ? [NONE] : [])].map((k) => ({ label: deptName(k), icon: "building" as const, checked: deptNow === k, onPress: () => setDept(k) })));
  const subtitle = [data.mode === "everyone" ? t("insights.team.everyone") : t("insights.team.yourTeams"), t("insights.team.people", { count: rows.length }), t("insights.team.thisWeek")].join(" · ");

  if (data.mode === "reports" && !all.length) {
    return (
      <Screen>
        {header}
        <Empty title={t("insights.team.noReports")} body={t("insights.team.noReportsBody")} />
      </Screen>
    );
  }

  const top = (
    <View style={{ gap: Spacing.three, paddingBottom: Spacing.three }}>
      <T size={13} tone="text2">{subtitle}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.two }}>
        <Chip label={t(`insights.team.sorts.${sort}`)} icon="list" on={sort !== "name"} onPress={pickSort} />
        {departments.length ? <Chip label={deptName(deptNow)} icon="building" on={!!deptNow} onPress={pickDept} /> : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.three }}>
        <Tile label={t("insights.team.openTasks")} value={String(sum("open"))} />
        <Tile label={t("insights.team.overdueTasks")} value={String(sum("overdue"))} danger={sum("overdue") > 0} />
        <Tile label={t("insights.team.doneWeekTile")} value={String(sum("doneWeek"))} success />
        {data.leadsOn ? <Tile label={t("insights.team.avgReplyTile")} value={fmtDuration(teamAvg)} /> : <Tile label={t("insights.team.peopleTile")} value={String(rows.length)} />}
      </View>
    </View>
  );

  return (
    <Screen>
      {header}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.userId}
        contentContainerStyle={{ padding: Spacing.four, paddingBottom: Spacing.six }}
        ListHeaderComponent={top}
        ListEmptyComponent={<Empty title={t("insights.team.nobodyHere")} />}
        ListFooterComponent={rows.length ? <T size={12} tone="muted" style={{ paddingTop: Spacing.three }}>{t("insights.team.note")}</T> : undefined}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload().then(() => setNow(Date.now()))} />}
        renderItem={({ item: r }) => {
          const line1 = [r.title, r.department].filter(Boolean).join(" · ") || r.teams.join(", ") || r.email;
          const line2 = [r.location, r.department ? r.teams.join(", ") : null].filter(Boolean).join(" · ");
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={r.name} onPress={() => router.push(`/person/${r.userId}`)}
              style={({ pressed }) => ({ backgroundColor: pressed ? c.hover : c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10 })}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar id={r.userId} name={r.name} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={16} weight="700" numberOfLines={1}>{r.name}</T>
                  {line1 ? <T size={13} tone="text2" numberOfLines={1}>{line1}</T> : null}
                  {line2 ? <T size={12} tone="muted" numberOfLines={1}>{line2}</T> : null}
                </View>
                <Icon name="right" size={16} color={c.muted} />
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <StatChip text={t("insights.team.open", { count: r.open })} />
                <StatChip text={t("insights.team.overdue", { count: r.overdue })} tone={r.overdue ? "danger" : "neutral"} />
                {r.inReview ? <StatChip text={t("insights.team.inReview", { count: r.inReview })} tone="warning" /> : null}
                <StatChip text={t("insights.team.doneWeek", { count: r.doneWeek })} tone={r.doneWeek ? "success" : "neutral"} />
              </View>
              {data.leadsOn ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <StatChip text={t("insights.team.leadsOpen", { count: r.leadsOpen })} tone="brand" />
                  <StatChip text={t("insights.team.replied", { count: r.leadsReplied })} />
                  <StatChip text={t("insights.team.missed", { count: r.leadsMissed })} tone={r.leadsMissed ? "danger" : "neutral"} />
                  <StatChip text={t("insights.team.avgReply", { time: fmtDuration(r.avgReplySecs) })} />
                </View>
              ) : null}
              <T size={12} tone="muted">{r.lastActive ? t("insights.team.active", { ago: agoText(r.lastActive, now, t) }) : t("insights.team.notActive")}</T>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
