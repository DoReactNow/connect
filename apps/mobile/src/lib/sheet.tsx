import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export type SheetItem = { label: string; onPress: () => void; destructive?: boolean };
type Sheet = { title?: string; items: SheetItem[]; row?: boolean };

/**
 * Bottom-sheet menu (long-press, attach, status, assign…). Our own component instead of the system action sheet,
 * which renders invisibly on iOS 26 and allows only three buttons on Android.
 */
let push: ((s: Sheet | null) => void) | null = null;
export function showSheet(title: string | undefined, items: SheetItem[], opts: { row?: boolean } = {}) {
  push?.({ title, items, row: opts.row });
}

export function SheetHost() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  useEffect(() => {
    push = setSheet;
    return () => {
      push = null;
    };
  }, []);
  const close = () => setSheet(null);
  return (
    <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={close}>
      <Pressable accessibilityLabel="Close menu" onPress={close} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} />
      <View style={{ backgroundColor: c.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, paddingBottom: insets.bottom + Spacing.two, maxHeight: "70%" }}>
        {sheet?.title ? <T tone="text2" size={13} weight="600" style={{ textAlign: "center", paddingTop: Spacing.three, paddingBottom: Spacing.two }}>{sheet.title}</T> : <View style={{ height: Spacing.two }} />}
        {sheet?.row ? (
          <View style={{ flexDirection: "row", justifyContent: "space-around", paddingHorizontal: Spacing.three, paddingVertical: Spacing.two }}>
            {sheet.items.map((it) => (
              <Pressable key={it.label} accessibilityRole="button" accessibilityLabel={it.label} hitSlop={6} onPress={() => { close(); setTimeout(it.onPress, 250); }} style={({ pressed }) => ({ padding: 8, borderRadius: Radius.md, backgroundColor: pressed ? c.hover : "transparent" })}>
                <T size={30}>{it.label}</T>
              </Pressable>
            ))}
          </View>
        ) : (
        <ScrollView>
          {sheet?.items.map((it, i) => (
            <Pressable
              key={`${i}-${it.label}`}
              accessibilityRole="button"
              onPress={() => {
                close();
                setTimeout(it.onPress, 250); // let the sheet close first (another sheet / alert may open)
              }}
              style={({ pressed }) => ({ paddingVertical: 14, paddingHorizontal: Spacing.five, backgroundColor: pressed ? c.hover : "transparent", borderTopWidth: i ? 1 : 0, borderColor: c.border })}
            >
              <T size={17} tone={it.destructive ? "danger" : "text"} style={{ textAlign: "center" }}>{it.label}</T>
            </Pressable>
          ))}
        </ScrollView>
        )}
        <Pressable accessibilityRole="button" onPress={close} style={{ marginTop: Spacing.two, marginHorizontal: Spacing.four, paddingVertical: 14, borderRadius: Radius.md, backgroundColor: c.well }}>
          <T size={17} weight="700" style={{ textAlign: "center" }}>Cancel</T>
        </Pressable>
      </View>
    </Modal>
  );
}
