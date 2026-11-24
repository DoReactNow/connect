import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Appearance, AppState, useColorScheme } from "react-native";

export type ThemePref = "system" | "light" | "dark";
const KEY = "connect.theme";

const nativeApply = (pref: ThemePref) => Appearance.setColorScheme(pref === "system" ? "auto" : pref);

const Ctx = createContext<{ pref: ThemePref; scheme: "light" | "dark"; setPref: (p: ThemePref) => void }>({ pref: "system", scheme: "light", setPref: () => {} });

/**
 * Light / Dark / System for the whole app. Our colours come from this (so they're always right); iOS / Android are
 * told too, for the native tab bar, headers and keyboard. Re-applied when the app returns to the front, because a
 * system sheet (photo picker, share sheet) can drop the override.
 */
export function AppearanceProvider({ children, onReady }: { children: React.ReactNode; onReady?: () => void }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref | null>(null);
  useEffect(() => {
    void SecureStore.getItemAsync(KEY)
      .catch(() => null)
      .then((v) => {
        const p: ThemePref = v === "light" || v === "dark" ? v : "system";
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
  const p = pref ?? "system";
  const scheme = p === "system" ? (system === "dark" ? "dark" : "light") : p;
  if (!pref) return null;
  return <Ctx.Provider value={{ pref: p, scheme, setPref }}>{children}</Ctx.Provider>;
}

export const useAppearance = () => useContext(Ctx);
