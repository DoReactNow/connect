import { RealtimeEvent } from "@connect/shared";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Button, Card, Field, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { fmtDue, tomorrowLocal } from "@/lib/dates";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

type Detail = {
  task: { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; dueTz: string | null; projectName: string | null; assigneeIds: string[]; reviewerId: string | null; creatorId: string | null; requiresReview: boolean; labels: string[] };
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
const LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", in_review: "In review", blocked: "Blocked", done: "Done" };
const PRI: [string, string][] = [["urgent", "Urgent"], ["high", "High"], ["medium", "Medium"], ["low", "Low"], ["none", "No priority"]];

/** Task detail (design MTaskDetail). */
export default function TaskDetail() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const c = useTheme();
  const { me } = useMe();
  const people = usePeople();
  const { data, reload, refresh, error } = useApi<Detail>(`/api/tasks/${encodeURIComponent(key)}`);
  const [comment, setComment] = useState("");
  useRealtime<{ id?: string }>(RealtimeEvent.TaskChanged, (p) => {
    if (!p?.id || p.id === data?.task.id) void refresh();
  });
  const tz = me?.timezone ?? "Asia/Kolkata";
  if (error) return <Screen><Stack.Screen options={{ headerShown: true, title: key }} /><View style={{ padding: Spacing.five }}><T>{error === "not found" ? "This task doesn’t exist or isn’t shared with you." : error}</T></View></Screen>;
  if (!data) return <Screen><Stack.Screen options={{ headerShown: true, title: key }} /></Screen>;
  const t = data.task;
  const act = (fn: () => Promise<unknown>) => void fn().then(() => reload()).catch((e: unknown) => Alert.alert("Couldn't update", e instanceof Error ? e.message : "Try again"));
  const reviewer = t.reviewerId === me?.user.id || (!t.reviewerId && ["owner", "admin"].includes(me?.role ?? ""));
  const watching = me ? data.watcherIds.includes(me.user.id) : false;
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t.key }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100}>
        <ScrollView contentContainerStyle={{ padding: Spacing.four, gap: Spacing.four }}>
          {data.parent && <Pressable onPress={() => router.push(`/task/${data.parent!.key}`)}><T tone="brandText" size={13}>↑ {data.parent.key} {data.parent.title}</T></Pressable>}
          <T size={22} weight="700">{t.title}</T>
          <Card style={{ gap: Spacing.three }}>
            <Row label="Status"><Pressable onPress={() => showSheet("Status", STATUS.map(([k, l]) => ({ label: l, onPress: () => act(() => rpc("task.status", t.id, k)) })))}><T tone="brandText" weight="600">{LABEL[t.status] ?? t.status} ▾</T></Pressable></Row>
            <Row label="Due">
              <Pressable onPress={() => showSheet("Due", [
                { label: "Today", onPress: () => act(() => rpc("task.update", t.id, { due: new Date().toLocaleDateString("en-CA", { timeZone: tz }), dueTz: tz })) },
                { label: "Tomorrow", onPress: () => act(() => rpc("task.update", t.id, { due: tomorrowLocal(t.dueAt, t.dueAllDay, tz), dueTz: tz })) },
                { label: "Next week", onPress: () => act(() => rpc("task.update", t.id, { due: new Date(Date.now() + 7 * 86400_000).toLocaleDateString("en-CA", { timeZone: tz }), dueTz: tz })) },
                { label: "No date", destructive: true, onPress: () => act(() => rpc("task.update", t.id, { due: null })) },
              ])}>
                <T tone="brandText" weight="600">{t.dueAt ? fmtDue(t.dueAt, t.dueAllDay, t.dueTz ?? tz) : "Set a date"} ▾</T>
              </Pressable>
            </Row>
            <Row label="Priority"><Pressable onPress={() => showSheet("Priority", PRI.map(([k, l]) => ({ label: l, onPress: () => act(() => rpc("task.update", t.id, { priority: k })) })))}><T tone="brandText" weight="600">{PRI.find(([k]) => k === t.priority)?.[1] ?? "No priority"} ▾</T></Pressable></Row>
            <Row label="Assignees"><T>{t.assigneeIds.map((x) => people.name(x)).join(", ") || "Nobody"}</T></Row>
            {t.projectName && <Row label="Project"><T>{t.projectName}</T></Row>}
            {t.labels.length > 0 && <Row label="Labels"><T>{t.labels.map((l) => `+${l}`).join(" ")}</T></Row>}
            {data.blockers.length > 0 && <Row label="Blocked by"><T tone="danger">{data.blockers.map((b) => `${b.key}${b.done ? " ✓" : ""}`).join(", ")}</T></Row>}
          </Card>

          {t.status === "in_review" && reviewer && (
            <View style={{ flexDirection: "row", gap: Spacing.two }}>
              <View style={{ flex: 1 }}><Button label="Approve" onPress={() => act(() => rpc("task.status", t.id, "done"))} /></View>
              <View style={{ flex: 1 }}><Button kind="secondary" label="Send back" onPress={() => Alert.prompt ? Alert.prompt("Send back", "What needs changing?", (reason) => reason && act(() => rpc("task.status", t.id, "in_progress", reason))) : act(() => rpc("task.status", t.id, "in_progress", "Please take another look"))} /></View>
            </View>
          )}
          {t.status !== "done" && t.status !== "in_review" && <Button label={t.requiresReview ? "Send for review" : "Mark done"} onPress={() => act(() => rpc("task.status", t.id, "done"))} />}

          {data.description ? <T tone="text2">{data.description}</T> : null}

          {data.checklist.length > 0 && (
            <View style={{ gap: Spacing.two }}>
              <T size={16} weight="700">Checklist {data.checklist.filter((x) => x.done).length}/{data.checklist.length}</T>
              {data.checklist.map((i) => (
                <Pressable key={i.id} accessibilityRole="checkbox" accessibilityState={{ checked: i.done }} onPress={() => act(() => rpc("task.checklist", t.id, { toggle: i.id }))} style={{ flexDirection: "row", gap: Spacing.two, alignItems: "center", paddingVertical: 4 }}>
                  <T size={18}>{i.done ? "☑" : "☐"}</T>
                  <T style={{ textDecorationLine: i.done ? "line-through" : "none" }} tone={i.done ? "muted" : "text"}>{i.text}</T>
                </Pressable>
              ))}
            </View>
          )}
          {data.subtasks.length > 0 && (
            <View style={{ gap: Spacing.two }}>
              <T size={16} weight="700">Subtasks</T>
              {data.subtasks.map((s) => <Pressable key={s.id} onPress={() => router.push(`/task/${s.key}`)}><T tone={s.status === "done" ? "muted" : "text"}>{s.status === "done" ? "✓ " : "• "}{s.key} {s.title}</T></Pressable>)}
            </View>
          )}
          {data.leadId && <Button kind="secondary" label="Open the lead" onPress={() => router.push(`/lead/${data.leadId}`)} />}
          <Button kind="secondary" label={watching ? "Stop watching" : "Watch this task"} onPress={() => act(() => rpc("task.watch", t.id, !watching))} />

          <View style={{ gap: Spacing.two }}>
            <T size={16} weight="700">Comments</T>
            {data.comments.map((cm) => (
              <View key={cm.id} style={{ gap: 2, borderLeftWidth: 2, borderColor: c.border2, paddingLeft: Spacing.three }}>
                <T size={13} weight="700">{people.name(cm.authorId)} <T tone="muted" size={12}>{new Date(cm.createdAt).toLocaleString("en-IN", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</T></T>
                <T>{cm.body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${people.name(id)}`)}</T>
              </View>
            ))}
            <Field accessibilityLabel="Write a comment" placeholder="Write a comment…" value={comment} onChangeText={setComment} multiline style={{ height: 72, paddingTop: 12 }} />
            <Button kind="secondary" disabled={!comment.trim()} label="Comment" onPress={() => act(async () => { await rpc("task.comment", t.id, comment); setComment(""); })} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.three }}>
      <T tone="text2" size={14} style={{ width: 90 }}>{label}</T>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}
