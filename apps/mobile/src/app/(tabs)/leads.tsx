import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OrgBadge } from "@/components/kit";
import { LeadTimer } from "@/components/lead-timer";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { useApi } from "@/lib/use-api";

type Lead = { id: string; number: number; name: string | null; state: string | null; partType: string | null; vehicle: string | null; kind: string; status: string; timed: boolean; receivedAt: string; replyDueAt: string | null; firstReplyAt: string | null; sourceShort: string; assignee: string | null };
type Counts = { open: number; unassigned: number; late: number; mine: number; won: number };
const STATUS: Record<string, string> = { new: "New", contacted: "Contacted", quoted: "Quoted", won: "Won", lost: "Lost" };

/** Leads (agents: only their own — D06). */
export default function Leads() {
  const c = useTheme();
  const { me } = useMe();
  const [view, setView] = useState("open");
  const [now, setNow] = useState(() => Date.now());
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ counts: Counts; leads: Lead[]; canManage: boolean }>(`/api/leads?view=${view}`);
  useRealtime(RealtimeEvent.LeadChanged, () => void refresh().then(() => setNow(Date.now())));
  if (me && !me.features.leads) return <Screen><SafeAreaView><Empty title="Leads aren’t switched on for you" /></SafeAreaView></Screen>;
  const views: [string, string][] = data?.canManage ? [["open", "All open"], ["unassigned", "Unassigned"], ["late", "Late"], ["mine", "Mine"], ["won", "Won"]] : [["open", "My open leads"], ["late", "Late"], ["won", "Won"]];
  // Site badges as on the web (design: Junkyard Gold amber, Tagore Fusion green, Used Engine Transmission blue)
  const siteColor = (short: string) => (short === "JG" ? c.warning : short === "TF" ? c.success : short === "UE" || short === "UET" ? c.info : c.brand);
  const statusTone: Record<string, [string, string]> = { new: [c.tint, c.brandText], contacted: [c.infoTint, c.info], quoted: [c.warnTint, c.warning], won: [c.successTint, c.success], lost: [c.dangerTint, c.danger] };
  const ago = (iso: string) => {
    const m = Math.round((now - new Date(iso).getTime()) / 60000);
    return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: Spacing.four, paddingTop: Spacing.two }}>
          <OrgBadge name={me?.org.name} />
          <T size={28} weight="700" style={{ flex: 1 }}>Leads</T>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0, height: 34 + Spacing.four + Spacing.two }} contentContainerStyle={{ gap: Spacing.two, paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.two, alignItems: "center" }}>
          {views.map(([v, label]) => {
            const n = data?.counts?.[v as keyof Counts];
            const on = v === view;
            return (
              <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setView(v)} style={{ height: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 17, backgroundColor: on ? c.tint : c.surface, borderWidth: 1, borderColor: on ? c.brand : c.border }}>
                <T size={14} weight="600" tone={on ? "brandText" : v === "late" && n ? "danger" : "text2"}>{label}{n != null ? ` ${n}` : ""}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        <FlatList
          data={data?.leads ?? []}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload().then(() => setNow(Date.now()))} />}
          ListEmptyComponent={!loading ? <Empty title={error ? "Couldn't load leads" : "No leads here"} body={error ?? undefined} /> : undefined}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: Spacing.four }} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/lead/${item.id}`)} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: 3, backgroundColor: pressed ? c.hover : "transparent" })}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.two }}>
                <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: siteColor(item.sourceShort), alignItems: "center", justifyContent: "center" }}><T size={12} weight="700" style={{ color: c.surface }}>{item.sourceShort.slice(0, 2)}</T></View>
                <T weight="700" size={16} style={{ flex: 1 }} numberOfLines={1}>{item.name || "Customer"}{item.state ? <T tone="muted" size={13}> {item.state}</T> : null}</T>
                {item.timed && item.status === "new" ? <LeadTimer dueAt={item.replyDueAt} repliedAt={item.firstReplyAt} /> : (
                  <View style={{ borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: (statusTone[item.status] ?? [c.hover, c.text2])[0] }}>
                    <T size={12} weight="600" style={{ color: (statusTone[item.status] ?? [c.hover, c.text2])[1] }}>{STATUS[item.status] ?? item.status}</T>
                  </View>
                )}
              </View>
              <T tone="text2" size={14} numberOfLines={1} style={{ marginLeft: 38 }}>{[item.partType, item.vehicle].filter(Boolean).join(" · ") || item.kind}</T>
              <T tone="muted" size={12} style={{ marginLeft: 38 }}>LD-{item.number} · {ago(item.receivedAt)}{data?.canManage ? ` · ${item.assignee ?? "Unassigned"}` : ""}</T>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Screen>
  );
}
