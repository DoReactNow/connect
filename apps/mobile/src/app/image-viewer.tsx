import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Dimensions, Platform, Pressable, ScrollView, View } from "react-native";
import { openFileInBrowser } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { AuthedImage } from "@/components/authed-image";
import { useT } from "@/lib/i18n";
import { t as tr } from "@/lib/i18n/core";


/**
 * Full-screen photo viewer (tap a picture in a chat): pinch to zoom (iPhone) or double-tap to zoom (Android),
 * swipe sideways between the pictures of the same message, Open in browser to save or share.
 * With `lead`: the pictures in that lead's texts.
 */
export default function ImageViewer() {
  const c = useTheme();
  const t = useT();
  const { ids, names, start, lead } = useLocalSearchParams<{ ids: string; names?: string; start?: string; lead?: string }>();
  const list = (ids ?? "").split(",").filter((x) => (lead ? /^[\w-]{1,80}$/ : /^[0-9a-f-]{36}$/i).test(x));
  const titles = (names ?? "").split(",").map((n) => decodeURIComponent(n));
  const [i, setI] = useState(Math.min(list.length - 1, Math.max(0, Number(start) || 0)));
  const { width, height } = Dimensions.get("window");
  return (
    <View style={{ flex: 1, backgroundColor: c.well }}>
      <Stack.Screen options={{ headerShown: true, title: titles[i] || t("chat.photo"), headerBackTitle: t("chat.backChat"),
        headerRight: () => list[i] && !lead ? <Pressable accessibilityRole="button" accessibilityLabel={t("chat.openInBrowser")} hitSlop={8} onPress={() => void openFileInBrowser({ id: list[i]!, name: titles[i] ?? "" })}><Icon name="download" size={20} color={c.brandText} /></Pressable> : null }} />
      <ScrollView keyboardShouldPersistTaps="handled" horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: i * width, y: 0 }}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {list.map((id) => <Zoomable key={id} path={lead ? `/api/leads/${lead}/texts/files/${id}` : `/api/chat/files/${id}`} width={width} height={height - 120} />)}
      </ScrollView>
      {list.length > 1 ? <T size={13} tone="text2" style={{ textAlign: "center", paddingBottom: 24 }}>{t("chat.nOfM", { n: i + 1, total: list.length })}</T> : null}
    </View>
  );
}

function Zoomable({ path, width, height }: { path: string; width: number; height: number }) {
  const [zoom, setZoom] = useState(1);
  const [lastTap, setLastTap] = useState(0);
  const img = <AuthedImage bare path={path} width={width} height={height} fit="contain" label={tr("chat.photo")} />;
  if (Platform.OS === "ios")
    return (
      <ScrollView keyboardShouldPersistTaps="handled" style={{ width, height }} maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
        {img}
      </ScrollView>
    );
  // Android ScrollView has no pinch zoom: double-tap switches between fit and 2×
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ width, height }} horizontal={zoom > 1} contentContainerStyle={{ alignItems: "center", justifyContent: "center" }}>
      <Pressable onPress={() => { const now = Date.now(); if (now - lastTap < 300) setZoom((z) => (z > 1 ? 1 : 2)); setLastTap(now); }} accessibilityHint={tr("chat.doubleTapZoom")}>
        <View style={{ transform: [{ scale: zoom }] }}>{img}</View>
      </Pressable>
    </ScrollView>
  );
}
