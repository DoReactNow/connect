import { Stack } from "expo-router";
import { ActivityList } from "@/components/activity-list";
import { Screen } from "@/components/ui";
import { useT } from "@/lib/i18n";

/** Activity opened from Home's bell (when the Leads tab takes the fifth tab slot). */
export default function ActivityScreen() {
  const t = useT();
  return (
    <Screen>
      <Stack.Screen options={{ title: t("activity.title"), headerShown: true, headerBackTitle: t("tabs.home") }} />

      <ActivityList />
    </Screen>
  );
}
