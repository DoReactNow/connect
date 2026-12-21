import * as Application from "expo-application";
import { Stack } from "expo-router";
import * as Updates from "expo-updates";
import { Linking, ScrollView } from "react-native";
import { Group, Row } from "@/components/kit";
import { Screen, T } from "@/components/ui";
import { API_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";

/** You → Help & feedback: support page, privacy, and which version / server this is (handy when reporting a problem). */
export default function Help() {
  const t = useT();
  const version = `${Application.nativeApplicationVersion ?? "?"} (${Application.nativeBuildVersion ?? "?"})`;
  const update = Updates.updateId ? Updates.updateId.slice(0, 8) : t("settings.builtIn");
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t("settings.help"), headerBackTitle: t("tabs.you") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: 48 }}>
        <Group>
          <Row icon="help" label={t("settings.helpRow")} hint={t("settings.helpHint")} onPress={() => void Linking.openURL(`${API_URL}/support`)} />
          <Row icon="shield" label={t("settings.privacy")} onPress={() => void Linking.openURL(`${API_URL}/privacy`)} />
          <Row icon="file" label={t("settings.terms")} onPress={() => void Linking.openURL(`${API_URL}/terms`)} last />
        </Group>
        <T tone="muted" size={12} style={{ textAlign: "center", paddingHorizontal: 24 }}>{t("settings.versionLine", { version, update })}{"\n"}{t("settings.connectedTo", { host: API_URL.replace(/^https?:\/\//, "") })}</T>

      </ScrollView>
    </Screen>
  );
}
