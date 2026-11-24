import { SafeAreaView } from "react-native-safe-area-context";
import { Empty, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";

/** Leads list + detail arrive in step 4.4. */
export default function Leads() {
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <T size={30} weight="700" style={{ paddingHorizontal: Spacing.four, paddingVertical: Spacing.two }}>Leads</T>
        <Empty title="Leads are coming next" body="Your leads, the reply timer and the Call button arrive in the next build." />
      </SafeAreaView>
    </Screen>
  );
}
