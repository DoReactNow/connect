import { RealtimeEvent } from "@connect/shared";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Icon } from "@/components/icon";
import { Avatar, Chip, useTone, type Tone } from "@/components/kit";
import { Card, DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useRealtime } from "@/lib/realtime";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";

type Period = "week" | "month" | "quarter";
type Person = { userId: string; name: string; open: number; overdue: number; oldestOverdue: string | null; urgentKey: string | null; urgentTitle: string | null; donePeriod: number };
type Dash = {
  kpi: { open: number; openThen: number; overdue: number; overdueThen: number; dueNext: number; dueToday: number; done: number; donePrev: number; avgDays: number | null; avgDaysPrev: number | null };
  people: Person[];
  review: { id: string; key: string; title: string; updatedAt: string; assigneeId: string | null }[];
  progress: { id: string; name: string; color: string; total: number; done: number }[];
  projects: { id: string; name: string; color: string }[];
  period: Period;
  projectId: string | null;
  everyone: boolean;
  periods: { id: Period; label: string; days: number }[];
};
const PERIODS: Period[] = ["week", "month", "quarter"];
const DAYS: Record<Period, number> = { week: 7, month: 30, quarter: 90 };

/**
 * Manager dashboard (website /tasks/dashboard, design TasksDashboard) — phone parity B3 (2026-12-09).
 * Owners, admins and managers: KPIs with ▲/▼ against the previous period, workload, overdue, review queue, projects.
 * No Export CSV here: the in-app browser can't carry the phone's session (the website export needs the web sign-in).
 */
export default function TaskDashboard() {
  const c = useTheme();
  const tr = useT();
  const tone = useTone();
  const [period, setPeriod] = useState<Period>("week");
  const [project, setProject] = useState<string | null>(null);
  const [asTable, setAsTable] = useState(false);
  const { data, loading, error, reload: load, refresh: quiet, refreshing } = useApi<Dash>(`/api/m/tasks-dashboard?period=${period}${project ? `&project=${project}` : ""}`);
  // Another period / project: keep the last numbers on screen until the new ones arrive (no full-screen flash)
  const [last, setLast] = useState<Dash | null>(null);
  if (data && data !== last) setLast(data);
  const d = data ?? (error ? null : last);
  // "Waiting 3 h" / "Oldest: 2 days" count from the last load
  const [now, setNow] = useState(() => Date.now());
  const reload = () => load().then(() => setNow(Date.now()));
  useRealtime(RealtimeEvent.TaskChanged, () => void quiet().then(() => setNow(Date.now())));

  const periodName = (p: Period) => tr(`taskViews.dash.periods.${p}`);
  const vs = tr(`taskViews.dash.vs.${period}`);
  const pill = (t: Tone, text: string) => {
    const [bg, fg] = tone(t);
    return (
      <View style={{ alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: bg }}>
        <T size={11} weight="700" style={{ color: fg }} numberOfLines={2}>{text}</T>
      </View>
    );
  };
  // ▲/▼ against the previous period; `goodWhenUp` decides the colour (same rule as the website)
  const trend = (now: number, then: number, goodWhenUp: boolean, fmt: (n: number) => string = String) => {
    const diff = now - then;
    if (!diff) return pill("neutral", tr("taskViews.dash.noChange", { vs }));
    const up = diff > 0;
    return pill(up === goodWhenUp ? "success" : "danger", `${up ? "▲" : "▼"} ${fmt(Math.abs(diff))} ${vs}`);
  };
  const dd = (n: number) => tr("taskViews.dash.days", { n: n.toFixed(1) });
  const age = (iso: string | null) => {
    if (!iso) return "—";
    const n = Math.max(0, Math.floor((now - Date.parse(iso)) / 86400000));
    return n === 0 ? tr("taskViews.dash.ageToday") : tr("taskViews.dash.ageDays", { count: n });
  };
  const nameOf = (id: string | null) => d?.people.find((p) => p.userId === id)?.name ?? "?";
  const projectName = project ? d?.projects.find((p) => p.id === project)?.name : null;
  const pickProject = () =>
    showSheet(tr("taskViews.dash.projectFilter"), [
      { label: tr("taskViews.dash.allProjects"), checked: !project, onPress: () => setProject(null) },
      ...(d?.projects ?? []).map((p) => ({ label: p.name, icon: "hash" as const, checked: project === p.id, onPress: () => setProject(p.id) })),
    ]);

  const header = <Stack.Screen options={{ headerShown: true, title: tr("taskViews.dash.title"), headerBackTitle: tr("taskViews.title") }} />;
  if (!d) {
    return (
      <Screen>
        {header}
        {loading || !error ? <DetailSkeleton label={tr("taskViews.dash.loading")} /> : <Empty title={tr("taskViews.dash.couldntLoad")} body={error} action={{ label: tr("common.tryAgain"), onPress: () => void reload() }} />}
      </Screen>
    );
  }

  const k = d.kpi;
  const pct = k.donePrev ? Math.round(((k.done - k.donePrev) / k.donePrev) * 100) : null;
  const max = Math.max(1, ...d.people.map((l) => l.open));
  const late = d.people.filter((l) => l.overdue).sort((a, b) => b.overdue - a.overdue);
  const tile = (label: string, value: string, note: React.ReactNode, danger = false) => (
    <Card style={{ flexGrow: 1, flexBasis: "45%", padding: 14, gap: 6 }}>
      <T size={13} weight="600" tone="text2" numberOfLines={2}>{label}</T>
      <T size={28} weight="700" tone={danger ? "danger" : "text"} style={{ fontVariant: ["tabular-nums"] }}>{value}</T>
      {note}
    </Card>
  );
  const section = (title: string, children: React.ReactNode, right?: React.ReactNode) => (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T size={16} weight="700" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
        {right}
      </View>
      {children}
    </Card>
  );
  const legend = (color: string, label: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T size={12} tone="text2">{label}</T>
    </View>
  );
  const num = (v: number, danger = false) => <T size={13} weight={danger ? "700" : "400"} tone={danger ? "danger" : "text"} style={{ width: 50, textAlign: "right", fontVariant: ["tabular-nums"] }}>{v}</T>;
  const head = (label: string) => <T size={12} weight="600" tone="text2" style={{ width: 50, textAlign: "right" }} numberOfLines={1}>{label}</T>;

  return (
    <Screen>
      {header}
      <ScrollView contentContainerStyle={{ padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />}>
        <T size={13} tone="text2">
          {[d.everyone ? tr("taskViews.dash.everyone") : tr("taskViews.dash.yourTeams"), tr("taskViews.dash.people", { count: d.people.length }), projectName].filter(Boolean).join(" · ")}
        </T>
        {/* Period switch (This week / Last 30 days / Quarter) and the project filter */}
        <View accessibilityRole="tablist" accessibilityLabel={tr("taskViews.dash.period")} style={{ flexDirection: "row", padding: 3, borderRadius: 12, backgroundColor: c.hover }}>
          {PERIODS.map((p) => (
            <Pressable key={p} onPress={() => setPeriod(p)} accessibilityRole="tab" accessibilityState={{ selected: period === p }} style={{ flex: 1, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: period === p ? c.surface : "transparent" }}>
              <T size={14} weight="600" tone={period === p ? "text" : "text2"} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{periodName(p)}</T>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: "row" }}>
          <Chip label={projectName ?? tr("taskViews.dash.allProjects")} icon="hash" on={!!project} onPress={pickProject} />
        </View>

        {/* KPI tiles, two per row */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.three }}>
          {tile(tr("taskViews.dash.open"), String(k.open), trend(k.open, k.openThen, false))}
          {tile(tr("taskViews.dash.overdue"), String(k.overdue), trend(k.overdue, k.overdueThen, false), k.overdue > 0)}
          {tile(period === "week" ? tr("taskViews.dash.dueWeek") : tr("taskViews.dash.dueNext", { days: DAYS[period] }), String(k.dueNext), pill("warning", tr("taskViews.dash.dueToday", { count: k.dueToday })))}
          {tile(
            period === "week" ? tr("taskViews.dash.doneWeek") : tr("taskViews.dash.donePeriod", { period: periodName(period).toLowerCase() }),
            String(k.done),
            pct == null ? trend(k.done, k.donePrev, true) : pill(pct >= 0 ? "success" : "danger", `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% ${vs}`),
          )}
          {tile(
            tr("taskViews.dash.avg"),
            k.avgDays == null ? "—" : dd(k.avgDays),
            k.avgDays == null || k.avgDaysPrev == null ? pill("neutral", periodName(period)) : trend(Math.round(k.avgDays * 10), Math.round(k.avgDaysPrev * 10), false, (n) => dd(n / 10)),
          )}
        </View>

        {section(
          tr("taskViews.dash.workload"),
          <>
            <View style={{ flexDirection: "row", gap: 14 }}>
              {legend(c.brand, tr("taskViews.dash.onTrack"))}
              {legend(c.danger, tr("taskViews.dash.overdueLegend"))}
            </View>
            {asTable ? (
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}>
                  <T size={12} weight="600" tone="text2" style={{ flex: 1 }}>{tr("taskViews.dash.person")}</T>
                  {head(tr("taskViews.dash.colOpen"))}
                  {head(tr("taskViews.dash.colOnTrack"))}
                  {head(tr("taskViews.dash.colOverdue"))}
                  {head(tr("taskViews.dash.colDone"))}
                </View>
                {d.people.map((l) => (
                  <View key={l.userId} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border }}>
                    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Avatar id={l.userId} name={l.name} size={22} />
                      <T size={13} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>{l.name}</T>
                    </View>
                    {num(l.open)}
                    {num(l.open - l.overdue)}
                    {num(l.overdue, l.overdue > 0)}
                    {num(l.donePeriod)}
                  </View>
                ))}
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {d.people.map((l) => (
                  <View key={l.userId} accessible accessibilityLabel={tr("taskViews.dash.workloadA11y", { name: l.name, onTrack: l.open - l.overdue, overdue: l.overdue })} style={{ gap: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Avatar id={l.userId} name={l.name} size={22} />
                      <T size={13} weight="600" numberOfLines={1} style={{ flex: 1 }}>{l.name}</T>
                      <T size={12} tone="text2" style={{ fontVariant: ["tabular-nums"] }}>
                        {l.open}{l.overdue ? ` · ${tr("taskViews.dash.lateN", { count: l.overdue })}` : ""}
                      </T>
                    </View>
                    <View style={{ flexDirection: "row", height: 12, gap: 2 }}>
                      {l.open - l.overdue > 0 ? <View style={{ width: `${((l.open - l.overdue) / max) * 100}%`, backgroundColor: c.brand, borderRadius: 4 }} /> : null}
                      {l.overdue > 0 ? <View style={{ width: `${(l.overdue / max) * 100}%`, backgroundColor: c.danger, borderRadius: 4 }} /> : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
            {!d.people.length ? <T size={13} tone="muted">{tr("taskViews.dash.noAssigned")}</T> : null}
          </>,
          <Pressable onPress={() => setAsTable((v) => !v)} accessibilityRole="button" hitSlop={10}>
            <T size={13} weight="600" tone="brandText">{asTable ? tr("taskViews.dash.viewChart") : tr("taskViews.dash.viewTable")}</T>
          </Pressable>,
        )}

        {section(
          tr("taskViews.dash.overdueBy"),
          <View>
            {late.map((l, i) => (
              <Pressable key={l.userId} disabled={!l.urgentKey} onPress={() => l.urgentKey && router.push(`/task/${l.urgentKey}`)} accessibilityRole={l.urgentKey ? "button" : undefined}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                <Avatar id={l.userId} name={l.name} size={30} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T size={14} weight="600" numberOfLines={1}>{l.name}</T>
                  <T size={12} tone="text2" numberOfLines={1}>{tr("taskViews.dash.oldest", { age: age(l.oldestOverdue) })}</T>
                  {l.urgentTitle ? <T size={12} tone="text2" numberOfLines={1}>{tr("taskViews.dash.mostUrgent", { title: l.urgentTitle })}</T> : null}
                </View>
                {pill("danger", String(l.overdue))}
                {l.urgentKey ? <Icon name="right" size={16} color={c.muted} /> : null}
              </Pressable>
            ))}
            {!late.length ? <T size={13} tone="muted">{tr("taskViews.dash.nobodyLate")}</T> : null}
          </View>,
        )}

        {section(
          tr("taskViews.dash.review"),
          <View>
            {d.review.map((r, i) => {
              const h = Math.max(0, Math.round((now - Date.parse(r.updatedAt)) / 3600000));
              return (
                <Pressable key={r.id} onPress={() => router.push(`/task/${r.key}`)} accessibilityRole="button"
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                  {r.assigneeId ? <Avatar id={r.assigneeId} name={nameOf(r.assigneeId)} size={28} /> : <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.hover }} />}
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T size={14} weight="600" numberOfLines={1}>{r.title}</T>
                    <T size={12} tone="muted" numberOfLines={1}>
                      {r.key} · {h < 24 ? tr("taskViews.dash.waitingH", { count: h }) : tr("taskViews.dash.waitingD", { count: Math.round(h / 24) })}
                    </T>
                  </View>
                  <Icon name="right" size={16} color={c.muted} />
                </Pressable>
              );
            })}
            {!d.review.length ? <T size={13} tone="muted">{tr("taskViews.dash.nothingWaiting")}</T> : null}
          </View>,
        )}

        {section(
          tr("taskViews.dash.progress"),
          <View style={{ gap: 14 }}>
            {d.progress.map((p) => {
              const pc = p.total ? Math.round((p.done / p.total) * 100) : 0;
              return (
                <Pressable key={p.id} onPress={() => router.push(`/project/${p.id}`)} accessibilityRole="button" style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.6 : 1 })}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: p.color }} />
                    <T size={13} weight="600" numberOfLines={1} style={{ flex: 1 }}>{p.name}</T>
                    <T size={12} tone="text2" style={{ fontVariant: ["tabular-nums"] }}>{p.done}/{p.total} · {pc}%</T>
                  </View>
                  <View accessibilityRole="progressbar" accessibilityLabel={tr("taskViews.dash.progressA11y", { name: p.name })} accessibilityValue={{ min: 0, max: 100, now: pc }} style={{ height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: c.hover }}>
                    <View style={{ width: `${pc}%`, height: "100%", borderRadius: 4, backgroundColor: c.brand }} />
                  </View>
                </Pressable>
              );
            })}
            {!d.progress.length ? <T size={13} tone="muted">{tr("taskViews.dash.noProjects")}</T> : null}
          </View>,
        )}
      </ScrollView>
    </Screen>
  );
}
