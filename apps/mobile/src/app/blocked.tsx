import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useT } from "@/lib/i18n";

/** Settings → Access (IP rules) apply to phones too: mobile data counts as outside the office. */
export default function Blocked() {
  const t = useT();
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1, justifyContent: "center", padding: Spacing.five, gap: Spacing.four }}>
        <T size={24} weight="700">{t("settings.blockedTitle")}</T>
        <T tone="text2">{t("settings.blockedBody")}</T>
        <Button label={t("common.tryAgain")} onPress={() => void api("/api/tasks/meta").catch(() => {})} />
        <Button kind="secondary" label={t("settings.signOut")}
 onPress={() => void authClient.signOut()} />
      </SafeAreaView>
    </Screen>
  );
}
