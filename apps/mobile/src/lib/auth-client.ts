import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient, organizationClient, twoFactorClient } from "better-auth/client/plugins";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "./config";

/** Sign-in for the phone app: same email code as the web; the session lives in the device's secure storage. */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [expoClient({ scheme: "connect", storagePrefix: "connect", storage: SecureStore }), emailOTPClient(), organizationClient(), twoFactorClient()],
});
