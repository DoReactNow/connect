import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type StyleProp, type ViewInstance, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Keeps text boxes above the on-screen keyboard on both phones.
 *
 * iPhone: the usual KeyboardAvoidingView (unchanged from before).
 * Android: the app draws edge-to-edge (android/gradle.properties edgeToEdgeEnabled=true), so Android no longer shrinks
 * the screen when the keyboard opens, and KeyboardAvoidingView did nothing there, so the keyboard covered the message box.
 * Here we measure where our area ends on screen and where the keyboard starts, and add exactly that much space at the
 * bottom. If a phone does shrink the screen itself, the overlap is 0 and nothing is added, so it never lifts twice.
 */
export function useAndroidKeyboardLift(ref: RefObject<ViewInstance | null>, { insetInside = false, enabled = true } = {}) {
  const insets = useSafeAreaInsets();
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android" || !enabled) return;
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      const keyboardTop = e.endCoordinates.screenY;
      ref.current?.measureInWindow((_x, y, _w, h) => {
        // When the bottom bar already pads for the phone's navigation bar, most of that padding can sit behind the
        // keyboard; keep 8 of it so the box doesn't touch the keyboard (same gap as on phones without a nav bar).
        const overlap = y + h - keyboardTop - (insetInside ? Math.max(0, insets.bottom - 8) : 0);
        setLift(Math.max(0, Math.round(overlap)));
      });
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setLift(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [ref, insetInside, enabled, insets.bottom]);
  return lift;
}

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** iPhone only: height of the header above this area (same value the screens used before). */
  iosOffset?: number;
  /** True when the bottom bar inside (message box, comment box) already pads for the phone's bottom edge. */
  insetInside?: boolean;
};

export function KeyboardLift(props: Props) {
  return Platform.OS === "android" ? <AndroidLift {...props} /> : <IosLift {...props} />;
}

function IosLift({ children, style, iosOffset = 0 }: Props) {
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior="padding" keyboardVerticalOffset={iosOffset}>
      {children}
    </KeyboardAvoidingView>
  );
}

function AndroidLift({ children, style, insetInside }: Props) {
  const ref = useRef<ViewInstance>(null);
  const lift = useAndroidKeyboardLift(ref, { insetInside });
  return (
    <View ref={ref} collapsable={false} style={[{ flex: 1 }, style, { paddingBottom: lift }]}>
      {children}
    </View>
  );
}
