import { Stack, useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { MessageText } from "@/components/chat/message-text";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDateTime } from "@/lib/dates";
import { useMe, usePeople } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

type Version = { body: string; at: string; current: boolean; original: boolean };

/** "edited" → every version of a message, newest first, the original at the bottom (same as the website). */
export default function EditHistory() {
  const c = useTheme();
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useMe();
  const people = usePeople();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void rpc<{ versions: Version[] }>("chat.edits", id)
      .then((r) => setVersions(r.versions))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : t("chat.couldntLoadIt")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const when = (iso: string) => fmtDateTime(iso, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <Screen style={{ backgroundColor: c.well }}>
      <Stack.Screen options={{ headerShown: true, title: t("chat.editHistory"), headerBackTitle: t("chat.backChat") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        {error ? <Empty title={t("chat.couldntLoadHistory")} body={error} /> : null}
        {!versions && !error ? <ListSkeleton rows={3} avatar={0} label={t("chat.loadingHistory")} /> : null}
        {versions?.map((v, i) => (
          <View key={i} style={{ borderRadius: 12, borderWidth: v.current ? 1.5 : 1, borderColor: v.current ? c.brand : c.border, backgroundColor: c.surface, padding: 12, gap: 4 }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "baseline" }}>
              <T size={13} weight="700">{v.current ? t("chat.now") : v.original ? t("chat.original") : t("chat.version", { n: versions.length - i })}</T>
              <T size={12} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>{v.current && !v.original ? t("chat.editedAt", { when: when(v.at) }) : t("chat.writtenAt", { when: when(v.at) })}</T>
            </View>
            {v.body ? <MessageText body={v.body} name={people.name} me={me?.user.id} own={false} /> : <T tone="muted">{t("chat.noText")}</T>}

          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
