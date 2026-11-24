import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { Button, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/**
 * App lock (decision 5): optional, per person. Asks for Face ID / fingerprint / the phone's PIN when Connect opens
 * or comes back after a minute in the background. Admins can switch it off for the organisation.
 */
const KEY = "connect.appLock";
const AFTER_MS = 60_000;
const Ctx = createContext<{ enabled: boolean; setEnabled: (on: boolean) => Promise<string | null> }>({ enabled: false, setEnabled: async () => null });

export function AppLock({ allowed, children }: { allowed: boolean; children: React.ReactNode }) {
  const c = useTheme();
  const [enabled, setEnabledState] = useState(false);
  const [locked, setLocked] = useState(false);
  const bgAt = useRef<number | null>(null);
  const on = enabled && allowed;

  const unlock = useCallback(async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock Connect" });
    if (r.success) setLocked(false);
  }, []);
  const allowedRef = useRef(allowed);
  useEffect(() => {
    allowedRef.current = allowed;
  }, [allowed]);
  useEffect(() => {
    void SecureStore.getItemAsync(KEY).then((v) => {
      setEnabledState(v === "1");
      if (v === "1" && allowedRef.current) {
        setLocked(true);
        void unlock();
      }
    });
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "background") bgAt.current = Date.now();
      if (st === "active" && bgAt.current && Date.now() - bgAt.current > AFTER_MS) {
        void SecureStore.getItemAsync(KEY).then((v) => {
          if (v === "1" && allowedRef.current) {
            setLocked(true);
            void unlock();
          }
        });
      }
    });
    return () => sub.remove();
  }, [unlock]);

  const setEnabled = async (v: boolean) => {
    if (v) {
      if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return "Set up Face ID, a fingerprint or a passcode on this phone first.";
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Turn on App lock" });
      if (!r.success) return "App lock wasn't switched on.";
    }
    await SecureStore.setItemAsync(KEY, v ? "1" : "0");
    setEnabledState(v);
    return null;
  };

  return (
    <Ctx.Provider value={{ enabled, setEnabled }}>
      {children}
      {on && locked && (
        <View style={{ position: "absolute", inset: 0, backgroundColor: c.bg, alignItems: "center", justifyContent: "center", padding: Spacing.six, gap: Spacing.four }}>
          <T size={22} weight="700">Connect is locked</T>
          <Button label="Unlock" onPress={() => void unlock()} />
        </View>
      )}
    </Ctx.Provider>
  );
}
export const useAppLock = () => useContext(Ctx);
