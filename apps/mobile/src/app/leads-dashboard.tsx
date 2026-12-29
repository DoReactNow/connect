import { RealtimeEvent } from "@connect/shared";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Icon } from "@/components/icon";
import { fmtDuration, Legend, Section, Segment, SubPill, Tile } from "@/components/insights/bits";
import { Avatar, Chip, Pill, SiteBadge } from "@/components/kit";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { fmtDateTime } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useRealtime } from "@/lib/realtime";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

type Range = "shift" | "week" | "month";
type Opt = { id: string; name: string };
type Stats = {
  window: { start: string; end: string };
  totals: { total: number; quoted: number; won: number; converted: number; missed: number; median: number | null };
  bySource: { sourceId: string; name: string; short: string; total: number; answered: number; late: number; median: number | null }[];
  byPerson: { userId: string | null; name: string | null; assigned: number; missed: number; quoted: number; won: number; median: number | null }[];
  pastLimit: { id: string; number: number; name: string | null; vehicle: string | null; partType: string | null; short: string; assignee: string | null; replyDueAt: string | null }[];
  sources: { id: string; name: string; short: string; lastReceivedAt: string | null; syncEnabled: boolean; lastSyncOkAt: string | null; lastSyncErrorAt: string | null }[];
};
type Dash = {
  range: Range;
  stats: Stats;
  limit: number;
  options: { sources: (Opt & { short: string })[]; teams: Opt[]; locations: Opt[]; agents: Opt[]; states: string[]; canSeeUnassigned: boolean };
};
type Filters = { source?: string; agent?: string; st?: string; team?: string; loc?: string };
const RANGES: Range[] = ["shift", "week", "month"];
const TZ = "Asia/Kolkata"; // the website dashboard shows the shift window in IST too

/**
 * Leads dashboard (website /leads/dashboard, design "Lead dashboard") — phone parity C4 (2026-12-09).
 * For people who see more than their own leads (the feed answers 403 otherwise); numbers cover only leads they can see.
 * Period switch, filters (site, person, US state, team, office), KPI tiles, leads by website, by salesperson, leads past
 * the reply limit (tap → the lead) and each site's health. No Export here (the website export needs the web sign-in).
 */
export default function LeadsDashboard() {
  const c = useTheme();
  const t = useT();
  const [range, setRange] = useState<Range>("shift");
  const [f, setF] = useState<Filters>({});
  const qs = new URLSearchParams({ range, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).toString();
  const { data, loading, error, reload: load, refresh: quiet, refreshing } = useApi<Dash>(`/api/m/leads-stats?${qs}`);
  // Another period / filter: keep the last numbers on screen until the new ones arrive (no full-screen flash)
  const [last, setLast] = useState<Dash | null>(null);
  if (data && data !== last) setLast(data);
  const d = data ?? (error ? null : last);
  const [now, setNow] = useState(() => Date.now());
  const reload = () => load().then(() => setNow(Date.now()));
  useRealtime(RealtimeEvent.LeadChanged, () => void quiet().then(() => setNow(Date.now())));

  const header = <Stack.Screen options={{ headerShown: true, title: t("insights.leads.title"), headerBackTitle: t("leads.title") }} />;
  if (!d) {
    return (
      <Screen>
        {header}
        {loading || !error ? <DetailSkeleton label={t("insights.leads.loading")} /> : <Empty title={t("insights.leads.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} />}
      </Screen>
    );
  }

  const { stats, options: o, limit } = d;
  const tt = stats.totals;
  const period = t(`insights.leads.periodWord.${range}`);
  const nActive = Object.values(f).filter(Boolean).length;
  const nameIn = (list: Opt[], id?: string) => list.find((x) => x.id === id)?.name;
  const pick = (title: string, key: keyof Filters, all: string, items: { v: string; l: string }[]) =>
    showSheet(title, [{ label: all, checked: !f[key], onPress: () => setF((p) => ({ ...p, [key]: undefined })) }, ...items.map((x) => ({ label: x.l, checked: f[key] === x.v, onPress: () => setF((p) => ({ ...p, [key]: x.v })) }))]);
  // Each list only offers what this person may see (Lead access) — same as the website's filter bar
  const filters = () =>
    showSheet(t("insights.leads.filter"), [
      { label: t("insights.leads.site"), icon: "globe" as const, right: nameIn(o.sources, f.source) ?? t("insights.leads.allSites"), onPress: () => pick(t("insights.leads.site"), "source", t("insights.leads.allSites"), o.sources.map((x) => ({ v: x.id, l: x.name }))) },
      {
        label: t("insights.leads.person"),
        icon: "users" as const,
        right: f.agent === "none" ? t("insights.leads.nobody") : (nameIn(o.agents, f.agent) ?? t("insights.leads.allPeople")),
        onPress: () => pick(t("insights.leads.person"), "agent", t("insights.leads.allPeople"), [...(o.canSeeUnassigned ? [{ v: "none", l: t("insights.leads.nobody") }] : []), ...o.agents.map((x) => ({ v: x.id, l: x.name }))]),
      },
      ...(o.states.length ? [{ label: t("insights.leads.state"), icon: "flag" as const, right: f.st ?? t("insights.leads.allStates"), onPress: () => pick(t("insights.leads.state"), "st", t("insights.leads.allStates"), o.states.map((s) => ({ v: s, l: s }))) }] : []),
      ...(o.teams.length ? [{ label: t("insights.leads.team"), icon: "users" as const, right: nameIn(o.teams, f.team) ?? t("insights.leads.allTeams"), onPress: () => pick(t("insights.leads.team"), "team", t("insights.leads.allTeams"), o.teams.map((x) => ({ v: x.id, l: x.name }))) }] : []),
      ...(o.locations.length ? [{ label: t("insights.leads.office"), icon: "building" as const, right: nameIn(o.locations, f.loc) ?? t("insights.leads.allOffices"), onPress: () => pick(t("insights.leads.office"), "loc", t("insights.leads.allOffices"), o.locations.map((x) => ({ v: x.id, l: x.name }))) }] : []),
      ...(nActive ? [{ label: t("insights.leads.clear"), icon: "x" as const, destructive: true, onPress: () => setF({}) }] : []),
    ]);
  // Active filters as removable chips (website: chips under the filter bar)
  const chips: { key: keyof Filters; label: string }[] = [
    f.source ? { key: "source" as const, label: nameIn(o.sources, f.source) ?? f.source } : null,
    f.agent ? { key: "agent" as const, label: f.agent === "none" ? t("insights.leads.nobody") : (nameIn(o.agents, f.agent) ?? f.agent) } : null,
    f.st ? { key: "st" as const, label: f.st } : null,
    f.team ? { key: "team" as const, label: nameIn(o.teams, f.team) ?? f.team } : null,
    f.loc ? { key: "loc" as const, label: nameIn(o.locations, f.loc) ?? f.loc } : null,
  ].filter((x): x is { key: keyof Filters; label: string } => !!x);

  const when = (iso: string) => fmtDateTime(iso, { day: "numeric", month: "short" }, TZ);
  const windowText = `${range === "shift" ? `${t("insights.leads.live")} · ` : ""}${when(stats.window.start)} – ${when(range === "shift" ? stats.window.end : new Date(now).toISOString())} IST`;
  const pct = (n: number) => Math.round((n / Math.max(1, tt.total)) * 100);
  const max = Math.max(1, ...stats.bySource.map((b) => b.total));
  const lateBy = (due: string | null) => {
    if (!due) return "";
    const m = Math.max(0, Math.round((now - Date.parse(due)) / 60000));
    return m < 60 ? `${m}m` : m < 2880 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`;
  };
  const health = (s: Stats["sources"][number]) => {
    const silentH = s.lastReceivedAt ? (now - Date.parse(s.lastReceivedAt)) / 3600000 : Infinity;
    const syncBad = s.syncEnabled && s.lastSyncErrorAt && (!s.lastSyncOkAt || Date.parse(s.lastSyncErrorAt) > Date.parse(s.lastSyncOkAt));
    if (syncBad) return { ok: false, text: t("insights.leads.syncFailing") };
    if (silentH === Infinity) return { ok: null, text: t("insights.leads.noneYet") };
    if (silentH > 48) return { ok: false, text: t("insights.leads.silentDays", { n: Math.round(silentH / 24) }) };
    return { ok: true, text: s.syncEnabled ? t("insights.leads.receivingSync") : t("insights.leads.receiving") };
  };
  const sep = <View style={{ height: 1, backgroundColor: c.border, marginLeft: 16 }} />;

  return (
    <Screen>
      {header}
      <ScrollView contentContainerStyle={{ padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />}>
        <T size={13} tone="text2" style={{ fontVariant: ["tabular-nums"] }}>{windowText}</T>
        <Segment label={t("insights.leads.period")} value={range} onChange={setRange} options={RANGES.map((r) => [r, t(`insights.leads.ranges.${r}`)])} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two, alignItems: "center" }}>
          <Chip label={t("insights.leads.filter")} icon="settings" on={nActive > 0} count={nActive || undefined} onPress={filters} />
          {chips.map((x) => (
            <Pressable key={x.key} accessibilityRole="button" accessibilityLabel={`${x.label}, ${t("common.clear")}`} onPress={() => setF((p) => ({ ...p, [x.key]: undefined }))} hitSlop={{ top: 5, bottom: 5 }}
              style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: c.tint }}>
              <T size={14} weight="600" tone="brandText" numberOfLines={1}>{x.label}</T>
              <Icon name="x" size={14} color={c.brandText} strokeWidth={2} />
            </Pressable>
          ))}
        </ScrollView>

        {/* KPI tiles, two per row (the fifth spans the row) */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.three }}>
          <Tile label={t("insights.leads.newLeads", { period })} value={String(tt.total)}>
            <SubPill tone="neutral" text={stats.bySource.map((b) => `${b.total} ${b.short}`).join(" · ")} />
          </Tile>
          <Tile label={t("insights.leads.pastLimit")} value={String(stats.pastLimit.length)} danger={stats.pastLimit.length > 0}>
            <SubPill tone={stats.pastLimit.length ? "danger" : "success"} text={stats.pastLimit.length ? t("insights.leads.needsAction") : t("insights.leads.allClear")} />
          </Tile>
          <Tile label={t("insights.leads.median")} value={fmtDuration(tt.median)}>
            <SubPill tone="success" text={t("insights.leads.limit", { n: limit })} />
          </Tile>
          <Tile label={t("insights.leads.quoted")} value={String(tt.quoted)}>
            <SubPill tone="neutral" text={tt.total ? t("insights.leads.quotedPct", { pct: pct(tt.quoted), period }) : ""} />
          </Tile>
          <Tile label={t("insights.leads.won", { period })} value={String(tt.won)}>
            <SubPill tone="success" text={tt.total ? t("insights.leads.wonPct", { pct: pct(tt.converted) }) : ""} />
          </Tile>
        </View>

        <Section title={t("insights.leads.bySource", { period })}>
          <View style={{ flexDirection: "row", gap: 14 }}>
            <Legend color={c.brand} label={t("insights.leads.inTime")} />
            <Legend color={c.danger} label={t("insights.leads.pastLimitLegend")} />
          </View>
          {stats.bySource.length ? stats.bySource.map((b) => (
            <View key={b.sourceId} accessible accessibilityLabel={t("insights.leads.sourceA11y", { name: b.name, total: b.total, answered: b.answered, late: b.late })} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <SiteBadge short={b.short} size={20} />
                <T size={14} weight="600" style={{ flex: 1 }} numberOfLines={1}>{b.name}</T>
                <T size={13} tone="text2" style={{ fontVariant: ["tabular-nums"] }}>{b.total}{b.late ? ` · ${t("insights.leads.lateN", { count: b.late })}` : ""}</T>
              </View>
              <View style={{ flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: c.hover }}>
                <View style={{ width: `${(Math.max(0, b.total - b.late) / max) * 100}%`, backgroundColor: c.brand }} />
                <View style={{ width: `${(b.late / max) * 100}%`, backgroundColor: c.danger }} />
              </View>
            </View>
          )) : <T size={13} tone="muted">{t("insights.leads.noLeads")}</T>}
        </Section>

        <Section title={t("insights.leads.byPerson", { period })} flush>
          {stats.byPerson.length ? stats.byPerson.map((p, i) => {
            const body = (
              <>
                {p.userId ? <Avatar id={p.userId} name={p.name} size={32} /> : <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.dangerTint, alignItems: "center", justifyContent: "center" }}><Icon name="users" size={16} color={c.danger} /></View>}
                <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <T size={15} weight="600" tone={p.userId ? "text" : "danger"} style={{ flex: 1 }} numberOfLines={1}>{p.userId ? p.name : t("leads.unassigned")}</T>
                    <T size={13} tone="text2" style={{ fontVariant: ["tabular-nums"] }}>{t("insights.leads.leadsN", { count: p.assigned })}</T>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Pill label={t("insights.leads.missedN", { count: p.missed })} tone={p.missed ? "danger" : "success"} />
                    <Pill label={t("insights.leads.medianReply", { time: fmtDuration(p.median) })} />
                    {p.quoted ? <Pill label={t("insights.leads.quotedN", { count: p.quoted })} tone="info" /> : null}
                    {p.won ? <Pill label={t("insights.leads.wonN", { count: p.won })} tone="success" /> : null}
                  </View>
                </View>
              </>
            );
            const style = { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 } as const;
            return (
              <View key={p.userId ?? "none"}>
                {i ? sep : null}
                {p.userId ? (
                  <Pressable accessibilityRole="button" onPress={() => router.push(`/person/${p.userId}`)} style={({ pressed }) => [style, pressed ? { backgroundColor: c.hover } : null]}>{body}</Pressable>
                ) : <View style={style}>{body}</View>}
              </View>
            );
          }) : <T size={13} tone="muted" style={{ paddingHorizontal: 16, paddingBottom: 8 }}>{t("insights.leads.noLeads")}</T>}
        </Section>

        <Section title={t("insights.leads.lateList")} flush right={stats.pastLimit.length ? <Pill label={String(stats.pastLimit.length)} tone="danger" /> : undefined}>
          {stats.pastLimit.length ? stats.pastLimit.map((l, i) => {
            const what = [l.vehicle, l.partType?.toLowerCase()].filter(Boolean).join(" ");
            return (
              <View key={l.id}>
                {i ? sep : null}
                <Pressable accessibilityRole="button" onPress={() => router.push(`/lead/${l.id}`)}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
                  <SiteBadge short={l.short} size={28} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={15} weight="600" numberOfLines={1}>{l.name || t("leads.customer")}</T>
                    <T size={12} tone="text2" numberOfLines={1}>LD-{l.number}{what ? ` · ${what}` : ""} · {l.assignee ? t("insights.leads.withPerson", { name: l.assignee }) : t("leads.unassigned")}</T>
                  </View>
                  <View accessible accessibilityLabel={t("insights.leads.lateFor", { time: lateBy(l.replyDueAt) })}>
                    <Pill label={lateBy(l.replyDueAt)} tone="danger" icon="clock" />
                  </View>
                  <Icon name="right" size={16} color={c.muted} />
                </Pressable>
              </View>
            );
          }) : <T size={13} tone="muted" style={{ paddingHorizontal: 16, paddingBottom: 8, textAlign: "center" }}>{t("insights.leads.nothingLate")}</T>}
        </Section>

        {stats.sources.length ? (
          <Section title={t("insights.leads.health")} flush>
            {stats.sources.map((s, i) => {
              const h = health(s);
              return (
                <View key={s.id}>
                  {i ? sep : null}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
                    <SiteBadge short={s.short} size={24} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={14} weight="600" numberOfLines={1}>{s.name}</T>
                      <T size={12} tone="text2" numberOfLines={2}>{h.text}</T>
                    </View>
                    <Pill label={h.ok === null ? t("insights.leads.waiting") : h.ok ? t("insights.leads.healthy") : t("insights.leads.check")} tone={h.ok === null ? "neutral" : h.ok ? "success" : "danger"} />
                  </View>
                </View>
              );
            })}
          </Section>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
