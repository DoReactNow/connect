import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { Avatar, Btn, Pill, PriorityBadge, StatusPill } from "@/components/kit";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { fmtDue } from "@/lib/dates";
import { useMe, usePeople } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useT } from "@/lib/i18n";

type Card = { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; assigneeIds: string[]; requiresReview: boolean };
// Small cache so scrolling back through a chat doesn't refetch every card (refreshed on live task changes).
const cache = new Map<string, Card | false>();

/**
 * Live task card in a chat (design parts.py → task_card): status colour bar, number, priority, status, title,
 * assignee and due date, Open + Mark done. The message only stores {key, taskId}, so the task is loaded by id.
 */
export function TaskCard({ taskId, taskKey, fallbackTitle, onLongPress }: { taskId?: string; taskKey?: string; fallbackTitle?: string; onLongPress?: () => void }) {
  const c = useTheme();
  const tt = useT();
  const { me } = useMe();
  const people = usePeople();
  const ref = taskId || taskKey || "";
  const [d, setD] = useState<Card | false | null>(() => cache.get(ref) ?? null);
  const [now] = useState(() => Date.now());
  const load = () => {
    if (!ref) return;
    void api<{ task: Card }>(`/api/tasks/${encodeURIComponent(ref)}`)
      .then((r) => {
        cache.set(ref, r.task);
        setD(r.task);
      })
      .catch(() => {
        cache.set(ref, false);
        setD(false);
      });
  };
  useEffect(() => {
    if (!cache.has(ref)) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
  useRealtime<{ id?: string }>(RealtimeEvent.TaskChanged, (p) => {
    if (p?.id && (p.id === taskId || (d && p.id === d.id))) load();
  });
  if (d === false) return <View style={{ marginTop: 4, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.well }}><Text style={{ color: c.muted, fontSize: 13 }}>{tt("chat.taskNoAccess", { key: taskKey })}</Text></View>;
  const t = d;
  const done = t?.status === "done";
  const bar = !t ? c.border : done ? c.online : t.status === "in_review" ? c.away : t.status === "in_progress" ? c.info : t.status === "blocked" ? c.danger : c.offline;
  const late = t?.dueAt && !done && new Date(t.dueAt).getTime() < now;
  const tz = me?.timezone ?? "Asia/Kolkata";
  const who = t?.assigneeIds[0];
  const open = () => router.push({ pathname: "/task/[key]", params: { key: t?.key ?? taskKey ?? ref } });
  const markDone = () => t && void rpc("task.status", t.id, "done").then(load).catch((e: unknown) => Alert.alert(tt("common.couldntUpdate"), e instanceof Error ? e.message : tt("common.tryAgain")));
  return (
    <Pressable onPress={open} onLongPress={onLongPress} delayLongPress={300} accessibilityRole="button" accessibilityLabel={tt("chat.taskA11y", { key: t?.key ?? taskKey, title: t?.title ?? fallbackTitle ?? "" })}
      style={{ marginTop: 4, flexDirection: "row", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.raised, width: 290, maxWidth: "100%" }}>
      <View style={{ width: 4, backgroundColor: bar }} />
      <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontFamily: "Menlo", fontSize: 12, color: c.muted }}>{t?.key ?? taskKey}</Text>
          <View style={{ flex: 1 }} />
          {t ? <PriorityBadge priority={t.priority} /> : null}
          {t ? <StatusPill status={t.status} /> : null}
        </View>
        <Text style={{ fontSize: 15, fontWeight: "700", lineHeight: 20, color: done ? c.text2 : c.text, textDecorationLine: done ? "line-through" : "none" }} numberOfLines={3}>
          {t?.title ?? fallbackTitle ?? tt("chat.loadingDots")}
        </Text>
        {t && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {who ? <Avatar id={who} name={people.name(who)} size={20} /> : null}
              <Text style={{ fontSize: 13, color: c.text2 }} numberOfLines={1}>{who ? `${people.name(who)}${t.assigneeIds.length > 1 ? ` +${t.assigneeIds.length - 1}` : ""}` : tt("chat.unassigned")}</Text>
            </View>
            {t.dueAt ? <Pill icon="calendar" label={fmtDue(t.dueAt, t.dueAllDay, tz)} tone={done ? "success" : late ? "danger" : "warning"} /> : null}
          </View>
        )}
        {t && (
          <View style={{ flexDirection: "row", gap: 6, justifyContent: "flex-end" }}>
            <Btn label={tt("common.open")} kind="g" height={32} size={13} onPress={open} />
            {!done && t.status !== "in_review" && <Btn label={tt(t.requiresReview ? "chat.sendForReview" : "chat.markDone")}
 kind="p" icon="check" height={32} size={13} onPress={markDone} />}
          </View>
        )}
      </View>
    </Pressable>
  );
}
