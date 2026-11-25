import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { ChatBookmarksEvent } from "@connect/shared";
import { Icon } from "@/components/icon";
import { Btn } from "@/components/kit";
import { Card, Empty, Field, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useSocket } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useT } from "@/lib/i18n";
import { t as tr } from "@/lib/i18n/core";

type Bookmark = { id: string; title: string; url: string; canEdit: boolean };

/** Open a link in the in-app browser (expo-web-browser), or the phone's browser if that isn't available. */
async function openLink(url: string) {
  try {
    const WebBrowser = await import("expo-web-browser");
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => Alert.alert(tr("chat.couldntOpenLink"), url));
  }
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/**
 * Chat ⋯ → Bookmarks: links pinned at the top of a conversation (same list as the website's bookmarks bar).
 * Members add; the person who added one (or an admin) can rename or remove it.
 */
export default function Bookmarks() {
  const c = useTheme();
  const t = useT();
  const { c: conversationId, name, member } = useLocalSearchParams<{ c: string; name?: string; member?: string }>();
  const socket = useSocket();
  const [list, setList] = useState<Bookmark[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const canAdd = member !== "0";
  const fail = (e: unknown) => Alert.alert(tr("common.couldntDoThat"), e instanceof Error ? e.message : tr("common.tryAgain"));
  const load = useCallback(() => {
    if (!conversationId) return;
    void rpc<Bookmark[]>("chat.bookmarks", conversationId).then(setList).catch((e: unknown) => {
      setList((l) => l ?? []);
      fail(e);
    });
  }, [conversationId]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!socket) return;
    const on = (p: { conversationId?: string }) => p?.conversationId === conversationId && load();
    socket.on(ChatBookmarksEvent, on);
    return () => {
      socket.off(ChatBookmarksEvent, on);
    };
  }, [socket, conversationId, load]);

  const add = async () => {
    if (!url.trim()) return Alert.alert(t("chat.addLink"), t("chat.addLinkBody"));
    setBusy(true);
    try {
      await rpc("chat.bookmarkAdd", { conversationId, url: url.trim(), title: title.trim() || null });
      setUrl("");
      setTitle("");
      setAdding(false);
      load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = (b: Bookmark) =>
    Alert.alert(t("chat.removeAsk", { title: b.title }), t("chat.removedForAll"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.remove"), style: "destructive", onPress: () => void rpc("chat.bookmarkRemove", b.id).then(load).catch(fail) },
    ]);
  const rename = (b: Bookmark) =>
    Alert.prompt?.(t("chat.renameBookmark"), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.save"), onPress: (v?: string) => void (v?.trim() ? rpc("chat.bookmarkRename", b.id, v.trim()).then(load).catch(fail) : undefined) },
    ], "plain-text", b.title);
  const options = (b: Bookmark) =>
    showSheet(b.title, [
      { label: t("common.open"), icon: "globe", onPress: () => void openLink(b.url) },
      { label: t("chat.copyLink"), icon: "copy", onPress: () => void Clipboard.setStringAsync(b.url) },
      ...(b.canEdit && typeof Alert.prompt === "function" ? [{ label: t("chat.rename"), icon: "edit" as const, onPress: () => rename(b) }] : []),
      ...(b.canEdit ? [{ label: t("common.remove"), icon: "x" as const, destructive: true, onPress: () => remove(b) }] : []),
    ], { subtitle: hostOf(b.url) });

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t("chat.bookmarks"), headerBackTitle: t("chat.backChat") }} />
      {list === null ? (
        <ListSkeleton rows={3} avatar={36} label={t("chat.loadingBookmarks")} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
          <T tone="text2" size={13}>{t("chat.bookmarksIntro", { name: name ?? t("common.thisChat") })}</T>
          {list.length ? (
            <Card style={{ paddingVertical: 0, paddingHorizontal: 0 }}>
              {list.map((b, i) => (
                <Pressable key={b.id} accessibilityRole="link" accessibilityLabel={`${b.title}, ${hostOf(b.url)}`} accessibilityHint={t("chat.opensLink")} onPress={() => void openLink(b.url)} onLongPress={() => options(b)}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="link" size={18} color={c.brandText} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>{b.title}</Text>
                    <Text numberOfLines={1} style={{ color: c.text2, fontSize: 12 }}>{hostOf(b.url)}</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={t("chat.optionsFor", { title: b.title })} hitSlop={10} onPress={() => options(b)} style={{ padding: 6 }}>
                    <Icon name="more" size={20} color={c.muted} />
                  </Pressable>
                </Pressable>
              ))}
            </Card>
          ) : (
            !adding && <Empty title={t("chat.noBookmarks")} body={t("chat.noBookmarksBody")} />
          )}
          {canAdd && list.length < 20 ? (
            adding ? (
              <Card style={{ gap: 10 }}>
                <T size={16} weight="700">{t("chat.addBookmark")}</T>
                <Field accessibilityLabel={t("chat.link")} value={url} onChangeText={setUrl} placeholder="https://…" autoCapitalize="none" autoCorrect={false} keyboardType="url" autoFocus />
                <Field accessibilityLabel={t("chat.nameOptional")} value={title} onChangeText={setTitle} placeholder={t("chat.namePh")} maxLength={80} />
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Btn label={t("common.cancel")} flex={1} onPress={() => setAdding(false)} />
                  <Btn label={t("common.add")} kind="p" flex={1} busy={busy} onPress={() => void add()} />
                </View>
              </Card>
            ) : (
              <Btn label={t("chat.addBookmark")} icon="plus"
 kind="p" height={46} onPress={() => setAdding(true)} />
            )
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}
