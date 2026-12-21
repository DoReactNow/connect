import "@/lib/brand"; // sets the app name in all texts before any screen ("Connect" on Android)
import * as Notifications from "expo-notifications";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { LogBox } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { InviteCatcher } from "@/components/invite-catcher";
import { OfflineFrame } from "@/components/offline-banner";
import { Colors } from "@/constants/theme";
import { onAccessChange } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { installErrorReporting } from "@/lib/error-reporter";
import { AppearanceProvider, useAppearance } from "@/lib/appearance";
import { AppLock } from "@/lib/lock";
import { MeProvider, PAUSE_TEXT, useMe } from "@/lib/me";
import { handlePushResponse, registerForPush, watchPushToken } from "@/lib/push";
import { sessionMaybeEnded } from "@/lib/session";
import { rpc } from "@/lib/rpc";
import { RealtimeProvider } from "@/lib/realtime";
import { setLanguage } from "@/lib/i18n/core";
import { hasFullName } from "@connect/shared";

// Store screenshots from a test build: `EXPO_PUBLIC_SCREENSHOTS=1 npx expo start` hides the developer warning bar.
// (Release builds never show it.)
if (__DEV__ && process.env.EXPO_PUBLIC_SCREENSHOTS === "1") LogBox.ignoreAllLogs(true);

// Crash / error reports → /platform/errors (uncaught errors, unhandled promise rejections)
installErrorReporting();

SplashScreen.preventAutoHideAsync();

/** Signed-in extras: notification taps, app lock, menus, offline banner. */
function SignedIn({ children }: { children: React.ReactNode }) {
  const { me, reload } = useMe();
  const last = Notifications.useLastNotificationResponse();
  // The choice saved on the account (e.g. changed on the website) wins over this phone's last choice.
  const { pref, setPref } = useAppearance();
  useEffect(() => {
    if (me?.theme && me.theme !== pref) setPref(me.theme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.theme]);
  useEffect(() => {
    void registerForPush();
    const sub = Notifications.addNotificationResponseReceivedListener((r) => void handlePushResponse(r));
    const stopWatching = watchPushToken(); // Apple / Google gave this phone a new token: register it again
    return () => {
      sub.remove();
      stopWatching();
    };
  }, []);
  useEffect(() => {
    if (last) void handlePushResponse(last); // opened from a notification while closed
  }, [last]);
  // "Pause notifications" (You → Pause) is Do not disturb with an end time: once it has passed, go back to Available.
  useEffect(() => {
    const st = me?.status;
    if (st?.status === "dnd" && st.text === PAUSE_TEXT && st.expiresAt && new Date(st.expiresAt).getTime() < Date.now()) void rpc("me.status", { status: "available" }).then(() => reload()).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.status?.expiresAt]);
  return (
    <AppLock allowed={me?.appLock !== "off"}>
      <OfflineFrame>{children}</OfflineFrame>
    </AppLock>
  );
}

/** Screen headers and backgrounds use Connect's colours (the default dark theme's black didn't match the pages). */
function navTheme(scheme: "light" | "dark") {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const c = Colors[scheme];
  return { ...base, colors: { ...base.colors, primary: c.brand, background: c.bg, card: c.surface, text: c.text, border: c.border } };
}

export default function RootLayout() {
  const [themeReady, setThemeReady] = useState(false);
  return (
    <AppearanceProvider onReady={() => setThemeReady(true)}>
      <Root themeReady={themeReady} />
    </AppearanceProvider>
  );
}

function Root({ themeReady }: { themeReady: boolean }) {
  const { scheme } = useAppearance();
  const { data: session, isPending, refetch } = authClient.useSession();
  // The phone remembers who's signed in: open straight away and let the server confirm meanwhile (Amit 2026-12-14: on a
  // bad connection the launch screen stayed up until the server answered)
  const waiting = isPending && !session;
  const [blocked, setBlocked] = useState(false);
  const [needs2fa, setNeeds2fa] = useState(false); // the org requires two-step sign-in and it isn't set up
  const [noOrg, setNoOrg] = useState(false); // signed in but not in an organisation yet → Get started
  useEffect(
    () =>
      onAccessChange((s) => {
        if (s === "blocked") setBlocked(true);
        else if (s === "needs-2fa") setNeeds2fa(true);
        else if (s === "2fa-done") setNeeds2fa(false); // only the set-up screen clears this, so it can show backup codes first
        else if (s === "no-org") setNoOrg(true);
        else if (s === "org-ready") setNoOrg(false);
        // The server said 401: if the session really ended (expired, signed out from Devices, account deleted), end it
        // here like Sign out does — stop notifications on this phone and clear what it saved (QA 2026-12-10 P0-11)
        else if (s === "signed-out") void sessionMaybeEnded().then(() => refetch());
        else setBlocked(false);
      }),
    [refetch],
  );
  useEffect(() => {
    if (!waiting && themeReady) SplashScreen.hideAsync();
  }, [waiting, themeReady]);
  if (waiting || !themeReady) return null;
  const signedIn = !!session;
  // First + last name required before using the app (Amit 2026-11-26)
  const needsName = signedIn && !hasFullName(session.user.name);
  // Sign-in screens are English (the server doesn't know the person yet); MeProvider sets their language after
  if (!signedIn) setLanguage("en");

  // One stack; guards decide which screens exist (sign-in / blocked by IP rules / the app).
  const stack = (
    <Stack screenOptions={{ headerShown: false, headerBackTitle: "Back", headerTransparent: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && blocked}>
        <Stack.Screen name="blocked" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !blocked && needsName}>
        <Stack.Screen name="your-name" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !blocked && !needsName && noOrg}>
        <Stack.Screen name="start" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !blocked && !needsName && !noOrg && needs2fa}>
        <Stack.Screen name="setup-2fa" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !blocked && !needsName && !noOrg && !needs2fa}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="chat-info" />
        <Stack.Screen name="thread/[id]" />
        <Stack.Screen name="threads" />
        <Stack.Screen name="lead/[id]" />
        <Stack.Screen name="task/[key]" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="security" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="notification-settings" />
        <Stack.Screen name="help" />
        <Stack.Screen name="new-chat" />
        <Stack.Screen name="browse-channels" />
        <Stack.Screen name="new-channel" />
        <Stack.Screen name="search" />
        <Stack.Screen name="forward" />
        <Stack.Screen name="add-members" />
        <Stack.Screen name="saved" />
        <Stack.Screen name="bookmarks" />
        <Stack.Screen name="edit-history" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="gifs" />
        <Stack.Screen name="image-viewer" />
        <Stack.Screen name="new-poll" />
        <Stack.Screen name="out-of-office" />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="schedule-time" />
        <Stack.Screen name="scheduled" />
        <Stack.Screen name="sections" />
        {/* Phone parity group B (2026-12-09): projects, dashboard, full task form, automations */}
        <Stack.Screen name="projects" />
        <Stack.Screen name="project/[id]" />
        <Stack.Screen name="project-edit" />
        <Stack.Screen name="task-dashboard" />
        <Stack.Screen name="task-form" />
        <Stack.Screen name="automations" />
        {/* Phone parity group C (2026-12-09) */}
        <Stack.Screen name="leads-dashboard" />
        <Stack.Screen name="team" />
        <Stack.Screen name="devices" />
        <Stack.Screen name="create-org" />
        <Stack.Screen name="sheet" options={{ presentation: "containedTransparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="new-task" options={{ presentation: "containedTransparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="status" options={{ presentation: "containedTransparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="emoji" options={{ presentation: "containedTransparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
      </Stack.Protected>
    </Stack>
  );
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={navTheme(scheme)}>
        <StatusBar key={scheme} style={scheme === "dark" ? "light" : "dark"} />
        {signedIn ? (
          <MeProvider userId={session.user.id} key={`${session.session.id}:${blocked ? "blocked" : noOrg ? "noorg" : needs2fa ? "2fa" : "ok"}`}>
            <RealtimeProvider>
              {/* An invite link that opened the app is accepted once the person can use it (not blocked, has a name) */}
              {!blocked && !needsName ? <InviteCatcher noOrg={noOrg} /> : null}
              <SignedIn>{stack}</SignedIn>
            </RealtimeProvider>
          </MeProvider>
        ) : (
          stack
        )}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
