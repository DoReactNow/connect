import { Stack } from "expo-router";
import { ActivityList } from "@/components/activity-list";
import { Screen } from "@/components/ui";

/** Activity opened from Home's bell (when the Leads tab takes the fifth tab slot). */
export default function ActivityScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: "Activity", headerShown: true, headerBackTitle: "Home" }} />
      <ActivityList />
    </Screen>
  );
}
