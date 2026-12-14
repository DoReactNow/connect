import { useEffect, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps, type ViewProps } from "react-native";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useFontScale } from "@/lib/appearance";
import { t } from "@/lib/i18n/core";

export function Screen({ style, ...p }: ViewProps) {
  const c = useTheme();
  return <View style={[{ flex: 1, backgroundColor: c.bg }, style]} {...p} />;
}

export function T({ style, tone = "text", size = 15, weight, ...p }: TextProps & { tone?: "text" | "text2" | "muted" | "danger" | "brandText" | "success"; size?: number; weight?: "400" | "600" | "700" }) {
  const c = useTheme();
  const fs = useFontScale(); // Settings → Appearance → Text size
  return <Text style={[{ color: c[tone], fontSize: fs(size), fontWeight: weight ?? "400" }, style]} {...p} />;
}

export function Button({ label, onPress, busy, kind = "primary", disabled }: { label: string; onPress: () => void; busy?: boolean; kind?: "primary" | "secondary"; disabled?: boolean }) {
  const c = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => [s.btn, { backgroundColor: primary ? (pressed ? c.brandHover : c.brand) : c.surface, borderColor: c.border2, borderWidth: primary ? 0 : 1, opacity: disabled ? 0.6 : 1 }]}
    >
      {busy ? <ActivityIndicator color={primary ? c.onBrand : c.text} /> : <Text style={{ color: primary ? c.onBrand : c.text, fontWeight: "600", fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>}

    </Pressable>
  );
}

export function Field(p: TextInputProps) {
  const c = useTheme();
  return <TextInput placeholderTextColor={c.muted} {...p} style={[s.field, { borderColor: c.border2, backgroundColor: c.surface, color: c.text, letterSpacing: 0 }, p.style]} />;
}

export function Card({ style, ...p }: ViewProps) {
  const c = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, padding: Spacing.four }, style]} {...p} />;
}

/** `style`: an upside-down list (chats, threads) passes its own flip through this; without it the words are upside down. */
export function Empty({ title, body, action, style }: { title: string; body?: string; action?: { label: string; onPress: () => void }; style?: ViewProps["style"] }) {
  return (
    <View style={[{ padding: Spacing.six, alignItems: "center", gap: Spacing.two }, style]}>
      <T size={16} weight="600">{title}</T>
      {body ? <T tone="text2" style={{ textAlign: "center" }}>{body}</T> : null}
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8} style={{ marginTop: Spacing.two, paddingHorizontal: 16, paddingVertical: 8 }}>
          <T weight="600" tone="brandText">{action.label}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Under a loading placeholder that's taking a while: say so, so it never looks like a blank or frozen screen. */
function StillLoading() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 4_000);
    return () => clearTimeout(timer);
  }, []);
  if (!show) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: Spacing.four }}>
      <ActivityIndicator size="small" />
      <T size={13} tone="text2">{t("common.stillLoading")}</T>
    </View>
  );
}

/** Gentle opacity pulse shared by the loading placeholders. */
function usePulse() {
  const [v] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(v, { toValue: 0.55, duration: 700, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return v;
}

/** Grey rounded bar used inside the skeletons. */
function Bar({ w, h = 12, r = 6, color }: { w: number | `${number}%`; h?: number; r?: number; color: string }) {
  return <View style={{ width: w, height: h, borderRadius: r, backgroundColor: color }} />;
}

/**
 * Placeholder colours: they must show on the page background as well as on white (Amit 2026-12-14: the old ones were so
 * pale that a loading lead looked like a blank screen).
 */
const skeletonColors = (c: ReturnType<typeof useTheme>) => ({ strong: c.border2, soft: c.border });

/** Placeholder rows while a list loads for the first time: avatar circle + two lines, softly pulsing. */
export function ListSkeleton({ rows = 6, avatar = 44, label = t("common.loading") }: { rows?: number; avatar?: number; label?: string }) {
  const k = skeletonColors(useTheme());
  const pulse = usePulse();
  const widths: `${number}%`[] = ["62%", "48%", "70%", "54%", "66%", "44%"];
  return (
    <View>
      <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ opacity: pulse, paddingTop: Spacing.two }}>
        {Array.from({ length: Math.max(3, Math.min(6, rows)) }, (_, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
            <View style={{ width: avatar, height: avatar, borderRadius: avatar / 2, backgroundColor: k.soft }} />
            <View style={{ flex: 1, gap: 8 }}>
              <Bar w={widths[i % widths.length]!} h={13} color={k.strong} />
              <Bar w="86%" h={11} color={k.soft} />
            </View>
          </View>
        ))}
      </Animated.View>
      <StillLoading />
    </View>
  );
}

/** Placeholder for a detail screen (task, lead) while it loads: title, two pills, a few label/value rows and a block. */
export function DetailSkeleton({ label = t("common.loading") }: { label?: string }) {
  const k = skeletonColors(useTheme());
  const pulse = usePulse();
  return (
    <View>
      <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ opacity: pulse, padding: Spacing.four, gap: 14 }}>
        <Bar w="78%" h={22} r={8} color={k.strong} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Bar w={84} h={24} r={12} color={k.strong} />
          <Bar w={110} h={24} r={12} color={k.soft} />
        </View>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 6 }}>
            <Bar w={80} h={12} color={k.soft} />
            <Bar w={i % 2 ? "40%" : "55%"} h={12} color={k.strong} />
          </View>
        ))}
        <View style={{ height: 90, borderRadius: 12, backgroundColor: k.soft, marginTop: 6 }} />
      </Animated.View>
      <StillLoading />
    </View>
  );
}

/** Placeholder bubbles while a chat or thread loads for the first time (it used to be an empty screen). */
export function ChatSkeleton({ label = t("common.loading"), style }: { label?: string; style?: ViewProps["style"] }) {
  const c = useTheme();
  const k = skeletonColors(c);
  const pulse = usePulse();
  return (
    <View style={style}>
      <StillLoading />
      <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ opacity: pulse, paddingHorizontal: 12, paddingVertical: 8, gap: 18 }}>
        {(["58%", "74%", "46%", "66%", "52%"] as const).map((w, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: k.soft }} />
            <View style={{ flex: 1, gap: 8 }}>
              <Bar w={110} h={11} color={k.strong} />
              <View style={{ width: w, height: i % 2 ? 58 : 40, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: k.soft }} />
            </View>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  btn: { height: 48, borderRadius: Radius.md, alignItems: "center", justifyContent: "center", paddingHorizontal: Spacing.four },
  field: { height: 48, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.three, fontSize: 16 },
});
