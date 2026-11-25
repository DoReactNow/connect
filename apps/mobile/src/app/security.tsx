import { Stack } from "expo-router";
import { ScrollView } from "react-native";
import { TwoFactorPanel } from "@/components/two-factor";
import { Screen } from "@/components/ui";
import { useT } from "@/lib/i18n";

/** You → Two-step sign-in. */
export default function Security() {
  const t = useT();
  return (
    <Screen>
      <Stack.Screen options={{ title: t("settings.twoStep"), headerShown: true, headerBackTitle: t("tabs.you") }} />

      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <TwoFactorPanel />
      </ScrollView>
    </Screen>
  );
}
