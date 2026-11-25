import { useNetworkState } from "expo-network";
import { View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./ui";
import { useTheme } from "@/hooks/use-theme";
import { t } from "@/lib/i18n/core";

/**
 * Wraps the app: when the phone is offline a thin "You're offline" strip sits in the status-bar area and pushes every
 * screen down (it used to float over screen titles and buttons). Screens below see no top inset while it shows, so
 * their headers don't add the status-bar gap a second time.
 */
export function OfflineFrame({ children }: { children: React.ReactNode }) {
  const net = useNetworkState();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const offline = net.isConnected === false;
  return (
    <View style={{ flex: 1, backgroundColor: offline ? c.warnTint : c.bg }}>
      {offline ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ paddingTop: insets.top + 4, paddingBottom: 6, paddingHorizontal: 16, alignItems: "center", backgroundColor: c.warnTint }}>
          <T size={13} weight="600" style={{ color: c.warning }} numberOfLines={1}>{t("common.offline")}</T>

        </View>
      ) : null}
      <SafeAreaInsetsContext.Provider value={offline ? { ...insets, top: 0 } : insets}>
        <View style={{ flex: 1 }}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}
