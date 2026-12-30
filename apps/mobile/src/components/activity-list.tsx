import { RealtimeEvent } from "@connect/shared";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, SectionList, Text, TextInput, View } from "react-native";
import { Icon, type IconName } from "@/components/icon";
import { Avatar, Btn, Chip, IconButton, SectionLabel, TopBar } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Empty, ListSkeleton, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { isReadPending, markActivityRead, markAllActivityRead, onActivityRead } from "@/lib/activity-read";
import { useCan, useMe } from "@/lib/me";
import { openUrl } from "@/lib/open-url";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";
import { fmtDate, fmtTime } from "@/lib/dates";

import { useDebounced } from "@/lib/debounce";
import { useT } from "@/lib/i18n";

type Item = { id: string; kind: string; title: string; body: string | null; url: string | null; read: boolean; at: string };
type Counts = { all: number; team?: number; mentions: number; tasks: number; reactions?: number; bell?: number };
type Reminder = { id: string; label: string; authorName: string; where: string; text: string; url: string };
const TYPES = [["all", "activity.types.all"], ["team", "activity.types.team"], ["mentions", "activity.types.mentions"], ["tasks", "activity.types.tasks"], ["reactions", "activity.types.reactions"]] as const;
/** A chat item's link "/chat/<conversation>?m=<message>" (the message, or its thread's first message) → its parts; null for others. */
const chatTarget = (url: string | null) => {
  const m = url?.match(/^\/chat\/([0-9a-f-]{36})(?:\?m=([0-9a-f-]{36}))?/i);
  return m ? { conversationId: m[1]!, messageId: m[2] ?? null } : null;
};
/** "Ravi reacted 👍 to your message" → "👍" (design: the reaction's emoji is the avatar badge). */
const reactionEmoji = (n: Item) => (n.kind === "chat.reaction" ? (n.title.match(/ reacted (.+?) to your message$/)?.[1] ?? null) : null);

/**
 * Activity feed (design board "Mobile · Activity"): org badge + "Mark all read", filter chips, Today / Yesterday,
 * the person's avatar with a kind badge, unread rows tinted with a dot.
 * `tab`: shown as the Activity tab (own title row); otherwise opened from Home's bell (native header).
 * Like the website's Activity (phone parity C2, 2026-12-09): "Unread only" switch, Reply right under a chat item, and
 * Create task from it.
 */
export function ActivityList({ tab }: { tab?: boolean }) {
  const c = useTheme();
  const t = useT();
  const { me, meta } = useMe();
  const can = useCan(); // Settings → Roles: "Use tasks" (2026-12-09)
  const [type, setType] = useState<(typeof TYPES)[number][0]>("all");
  // Unread only: filtered on the server, so older unread items show too (not just the latest 80)
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { data, refreshing, reload, refresh, loading, error } = useApi<{ items: Item[]; counts: Counts; reminders?: Reminder[]; team?: boolean }>(`/api/m/activity?type=${type}${unreadOnly ? "&unread=1" : ""}`);
  // "Mark all read" tapped: the button rests until the server's new counts arrive
  const [allRead, setAllRead] = useState(false);
  useEffect(() => onActivityRead(() => { void refresh().then(() => setAllRead(false)); }), [refresh]);
  // Live updates arrive in bursts (new + read): reload once, 400 ms after the last one
  const soon = useDebounced(refresh);
  useRealtime(RealtimeEvent.NotificationNew, soon);
  // Opening a chat marks its notifications read on the server: reload so the list and counts match
  useRealtime(RealtimeEvent.ChatRead, soon);
  useRealtime(RealtimeEvent.NotificationRead, soon);
  // "Today" / "Yesterday" follow the clock: re-checked when the screen opens and every minute (QA round 3)
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); void refresh(); }, [refresh]));
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  // Shown as read straight away when tapped (the server catches up a moment later)
  const [readNow, setReadNow] = useState<Set<string>>(new Set());
  // Reply here: one item's reply field open at a time; "Sent." stays under the item it went to
  const [replyId, setReplyId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<{ id: string; thread: boolean } | null>(null);
  const tz = me?.timezone ?? "Asia/Kolkata";
  const kind = (k: string): { icon: IconName; color: string } =>
    k.startsWith("lead.") ? { icon: "target", color: c.danger } : k === "team.done" || k === "team.sale" ? { icon: k === "team.sale" ? "target" : "check", color: c.success } : k === "team.comment" ? { icon: "chat", color: c.info } : k === "team.joined" ? { icon: "users", color: c.brand } : k === "team.channel" ? { icon: "hash", color: c.brand } : k.startsWith("team.lead_") ? { icon: "target", color: c.warning } : k.startsWith("team.") ? { icon: "tasks", color: c.info } : k === "chat.mention" || k === "task.mention" ? { icon: "at", color: c.brand } : k === "chat.thread" ? { icon: "thread", color: c.info } : k === "chat.dm" ? { icon: "chat", color: c.success } : k === "chat.reminder" ? { icon: "bell", color: c.brand } : k === "chat.reaction" ? { icon: "smile", color: c.info } : k.startsWith("task.") ? { icon: "tasks", color: c.info } : { icon: "bell", color: c.text2 };
  const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const todayK = dayKey(new Date(now).toISOString());
  const yestK = dayKey(new Date(now - 86400000).toISOString());
  const label = (iso: string) => { const k = dayKey(iso); return k === todayK ? t("time.today") : k === yestK ? t("time.yesterday") : fmtDate(iso, { weekday: "long", day: "numeric", month: "short" }, tz); };
  // Unread only: filtered by what the server says, so an item read by tapping it here stays in place until the next reload
  const items = (data?.items ?? []).filter((n) => !unreadOnly || !n.read).map((n) => (readNow.has(n.id) || isReadPending(n) ? { ...n, read: true } : n));
  const canTask = can("use_tasks");
  // Team (what your people did): with "See the manager dashboards". Lead alerts aren't here: they're on Leads (Amit, 2026-12-30)
  const canTeam = can("view_dashboard");
  const shown = TYPES.filter(([k]) => (k === "team" ? canTeam : k === "tasks" ? canTask : true));
  // Titles start with the person's name ("Ravi Kumar mentioned you…"): match it to show their avatar.
  const byName = [...(meta?.people ?? [])].sort((a, b) => b.name.length - a.name.length);
  const actorOf = (title: string) => byName.find((p) => p.name && title.startsWith(p.name)) ?? null;
  const open = (n: Item) => {
    if (!n.read) {
      setReadNow((s) => new Set(s).add(n.id));
      markActivityRead(n.id);
    }
    if (n.url) openUrl(n.url, { fallback: false });
  };
  const markRead = (n: Item) => {
    if (n.read || readNow.has(n.id)) return;
    setReadNow((s) => new Set(s).add(n.id));
    markActivityRead(n.id);
  };
  const openReply = (n: Item) => {
    setReplyId((id) => (id === n.id ? null : n.id));
    setReplyText("");
    setSentTo(null);
  };
  /**
   * Same place as the website's Activity reply: into the thread for thread replies and for messages that have a thread,
   * otherwise into the conversation. Only the thread link says which, so other messages are looked up first.
   */
  const sendReply = async (n: Item) => {
    const to = chatTarget(n.url);
    const body = replyText.trim();
    if (!to || !body) return;
    setSending(true);
    try {
      let threadRootId: string | null = null;
      if (to.messageId && n.kind === "chat.thread") threadRootId = to.messageId;
      else if (to.messageId) {
        const th = await api<{ root: { replyCount?: number }; replies: unknown[] }>(`/api/chat/threads/${to.messageId}`).catch(() => null);
        if (th && (th.replies.length > 0 || (th.root.replyCount ?? 0) > 0)) threadRootId = to.messageId;
      }
      await rpc("chat.send", { conversationId: to.conversationId, body, clientId: `a${Date.now()}`, threadRootId });
      setReplyText("");
      setReplyId(null);
      setSentTo({ id: n.id, thread: !!threadRootId });
      markRead(n);
    } catch (e) {
      Alert.alert(t("homeExtras.couldntSend"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setSending(false);
    }
  };
  // Create task: the New task screen filled in from the message (title, assigned to who wrote it), as chat's "Create task"
  const createTask = (n: Item, actorName: string | null) => {
    const to = chatTarget(n.url);
    if (!to?.messageId) return;
    const text = n.body ?? "";
    const mention = actorName ? ` @${actorName.split(/\s+/).length <= 2 ? actorName : actorName.split(/\s+/)[0]}` : "";
    const title = text.replace(/\s+/g, " ").slice(0, 120) || t("messageMenu.taskFromChat");
    router.push({ pathname: "/new-task", params: { conversationId: to.conversationId, fromMessageId: to.messageId, prefill: `${title}${mention} `, desc: text.slice(0, 4000) } });
  };
  const unread = data?.counts.all ?? 0;
  const reminders = type === "all" ? (data?.reminders ?? []) : [];
  const cancelReminder = (r: Reminder) =>
    Alert.alert(t("activity.cancelReminderAsk"), t("activity.reminderLine", { label: r.label, author: r.authorName, where: r.where }), [
      { text: t("activity.keep"), style: "cancel" },
      { text: t("activity.cancelReminder"), style: "destructive", onPress: () => void rpc("chat.cancelReminder", r.id).then(() => refresh()).catch((e: unknown) => Alert.alert(t("activity.couldntCancel"), e instanceof Error ? e.message : t("common.tryAgain"))) },
    ]);
  // Shown as read at once, sent in the background and again until it gets through (lib/read-queue): no error box
  const markAll = () => {
    setReadNow((s) => new Set([...s, ...(data?.items ?? []).map((n) => n.id)]));
    setAllRead(true);
    markAllActivityRead();
  };
  const markBtn = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <Btn label={t("activity.markAllRead")} kind="g" height={36} disabled={!unread || allRead} onPress={markAll} />
      {/* Unread only (website: the list icon beside Mark all read) */}
      <Pressable accessibilityRole="switch" accessibilityLabel={t("homeExtras.unreadOnly")} accessibilityState={{ checked: unreadOnly }} hitSlop={4} onPress={() => setUnreadOnly((v) => !v)}
        style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: unreadOnly ? c.tint : pressed ? c.hover : "transparent" })}>
        <Icon name="list" size={19} color={unreadOnly ? c.brandText : c.text2} strokeWidth={2} />
      </Pressable>
    </View>
  );
  // Virtualised list: Reminders first, then one section per day (Today, Yesterday, Monday 23 Nov…)
  type Row = { type: "reminder"; r: Reminder } | { type: "item"; n: Item };
  const sections: { key: string; title: string; data: Row[] }[] = [];
  if (reminders.length) sections.push({ key: "reminders", title: t("activity.reminders"), data: reminders.map((r) => ({ type: "reminder", r })) });
  for (const n of items) {
    const d = label(n.at);
    const lastSec = sections[sections.length - 1];
    if (lastSec && lastSec.key === `d:${d}`) lastSec.data.push({ type: "item", n });
    else sections.push({ key: `d:${d}`, title: d, data: [{ type: "item", n }] });
  }
  const reminderRow = (r: Reminder) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
        <Icon name="bell" size={19} color={c.brand} strokeWidth={2} />
      </View>
      <Pressable onPress={() => openUrl(r.url)} accessibilityRole="button" accessibilityLabel={t("activity.reminderA11y", { label: r.label, text: r.text })} style={{ flex: 1, minWidth: 0 }}>
        <T size={14} numberOfLines={1}>{t("activity.reminderLine", { label: r.label, author: r.authorName, where: r.where })}</T>
        <T size={13} tone="text2" numberOfLines={1} style={{ marginTop: 2 }}>{r.text}</T>
      </Pressable>
      <Btn label={t("common.cancel")} kind="g" height={32} onPress={() => cancelReminder(r)} />
    </View>
  );
  const itemRow = (n: Item) => {
    const k = kind(n.kind);
    const emoji = reactionEmoji(n);
    const actor = n.kind.startsWith("lead.") || n.kind.startsWith("system.") ? null : actorOf(n.title);
    const rest = actor ? n.title.slice(actor.name.length) : null;
    const target = chatTarget(n.url);
    return (
      <View>
      <Pressable onPress={() => open(n)} accessibilityRole="button" accessibilityLabel={`${n.read ? "" : t("activity.unreadPrefix")}${n.title}`}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? c.hover : n.read ? "transparent" : c.tint })}>
        {actor ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("profile.view")} accessibilityHint={actor.name} hitSlop={4} onPress={() => router.push({ pathname: "/person/[id]" as never, params: { id: actor.id, name: actor.name } as never })}>
            <Avatar id={actor.id} name={actor.name} size={40} ring={n.read ? c.surface : c.tint} />
            <View style={{ position: "absolute", right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: emoji ? c.surface : k.color, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: n.read ? c.surface : c.tint }}>
              {emoji ? <Text style={{ fontSize: 10, lineHeight: 13 }}>{emoji}</Text> : <Icon name={k.icon} size={11} color="#FFFFFF" strokeWidth={2.4} />}
            </View>
          </Pressable>
        ) : (
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" }}>
            <Icon name={k.icon} size={20} color={k.color} strokeWidth={2} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 14, lineHeight: 19, color: c.text }} numberOfLines={2}>
            {actor ? <Text style={{ fontWeight: "700" }}>{actor.name}</Text> : null}
            <Text style={{ fontWeight: actor ? "400" : n.read ? "400" : "700" }}>{actor ? rest : n.title}</Text>
          </Text>
          {n.body ? <T size={13} tone="text2" numberOfLines={1} style={{ marginTop: 2 }}>{n.body}</T> : null}
          {target ? (
            <View style={{ flexDirection: "row", gap: 16, marginTop: 6 }}>
              <Pressable onPress={() => openReply(n)} accessibilityRole="button" accessibilityLabel={t("homeExtras.replyA11y", { title: n.title })} accessibilityState={{ expanded: replyId === n.id }} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="reply" size={14} color={c.brandText} strokeWidth={2} />
                <T size={13} weight="700" tone="brandText">{t("homeExtras.reply")}</T>
              </Pressable>
              {canTask && target.messageId ? (
                <Pressable onPress={() => createTask(n, actor?.name ?? null)} accessibilityRole="button" accessibilityLabel={t("homeExtras.createTaskA11y", { title: n.title })} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Icon name="newtask" size={14} color={c.text2} strokeWidth={2} />
                  <T size={13} weight="700" tone="text2">{t("homeExtras.createTask")}</T>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {sentTo?.id === n.id ? <T size={12} tone="success" accessibilityLiveRegion="polite" style={{ marginTop: 4 }}>{sentTo.thread ? t("homeExtras.sentInThread") : t("homeExtras.sent")}</T> : null}
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          <T size={12} tone="muted">{fmtTime(n.at, tz)}</T>
          {!n.read && <View accessibilityLabel={t("activity.unread")} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brand }} />}
        </View>
      </Pressable>
      {replyId === n.id && target ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 68, marginRight: 16, marginBottom: 10, paddingLeft: 12, paddingRight: 4, borderRadius: 14, borderWidth: 1, borderColor: c.border2, backgroundColor: c.surface }}>
          <TextInput value={replyText} onChangeText={setReplyText} autoFocus multiline placeholder={t("homeExtras.replyPlaceholder")} placeholderTextColor={c.muted} accessibilityLabel={t("homeExtras.replyA11y", { title: n.title })}
            style={{ flex: 1, minHeight: 40, maxHeight: 120, paddingVertical: 10, fontSize: 15, color: c.text }} />
          <IconButton icon="x" size={32} label={t("homeExtras.closeReply")} onPress={() => setReplyId(null)} />
          <IconButton icon="send" size={34} round filled="brand" label={t("common.send")} disabled={!replyText.trim() || sending} onPress={() => void sendReply(n)} />
        </View>
      ) : null}
      </View>
    );
  };
  return (
    <>
      {tab ? <TopBar title={t("activity.title")} org={me?.org.name} right={markBtn} /> : <Stack.Screen options={{ headerRight: () => markBtn }} />}
      {/* The reply field sits in the list: lift the list above the keyboard */}
      <KeyboardLift iosOffset={tab ? 0 : 100}>
      <SectionList keyboardShouldPersistTaps="handled"
        sections={sections}
        keyExtractor={(row) => (row.type === "reminder" ? `r:${row.r.id}` : row.n.id)}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
        contentContainerStyle={{ paddingBottom: 32 }}
        style={{ backgroundColor: c.surface }}
        initialNumToRender={14}
        ListHeaderComponent={
          <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12, paddingTop: tab ? 0 : 10 }} style={{ borderBottomWidth: 1, borderBottomColor: c.border }}>
            {shown.map(([k, l]) => <Chip key={k} label={t(l)} on={type === k} onPress={() => setType(k)} count={data?.counts[k] || undefined} />)}
          </ScrollView>
        }
        renderSectionHeader={({ section }) => <SectionLabel>{section.title}</SectionLabel>}
        renderItem={({ item: row }) => (row.type === "reminder" ? reminderRow(row.r) : itemRow(row.n))}
        ListFooterComponent={
          loading && !data ? <ListSkeleton rows={6} avatar={40} label={t("activity.loading")} />
          : error && !data ? <Empty title={t("activity.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} />
          : !loading && !items.length && !reminders.length ? <Empty title={unreadOnly ? t("homeExtras.noUnread") : t("activity.caughtUp")} />
          : undefined
        }
      />
      </KeyboardLift>
    </>
  );
}
