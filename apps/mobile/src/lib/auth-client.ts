import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient, organizationClient, twoFactorClient } from "better-auth/client/plugins";
import * as Application from "expo-application";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "./config";
import { transport } from "./net";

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

/**
 * Sign-in requests go the same way as everything else (lib/transport.ts). They had no time limit at all, so one lost
 * answer left the launch screen or a "Sign in" button waiting for ever.
 */
const authFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
  const req = { url, method, headers, body: typeof init?.body === "string" ? init.body : undefined };
  const r = await (method === "GET" ? transport.get(req, init?.signal) : transport.write(req, init?.signal));
  const bare = r.status === 204 || r.status === 304;
  return new Response(bare ? null : r.text, { status: r.status, headers: r.headers });
};

/** Sign-in for the phone app: same email code as the web; the session lives in the device's secure storage. */
export const authClient = createAuthClient({
  baseURL: API_URL,
  fetchOptions: { customFetchImpl: authFetch },
  // storagePrefix stays "connect": it names the saved session, so changing it would sign everyone out
  plugins: [expoClient({ scheme: AUTH_SCHEME, storagePrefix: "connect", storage: SecureStore }), emailOTPClient(), organizationClient(), twoFactorClient()],
});
