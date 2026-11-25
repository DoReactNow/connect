import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { gifPicked } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";

type Gif = { id: string; title: string; url: string; preview: string; width: number; height: number };

/** GIF search (attach sheet → GIF; only when the server has a Giphy key). Tap one to send it. */
export default function Gifs() {
  const c = useTheme();
  const t = useT();
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<Gif[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      setError(null);
      void api<{ gifs: Gif[] }>(`/api/chat/gifs?q=${encodeURIComponent(q.trim())}`)
        .then((r) => live && setGifs(r.gifs))
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : t("chat.couldntLoadGifs")));
    }, q ? 350 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, attempt]);
  const pick = (g: Gif) => {
    gifPicked(g.url);
    router.back();
  };
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chat.gifs"), headerBackTitle: t("chat.backChat") }} />
      <View style={{ padding: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t("chat.searchGifs")} placeholderTextColor={c.muted} accessibilityLabel={t("chat.searchGifs")} autoCorrect={false} style={{ flex: 1, fontSize: 15, color: c.text }} />
        </View>
      </View>
      {error ? (
        <Empty title={t("chat.couldntLoadGifs")} body={error} action={{ label: t("common.tryAgain"), onPress: () => setAttempt((n) => n + 1) }} />
      ) : (
        <FlatList
          data={gifs ?? []}
          keyExtractor={(g) => g.id}
          numColumns={2}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24 }}
          ListEmptyComponent={gifs ? <Empty title={t("chat.noGifs", { q })} /> : <T tone="muted" style={{ textAlign: "center", paddingTop: 24 }}>{t("chat.loadingDots")}</T>}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={item.title || "GIF"} onPress={() => pick(item)} style={{ width: "50%", padding: 4 }}>
              <Image source={{ uri: item.preview }} autoplay style={{ width: "100%", aspectRatio: item.width / item.height || 1, borderRadius: 10, backgroundColor: c.hover }} contentFit="cover" />
            </Pressable>
          )}
          ListFooterComponent={<T size={11} tone="muted" style={{ textAlign: "center", paddingTop: 8 }}>{t("chat.poweredGiphy")}</T>}

        />
      )}
    </Screen>
  );
}
