import { Stack } from "expo-router";
import { ScrollView } from "react-native";
import { TwoFactorPanel } from "@/components/two-factor";
import { Screen } from "@/components/ui";

/** You → Two-step sign-in. */
export default function Security() {
  return (
    <Screen>
      <Stack.Screen options={{ title: "Two-step sign-in", headerShown: true, headerBackTitle: "You" }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <TwoFactorPanel />
      </ScrollView>
    </Screen>
  );
}
