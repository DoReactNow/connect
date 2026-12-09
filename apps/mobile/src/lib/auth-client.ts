import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient, organizationClient, twoFactorClient } from "better-auth/client/plugins";
import * as Application from "expo-application";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "./config";

/**
 * Where Google / Microsoft sign-in returns to (QA 2026-12-10). "connect://" is a generic name another Android app
 * could also claim; "in.jdconnect.app://" is ours alone. Only builds from 1.1.0 register it on Android (iPhone builds
 * always had it as the bundle id), so older builds keep "connect" until they're updated from the store. The server's
 * trusted origins must list "in.jdconnect.app://" before 1.1.0 is released.
 */
const UNIQUE_FROM = [1, 1, 0];
function nativeAtLeast(v: number[]) {
  const have = (Application.nativeApplicationVersion ?? "0").split(".").map((x) => Number(x) || 0);
  for (let i = 0; i < v.length; i++) {
    if ((have[i] ?? 0) !== v[i]) return (have[i] ?? 0) > v[i]!;
  }
  return true;
}
export const AUTH_SCHEME = nativeAtLeast(UNIQUE_FROM) ? "in.jdconnect.app" : "connect";

/** Sign-in for the phone app: same email code as the web; the session lives in the device's secure storage. */
export const authClient = createAuthClient({
  baseURL: API_URL,
  // storagePrefix stays "connect": it names the saved session, so changing it would sign everyone out
  plugins: [expoClient({ scheme: AUTH_SCHEME, storagePrefix: "connect", storage: SecureStore }), emailOTPClient(), organizationClient(), twoFactorClient()],
});
