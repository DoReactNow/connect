// Shared pieces of the project screen (phone parity B1, 2026-12-09): the task row of the List view and the calendar's
// day list, member faces, status colours, due-date state and the board's "end of column" position.
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Alert, Pressable, View } from "react-native";
import { Icon } from "@/components/icon";
import { Avatar, PriorityBadge } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDue } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { t as t_ } from "@/lib/i18n/core";
import { usePeople } from "@/lib/me";
import { rpc } from "@/lib/rpc";

/** The fields of the server's TaskRow (packages/db/src/tasks/core.ts) the project screen uses. */
export type PTask = {
  id: string;
  key: string;
  number: number;
  title: string;
  status: string;
  priority: string;
  dueAt: string | null;
  dueAllDay: boolean;
  labels: string[];
  position: number;
  assigneeIds: string[];
  projectId: string | null;
  completedAt: string | null;
  checklistDone: number;
  checklistTotal: number;
  comments: number;
  blockedBy: number;
};

/** Same order as the website (task-ui STATUS_ORDER); "blocked" only shows while something is blocked. */
export const STATUS_ORDER = ["todo", "in_progress", "in_review", "blocked", "done"] as const;

/** Status dot colour (website STATUS_DOT: offline / info / away / danger / online). */
export function useStatusColor() {
  const c = useTheme();
  return (s: string) => (s === "in_progress" ? c.info : s === "in_review" ? c.away : s === "blocked" ? c.danger : s === "done" ? c.online : c.offline);
}

/** Due text plus whether it's late / today, in the person's zone (an all-day task is late only from the next day). */
export function dueState(t: Pick<PTask, "dueAt" | "dueAllDay" | "completedAt">, tz: string, now = Date.now()) {
  if (!t.dueAt) return null;
  const d = new Date(t.dueAt);
  const today = dayKey(new Date(now), tz);
  const k = dayKey(d, tz);
  const late = !t.completedAt && (t.dueAllDay ? k < today : d.getTime() < now);
  return { text: fmtDue(t.dueAt, t.dueAllDay, tz), late, today: k === today };
}

/**
 * Position for a card dropped at the end of a column — the website board's drop() with no card below it
 * (apps/web/src/components/tasks/task-board.tsx).
 */
export function endPosition(column: PTask[], movingId: string) {
  const col = column.filter((t) => t.id !== movingId).sort((a, b) => a.position - b.position);
  const prev = col[col.length - 1]?.position ?? Date.now() - 1000;
  return prev + 1000; // halfway between the last card and "last + 2000", as on the website
}

/** Overlapping avatars, then "+N". */
export function Faces({ ids, size = 24, max = 4 }: { ids: string[]; size?: number; max?: number }) {
  const c = useTheme();
  const people = usePeople();
  if (!ids.length) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {ids.slice(0, max).map((id, i) => (
        <View key={id} style={{ marginLeft: i ? -size * 0.3 : 0, borderRadius: size, borderWidth: 1.5, borderColor: c.surface }}>
          <Avatar id={id} name={people.name(id)} size={size} />
        </View>
      ))}
      {ids.length > max ? <T size={12} tone="muted" weight="600" style={{ marginLeft: 4 }}>+{ids.length - max}</T> : null}
    </View>
  );
}

/** Small due chip: red when late, amber for today, grey otherwise. */
export function DueChip({ t, tz }: { t: PTask; tz: string }) {
  const c = useTheme();
  const due = dueState(t, tz);
  if (!due) return null;
  const [bg, fg] = due.late ? [c.dangerTint, c.danger] : due.today ? [c.warnTint, c.warning] : [c.hover, c.text2];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: bg }}>
      <Icon name="calendar" size={12} color={fg} strokeWidth={2} />
      <T size={12} weight="600" style={{ color: fg }}>{due.text}</T>
    </View>
  );
}

/** Tick a task done (or open it again); the screen refreshes on the live "task changed" event and `after`. */
export function toggleDone(t: PTask, after: () => void) {
  const done = t.status === "done";
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  void rpc("task.status", t.id, done ? "todo" : "done")
    .then(after)
    .catch((e: unknown) => Alert.alert(t_("common.couldntUpdate"), e instanceof Error ? e.message : t_("common.tryAgain")));
}

/** One task in a project list: tick circle · title · key, blocked, due, priority · assignees. Tap opens the task. */
export function ProjectTaskRow({ t, tz, onChanged }: { t: PTask; tz: string; onChanged: () => void }) {
  const c = useTheme();
  const tr = useT();
  const done = t.status === "done";
  return (
    <Pressable onPress={() => router.push(`/task/${t.key}`)} accessibilityRole="button"
      style={({ pressed }) => ({ backgroundColor: pressed ? c.hover : c.surface, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.border })}>
      <Pressable onPress={() => toggleDone(t, onChanged)} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={done ? tr("projects.reopenA11y", { title: t.title }) : tr("tasks.completeA11y", { title: t.title })} hitSlop={10}
        style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: done ? c.success : "transparent", borderWidth: done ? 0 : 1.5, borderColor: t.status === "in_review" ? c.warning : c.border2 }}>
        {done ? <Icon name="check" size={14} color="#FFFFFF" strokeWidth={3} /> : null}
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <T size={15} weight="600" numberOfLines={2} tone={done ? "text2" : "text"} style={done ? { textDecorationLine: "line-through" } : undefined}>{t.title}</T>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{t.key}</T>
          {t.blockedBy ? <T size={12} tone="danger" weight="600">{tr("tasks.blocked")}</T> : null}
          <DueChip t={t} tz={tz} />
          <PriorityBadge priority={t.priority} label={false} />
        </View>
      </View>
      <Faces ids={t.assigneeIds} size={24} max={2} />
    </Pressable>
  );
}
