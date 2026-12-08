// Person profile → their tasks and "Create task for them" — phone parity C7 (2026-12-09). Same as the website's profile
// panel (apps/web/src/components/chat/profile-panel.tsx): open tasks you can see, soonest due first, tick to finish.
import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn, StatusPill } from "@/components/kit";
import { DueChip, toggleDone, type PTask } from "@/components/tasks/task-row";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { useApi } from "@/lib/use-api";

const FIRST = 5; // the website shows the first five

/**
 * Quick-add text that assigns the task to this person: "@Ravi Kumar " (the parser matches a full name of up to two
 * words exactly; longer names fall back to the first name).
 */
export const mentionFor = (name: string) => {
  const words = name.trim().split(/\s+/);
  return `@${words.length <= 2 ? words.join(" ") : words[0]} `;
};

export function PersonTasks({ userId, name, isMe, canCreate }: { userId: string; name: string; isMe: boolean; canCreate: boolean }) {
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const [withDone, setWithDone] = useState(false);
  const [all, setAll] = useState(false);
  const { data, error, refresh } = useApi<{ tasks: PTask[] }>(`/api/tasks?scope=all&assignee=${encodeURIComponent(userId)}${withDone ? "&doneDays=30" : ""}`);
  useRealtime(RealtimeEvent.TaskChanged, () => void refresh());

  // Open first, soonest due first (no due date last); finished ones after them, latest first
  const tasks = (data?.tasks ?? []).slice().sort((a, b) => {
    if (!!a.completedAt !== !!b.completedAt) return a.completedAt ? 1 : -1;
    if (a.completedAt && b.completedAt) return b.completedAt.localeCompare(a.completedAt);
    return (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999");
  });
  const shown = all ? tasks : tasks.slice(0, FIRST);
  const create = () => router.push({ pathname: "/new-task", params: { prefill: mentionFor(name) } });

  return (
    <View style={{ marginBottom: 18 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 32, paddingBottom: 6 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text2, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" }}>
          {t("insights.person.tasks")}{data ? ` · ${tasks.filter((x) => !x.completedAt).length}` : ""}
        </Text>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: withDone }} onPress={() => setWithDone((v) => !v)} hitSlop={8}>
          <T size={13} weight="600" tone="brandText">{withDone ? t("insights.person.hideDone") : t("insights.person.showDone")}</T>
        </Pressable>
      </View>
      <View style={{ marginHorizontal: 16, borderRadius: 16, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
        {!data ? (
          <T size={14} tone={error ? "danger" : "muted"} style={{ padding: 16 }} accessibilityLiveRegion="polite">{error ? t("insights.person.couldntLoad") : t("insights.person.loading")}</T>
        ) : !tasks.length ? (
          <T size={14} tone="muted" style={{ padding: 16 }}>{withDone ? t("insights.person.noTasks") : t("insights.person.noOpen")}</T>
        ) : (
          shown.map((x, i) => {
            const done = x.status === "done";
            return (
              <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.title}, ${x.key}`} onPress={() => router.push(`/task/${x.key}`)}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: pressed ? c.hover : "transparent", borderTopWidth: i ? 1 : 0, borderTopColor: c.border })}>
                <Pressable onPress={() => toggleDone(x, () => void refresh())} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={done ? t("projects.reopenA11y", { title: x.title }) : t("tasks.completeA11y", { title: x.title })} hitSlop={10}
                  style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: done ? c.success : "transparent", borderWidth: done ? 0 : 1.5, borderColor: x.status === "in_review" ? c.warning : c.border2 }}>
                  {done ? <Icon name="check" size={14} color={c.onBrand} strokeWidth={3} /> : null}
                </Pressable>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <T size={15} weight="600" numberOfLines={2} tone={done ? "text2" : "text"} style={done ? { textDecorationLine: "line-through" } : undefined}>{x.title}</T>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{x.key}</T>
                    {done ? null : <DueChip t={x} tz={tz} />}
                    <StatusPill status={x.status} />
                  </View>
                </View>
                <Icon name="right" size={16} color={c.muted} />
              </Pressable>
            );
          })
        )}
        {tasks.length > FIRST ? (
          <Pressable accessibilityRole="button" onPress={() => setAll((v) => !v)} style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
            <T size={14} weight="600" tone="brandText">{all ? t("insights.person.showLess") : t("insights.person.seeAll", { count: tasks.length })}</T>
          </Pressable>
        ) : null}
        {canCreate ? (
          <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: c.border }}>
            <Btn label={isMe ? t("insights.person.createForMe") : t("insights.person.createFor", { name: name.split(/\s+/)[0] ?? name })} icon="newtask" onPress={create} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
