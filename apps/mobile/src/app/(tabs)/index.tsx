import { RealtimeEvent } from "@connect/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icon";
import { Avatar, CountBadge, IconButton, OrgBadge } from "@/components/kit";
import { CatchUpSummary } from "@/components/home/catch-up-summary";
import { DigestCard, type DigestPrefs } from "@/components/home/digest-card";
import { FollowedThreads, type FollowedThread } from "@/components/home/followed-threads";
import { WeekStrip, type WeekDay } from "@/components/home/week-strip";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { onBadgesChanged } from "@/lib/badges";
import { useCan, useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { openUrl } from "@/lib/open-url";
import { deviceTz, fmtDate, fmtListWhen, fmtTime } from "@/lib/dates";
import { useT, type TKey } from "@/lib/i18n";
import { useDebounced } from "@/lib/debounce";

type Item = { kind: "mention" | "dm" | "review" | "lead"; key: string; at: string; actorId: string | null; actorName: string | null; action: string; context: string | null; body: string | null; url: string; late: boolean; taskId: string | null; leadId: string | null; conversationId: string | null };
type Due = { id: string; key: string; title: string; dueAt: string | null; dueAllDay: boolean; completedAt: string | null; status: string };
/** The server writes these in English; shown in the person's language. */
const ACTIONS: Record<string, TKey> = {
  "mentioned you in": "home.actions.mentionedIn",
  "mentioned you in a thread in": "home.actions.mentionedInThread",
  "sent a task for your review": "home.actions.sentReview",
  "assigned you": "home.actions.assignedYou",
  "Lead past the reply limit": "home.actions.leadPast",
  "Lead reply limit is close": "home.actions.leadClose",
};
// week / threads / ai / digest / lastMessageAt: phone parity C1 (2026-12-09) — older servers leave them out
type HomeData = { tz: string; inbox: Item[]; due: Due[]; channels: { id: string; name: string | null; kind: string; unread: number; mentions: number; lastMessageAt?: number }[]; week?: WeekDay[]; threads?: FollowedThread[]; ai?: boolean; digest?: DigestPrefs };

/** Home (design board "Mobile · Home"): greeting, Needs you, Due today, This week, Catch up (AI summary, ✕), Threads you follow, Daily digest. */
export default function Home() {
  const c = useTheme();
  const { me } = useMe();
  const can = useCan(); // Settings → Roles: "Use tasks" (2026-12-09)
  const t = useT();
  const { data, loading, error, refreshing, reload: reloadHome, refresh: refreshHome } = useApi<HomeData>("/api/m/home");
  const counts = useApi<{ counts: { all: number; bell?: number } }>("/api/m/activity?type=all");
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
  // Catch up cards closed with ✕: hidden straight away, until the channel has newer messages (server keeps it)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const tz = data?.tz ?? me?.timezone ?? "Asia/Kolkata";
  // Greeting and today's date follow the phone's own clock, like chat times (QA 2026-12-09: "Good afternoon · Tue, 8 Dec"
  // at 12:27 AM on 9 Dec in India for someone whose profile zone is US). Due dates still use the profile zone.
  const here = deviceTz();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: here, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = t(hour < 5 ? "home.greetLate" : hour < 12 ? "home.greetMorning" : hour < 17 ? "home.greetAfternoon" : "home.greetEvening");
  const first = me?.user.name?.split(" ")[0] || "";
  const inbox = data?.inbox ?? [];
  const due = (data?.due ?? []).filter((t) => !t.completedAt && !done.has(t.id));
  const today = fmtDate(new Date(), { weekday: "short", day: "numeric", month: "short" }, here);
  const action = (a: string) => (ACTIONS[a] ? t(ACTIONS[a]) : a);
  const context = (x: string) => (x === "a direct message" ? t("home.actions.aDm") : x);
  const timeOf = (iso: string) => fmtTime(iso, tz);
  // Needs you: "8:06 AM" for today, "24 Nov at 8:06 AM" for older items
  const stampOf = (iso: string) => fmtListWhen(iso, tz); // "8:06 AM" today, "Yesterday", "24 Nov" — short so the buttons stay on one row
  const firstLoad = loading && !data;
  const failed = !!error && !data;
  const retry = () => { void reload(); void counts.refresh(); };
  const badge: Record<Item["kind"], { icon: IconName; color: string }> = { mention: { icon: "at", color: c.brand }, dm: { icon: "chat", color: c.success }, review: { icon: "check", color: c.warning }, lead: { icon: "target", color: c.danger } };

  const snoozeFailed = (e: unknown) => Alert.alert(t("home.couldntSnooze"), e instanceof Error ? e.message : t("common.tryAgain"));
  const snooze = (key: string) =>
    showSheet(t("home.snoozeFor"), [
      { label: t("home.snooze1h"), onPress: () => void rpc("home.snooze", key, "1h").then(refresh).catch(snoozeFailed) },
      { label: t("home.snooze3h"), onPress: () => void rpc("home.snooze", key, "3h").then(refresh).catch(snoozeFailed) },
      { label: t("home.snoozeTomorrow"), onPress: () => void rpc("home.snooze", key, "tomorrow").then(refresh).catch(snoozeFailed) },
    ]);
  const dismiss = (id: string, lastMessageAt: number) => {
    const k = `${id}:${lastMessageAt}`;
    setDismissed((s) => new Set(s).add(k));
    void rpc("home.dismissCatchUp", id, lastMessageAt).then(refresh, (e: unknown) => {
      setDismissed((s) => { const n = new Set(s); n.delete(k); return n; });
      Alert.alert(t("homeExtras.couldntDismiss"), e instanceof Error ? e.message : t("common.tryAgain"));
    });
  };
  const channels = (data?.channels ?? []).filter((ch) => !dismissed.has(`${ch.id}:${ch.lastMessageAt ?? 0}`));
  const complete = async (taskId: string) => {
    setDone((s) => new Set(s).add(taskId));
    try {
      await rpc("task.status", taskId, "done");
      void refresh();
    } catch (e) {
      setDone((s) => { const n = new Set(s); n.delete(taskId); return n; });
      Alert.alert(t("common.couldntUpdate"), e instanceof Error ? e.message : "");
    }
  };
  // "Decline" on an approval (same as the website): send it back to the assignee with what needs changing.
  const decline = (taskId: string, url: string) => {
    if (Platform.OS !== "ios") return openUrl(url); // Android has no text prompt — the task screen has Send back
    Alert.prompt(t("home.decline"), t("home.declineAsk"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("home.sendBack"),
        onPress: (reason?: string) =>
          void rpc<{ ok?: boolean; error?: string }>("task.status", taskId, "in_progress", (reason ?? "").trim())
            .then(() => refresh())
            .catch((e: Error) => Alert.alert(t("home.couldntSendBack"), e.message)),
      },
    ], "plain-text");
  };
  const btn = (label: string, onPress: () => void, primary = false, icon?: IconName) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: primary ? (pressed ? c.brandHover : c.brand) : pressed ? c.hover : c.surface, borderWidth: primary ? 0 : 1, borderColor: c.border2 })}>
      {icon && <Icon name={icon} size={15} color={primary ? c.onBrand : c.text} strokeWidth={2} />}
      <T size={14} weight="600" numberOfLines={1} style={{ color: primary ? c.onBrand : c.text, flexShrink: 1 }}>{label}</T>
    </Pressable>
  );
  const card = { backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.border, marginHorizontal: 14, marginBottom: 14 } as const;
  const head = (title: string, n: number, link?: () => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 }}>
      <T size={19} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
      <CountBadge n={n} />
      <View style={{ flex: 1 }} />
      {link && <Pressable onPress={link} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.seeAllOf", { title })}><T size={15} weight="700" tone="brandText">{t("common.seeAll")}</T></Pressable>}
    </View>
  );

  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <OrgBadge name={me?.org.name} />
          <View style={{ flex: 1 }}>
            <T size={24} weight="700" numberOfLines={1}>{first ? t("home.greetName", { greeting, name: first }) : greeting}</T>
            <T size={13} tone="text2" numberOfLines={1}>{data ? t("home.subtitle", { today, count: inbox.length }) : today}</T>
          </View>
          <Pressable onPress={() => router.push("/notifications" as never)} accessibilityRole="button" accessibilityLabel={(counts.data?.counts.bell ?? counts.data?.counts.all ?? 0) ? t("home.activityUnreadA11y", { count: counts.data!.counts.bell ?? counts.data!.counts.all }) : t("home.activityA11y")} hitSlop={8} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
            <Icon name="bell" size={24} color={c.text2} />
            {(counts.data?.counts.bell ?? counts.data?.counts.all ?? 0) > 0 && <View style={{ position: "absolute", top: 2, right: 0 }}><CountBadge n={counts.data!.counts.bell ?? counts.data!.counts.all} tone="danger" /></View>}
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={retry} />} contentContainerStyle={{ paddingTop: 14, paddingBottom: 32 }}>
          <View style={card}>
            {head(t("home.needsYou"), inbox.length, () => router.push("/notifications" as never))}
            {firstLoad ? <ListSkeleton rows={3} avatar={40} label={t("home.loadingNeedsYou")} /> : null}
            {failed ? <Empty title={t("common.couldntLoad")} body={error ?? undefined} action={{ label: t("common.tryAgain"), onPress: retry }} /> : null}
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
                    {it.actorName ? <T size={15} weight="700">{it.actorName === "Someone" ? t("common.someone") : it.actorName} </T> : null}
                    <T size={15} tone={it.late ? "danger" : "text"}>{action(it.action)}</T>
                    {it.context ? <T size={15} weight="700"> {context(it.context)}</T> : null}
                  </T>
                  {it.body ? <T size={14} tone="text2" numberOfLines={1} style={{ marginTop: 2 }}>{it.kind === "mention" || it.kind === "dm" ? `“${it.body}”` : it.body}</T> : null}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                    {it.kind === "review" && it.taskId ? btn(t("home.approve"), () => void complete(it.taskId!), true) : btn(t(it.kind === "lead" ? "home.openLead" : "home.reply"), () => openUrl(it.url), true)}
                    {it.kind === "review" && it.taskId ? btn(t("home.decline"), () => decline(it.taskId!, it.url)) : null}
                    {it.kind === "review" ? btn(t("common.open"), () => openUrl(it.url)) : null}
                    {btn(t("home.snooze"), () => snooze(it.key))}
                  </View>
                </View>
                <T size={12} tone="muted">{stampOf(it.at)}</T>
              </View>
            ))}
            {data && !inbox.length && <T tone="muted" style={{ textAlign: "center", paddingVertical: 20 }}>{t("home.nothingNeedsYou")}</T>}
            <View style={{ height: 6 }} />
          </View>

          {can("use_tasks") && (
            <View style={card}>
              {head(t("home.dueToday"), due.length, () => router.push("/tasks"))}
              {due.map((task, i) => {
                const late = task.dueAt && new Date(task.dueAt).getTime() < now;
                const label = late ? t("home.overdue") : task.dueAt && !task.dueAllDay ? timeOf(task.dueAt) : t("time.today");
                return (
                  <Pressable key={task.id} onPress={() => router.push({ pathname: "/task/[key]", params: { key: task.key } })} accessibilityRole="button" accessibilityLabel={late ? t("home.overdueA11y", { title: task.title }) : t("home.dueA11y", { title: task.title, when: label })} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
                    <Pressable accessibilityRole="checkbox" accessibilityLabel={t("home.completeA11y", { title: task.title })} onPress={() => void complete(task.id)} hitSlop={10} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: c.border2 }} />
                    <T size={16} weight="600" numberOfLines={1} style={{ flex: 1 }}>{task.title}</T>
                    <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: late ? c.dangerTint : c.warnTint }}>
                      <T size={13} weight="600" style={{ color: late ? c.danger : c.warning }}>{label}</T>
                    </View>
                  </Pressable>
                );
              })}
              {firstLoad ? <ListSkeleton rows={3} avatar={22} label={t("home.loadingDue")} /> : null}
              {failed ? <Empty title={t("common.couldntLoad")} action={{ label: t("common.tryAgain"), onPress: retry }} /> : null}
              {data && !due.length && <T tone="muted" style={{ textAlign: "center", paddingVertical: 20 }}>{t("home.nothingDue")}</T>}
              <View style={{ height: 6 }} />
            </View>
          )}

          {can("use_tasks") && data?.week?.length ? (
            <WeekStrip initial={data.week} tz={tz} now={now} card={card} overdue={due.filter((d) => d.dueAt && new Date(d.dueAt).getTime() < now).map((d) => ({ id: d.id, key: d.key, title: d.title, dueAt: d.dueAt, dueAllDay: d.dueAllDay, completedAt: d.completedAt }))} />
          ) : null}

          {channels.length > 0 && (
            <View style={card}>
              {head(t("home.catchUp"), 0)}
              {channels.map((ch, i) => (
                <View key={ch.id} style={{ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: ch.id, title: `# ${ch.name}` } })} accessibilityRole="button" accessibilityLabel={`${ch.name}, ${t("common.nNew", { count: ch.unread })}${ch.mentions ? `, ${t("common.mentions", { count: ch.mentions })}` : ""}`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <Icon name={ch.kind === "private" ? "lock" : "hash"} size={18} color={c.text2} strokeWidth={2} />
                      <T size={16} weight="600" style={{ flex: 1 }} numberOfLines={1}>{ch.name}</T>
                      <T size={13} tone="text2">{t("common.nNew", { count: ch.unread })}</T>
                      {ch.mentions > 0 && <CountBadge n={ch.mentions} />}
                    </Pressable>
                    {/* ✕: hide this card until the channel has newer messages (phone parity C1) */}
                    {ch.lastMessageAt != null ? <IconButton icon="x" size={32} label={t("homeExtras.dismissA11y", { name: `#${ch.name}` })} onPress={() => dismiss(ch.id, ch.lastMessageAt!)} /> : null}
                  </View>
                  {data?.ai ? <View style={{ paddingLeft: 28 }}><CatchUpSummary conversationId={ch.id} version={`${ch.unread}:${ch.lastMessageAt ?? 0}`} name={`#${ch.name}`} /></View> : null}
                </View>
              ))}
              <View style={{ height: 6 }} />
            </View>
          )}

          {data?.threads ? <FollowedThreads threads={data.threads} ai={!!data.ai} tz={tz} card={card} head={head(t("homeExtras.threads"), data.threads.length)} onChanged={() => void refresh()} /> : null}

          {data?.digest ? <DigestCard prefs={data.digest} card={card} /> : null}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
