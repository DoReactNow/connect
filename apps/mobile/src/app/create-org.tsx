import { Stack, router } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { activateOrg, CreateOrgWizard } from "@/components/account/create-org-wizard";
import { Screen } from "@/components/ui";
import { useMe } from "@/lib/me";

/**
 * New organisation from inside the app (phone parity C6, 2026-12-09) — the same steps as the Get started screen
 * (components/account/create-org-wizard). org.create makes it the active organisation; this phone switches to it the
 * way You → Switch organisation does (set active, reload "me") and goes back to the first tab.
 */
export default function CreateOrg() {
  const { reload } = useMe();
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "New organisation" }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }} keyboardVerticalOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
          <CreateOrgWizard
            onCancel={() => router.back()}
            onCreated={async (org) => {
              await activateOrg(org.id);
              await reload();
              if (router.canDismiss()) router.dismissAll();
              router.replace("/");
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
