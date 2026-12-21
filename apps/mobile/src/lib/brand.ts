import { Platform } from "react-native";
import { setBrandName } from "./i18n/core";

/**
 * The app's name as people see it. Google Play rejected "JD Connect" under its Impersonation policy (2026-12-19:
 * "JD" is read as another company's brand), so on Android the app is "Connect" (Play listing "Connect — Team Chat &
 * Leads", Amit 2026-12-21). iPhone and the website stay "JD Connect".
 */
export const APP_NAME = Platform.OS === "android" ? "Connect" : "JD Connect";
setBrandName(APP_NAME);
