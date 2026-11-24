import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityList } from "@/components/activity-list";
import { Screen } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";

/** Activity tab (design board "Mobile · Activity") — shown as a tab when the Leads module is off. */
export default function ActivityTab() {
  const c = useTheme();
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <ActivityList tab />
      </SafeAreaView>
    </Screen>
  );
}
