import { RealtimeEvent } from "@connect/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, BottomBar, Btn, IconButton, KeyValue, Person, Pill, PriorityBadge, ProjectChip, StatusPill } from "@/components/kit";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { API_URL } from "@/lib/config";
import { fmtDateTime, fmtDue, tomorrowLocal } from "@/lib/dates";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { KeyboardLift } from "@/components/keyboard-lift";

type Detail = {
  task: { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; dueTz: string | null; projectName: string | null; projectColor?: string | null; assigneeIds: string[]; reviewerId: string | null; creatorId: string | null; requiresReview: boolean; labels: string[] };
  description: string | null;
  checklist: { id: string; text: string; done: boolean }[];
  subtasks: { id: string; key: string; title: string; status: string }[];
  comments: { id: string; authorId: string | null; body: string; createdAt: string }[];
  blockers: { key: string; title: string; done: boolean }[];
  watcherIds: string[];
  parent: { key: string; title: string } | null;
  leadId: string | null;
};
const STATUS: [string, string][] = [["todo", "To do"], ["in_progress", "In progress"], ["blocked", "Blocked"], ["done", "Done"]];
const PRI: [string, string][] = [["urgent", "Urgent"], ["high", "High"], ["medium", "Medium"], ["low", "Low"], ["none", "No priority"]];

/**
 * Task detail (design MTaskDetail): number + Copy link + More in the header, title, status and project pills,
 * Assignee / Reviewer / Due / Priority / Labels rows, checklist, comments as bubbles, fixed Comment + Mark done bar.
 */
export default function TaskDetail() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const people = usePeople();
  const { data, reload, refresh, error } = useApi<Detail>(`/api/tasks/${encodeURIComponent(key)}`);
  const [comment, setComment] = useState("");
  const [commenting, setCommenting] = useState(false);
  const [sending, setSending] = useState(false);
  const [now] = useState(() => Date.now());
  useRealtime<{ id?: string }>(RealtimeEvent.TaskChanged, (p) => {
    if (!p?.id || p.id === data?.task.id) void refresh();
  });
  const tz = me?.timezone ?? "Asia/Kolkata";
  const mono = <T size={13} tone="text2" style={{ fontFamily: "Menlo" }}>{key}</T>;
  if (error && !data) {
    const gone = /not found|deleted or moved/i.test(error);
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: key, headerTitle: () => mono }} />
        <Empty title={gone ? "This task doesn’t exist or isn’t shared with you." : "Couldn't load this task"} body={gone ? undefined : error} action={gone ? undefined : { label: "Try again", onPress: () => void reload() }} />
      </Screen>
    );
  }
  if (!data) return <Screen><Stack.Screen options={{ headerShown: true, title: key, headerTitle: () => mono }} /><DetailSkeleton label="Loading task" /></Screen>;
  const t = data.task;
  const act = (fn: () => Promise<unknown>) => void fn().then(() => reload()).catch((e: unknown) => Alert.alert("Couldn't update", e instanceof Error ? e.message : "Try again"));
  const reviewer = t.reviewerId === me?.user.id || (!t.reviewerId && ["owner", "admin"].includes(me?.role ?? ""));
  const watching = me ? data.watcherIds.includes(me.user.id) : false;
  const done = t.status === "done";
  const late = t.dueAt && !done && new Date(t.dueAt).getTime() < now;
  const pickStatus = () => showSheet("Status", STATUS.map(([k, l]) => ({ label: l, checked: t.status === k, onPress: () => act(() => rpc("task.status", t.id, k)) })));
  const pickPriority = () => showSheet("Priority", PRI.map(([k, l]) => ({ label: l, icon: "flag" as const, checked: t.priority === k, onPress: () => act(() => rpc("task.update", t.id, { priority: k })) })));
  const pickDue = () =>
    showSheet("Due", [
      { label: "Today", icon: "calendar", onPress: () => act(() => rpc("task.update", t.id, { due: new Date().toLocaleDateString("en-CA", { timeZone: tz }), dueTz: tz })) },
      { label: "Tomorrow", icon: "calendar", onPress: () => act(() => rpc("task.update", t.id, { due: tomorrowLocal(t.dueAt, t.dueAllDay, tz), dueTz: tz })) },
      { label: "Next week", icon: "calendar", onPress: () => act(() => rpc("task.update", t.id, { due: new Date(Date.now() + 7 * 86400_000).toLocaleDateString("en-CA", { timeZone: tz }), dueTz: tz })) },
      { label: "No date", icon: "x", destructive: true, onPress: () => act(() => rpc("task.update", t.id, { due: null })) },
    ]);
  const sendBack = () =>
    Alert.prompt ? Alert.prompt("Send back", "What needs changing?", (reason) => reason && act(() => rpc("task.status", t.id, "in_progress", reason))) : act(() => rpc("task.status", t.id, "in_progress", "Please take another look"));
  const more = () =>
    showSheet(t.key, [
      { label: "Change status", icon: "circlecheck", onPress: pickStatus },
      { label: "Change due date", icon: "calendar", onPress: pickDue },
      { label: "Change priority", icon: "flag", onPress: pickPriority },
      { label: watching ? "Stop watching" : "Watch this task", icon: "bell", onPress: () => act(() => rpc("task.watch", t.id, !watching)) },
      ...(data.leadId ? [{ label: "Open the lead", icon: "target" as const, onPress: () => router.push(`/lead/${data.leadId}`) }] : []),
    ]);
  const copyLink = () => {
    void Clipboard.setStringAsync(`${API_URL}/tasks?t=${t.key}`);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  const markDone = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    act(() => rpc("task.status", t.id, done ? "todo" : "done"));
  };
  const postComment = async () => {
    if (!comment.trim()) return;
    setSending(true);
    try {
      await rpc("task.comment", t.id, comment);
      setComment("");
      setCommenting(false);
      await reload();
    } catch (e) {
      Alert.alert("Couldn't comment", e instanceof Error ? e.message : "Try again");
    } finally {
      setSending(false);
    }
  };
  const doneN = data.checklist.filter((x) => x.done).length;
  const fmtTime = (iso: string) => fmtDateTime(iso, { day: "numeric", month: "short" }, tz);
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t.key,
          headerTitle: () => mono,
          headerRight: () => (
            <View style={{ flexDirection: "row" }}>
              <IconButton icon="link" label="Copy link" onPress={copyLink} />
              <IconButton icon="more" label="More" onPress={more} />
            </View>
          ),
        }}
      />
      <KeyboardLift iosOffset={100} insetInside>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 24 }}>
          {data.parent && <Pressable onPress={() => router.push(`/task/${data.parent!.key}`)}><T tone="brandText" size={13} style={{ marginBottom: 4 }}>↑ {data.parent.key} {data.parent.title}</T></Pressable>}
          <Text style={{ color: c.text, fontSize: 22, lineHeight: 28, fontWeight: "800" }}>{t.title}</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 6, alignItems: "center" }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Change status" onPress={pickStatus}><StatusPill status={t.status} /></Pressable>
            {t.projectName ? <ProjectChip name={t.projectName} color={t.projectColor} /> : null}
          </View>
          <KeyValue label="Assignee">
            {t.assigneeIds.length ? t.assigneeIds.map((x) => <Person key={x} id={x} name={people.name(x)} />) : <T size={14} tone="muted">Nobody</T>}
          </KeyValue>
          <KeyValue label="Reviewer">{t.reviewerId ? <Person id={t.reviewerId} name={people.name(t.reviewerId)} /> : <T size={14} tone="muted">{t.requiresReview ? "An admin" : "None"}</T>}</KeyValue>
          <KeyValue label="Due">
            <Pressable accessibilityRole="button" accessibilityLabel="Change due date" onPress={pickDue}>
              {t.dueAt ? <Pill icon="calendar" label={fmtDue(t.dueAt, t.dueAllDay, t.dueTz ?? tz)} tone={done ? "success" : late ? "danger" : "warning"} /> : <T size={14} tone="brandText" weight="600">Set a date</T>}
            </Pressable>
          </KeyValue>
          <KeyValue label="Priority">
            <Pressable accessibilityRole="button" accessibilityLabel="Change priority" onPress={pickPriority} hitSlop={8}>
              {t.priority && t.priority !== "none" ? <PriorityBadge priority={t.priority} /> : <T size={14} tone="brandText" weight="600">Set priority</T>}
            </Pressable>
          </KeyValue>
          {t.labels.length > 0 && <KeyValue label="Labels">{t.labels.map((l) => <Pill key={l} label={l} tone="brand" size={11} />)}</KeyValue>}
          {data.blockers.length > 0 && <KeyValue label="Blocked by">{data.blockers.map((b) => <Pill key={b.key} label={`${b.key}${b.done ? " ✓" : ""}`} tone={b.done ? "success" : "danger"} />)}</KeyValue>}


          {data.description ? <T tone="text2" style={{ marginTop: 14, lineHeight: 21 }}>{data.description}</T> : null}

          {data.checklist.length > 0 && (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 18, marginBottom: 4 }}>
                <T size={15} weight="700" style={{ flex: 1 }}>Checklist</T>
                <T size={13} tone="text2">{doneN}/{data.checklist.length}</T>
              </View>
              {data.checklist.map((i) => (
                <Pressable key={i.id} accessibilityRole="checkbox" accessibilityState={{ checked: i.done }} onPress={() => act(() => rpc("task.checklist", t.id, { toggle: i.id }))} style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 8 }}>
                  <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: i.done ? 0 : 1.5, borderColor: c.border2, backgroundColor: i.done ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                    {i.done ? <Icon name="check" size={14} color={c.onBrand} strokeWidth={2.6} /> : null}
                  </View>
                  <T style={{ flex: 1, fontSize: 15, textDecorationLine: i.done ? "line-through" : "none" }} tone={i.done ? "text2" : "text"}>{i.text}</T>
                </Pressable>
              ))}
            </>
          )}
          {data.subtasks.length > 0 && (
            <>
              <T size={15} weight="700" style={{ marginTop: 18, marginBottom: 4 }}>Subtasks</T>
              {data.subtasks.map((s) => (
                <Pressable key={s.id} onPress={() => router.push(`/task/${s.key}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
                  <Icon name={s.status === "done" ? "circlecheck" : "circle"} size={18} color={s.status === "done" ? c.success : c.border2} />
                  <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{s.key}</T>
                  <T style={{ flex: 1 }} tone={s.status === "done" ? "text2" : "text"} numberOfLines={1}>{s.title}</T>
                </Pressable>
              ))}
            </>
          )}

          <T size={15} weight="700" style={{ marginTop: 18, marginBottom: 6 }}>Comments · {data.comments.length}</T>
          {data.comments.map((cm) => (
            <View key={cm.id} style={{ flexDirection: "row", gap: 10, paddingVertical: 6 }}>
              <Avatar id={cm.authorId} name={people.name(cm.authorId)} size={32} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 3 }}>
                  <T size={14} weight="700">{cm.authorId === me?.user.id ? "You" : people.name(cm.authorId)}</T>
                  <T size={12} tone="muted">{fmtTime(cm.createdAt)}</T>
                </View>
                <View style={{ alignSelf: "flex-start", maxWidth: "100%", backgroundColor: c.well, borderWidth: 1, borderColor: c.border, borderRadius: 14, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 9 }}>
                  <T style={{ lineHeight: 21 }}>{cm.body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${people.name(id)}`)}</T>
                </View>
              </View>
            </View>
          ))}
          {!data.comments.length && <T tone="muted" size={14}>No comments yet.</T>}
        </ScrollView>
        {commenting ? (
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 8), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
            <IconButton icon="x" label="Cancel comment" round onPress={() => setCommenting(false)} />
            <TextInput autoFocus accessibilityLabel="Write a comment" placeholder="Write a comment…" placeholderTextColor={c.muted} value={comment} onChangeText={setComment} multiline
              style={{ flex: 1, minHeight: 40, maxHeight: 140, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, borderRadius: 20, backgroundColor: c.well, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, letterSpacing: 0 }} />
            <IconButton icon="send" label="Post comment" round filled="brand" disabled={!comment.trim() || sending} onPress={() => void postComment()} />
          </View>
        ) : (
          <BottomBar>
            <Btn label="Comment" icon="chat" height={48} size={15} flex={1} onPress={() => setCommenting(true)} />
            {t.status === "in_review" ? (
              // Reviewer: Send back + Approve live here only (they used to show twice — also above the comments)
              reviewer ? (
                <>
                  <Btn label="Send back" height={48} size={15} flex={1} onPress={sendBack} />
                  <Btn label="Approve" kind="p" icon="check" height={48} size={15} flex={1.2} onPress={() => act(() => rpc("task.status", t.id, "done"))} />
                </>
              ) : <Btn label="In review" kind="p" icon="clock" height={48} size={15} flex={1.4} disabled onPress={() => {}} />
            ) : (
              <Btn label={done ? "Reopen" : t.requiresReview ? "Send for review" : "Mark done"} kind="p" icon={done ? "reply" : "check"} height={48} size={15} flex={1.4} onPress={markDone} />
            )}
          </BottomBar>
        )}
      </KeyboardLift>
    </Screen>
  );
}
