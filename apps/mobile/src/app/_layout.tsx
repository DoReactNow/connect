import * as Notifications from "expo-notifications";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { OfflineBanner } from "@/components/offline-banner";
import { Colors } from "@/constants/theme";
import { onAccessChange } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { AppearanceProvider, useAppearance } from "@/lib/appearance";
import { AppLock } from "@/lib/lock";
import { MeProvider, useMe } from "@/lib/me";
import { registerForPush } from "@/lib/push";
import { RealtimeProvider } from "@/lib/realtime";

SplashScreen.preventAutoHideAsync();

/** Open the right screen for a notification URL from the server (same links as the website). */
function openUrl(url: string | null | undefined, action?: string) {
  if (!url) return;
  const lead = url.match(/^\/leads\?id=([0-9a-f-]{36})/i);
  if (lead) return router.push({ pathname: "/lead/[id]", params: { id: lead[1]!, ...(action === "call" ? { call: "1" } : {}) } });
  const chat = url.match(/^\/chat\/([0-9a-f-]{36})/i);
  if (chat) return router.push({ pathname: "/chat/[id]", params: { id: chat[1]! } });
  const task = url.match(/[?&]t=([A-Za-z]+-\d+)/);
  if (task) return router.push(`/task/${task[1]}`);
  if (url.startsWith("/tasks")) return router.push("/tasks");
  if (url.startsWith("/leads")) return router.push("/leads");
}

/** Signed-in extras: notification taps, app lock, menus, offline banner. */
function SignedIn({ children }: { children: React.ReactNode }) {
  const { me } = useMe();
  const last = Notifications.useLastNotificationResponse();
  // The choice saved on the account (e.g. changed on the website) wins over this phone's last choice.
  const { pref, setPref } = useAppearance();
  useEffect(() => {
    if (me?.theme && me.theme !== pref) setPref(me.theme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.theme]);
  useEffect(() => {
    void registerForPush();
    const sub = Notifications.addNotificationResponseReceivedListener((r) => openUrl(r.notification.request.content.data?.url as string | undefined, r.actionIdentifier));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (last) openUrl(last.notification.request.content.data?.url as string | undefined, last.actionIdentifier); // opened from a notification while closed
  }, [last]);
  return (
    <AppLock allowed={me?.appLock !== "off"}>
      {children}
      <OfflineBanner />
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
  const [blocked, setBlocked] = useState(false);
  const [needs2fa, setNeeds2fa] = useState(false); // the org requires two-step sign-in and it isn't set up
  useEffect(
    () =>
      onAccessChange((s) => {
        if (s === "blocked") setBlocked(true);
        else if (s === "needs-2fa") setNeeds2fa(true);
        else if (s === "2fa-done") setNeeds2fa(false); // only the set-up screen clears this, so it can show backup codes first
        else if (s === "signed-out") void refetch();
        else setBlocked(false);
      }),
    [refetch],
  );
  useEffect(() => {
    if (!isPending && themeReady) SplashScreen.hideAsync();
  }, [isPending, themeReady]);
  if (isPending || !themeReady) return null;
  const signedIn = !!session;
  // One stack; guards decide which screens exist (sign-in / blocked by IP rules / the app).
  const stack = (
    <Stack screenOptions={{ headerShown: false, headerBackTitle: "Back", headerTransparent: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && blocked}>
        <Stack.Screen name="blocked" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !blocked && needs2fa}>
        <Stack.Screen name="setup-2fa" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !blocked && !needs2fa}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="thread/[id]" />
        <Stack.Screen name="lead/[id]" />
        <Stack.Screen name="task/[key]" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="security" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="notification-settings" />
        <Stack.Screen name="help" />
        <Stack.Screen name="sheet" options={{ presentation: "transparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="new-task" options={{ presentation: "transparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="status" options={{ presentation: "transparentModal", animation: "fade", headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
      </Stack.Protected>
    </Stack>
  );
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={navTheme(scheme)}>
        <StatusBar key={scheme} style={scheme === "dark" ? "light" : "dark"} />
        {signedIn ? (
          <MeProvider key={`${session.session.id}:${blocked ? "blocked" : needs2fa ? "2fa" : "ok"}`}>
            <RealtimeProvider>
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
