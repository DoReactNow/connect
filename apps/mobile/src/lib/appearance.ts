import * as SecureStore from "expo-secure-store";
import { Appearance } from "react-native";

export type ThemePref = "system" | "light" | "dark";
const KEY = "connect.theme";

/** Light / Dark / System for the whole app (native tabs, headers, keyboard and our colours). */
export function applyAppearance(pref: ThemePref) {
  Appearance.setColorScheme(pref === "system" ? "auto" : pref);
  void SecureStore.setItemAsync(KEY, pref).catch(() => {});
}

export async function loadAppearance(): Promise<ThemePref> {
  const v = await SecureStore.getItemAsync(KEY).catch(() => null);
  const pref: ThemePref = v === "light" || v === "dark" ? v : "system";
  Appearance.setColorScheme(pref === "system" ? "auto" : pref);
  return pref;
}

export async function storedAppearance(): Promise<ThemePref> {
  const v = await SecureStore.getItemAsync(KEY).catch(() => null);
  return v === "light" || v === "dark" ? v : "system";
}
