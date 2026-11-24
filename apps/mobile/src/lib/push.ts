import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

// Show banners while the app is open too (leads can't wait).
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

let lastToken: string | null = null;
export const currentPushToken = () => lastToken;

export type PushHealth = { permission: string; registered: boolean; reason?: string };

/** Ask permission, set up Android channels + the lead Open / Call buttons, and register this phone with Connect. */
export async function registerForPush(): Promise<PushHealth> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("leads", { name: "New leads", importance: AndroidImportance.MAX, vibrationPattern: [0, 300, 200, 300], sound: "default" });
    await Notifications.setNotificationChannelAsync("default", { name: "Messages and tasks", importance: AndroidImportance.HIGH });
  }
  await Notifications.setNotificationCategoryAsync("lead", [
    { identifier: "open", buttonTitle: "Open", options: { opensAppToForeground: true } },
    { identifier: "call", buttonTitle: "Call", options: { opensAppToForeground: true } },
  ]);
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return { permission: status, registered: false, reason: "Notifications are switched off for Connect in the phone's Settings." };
  if (!Device.isDevice) return { permission: status, registered: false, reason: "Push works on a real phone, not the simulator." };
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { permission: status, registered: false, reason: "This build isn't linked to Expo push yet (EAS project id missing)." };
  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    lastToken = token;
    await api("/api/m/devices", { method: "POST", body: JSON.stringify({ token, platform: Platform.OS, deviceName: Device.deviceName ?? Device.modelName, appVersion: Application.nativeApplicationVersion }) });
    return { permission: status, registered: true };
  } catch (e) {
    return { permission: status, registered: false, reason: e instanceof Error ? e.message : "Couldn't register" };
  }
}

export async function unregisterPush() {
  if (lastToken) await api("/api/m/devices", { method: "DELETE", body: JSON.stringify({ token: lastToken }) }).catch(() => {});
  lastToken = null;
}
