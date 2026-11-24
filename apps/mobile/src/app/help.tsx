import * as Application from "expo-application";
import { Stack } from "expo-router";
import * as Updates from "expo-updates";
import { Linking, ScrollView } from "react-native";
import { Group, Row } from "@/components/kit";
import { Screen, T } from "@/components/ui";
import { API_URL } from "@/lib/config";

/** You → Help & feedback: support page, privacy, and which version / server this is (handy when reporting a problem). */
export default function Help() {
  const version = `${Application.nativeApplicationVersion ?? "?"} (${Application.nativeBuildVersion ?? "?"})`;
  const update = Updates.updateId ? Updates.updateId.slice(0, 8) : "built-in";
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "Help & feedback", headerBackTitle: "You" }} />
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 48 }}>
        <Group>
          <Row icon="help" label="Help, support and feedback" hint="How to reach the Connect team — tell us what’s broken or what you’d like" onPress={() => void Linking.openURL(`${API_URL}/support`)} />
          <Row icon="shield" label="Privacy" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} last />
        </Group>
        <T tone="muted" size={12} style={{ textAlign: "center", paddingHorizontal: 24 }}>Connect {version} · update {update}{"\n"}Connected to {API_URL.replace(/^https?:\/\//, "")}</T>
      </ScrollView>
    </Screen>
  );
}
