import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LeadTimer } from "@/components/lead-timer";
import { Empty, Screen, T } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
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
  const ago = (iso: string) => {
    const m = Math.round((now - new Date(iso).getTime()) / 60000);
    return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <T size={30} weight="700" style={{ paddingHorizontal: Spacing.four, paddingTop: Spacing.two }}>Leads</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: Spacing.two, padding: Spacing.four, paddingBottom: Spacing.two }}>
          {views.map(([v, label]) => {
            const n = data?.counts?.[v as keyof Counts];
            const on = v === view;
            return (
              <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setView(v)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: on ? c.tint : c.surface, borderWidth: 1, borderColor: on ? c.brand : c.border }}>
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
                <View style={{ paddingHorizontal: 6, borderRadius: Radius.sm, backgroundColor: c.infoTint }}><T size={12} weight="700" style={{ color: c.info }}>{item.sourceShort}</T></View>
                <T weight="700" style={{ flex: 1 }} numberOfLines={1}>{item.name || "Customer"}{item.state ? ` (${item.state})` : ""}</T>
                {item.timed && item.status === "new" ? <LeadTimer dueAt={item.replyDueAt} repliedAt={item.firstReplyAt} /> : <T tone="text2" size={13}>{STATUS[item.status] ?? item.status}</T>}
              </View>
              <T tone="text2" size={14} numberOfLines={1}>{[item.vehicle, item.partType].filter(Boolean).join(" · ") || item.kind}</T>
              <T tone="muted" size={12}>LD-{item.number} · {ago(item.receivedAt)}{data?.canManage ? ` · ${item.assignee ?? "Unassigned"}` : ""}</T>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Screen>
  );
}
