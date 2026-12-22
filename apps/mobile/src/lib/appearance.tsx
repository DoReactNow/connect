import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Appearance, AppState, useColorScheme } from "react-native";
import { Colors, type Palette } from "@/constants/theme";
import { accentOverride, FONT_SCALE, getAppearancePrefs, loadAppearancePrefs, subscribeAppearancePrefs, type AppearancePrefs } from "./appearance-prefs";

export type ThemePref = "system" | "light" | "dark";
const KEY = "connect.theme";

const nativeApply = (pref: ThemePref) => Appearance.setColorScheme(pref === "system" ? "auto" : pref);

type Value = {
  pref: ThemePref;
  scheme: "light" | "dark";
  setPref: (p: ThemePref) => void;
  /** R2-10: colours with the person's accent applied (useTheme returns this) */
  palette: Palette;
  /** R2-10: multiply font sizes by this (Settings → Appearance → Text size) */
  fontScale: number;
  prefs: AppearancePrefs;
};
const Ctx = createContext<Value>({ pref: "light", scheme: "light", setPref: () => {}, palette: Colors.light, fontScale: 1, prefs: getAppearancePrefs() });

/**
 * Light / Dark / System for the whole app. Our colours come from this (so they're always right); iOS / Android are
 * told too, for the native tab bar, headers and keyboard. Re-applied when the app returns to the front, because a
 * system sheet (photo picker, share sheet) can drop the override.
 */
export function AppearanceProvider({ children, onReady }: { children: React.ReactNode; onReady?: () => void }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref | null>(null);
  const [prefs, setPrefs] = useState<AppearancePrefs>(getAppearancePrefs());
  useEffect(() => {
    void loadAppearancePrefs().then(setPrefs);
    return subscribeAppearancePrefs(setPrefs);
  }, []);
  useEffect(() => {
    void SecureStore.getItemAsync(KEY)
      .catch(() => null)
      .then((v) => {
        const p: ThemePref = v === "dark" || v === "system" ? v : "light"; // light unless the person picked another
        nativeApply(p);
        setPrefState(p);
        onReady?.();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!pref) return;
    const sub = AppState.addEventListener("change", (st) => st === "active" && nativeApply(pref));
    return () => sub.remove();
  }, [pref]);
  const setPref = useCallback((p: ThemePref) => {
    nativeApply(p);
    setPrefState(p);
    void SecureStore.setItemAsync(KEY, p).catch(() => {});
  }, []);
  const p = pref ?? "light";
  const scheme = p === "system" ? (system === "dark" ? "dark" : "light") : p;
  if (!pref) return null;
  const palette = { ...Colors[scheme], ...accentOverride(prefs.accent, scheme) } as Palette;
  return <Ctx.Provider value={{ pref: p, scheme, setPref, palette, fontScale: FONT_SCALE[prefs.textSize] ?? 1, prefs }}>{children}</Ctx.Provider>;
}

export const useAppearance = () => useContext(Ctx);

/** Text size (R2-10): `const fs = useFontScale(); <Text style={{ fontSize: fs(15) }}>` */
export function useFontScale() {
  const k = useContext(Ctx).fontScale;
  return (size: number) => Math.round(size * k * 2) / 2;
}
