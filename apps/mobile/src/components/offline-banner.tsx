import { useNetworkState } from "expo-network";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./ui";
import { useTheme } from "@/hooks/use-theme";

export function OfflineBanner() {
  const net = useNetworkState();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  if (net.isConnected !== false) return null;
  return (
    <View accessibilityRole="alert" style={{ position: "absolute", top: insets.top, left: 0, right: 0, backgroundColor: c.warnTint, paddingVertical: 6, alignItems: "center", zIndex: 10 }}>
      <T size={13} weight="600" style={{ color: c.warning }}>You’re offline — showing what was last loaded</T>
    </View>
  );
}
