import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { Button, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { t } from "./i18n/core";

/**
 * App lock (decision 5): optional, per person. Asks for Face ID / fingerprint / the phone's PIN when Connect opens
 * or comes back after a minute in the background. Admins can switch it off for the organisation.
 * QA 2026-12-10: starts locked (the setting is read before the first frame, so chats never flash), covers the app
 * while it's in the app switcher (`inactive` / `background`), and screen readers only reach the lock screen.
 */
const KEY = "connect.appLock";
const AFTER_MS = 60_000;
const Ctx = createContext<{ enabled: boolean; setEnabled: (on: boolean) => Promise<string | null> }>({ enabled: false, setEnabled: async () => null });

function storedOn() {
  try {
    return SecureStore.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function AppLock({ allowed, children }: { allowed: boolean; children: React.ReactNode }) {
  const c = useTheme();
  const [enabled, setEnabledState] = useState(storedOn);
  const [locked, setLocked] = useState(enabled); // on at launch → locked from the very first frame
  const [covered, setCovered] = useState(false); // in the app switcher: hide what's on screen
  const bgAt = useRef<number | null>(null);
  const on = enabled && allowed;

  const unlock = useCallback(async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: t("you.unlockPrompt") });
    if (r.success) setLocked(false);
  }, []);
  const live = useRef({ allowed, enabled });
  useEffect(() => {
    live.current = { allowed, enabled };
  }, [allowed, enabled]);
  useEffect(() => {
    if (live.current.enabled && live.current.allowed) void unlock(); // ask straight away at launch
    const sub = AppState.addEventListener("change", (st) => {
      const lockOn = live.current.enabled && live.current.allowed;
      if (st === "inactive" || st === "background") {
        if (st === "background") bgAt.current = Date.now(); // not "inactive": the Face ID prompt itself is that
        if (lockOn) setCovered(true);
        return;
      }
      // active again: lock first (same frame), then uncover
      if (lockOn && bgAt.current && Date.now() - bgAt.current > AFTER_MS) {
        setLocked(true);
        void unlock();
      }
      bgAt.current = null;
      setCovered(false);
    });
    return () => sub.remove();
  }, [unlock]);

  const setEnabled = async (v: boolean) => {
    if (v) {
      if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return t("you.needBiometrics");
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: t("you.turnOnLock") });
      if (!r.success) return t("you.lockNotOn");
    }
    await SecureStore.setItemAsync(KEY, v ? "1" : "0");
    setEnabledState(v);
    if (!v) setLocked(false);
    return null;
  };

  const hidden = on && (locked || covered);
  return (
    <Ctx.Provider value={{ enabled, setEnabled }}>
      {/* Behind the lock: hidden from VoiceOver / TalkBack too */}
      <View style={{ flex: 1 }} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}>
        {children}
      </View>
      {hidden && (
        <View accessibilityViewIsModal style={{ position: "absolute", inset: 0, backgroundColor: c.bg, alignItems: "center", justifyContent: "center", padding: Spacing.six, gap: Spacing.four }}>
          {locked ? (
            <>
              <T size={22} weight="700">{t("you.locked")}</T>
              <Button label={t("you.unlock")} onPress={() => void unlock()} />
            </>
          ) : null}
        </View>
      )}
    </Ctx.Provider>
  );
}
export const useAppLock = () => useContext(Ctx);
