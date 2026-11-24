import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import { onAccessChange } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  const { data: session, isPending, refetch } = authClient.useSession();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => onAccessChange((s) => (s === "blocked" ? setBlocked(true) : s === "signed-out" ? void refetch() : setBlocked(false))), [refetch]);
  useEffect(() => {
    if (!isPending) SplashScreen.hideAsync();
  }, [isPending]);
  if (isPending) return null;
  const signedIn = !!session;
  return (
    <ThemeProvider value={scheme === "dark" ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && blocked}>
          <Stack.Screen name="blocked" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !blocked}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
