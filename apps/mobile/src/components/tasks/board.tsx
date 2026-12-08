// Project board on the phone (phone parity B1, 2026-12-09). Same columns as the website board (task-board.tsx):
// To do · In progress · In review · Done, plus Blocked only while something is blocked. A phone can't drag cards
// comfortably, so columns are a horizontal pager (one column ≈ 85% of the width, snapping) and a card moves with
// long-press → "Move to…". The "+" on a column adds a task straight into that status.
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { Icon } from "@/components/icon";
import { IconButton, PriorityBadge, taskStatusLabel } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { DueChip, Faces, STATUS_ORDER, endPosition, useStatusColor, type PTask } from "./task-row";

const GAP = 12;

export function ProjectBoard({ tasks, tz, projectId, archived, onChanged, onMoved, refreshing, onRefresh, bottomPad }: {
  tasks: PTask[];
  tz: string;
  projectId: string;
  archived: boolean;
  /** Reload the tasks (after an add or a move). */
  onChanged: () => void;
  /** Show the move straight away, before the server answers. */
  onMoved: (id: string, status: string, position: number) => void;
  refreshing: boolean;
  onRefresh: () => void;
  bottomPad: number;
}) {
  const c = useTheme();
  const tr = useT();
  const dot = useStatusColor();
  const { width } = useWindowDimensions();
  const colW = Math.round(width * 0.85);
  const [adding, setAdding] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [height, setHeight] = useState(0); // each column fills the board's height and scrolls on its own
  const statuses = STATUS_ORDER.filter((s) => s !== "blocked" || tasks.some((t) => t.status === "blocked"));
  const cols = statuses.map((s) => ({ s, items: tasks.filter((t) => t.status === s).sort((a, b) => a.position - b.position) }));

  const move = (t: PTask, status: string) => {
    const position = endPosition(cols.find((x) => x.s === status)?.items ?? tasks.filter((x) => x.status === status), t.id);
    onMoved(t.id, status, position);
    rpc<{ status: string }>("task.move", t.id, status, position)
      .then((r) => {
        // With review on, "Done" becomes "In review" (same as dropping it there on the website)
        if (r?.status && r.status !== status && r.status === "in_review") Alert.alert(taskStatusLabel("in_review"), tr("projects.wentToReview"));
      })
      .catch((e: unknown) => Alert.alert(tr("projects.couldntMove"), e instanceof Error ? e.message : tr("common.tryAgain")))
      .finally(onChanged);
  };
  const moveSheet = (t: PTask) =>
    showSheet(
      tr("projects.moveTo"),
      STATUS_ORDER.filter((s) => s !== t.status).map((s) => ({ label: taskStatusLabel(s), icon: "right" as const, onPress: () => move(t, s) })),
      { subtitle: `${t.key} · ${t.title}` },
    );
  const add = async (status: string) => {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    try {
      await rpc("task.quickAdd", v, { projectId, status });
      setText(""); // stay open for the next one, like the website's quick add
      onChanged();
    } catch (e) {
      Alert.alert(tr("projects.couldntAdd"), e instanceof Error ? e.message : tr("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView horizontal snapToInterval={colW + GAP} decelerationRate="fast" snapToAlignment="start" showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: GAP, paddingTop: 4, paddingBottom: 8 }} style={{ flex: 1 }}
      onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}>
      {cols.map((col) => {
        const label = taskStatusLabel(col.s);
        return (
          <View key={col.s} accessibilityLabel={label} style={{ width: colW, height: height ? height - 12 : undefined, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.well, overflow: "hidden" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot(col.s) }} />
              <T size={15} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>
              <T size={13} weight="600" tone="muted">{col.items.length}</T>
              <View style={{ flex: 1 }} />
              {!archived ? <IconButton icon="plus" size={36} label={tr("projects.addTaskTo", { status: label })} onPress={() => { setText(""); setAdding(adding === col.s ? null : col.s); }} /> : null}
            </View>
            {/* Quick add sits at the top of the column so the keyboard never covers it */}
            {adding === col.s ? (
              <View style={{ paddingHorizontal: 10, paddingBottom: 8, gap: 4 }}>
                <TextInput autoFocus value={text} onChangeText={setText} onSubmitEditing={() => void add(col.s)} returnKeyType="done" blurOnSubmit={false} editable={!busy}
                  placeholder={tr("projects.addToStatus", { status: label })} placeholderTextColor={c.muted} accessibilityLabel={tr("projects.addTaskTo", { status: label })}
                  style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: c.brand, backgroundColor: c.surface, paddingHorizontal: 12, fontSize: 15, color: c.text }} />
                <Pressable accessibilityRole="button" onPress={() => setAdding(null)} hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 4, paddingHorizontal: 2 }}>
                  <T size={13} weight="600" tone="text2">{tr("projects.doneAdding")}</T>
                </Pressable>
              </View>
            ) : null}
            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: bottomPad, gap: 10 }}>
              {col.items.map((t) => <Card key={t.id} t={t} tz={tz} onMove={() => moveSheet(t)} />)}
              {!col.items.length ? <T size={13} tone="muted" style={{ textAlign: "center", paddingVertical: 18 }}>{tr("common.nothingHere")}</T> : null}
            </ScrollView>
          </View>
        );
      })}
    </ScrollView>
  );
}

/** A board card (website task-board card, trimmed for the phone): labels, title, due, priority, checklist, faces. */
function Card({ t, tz, onMove }: { t: PTask; tz: string; onMove: () => void }) {
  const c = useTheme();
  const tr = useT();
  const pct = t.checklistTotal ? Math.round((t.checklistDone / t.checklistTotal) * 100) : 0;
  return (
    <Pressable onPress={() => router.push(`/task/${t.key}`)} onLongPress={onMove} delayLongPress={350} accessibilityRole="button" accessibilityHint={tr("projects.boardHint")}
      accessibilityActions={[{ name: "move", label: tr("projects.move") }]} onAccessibilityAction={(e) => e.nativeEvent.actionName === "move" && onMove()}
      style={({ pressed }) => ({ borderRadius: 12, borderWidth: 1, borderColor: pressed ? c.border2 : c.border, backgroundColor: c.surface, padding: 12, gap: 8 })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{t.key}</T>
        {t.blockedBy ? <T size={12} tone="danger" weight="600">{tr("tasks.blocked")}</T> : null}
        {t.labels.slice(0, 2).map((l) => (
          <View key={l} style={{ borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: c.tint, flexShrink: 1 }}>
            <T size={11} weight="600" tone="brandText" numberOfLines={1}>{l}</T>
          </View>
        ))}
      </View>
      <T size={15} weight="600" numberOfLines={3}>{t.title}</T>
      {t.checklistTotal ? (
        <View style={{ height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: c.hover }}>
          <View style={{ width: `${pct}%`, height: 4, backgroundColor: c.online }} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <DueChip t={t} tz={tz} />
        <PriorityBadge priority={t.priority} label={false} />
        {t.checklistTotal ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            <Icon name="tasks" size={13} color={c.text2} />
            <T size={12} tone="text2">{t.checklistDone}/{t.checklistTotal}</T>
          </View>
        ) : null}
        {t.comments ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            <Icon name="chat" size={12} color={c.muted} />
            <T size={12} tone="muted">{t.comments}</T>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <Faces ids={t.assigneeIds} size={22} max={3} />
      </View>
    </Pressable>
  );
}
