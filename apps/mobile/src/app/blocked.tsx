import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

/** Settings → Access (IP rules) apply to phones too: mobile data counts as outside the office. */
export default function Blocked() {
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1, justifyContent: "center", padding: Spacing.five, gap: Spacing.four }}>
        <T size={24} weight="700">Not available on this network</T>
        <T tone="text2">Your organisation only allows Connect from the office network. Connect to the office Wi-Fi, or ask an admin to exempt you in Settings → Access.</T>
        <Button label="Try again" onPress={() => void api("/api/tasks/meta").catch(() => {})} />
        <Button kind="secondary" label="Sign out" onPress={() => void authClient.signOut()} />
      </SafeAreaView>
    </Screen>
  );
}
