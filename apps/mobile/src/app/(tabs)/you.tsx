import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Card, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { authClient } from "@/lib/auth-client";
import { API_URL } from "@/lib/config";
import { useApi } from "@/lib/use-api";

const ROLES: Record<string, string> = { owner: "Owner", admin: "Admin", manager: "Manager", member: "Member", guest: "Guest" };

/** You (4.1 shell — status, time zone, notifications and app lock come in 4.6). */
export default function You() {
  const { data: session } = authClient.useSession();
  const meta = useApi<{ role: string; tz: string }>("/api/tasks/meta");
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: Spacing.four, gap: Spacing.four }}>
          <T size={30} weight="700">You</T>
          <Card style={{ gap: Spacing.two }}>
            <T size={18} weight="700">{session?.user.name || session?.user.email}</T>
            <T tone="text2">{session?.user.email}</T>
            {meta.data && <T tone="text2">{ROLES[meta.data.role] ?? meta.data.role} · Time zone {meta.data.tz}</T>}
          </Card>
          <View style={{ gap: Spacing.two }}>
            <Button kind="secondary" label="Sign out" onPress={() => void authClient.signOut()} />
            <T tone="muted" size={12} style={{ textAlign: "center" }}>Connected to {API_URL.replace(/^https?:\/\//, "")}</T>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
