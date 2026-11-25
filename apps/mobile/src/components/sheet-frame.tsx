import { useEffect, useRef, useState } from "react";
import { Animated, Keyboard, PanResponder, Platform, Pressable, Text, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAndroidKeyboardLift } from "@/components/keyboard-lift";
import { useTheme } from "@/hooks/use-theme";
import { t } from "@/lib/i18n/core";

/**
 * Bottom sheet frame from the boards (design p6.py → sheet): dimmed backdrop, white panel with 22 px top corners and a
 * grab handle. Tap outside or drag the handle down to close. Used by app/sheet.tsx, the status sheet and New task.
 */
export function SheetFrame({ title, subtitle, onClose, children, keyboard, maxHeight = "86%" }: { title?: string; subtitle?: string; onClose: () => void; children: React.ReactNode; keyboard?: boolean; maxHeight?: `${number}%` }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  // Close only once: a second tap on the fading backdrop used to go "back" again and leave the screen underneath too
  const closed = useRef(false);
  const closeOnce = () => {
    if (closed.current) return;
    closed.current = true;
    onClose();
  };
  const closeRef = useRef(closeOnce);
  useEffect(() => {
    closeRef.current = closeOnce;
  });
  // Lift the sheet only while a keyboard is really on screen. (KeyboardAvoidingView added ~70pt of empty space
  // under sheets opened from a tab, so the bottom of the sheet ended up behind the tab bar.)
  const [kb, setKb] = useState(0);
  useEffect(() => {
    if (!keyboard) return;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => setKb(Math.max(0, e.endCoordinates.height - insets.bottom)));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [keyboard, insets.bottom]);
  // Android: measured against the full-screen frame below, so the lift is exact whether or not Android resizes the screen.
  const frameRef = useRef<ViewInstance>(null);
  const androidLift = useAndroidKeyboardLift(frameRef, { insetInside: true, enabled: !!keyboard });
  const [y] = useState(() => new Animated.Value(0));
  // closeRef is read when the finger lifts (an event), never during render
  // eslint-disable-next-line react-hooks/refs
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
    <Animated.View accessibilityViewIsModal style={{ backgroundColor: c.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8, paddingBottom: insets.bottom + 12, marginBottom: !keyboard ? 0 : Platform.OS === "ios" ? kb : androidLift, maxHeight, transform: [{ translateY: y }] }}>
      <View {...pan.panHandlers} style={{ paddingBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={closeOnce} hitSlop={12} style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: c.border2 }} />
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
    <View ref={frameRef} collapsable={false} style={{ flex: 1, justifyContent: "flex-end" }}>
      <Pressable accessibilityLabel={t("common.close")} onPress
={closeOnce} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(20,24,36,0.45)" }} />
      {panel}
    </View>
  );
}
