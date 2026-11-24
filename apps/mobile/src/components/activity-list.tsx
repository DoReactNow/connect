import { RealtimeEvent } from "@connect/shared";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Icon, type IconName } from "@/components/icon";
import { Chip, SectionLabel, initials } from "@/components/kit";
import { Empty, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";
import { openUrl } from "@/lib/open-url";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";

type Item = { id: string; kind: string; title: string; body: string | null; url: string | null; read: boolean; at: string };
type Counts = { all: number; mentions: number; threads: number; dms: number; tasks: number; leads: number };
const TYPES = [["all", "All"], ["mentions", "Mentions"], ["threads", "Threads"], ["dms", "DMs"], ["tasks", "Tasks"], ["leads", "Leads"]] as const;

/** Activity feed (design board "Mobile · Activity"): filter chips, Today / Yesterday, kind badges, unread dots. */
export function ActivityList() {
  const c = useTheme();
  const { me } = useMe();
  const [type, setType] = useState<(typeof TYPES)[number][0]>("all");
  const { data, refreshing, reload, refresh, loading } = useApi<{ items: Item[]; counts: Counts }>(`/api/m/activity?type=${type}`);
  useRealtime(RealtimeEvent.NotificationNew, () => void refresh());
  const tz = me?.timezone ?? "Asia/Kolkata";
  const kind = (k: string): { icon: IconName; color: string } =>
    k.startsWith("lead.") ? { icon: "target", color: c.danger } : k === "chat.mention" || k === "task.mention" ? { icon: "at", color: c.brand } : k === "chat.thread" ? { icon: "thread", color: c.info } : k === "chat.dm" ? { icon: "chat", color: c.success } : k.startsWith("task.") ? { icon: "tasks", color: c.info } : { icon: "bell", color: c.text2 };
  const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const todayK = dayKey(new Date().toISOString());
  const yestK = dayKey(new Date(Date.now() - 86400000).toISOString());
  const label = (iso: string) => { const k = dayKey(iso); return k === todayK ? "Today" : k === yestK ? "Yesterday" : new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "long", day: "numeric", month: "short" }).format(new Date(iso)); };
  const items = data?.items ?? [];
  const shown = me?.features.leads ? TYPES : TYPES.filter(([k]) => k !== "leads");
  const open = (n: Item) => {
    if (!n.read) void rpc("activity.read", [n.id]).then(refresh);
    if (n.url) openUrl(n.url);
  };
  let last = "";
  return (
    <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} contentContainerStyle={{ paddingBottom: 32 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        {shown.map(([k, l]) => <Chip key={k} label={l} on={type === k} onPress={() => setType(k)} count={data?.counts[k] || undefined} />)}
      </ScrollView>
      {items.map((n) => {
        const d = label(n.at);
        const header = d !== last ? ((last = d), <SectionLabel key={`h-${n.id}`}>{d}</SectionLabel>) : null;
        const k = kind(n.kind);
        return (
          <View key={n.id}>
            {header}
            <Pressable onPress={() => open(n)} accessibilityRole="button" accessibilityLabel={`${n.read ? "" : "Unread: "}${n.title}`}
              style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? c.hover : n.read ? "transparent" : c.tint })}>
              {n.kind.startsWith("lead.") || n.kind.startsWith("system.") ? (
                <View style={{ alignSelf: "flex-start", width: 42, height: 42, borderRadius: 21, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={k.icon} size={20} color={k.color} strokeWidth={2} />
                </View>
              ) : (
              <View style={{ alignSelf: "flex-start" }}>
                <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" }}>
                  <T size={14} weight="700" tone="text2">{initials(n.title)}</T>
                </View>
                <View style={{ position: "absolute", right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: k.color, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.surface }}>
                  <Icon name={k.icon} size={11} color="#FFFFFF" strokeWidth={2.4} />
                </View>
              </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <T size={15} weight={n.read ? "400" : "700"} style={{ flex: 1 }} numberOfLines={2}>{n.title}</T>
                  <T size={12} tone="muted">{new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(n.at))}</T>
                </View>
                {n.body ? <T size={14} tone="text2" numberOfLines={1} style={{ marginTop: 2 }}>{n.body}</T> : null}
              </View>
              {!n.read && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brand, marginTop: 6 }} />}
            </Pressable>
          </View>
        );
      })}
      {!loading && !items.length && <Empty title="You’re all caught up" />}
    </ScrollView>
  );
}
