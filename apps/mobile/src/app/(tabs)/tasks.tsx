import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useApi } from "@/lib/use-api";

type Task = { id: string; key: string; title: string; status: string; priority: string; dueAt: string | null; dueAllDay: boolean; projectName: string | null; completedAt: string | null };

/** My tasks (4.1 shell — swipe, detail and quick add come in 4.5). */
export default function Tasks() {
  const c = useTheme();
  const { data, loading, reload, error } = useApi<{ tasks: Task[] }>("/api/tasks?scope=my");
  const meta = useApi<{ tz: string }>("/api/tasks/meta");
  const tz = meta.data?.tz ?? "Asia/Kolkata";
  const [now] = useState(() => Date.now());
  const due = (t: Task) => {
    if (!t.dueAt) return null;
    const d = new Date(t.dueAt);
    const late = !t.completedAt && d.getTime() < now;
    const text = d.toLocaleString("en-IN", { timeZone: tz, day: "numeric", month: "short", ...(t.dueAllDay ? {} : { hour: "numeric", minute: "2-digit" }) });
    return { text, late };
  };
  const tasks = (data?.tasks ?? []).filter((t) => !t.completedAt);
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <T size={30} weight="700" style={{ paddingHorizontal: Spacing.four, paddingVertical: Spacing.two }}>My tasks</T>
        <FlatList
          data={tasks}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
          ListEmptyComponent={!loading ? <Empty title={error ? "Couldn't load tasks" : "Nothing on your list 🎉"} body={error ?? undefined} /> : undefined}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border, marginLeft: Spacing.four }} />}
          renderItem={({ item }) => {
            const d = due(item);
            return (
              <View accessible style={{ paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: 2 }}>
                <T weight="600" numberOfLines={2}>{item.title}</T>
                <T tone={d?.late ? "danger" : "text2"} size={13}>
                  {[item.key, item.projectName, d ? `${d.late ? "Overdue · " : "Due "}${d.text}` : null].filter(Boolean).join(" · ")}
                </T>
              </View>
            );
          }}
        />
      </SafeAreaView>
    </Screen>
  );
}
