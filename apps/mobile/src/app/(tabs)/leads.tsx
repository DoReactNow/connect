import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChartIcon } from "@/components/insights/bits";
import { OrgBadge, SiteBadge } from "@/components/kit";
import { LeadCallTimer } from "@/components/lead-call";
import { LeadTimer } from "@/components/lead-timer";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { useApi } from "@/lib/use-api";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { Icon } from "@/components/icon";
import { useT } from "@/lib/i18n";
import { t as tr } from "@/lib/i18n/core";

type Lead = { id: string; number: number; name: string | null; state: string | null; partType: string | null; vehicle: string | null; kind: string; status: string; timed: boolean; receivedAt: string; replyDueAt: string | null; firstReplyAt: string | null; callDueAt?: string | null; sourceShort: string; assignee: string | null; unread?: boolean; newText?: boolean; lastMessageAt?: string };
type Counts = { unread?: number; new?: number; open: number; unassigned: number; late: number; mine: number; won: number };
const STATUSES = ["new", "contacted", "quoted", "won", "lost"];
/** "New" / "Contacted"… in the person's language (an unknown status as it is). */
const leadStatusLabel = (s: string) => (STATUSES.includes(s) ? tr(`leads.status.${s as "new"}`) : s);

/** Leads (agents: only their own — D06). */
export default function Leads() {
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const [view, setView] = useState("open");
  const [now, setNow] = useState(() => Date.now());
  // Search and filters (website has them — Amit 2026-12-09)
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQ(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const params = new URLSearchParams({ view, ...(q ? { q } : {}), ...(sourceId ? { source: sourceId } : {}), ...(status ? { status } : {}) }).toString();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ counts: Counts; leads: Lead[]; canManage: boolean; seesOthers?: boolean; shift?: { on: boolean; start: string; end: string }; myStatus?: "available" | "away"; sources?: { id: string; name: string; short: string }[] }>(`/api/leads?${params}`);
  const [busyShift, setBusyShift] = useState(false);
  useRealtime(RealtimeEvent.LeadChanged, () => void refresh().then(() => setNow(Date.now())));
  if (me && !me.features.leads) return <Screen><SafeAreaView><Empty title={t("leads.notOn")} /></SafeAreaView></Screen>;
  // "New for you" = leads you haven't opened yet (the same ones the website counts on the Leads icon)
  const views: [string, string][] = data?.canManage ? [["unread", t("leads.unreadTexts")], ["new", t("leads.newForYou")], ["open", t("leads.allOpen")], ["unassigned", t("leads.unassigned")], ["late", t("leads.late")], ["mine", t("leads.mine")], ["won", t("leads.won")]] : [["unread", t("leads.unreadTexts")], ["new", t("leads.newForYou")], ["open", t("leads.myOpen")], ["late", t("leads.late")], ["won", t("leads.won")]];
  const statusTone: Record<string, [string, string]> = { new: [c.tint, c.brandText], contacted: [c.infoTint, c.info], quoted: [c.warnTint, c.warning], won: [c.successTint, c.success], lost: [c.dangerTint, c.danger] };
  const away = data?.myStatus === "away";
  // My On shift / Away switch (round-robin skips Away people) — same as the website's header switch
  const toggleShift = () =>
    Alert.alert(away ? t("leads.goOnShift") : t("leads.goAway"), t("leads.shiftHint"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: away ? t("leads.onShift") : t("leads.awayShift"),
        onPress: () => {
          setBusyShift(true);
          void rpc("lead.availability", away ? "available" : "away").then(() => reload()).catch((e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"))).finally(() => setBusyShift(false));
        },
      },
    ]);
  const sourceName = data?.sources?.find((x) => x.id === sourceId)?.name;
  const filters = () =>
    showSheet(t("leads.filter"), [
      { label: t("leads.site"), icon: "globe" as const, right: sourceName ?? t("leads.allSites"), onPress: () => showSheet(t("leads.site"), [{ label: t("leads.allSites"), checked: !sourceId, onPress: () => setSourceId(null) }, ...(data?.sources ?? []).map((x) => ({ label: x.name, checked: sourceId === x.id, onPress: () => setSourceId(x.id) }))]) },
      { label: t("leads.statusLabel"), icon: "flag" as const, right: status ? leadStatusLabel(status) : t("leads.anyStatus"), onPress: () => showSheet(t("leads.statusLabel"), [{ label: t("leads.anyStatus"), checked: !status, onPress: () => setStatus(null) }, ...STATUSES.map((k) => ({ label: leadStatusLabel(k), checked: status === k, onPress: () => setStatus(k) }))]) },
      ...(sourceId || status ? [{ label: t("leads.clearFilters"), icon: "x" as const, destructive: true, onPress: () => { setSourceId(null); setStatus(null); } }] : []),
    ]);
  const ago = (iso: string) => {
    const m = Math.round((now - new Date(iso).getTime()) / 60000);
    return m < 60 ? t("leads.minAgo", { n: m }) : m < 1440 ? t("leads.hAgo", { n: Math.round(m / 60) }) : t("leads.dAgo", { n: Math.round(m / 1440) });
  };
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: Spacing.four, paddingTop: Spacing.two }}>
          <OrgBadge name={me?.org.name} />
          <T size={28} weight="700" style={{ flex: 1 }}>{t("leads.title")}</T>
          {/* Leads dashboard — phone parity C4 (2026-12-09): only for people who see more than their own leads (Lead access) */}
          {data?.seesOthers ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("insights.leads.open")} onPress={() => router.push("/leads-dashboard")} hitSlop={4}
              style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.hover : c.surface, borderWidth: 1, borderColor: c.border })}>
              <ChartIcon size={18} color={c.text2} />
            </Pressable>
          ) : null}
          {data?.myStatus ? (
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: !away, busy: busyShift }} accessibilityLabel={away ? t("leads.awayShift") : t("leads.onShift")} onPress={toggleShift} disabled={busyShift}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: away ? c.hover : c.successTint, borderWidth: 1, borderColor: away ? c.border : c.success }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: away ? c.muted : c.success }} />
              <T size={13} weight="700" style={{ color: away ? c.text2 : c.success }}>{away ? t("leads.awayShift") : data.shift && !data.shift.on ? t("leads.offShift") : t("leads.onShift")}</T>
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: Spacing.four, paddingTop: Spacing.three }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
            <Icon name="search" size={16} color={c.muted} />
            <TextInput value={query} onChangeText={setQuery} placeholder={t("leads.searchPh")} placeholderTextColor={c.muted} returnKeyType="search" autoCorrect={false} accessibilityLabel={t("leads.searchPh")}
              style={{ flex: 1, color: c.text, fontSize: 15, letterSpacing: 0, paddingVertical: 0 }} />
            {query ? <Pressable accessibilityRole="button" accessibilityLabel={t("common.clear")} onPress={() => setQuery("")} hitSlop={8}><Icon name="x" size={16} color={c.muted} /></Pressable> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t("leads.filter")} onPress={filters}
            style={{ height: 40, minWidth: 40, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4, backgroundColor: sourceId || status ? c.tint : c.surface, borderWidth: 1, borderColor: sourceId || status ? c.brand : c.border }}>
            <Icon name="settings" size={16} color={sourceId || status ? c.brandText : c.text2} />
            {sourceId || status ? <T size={12} weight="700" tone="brandText">{(sourceId ? 1 : 0) + (status ? 1 : 0)}</T> : null}
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0, height: 34 + Spacing.four + Spacing.two }} contentContainerStyle={{ gap: Spacing.two, paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.two, alignItems: "center" }}>
          {views.map(([v, label]) => {
            const n = data?.counts?.[v as keyof Counts];
            const on = v === view;
            return (
              <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setView(v)} style={{ height: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 17, backgroundColor: on ? c.tint : c.surface, borderWidth: 1, borderColor: on ? c.brand : c.border }}>
                <T size={14} weight="600" tone={on ? "brandText" : (v === "late" || v === "new" || v === "unread") && n ? "danger" : "text2"}>{label}{n != null ? ` ${n}` : ""}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        <FlatList
          data={data?.leads ?? []}
          keyExtractor={(x) => x.id}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload().then(() => setNow(Date.now()))} />}
          ListEmptyComponent={loading && !data ? <ListSkeleton rows={5} avatar={30} label={t("leads.loading")} /> : error && !data ? <Empty title={t("leads.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /> : <Empty title={t("leads.none")} />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: Spacing.four }} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/lead/${item.id}`)} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: 3, backgroundColor: pressed ? c.hover : item.unread ? c.tint : "transparent" })}>
              {item.unread ? <View accessibilityLabel={t(item.newText ? "leads.newText" : "leads.notOpened")} style={{ position: "absolute", left: 5, top: "50%", width: 8, height: 8, marginTop: -4, borderRadius: 4, backgroundColor: c.brand }} /> : null}
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.two }}>
                <SiteBadge short={item.sourceShort} />
                <T weight="700" tone={item.unread ? "text" : undefined} size={16} style={{ flex: 1 }} numberOfLines={1}>{item.name || t("leads.customer")}{item.state ? <T tone="muted" size={13}> {item.state}</T> : null}</T>
                {item.newText ? <View style={{ borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: c.brand }}><T size={12} weight="700" style={{ color: c.onBrand }}>{t("leads.newText")}</T></View> : null}
                {item.callDueAt ? <LeadCallTimer dueAt={item.callDueAt} /> : item.timed && item.status === "new" ? <LeadTimer dueAt={item.replyDueAt} repliedAt={item.firstReplyAt} /> : (
                  <View style={{ borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: (statusTone[item.status] ?? [c.hover, c.text2])[0] }}>
                    <T size={12} weight="600" style={{ color: (statusTone[item.status] ?? [c.hover, c.text2])[1] }}>{leadStatusLabel(item.status)}</T>
                  </View>
                )}
              </View>
              <T tone="text2" size={14} numberOfLines={1} style={{ marginLeft: 38 }}>{[item.partType, item.vehicle].filter(Boolean).join(" · ") || item.kind}</T>
              <T tone="muted" size={12} style={{ marginLeft: 38 }} numberOfLines={1}>LD-{item.number} · {ago(item.lastMessageAt ?? item.receivedAt)}{data?.canManage ? ` · ${item.assignee ?? t("leads.unassigned")}` : ""}</T>

            </Pressable>
          )}
        />
      </SafeAreaView>
    </Screen>
  );
}
