import { RealtimeEvent } from "@connect/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icon";
import { Avatar, CountBadge, OrgBadge } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { onBadgesChanged } from "@/lib/badges";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { openUrl } from "@/lib/open-url";
import { fmtListWhen, fmtTime } from "@/lib/dates";
import { useDebounced } from "@/lib/debounce";

type Item = { kind: "mention" | "dm" | "review" | "lead"; key: string; at: string; actorId: string | null; actorName: string | null; action: string; context: string | null; body: string | null; url: string; late: boolean; taskId: string | null; leadId: string | null; conversationId: string | null };
type Due = { id: string; key: string; title: string; dueAt: string | null; dueAllDay: boolean; completedAt: string | null; status: string };
type HomeData = { tz: string; inbox: Item[]; due: Due[]; channels: { id: string; name: string | null; kind: string; unread: number; mentions: number }[] };

/** Home (design board "Mobile · Home"): greeting, Needs you, Due today, Catch up. */
export default function Home() {
  const c = useTheme();
  const { me } = useMe();
  const { data, loading, error, refreshing, reload: reloadHome, refresh: refreshHome } = useApi<HomeData>("/api/m/home");
  const counts = useApi<{ counts: { all: number } }>("/api/m/activity?type=all");
  // "Now" for Overdue labels: taken when the page (re)loads, not on every render
  const [now, setNow] = useState(() => Date.now());
  const refresh = useCallback(() => refreshHome().then(() => setNow(Date.now())), [refreshHome]);
  const reload = () => reloadHome().then(() => setNow(Date.now()));
  const refreshCounts = counts.refresh;
  // Live updates: a burst of events (new message + notification + read) reloads each part once
  const soonHome = useDebounced(refresh);
  const soonCounts = useDebounced(refreshCounts);
  useRealtime(RealtimeEvent.ChatMessage, soonHome);
  useRealtime(RealtimeEvent.NotificationNew, () => { soonHome(); soonCounts(); });
  // Opening a chat (here or on another device) clears its @mentions from Needs you
  useRealtime(RealtimeEvent.ChatRead, () => { soonHome(); soonCounts(); });
  useRealtime(RealtimeEvent.NotificationRead, soonCounts);
  // Bell number: reload when coming back to Home and whenever something is read elsewhere in the app
  useFocusEffect(useCallback(() => { void refresh(); void refreshCounts(); }, [refresh, refreshCounts]));
  useEffect(() => onBadgesChanged(() => void refreshCounts()), [refreshCounts]);
  const [done, setDone] = useState<Set<string>>(new Set());
  const tz = data?.tz ?? me?.timezone ?? "Asia/Kolkata";
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = me?.user.name?.split(" ")[0] || "";
  const inbox = data?.inbox ?? [];
  const due = (data?.due ?? []).filter((t) => !t.completedAt && !done.has(t.id));
  const today = new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date());
  const timeOf = (iso: string) => fmtTime(iso, tz);
  // Needs you: "8:06 AM" for today, "24 Nov at 8:06 AM" for older items
  const stampOf = (iso: string) => fmtListWhen(iso, tz); // "8:06 AM" today, "Yesterday", "24 Nov" — short so the buttons stay on one row
  const firstLoad = loading && !data;
  const failed = !!error && !data;
  const retry = () => { void reload(); void counts.refresh(); };
  const badge: Record<Item["kind"], { icon: IconName; color: string }> = { mention: { icon: "at", color: c.brand }, dm: { icon: "chat", color: c.success }, review: { icon: "check", color: c.warning }, lead: { icon: "target", color: c.danger } };

  const snoozeFailed = (e: unknown) => Alert.alert("Couldn't snooze", e instanceof Error ? e.message : "Try again");
  const snooze = (key: string) =>
    showSheet("Snooze for…", [
      { label: "1 hour", onPress: () => void rpc("home.snooze", key, "1h").then(refresh).catch(snoozeFailed) },
      { label: "3 hours", onPress: () => void rpc("home.snooze", key, "3h").then(refresh).catch(snoozeFailed) },
      { label: "Until tomorrow", onPress: () => void rpc("home.snooze", key, "tomorrow").then(refresh).catch(snoozeFailed) },
    ]);
  const complete = async (taskId: string) => {
    setDone((s) => new Set(s).add(taskId));
    try {
      await rpc("task.status", taskId, "done");
      void refresh();
    } catch (e) {
      setDone((s) => { const n = new Set(s); n.delete(taskId); return n; });
      Alert.alert("Couldn't update", e instanceof Error ? e.message : "");
    }
  };
  // "Decline" on an approval (same as the website): send it back to the assignee with what needs changing.
  const decline = (taskId: string, url: string) => {
    if (Platform.OS !== "ios") return openUrl(url); // Android has no text prompt — the task screen has Send back
    Alert.prompt("Decline", "What needs changing?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send back",
        onPress: (reason?: string) =>
          void rpc<{ ok?: boolean; error?: string }>("task.status", taskId, "in_progress", (reason ?? "").trim())
            .then(() => refresh())
            .catch((e: Error) => Alert.alert("Couldn't send back", e.message)),
      },
    ], "plain-text");
  };
  const btn = (label: string, onPress: () => void, primary = false, icon?: IconName) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: primary ? (pressed ? c.brandHover : c.brand) : pressed ? c.hover : c.surface, borderWidth: primary ? 0 : 1, borderColor: c.border2 })}>
      {icon && <Icon name={icon} size={15} color={primary ? c.onBrand : c.text} strokeWidth={2} />}
      <T size={14} weight="600" style={{ color: primary ? c.onBrand : c.text }}>{label}</T>
    </Pressable>
  );
  const card = { backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.border, marginHorizontal: 14, marginBottom: 14 } as const;
  const head = (title: string, n: number, link?: () => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 }}>
      <T size={19} weight="700">{title}</T>
      <CountBadge n={n} />
      <View style={{ flex: 1 }} />
      {link && <Pressable onPress={link} hitSlop={12} accessibilityRole="button" accessibilityLabel={`See all ${title}`}><T size={15} weight="700" tone="brandText">See all</T></Pressable>}
    </View>
  );

  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <OrgBadge name={me?.org.name} />
          <View style={{ flex: 1 }}>
            <T size={24} weight="700" numberOfLines={1}>{greeting}{first ? `, ${first}` : ""}</T>
            <T size={13} tone="text2">{data ? `${today} · ${inbox.length} need you` : today}</T>
          </View>
          <Pressable onPress={() => router.push("/notifications" as never)} accessibilityRole="button" accessibilityLabel={`Activity${counts.data?.counts.all ? `, ${counts.data.counts.all} unread` : ""}`} hitSlop={8} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
            <Icon name="bell" size={24} color={c.text2} />
            {(counts.data?.counts.all ?? 0) > 0 && <View style={{ position: "absolute", top: 2, right: 0 }}><CountBadge n={counts.data!.counts.all} tone="danger" /></View>}
          </Pressable>
        </View>
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={retry} />} contentContainerStyle={{ paddingTop: 14, paddingBottom: 32 }}>
          <View style={card}>
            {head("Needs you", inbox.length, () => router.push("/notifications" as never))}
            {firstLoad ? <ListSkeleton rows={3} avatar={40} label="Loading what needs you" /> : null}
            {failed ? <Empty title="Couldn't load" body={error ?? undefined} action={{ label: "Try again", onPress: retry }} /> : null}
            {inbox.map((it, i) => (
              <View key={it.key} style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, backgroundColor: it.late ? c.dangerTint : "transparent" }}>
                <View style={{ alignSelf: "flex-start" }}>
                  <Avatar id={it.actorId} name={it.actorName ?? "?"} size={40} />
                  <View style={{ position: "absolute", right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: badge[it.kind].color, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.surface }}>
                    <Icon name={badge[it.kind].icon} size={11} color="#FFFFFF" strokeWidth={2.4} />
                  </View>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={15} numberOfLines={2}>
                    {it.actorName ? <T size={15} weight="700">{it.actorName} </T> : null}
                    <T size={15} tone={it.late ? "danger" : "text"}>{it.action}</T>
                    {it.context ? <T size={15} weight="700"> {it.context}</T> : null}
                  </T>
                  {it.body ? <T size={14} tone="text2" numberOfLines={1} style={{ marginTop: 2 }}>{it.kind === "mention" || it.kind === "dm" ? `“${it.body}”` : it.body}</T> : null}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                    {it.kind === "review" && it.taskId ? btn("Approve", () => void complete(it.taskId!), true) : btn(it.kind === "lead" ? "Open lead" : "Reply", () => openUrl(it.url), true)}
                    {it.kind === "review" && it.taskId ? btn("Decline", () => decline(it.taskId!, it.url)) : null}
                    {it.kind === "review" ? btn("Open", () => openUrl(it.url)) : null}
                    {btn("Snooze", () => snooze(it.key))}
                  </View>
                </View>
                <T size={12} tone="muted">{stampOf(it.at)}</T>
              </View>
            ))}
            {data && !inbox.length && <T tone="muted" style={{ textAlign: "center", paddingVertical: 20 }}>Nothing needs you right now</T>}
            <View style={{ height: 6 }} />
          </View>

          {me?.role !== "guest" && (
            <View style={card}>
              {head("Due today", due.length, () => router.push("/tasks"))}
              {due.map((t, i) => {
                const late = t.dueAt && new Date(t.dueAt).getTime() < now;
                const label = late ? "Overdue" : t.dueAt && !t.dueAllDay ? timeOf(t.dueAt) : "Today";
                return (
                  <Pressable key={t.id} onPress={() => router.push({ pathname: "/task/[key]", params: { key: t.key } })} accessibilityRole="button" accessibilityLabel={`${t.title}, ${late ? "overdue" : `due ${label === "Today" ? "today" : label}`}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
                    <Pressable accessibilityRole="checkbox" accessibilityLabel={`Complete ${t.title}`} onPress={() => void complete(t.id)} hitSlop={10} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: c.border2 }} />
                    <T size={16} weight="600" numberOfLines={1} style={{ flex: 1 }}>{t.title}</T>
                    <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: late ? c.dangerTint : c.warnTint }}>
                      <T size={13} weight="600" style={{ color: late ? c.danger : c.warning }}>{label}</T>
                    </View>
                  </Pressable>
                );
              })}
              {firstLoad ? <ListSkeleton rows={3} avatar={22} label="Loading tasks due today" /> : null}
              {failed ? <Empty title="Couldn't load" action={{ label: "Try again", onPress: retry }} /> : null}
              {data && !due.length && <T tone="muted" style={{ textAlign: "center", paddingVertical: 20 }}>Nothing due today.</T>}
              <View style={{ height: 6 }} />
            </View>
          )}

          {(data?.channels.length ?? 0) > 0 && (
            <View style={card}>
              {head("Catch up", 0)}
              {data!.channels.map((ch, i) => (
                <Pressable key={ch.id} onPress={() => router.push({ pathname: "/chat/[id]", params: { id: ch.id, title: `# ${ch.name}` } })} accessibilityRole="button" accessibilityLabel={`${ch.name}, ${ch.unread} new${ch.mentions ? `, ${ch.mentions} mention${ch.mentions > 1 ? "s" : ""}` : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
                  <Icon name="hash" size={18} color={c.text2} strokeWidth={2} />
                  <T size={16} weight="600" style={{ flex: 1 }} numberOfLines={1}>{ch.name}</T>
                  <T size={13} tone="text2">{ch.unread} new</T>
                  {ch.mentions > 0 && <CountBadge n={ch.mentions} />}
                </Pressable>
              ))}
              <View style={{ height: 6 }} />
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
