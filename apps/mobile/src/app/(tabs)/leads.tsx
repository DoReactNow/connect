import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OrgBadge, SiteBadge } from "@/components/kit";
import { LeadTimer } from "@/components/lead-timer";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";
import { t as tr } from "@/lib/i18n/core";

type Lead = { id: string; number: number; name: string | null; state: string | null; partType: string | null; vehicle: string | null; kind: string; status: string; timed: boolean; receivedAt: string; replyDueAt: string | null; firstReplyAt: string | null; sourceShort: string; assignee: string | null; unread?: boolean };
type Counts = { new?: number; open: number; unassigned: number; late: number; mine: number; won: number };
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
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ counts: Counts; leads: Lead[]; canManage: boolean }>(`/api/leads?view=${view}`);
  useRealtime(RealtimeEvent.LeadChanged, () => void refresh().then(() => setNow(Date.now())));
  if (me && !me.features.leads) return <Screen><SafeAreaView><Empty title={t("leads.notOn")} /></SafeAreaView></Screen>;
  // "New for you" = leads you haven't opened yet (the same ones the website counts on the Leads icon)
  const views: [string, string][] = data?.canManage ? [["new", t("leads.newForYou")], ["open", t("leads.allOpen")], ["unassigned", t("leads.unassigned")], ["late", t("leads.late")], ["mine", t("leads.mine")], ["won", t("leads.won")]] : [["new", t("leads.newForYou")], ["open", t("leads.myOpen")], ["late", t("leads.late")], ["won", t("leads.won")]];
  const statusTone: Record<string, [string, string]> = { new: [c.tint, c.brandText], contacted: [c.infoTint, c.info], quoted: [c.warnTint, c.warning], won: [c.successTint, c.success], lost: [c.dangerTint, c.danger] };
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
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0, height: 34 + Spacing.four + Spacing.two }} contentContainerStyle={{ gap: Spacing.two, paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.two, alignItems: "center" }}>
          {views.map(([v, label]) => {
            const n = data?.counts?.[v as keyof Counts];
            const on = v === view;
            return (
              <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setView(v)} style={{ height: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 17, backgroundColor: on ? c.tint : c.surface, borderWidth: 1, borderColor: on ? c.brand : c.border }}>
                <T size={14} weight="600" tone={on ? "brandText" : (v === "late" || v === "new") && n ? "danger" : "text2"}>{label}{n != null ? ` ${n}` : ""}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        <FlatList
          data={data?.leads ?? []}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload().then(() => setNow(Date.now()))} />}
          ListEmptyComponent={loading && !data ? <ListSkeleton rows={5} avatar={30} label={t("leads.loading")} /> : error && !data ? <Empty title={t("leads.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /> : <Empty title={t("leads.none")} />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: Spacing.four }} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/lead/${item.id}`)} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: 3, backgroundColor: pressed ? c.hover : item.unread ? c.tint : "transparent" })}>
              {item.unread ? <View accessibilityLabel={t("leads.notOpened")} style={{ position: "absolute", left: 5, top: "50%", width: 8, height: 8, marginTop: -4, borderRadius: 4, backgroundColor: c.brand }} /> : null}
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.two }}>
                <SiteBadge short={item.sourceShort} />
                <T weight="700" tone={item.unread ? "text" : undefined} size={16} style={{ flex: 1 }} numberOfLines={1}>{item.name || t("leads.customer")}{item.state ? <T tone="muted" size={13}> {item.state}</T> : null}</T>
                {item.timed && item.status === "new" ? <LeadTimer dueAt={item.replyDueAt} repliedAt={item.firstReplyAt} /> : (
                  <View style={{ borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: (statusTone[item.status] ?? [c.hover, c.text2])[0] }}>
                    <T size={12} weight="600" style={{ color: (statusTone[item.status] ?? [c.hover, c.text2])[1] }}>{leadStatusLabel(item.status)}</T>
                  </View>
                )}
              </View>
              <T tone="text2" size={14} numberOfLines={1} style={{ marginLeft: 38 }}>{[item.partType, item.vehicle].filter(Boolean).join(" · ") || item.kind}</T>
              <T tone="muted" size={12} style={{ marginLeft: 38 }} numberOfLines={1}>LD-{item.number} · {ago(item.receivedAt)}{data?.canManage ? ` · ${item.assignee ?? t("leads.unassigned")}` : ""}</T>

            </Pressable>
          )}
        />
      </SafeAreaView>
    </Screen>
  );
}
