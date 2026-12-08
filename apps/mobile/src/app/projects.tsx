import { RealtimeEvent } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

export type ProjectListItem = { id: string; name: string; description: string | null; color: string; visibility: "org" | "team" | "private"; teamId: string | null; archived: boolean; channelId: string | null; open: number; done: number };
export type ProjectsFeed = { projects: ProjectListItem[]; favourites: string[]; teams: { id: string; name: string }[]; canCreate: boolean };

/**
 * Projects (phone parity B1, 2026-12-09) — the website's Tasks menu → Projects (tasks-nav.tsx): ★ favourites first,
 * then A–Z; lock = private, people = team only; archived ones behind "Show archived". Long-press a project to
 * favourite it (saved on the account, same list as the website).
 */
export default function Projects() {
  const c = useTheme();
  const tr = useT();
  const insets = useSafeAreaInsets();
  const { data, loading, error, refreshing, reload, refresh } = useApi<ProjectsFeed>("/api/m/projects");
  // ★ changes show straight away; the server's next list replaces them
  const [favs, setFavs] = useState<{ for: ProjectsFeed | null; list: string[] } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  useFocusEffect(useCallback(() => void refresh(), [refresh])); // back from a project (renamed / archived / ★)
  useRealtime(RealtimeEvent.TaskChanged, () => void refresh()); // open counts
  const fav = useMemo(() => (favs && favs.for === data ? favs.list : (data?.favourites ?? [])), [favs, data]);
  const all = useMemo(() => data?.projects ?? [], [data]);
  const archivedN = all.filter((p) => p.archived).length;
  const list = useMemo(
    () => all.filter((p) => showArchived || !p.archived).sort((a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id)) || a.name.localeCompare(b.name)),
    [all, fav, showArchived],
  );
  const toggleFav = (id: string) => {
    const on = !fav.includes(id);
    void Haptics.selectionAsync();
    setFavs({ for: data, list: on ? [...fav, id] : fav.filter((x) => x !== id) });
    rpc<string[]>("project.favourite", id, on)
      .then((r) => Array.isArray(r) && setFavs({ for: data, list: r }))
      .catch((e: unknown) => {
        setFavs(null);
        Alert.alert(tr("projects.favFailed"), e instanceof Error ? e.message : tr("common.tryAgain"));
      });
  };
  const newProject = () => router.push("/project-edit");
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: tr("projects.title"), headerBackTitle: tr("common.back"), headerRight: () => (data?.canCreate ? <IconButton icon="plus" label={tr("projects.newProject")} onPress={newProject} /> : null) }} />
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 24 }}>
        {loading && !data ? (
          <ListSkeleton rows={6} avatar={28} label={tr("projects.loading")} />
        ) : error && !data ? (
          <Empty title={tr("projects.couldntLoad")} body={error} action={{ label: tr("common.tryAgain"), onPress: () => void reload() }} />
        ) : !all.length ? (
          <Empty title={tr("projects.noProjects")} body={tr("projects.noProjectsBody")} action={data?.canCreate ? { label: tr("projects.newProject"), onPress: newProject } : undefined} />
        ) : (
          <>
            <View style={{ marginHorizontal: 16, borderRadius: 16, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
              {list.map((p, i) => {
                const isFav = fav.includes(p.id);
                const a11y = [p.name, isFav ? tr("projects.favourite") : null, p.visibility === "private" ? tr("projects.private") : p.visibility === "team" ? tr("projects.teamOnly") : null, p.archived ? tr("projects.archived") : null, tr("projects.openCount", { count: p.open })].filter(Boolean).join(", ");
                return (
                  <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={a11y}
                    accessibilityActions={[{ name: "fav", label: isFav ? tr("projects.removeFav") : tr("projects.addFav") }]} onAccessibilityAction={() => toggleFav(p.id)}
                    onPress={() => router.push(`/project/${p.id}`)}
                    onLongPress={() => showSheet(p.name, [{ label: isFav ? tr("projects.removeFav") : tr("projects.addFav"), icon: "star", onPress: () => toggleFav(p.id) }])}
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: i === list.length - 1 ? 0 : 1, borderBottomColor: c.border, opacity: p.archived ? 0.6 : 1 })}>
                    <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: p.color, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="tasks" size={16} color="#FFFFFF" strokeWidth={2} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <T size={16} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
                      {isFav ? <Icon name="star" size={14} color={c.warning} strokeWidth={2.4} /> : null}
                      {p.visibility === "private" ? <Icon name="lock" size={13} color={c.muted} strokeWidth={2} /> : p.visibility === "team" ? <Icon name="users" size={14} color={c.muted} /> : null}
                    </View>
                    <T size={13} tone="muted">{p.archived ? tr("projects.archived") : tr("projects.openCount", { count: p.open })}</T>
                    <Icon name="right" size={16} color={c.muted} />
                  </Pressable>
                );
              })}
            </View>
            {archivedN ? (
              <Pressable accessibilityRole="button" onPress={() => setShowArchived((v) => !v)} hitSlop={6} style={{ alignSelf: "center", paddingVertical: 14, paddingHorizontal: 16 }}>
                <T size={14} weight="600" tone="text2">{showArchived ? tr("projects.hideArchived") : tr("projects.showArchived", { count: archivedN })}</T>
              </Pressable>
            ) : null}
            <T size={12} tone="muted" style={{ textAlign: "center", paddingHorizontal: 24, paddingTop: archivedN ? 0 : 14 }}>{tr("projects.longPressHint")}</T>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
