import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityList } from "@/components/activity-list";
import { Screen, T } from "@/components/ui";

/** Activity tab (design board "Mobile · Activity") — shown as a tab when the Leads module is off. */
export default function ActivityTab() {
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <T size={28} weight="700" style={{ paddingHorizontal: 16, paddingTop: 8 }}>Activity</T>
        <ActivityList />
      </SafeAreaView>
    </Screen>
  );
}
