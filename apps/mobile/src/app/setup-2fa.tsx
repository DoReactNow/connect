import { APP_NAME } from "@/lib/brand";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { hasUnsavedBackupCodes, TwoFactorPanel } from "@/components/two-factor";
import { Button, Screen, T } from "@/components/ui";
import { useEffect } from "react";
import { api, twoFactorDone } from "@/lib/api";
import { endSession } from "@/lib/session";

/** Shown instead of the app when the organisation requires two-step sign-in and this person hasn't set it up. */
export default function SetupTwoFactor() {
  // Already sorted (set up elsewhere, or an admin stopped requiring it)? Go straight in.
  useEffect(() => {
    if (hasUnsavedBackupCodes()) return; // just turned on — show the backup codes first
    void api<{ enabled: boolean; required: boolean }>("/api/m/security").then((r) => (r.enabled || !r.required) && twoFactorDone()).catch(() => {});
  }, []);
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
          <T size={26} weight="700" style={{ marginTop: 16 }}>Set up two-step sign-in</T>
          <T tone="text2">Your organisation requires it to keep using {APP_NAME}. It takes about a minute with an authenticator app.</T>
          <TwoFactorPanel onEnabled={twoFactorDone} />
          <Button kind="secondary" label="Sign out" onPress={() => void endSession()} />
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
