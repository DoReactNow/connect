/**
 * Phone crash / error reporting (our own, no Sentry): uncaught JS errors (ErrorUtils global handler, the previous
 * handler still runs) and unhandled promise rejections go to POST /api/client-errors with source "phone"; seen on
 * /platform/errors. JS only (no new native module), so it ships over the air. The server scrubs secrets.
 */
import * as Application from "expo-application";
import { File, Paths } from "expo-file-system";
import * as Network from "expo-network";
import * as Updates from "expo-updates";
import { AppState, Platform } from "react-native";
import { authClient } from "./auth-client";
import { API_URL } from "./config";
import { createErrorQueue, phonePlatform, phoneRelease, type PhoneErrorReport } from "./error-queue";

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type RNGlobal = {
  ErrorUtils?: { getGlobalHandler(): GlobalHandler; setGlobalHandler(h: GlobalHandler): void };
  HermesInternal?: { enablePromiseRejectionTracker?: (o: { allRejections: boolean; onUnhandled: (id: number, rejection: unknown) => void; onHandled: (id: number) => void }) => void };
};

async function send(r: PhoneErrorReport): Promise<boolean> {
  let cookie: string | null = null;
  try {
    cookie = (await authClient.getCookie()) || null; // attaches the person + organisation when signed in
  } catch {}
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    const res = await fetch(`${API_URL}/api/client-errors`, {
      method: "POST",
      credentials: "omit",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(r),
    });
    // 5xx / too many: keep it for later. Other answers: done (a bad report won't get better).
    if (res.status >= 500 || res.status === 429) return false;
    if (r.extra?.fatal) deleteSavedCrash(); // it got out before the app closed after all
    return true;
  } catch {
    return false; // offline
  } finally {
    clearTimeout(timer);
  }
}

const osVersion = () => (Platform.OS === "android" ? ((Platform.constants as { Release?: string }).Release ?? Platform.Version) : Platform.Version);

const queue = createErrorQueue({
  send,
  context: () => ({
    release: phoneRelease(Application.nativeApplicationVersion, Application.nativeBuildVersion, Updates.updateId),
    platform: phonePlatform(Platform.OS, osVersion()),
  }),
});

/** Report an error by hand (e.g. from an error boundary). Never throws. */
export const reportPhoneError = (err: unknown, extra?: Record<string, unknown>) => void queue.report(err, extra);

// A fatal error closes the app before the report can be sent: save it (synchronously) and send it on the next start.
const crashFile = () => new File(Paths.document, "last-crash.json");
function saveCrash(r: PhoneErrorReport) {
  try {
    crashFile().write(JSON.stringify(r));
  } catch {}
}
function deleteSavedCrash() {
  try {
    const f = crashFile();
    if (f.exists) f.delete();
  } catch {}
}
function sendSavedCrash() {
  try {
    const f = crashFile();
    if (!f.exists) return;
    const r = JSON.parse(f.textSync()) as PhoneErrorReport;
    f.delete();
    if (r && r.source === "phone" && typeof r.message === "string") queue.enqueue(r);
  } catch {}
}

let installed = false;
/** Call once at app start (root layout). */
export function installErrorReporting() {
  if (installed) return;
  installed = true;
  const g = globalThis as unknown as RNGlobal;
  const eu = g.ErrorUtils;
  if (eu) {
    const previous = eu.getGlobalHandler();
    eu.setGlobalHandler((error, isFatal) => {
      const r = queue.report(error, { fatal: !!isFatal });
      if (r && isFatal) saveCrash(r);
      previous?.(error, isFatal); // keep React Native's own handling (red box in dev, crash on fatal)
    });
  }
  // Release builds have no unhandled-rejection tracking (React Native only turns it on in dev, with its own warnings)
  if (!__DEV__) {
    try {
      g.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id, rejection) => void queue.report(rejection, { kind: "unhandledrejection" }), onHandled: () => {} });
    } catch {}
  }
  sendSavedCrash();
  // Waiting reports go out when the phone is back online or the app comes back to the front
  try {
    Network.addNetworkStateListener((e) => e.isConnected && void queue.flush());
  } catch {}
  AppState.addEventListener("change", (st) => st === "active" && void queue.flush());
}
