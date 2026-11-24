import { useEffect } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { closeSheet, currentSheet, sheetGone } from "@/lib/sheet";

/** The menu itself (see lib/sheet.tsx). Tap outside or Cancel to close. */
export default function SheetScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = currentSheet();
  useEffect(() => () => sheetGone(), []);
  if (!sheet) return <Pressable style={{ flex: 1 }} onPress={() => closeSheet()} />;
  return (
    <View style={{ flex: 1, justifyContent: "flex-end" }}>
      <Pressable accessibilityLabel="Close menu" onPress={() => closeSheet()} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} />
      <View style={{ backgroundColor: c.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, paddingBottom: insets.bottom + Spacing.two, maxHeight: "70%" }}>
        {sheet.title ? <T tone="text2" size={13} weight="600" style={{ textAlign: "center", paddingTop: Spacing.three, paddingBottom: Spacing.two }}>{sheet.title}</T> : <View style={{ height: Spacing.two }} />}
        {sheet.row ? (
          <View style={{ flexDirection: "row", justifyContent: "space-around", paddingHorizontal: Spacing.three, paddingVertical: Spacing.two }}>
            {sheet.items.map((it) => (
              <Pressable key={it.label} accessibilityRole="button" accessibilityLabel={it.label} hitSlop={6} onPress={() => closeSheet(it.onPress)} style={({ pressed }) => ({ padding: 8, borderRadius: Radius.md, backgroundColor: pressed ? c.hover : "transparent" })}>
                <T size={30}>{it.label}</T>
              </Pressable>
            ))}
          </View>
        ) : (
          <ScrollView>
            {sheet.items.map((it, i) => (
              <Pressable
                key={`${i}-${it.label}`}
                accessibilityRole="button"
                onPress={() => closeSheet(it.onPress)}
                style={({ pressed }) => ({ paddingVertical: 14, paddingHorizontal: Spacing.five, backgroundColor: pressed ? c.hover : "transparent", borderTopWidth: i ? 1 : 0, borderColor: c.border })}
              >
                <T size={17} tone={it.destructive ? "danger" : "text"} style={{ textAlign: "center" }}>{it.label}</T>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Pressable accessibilityRole="button" onPress={() => closeSheet()} style={{ marginTop: Spacing.two, marginHorizontal: Spacing.four, paddingVertical: 14, borderRadius: Radius.md, backgroundColor: c.well }}>
          <T size={17} weight="700" style={{ textAlign: "center" }}>Cancel</T>
        </Pressable>
      </View>
    </View>
  );
}
