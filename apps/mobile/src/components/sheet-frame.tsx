import { useEffect, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, PanResponder, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/hooks/use-theme";

/**
 * Bottom sheet frame from the boards (design p6.py → sheet): dimmed backdrop, white panel with 22 px top corners and a
 * grab handle. Tap outside or drag the handle down to close. Used by app/sheet.tsx, the status sheet and New task.
 */
export function SheetFrame({ title, subtitle, onClose, children, keyboard, maxHeight = "86%" }: { title?: string; subtitle?: string; onClose: () => void; children: React.ReactNode; keyboard?: boolean; maxHeight?: `${number}%` }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const [y] = useState(() => new Animated.Value(0));
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 1.2) closeRef.current();
        else Animated.spring(y, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  );
  const panel = (
    <Animated.View accessibilityViewIsModal style={{ backgroundColor: c.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8, paddingBottom: insets.bottom + 12, maxHeight, transform: [{ translateY: y }] }}>
      <View {...pan.panHandlers} style={{ paddingBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: c.border2 }} />
        {title ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
            <Text accessibilityRole="header" style={{ color: c.text, fontSize: 17, fontWeight: "700" }}>{title}</Text>
            {subtitle ? <Text style={{ color: c.text2, fontSize: 13, marginTop: 2 }}>{subtitle}</Text> : null}
          </View>
        ) : null}
      </View>
      {children}
    </Animated.View>
  );
  return (
    <View style={{ flex: 1, justifyContent: "flex-end" }}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(20,24,36,0.45)" }} />
      {keyboard ? <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>{panel}</KeyboardAvoidingView> : panel}
    </View>
  );
}
