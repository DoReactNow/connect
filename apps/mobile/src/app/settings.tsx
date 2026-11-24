import { TIMEZONES, tzLabel } from "@connect/shared";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, Switch, View } from "react-native";
import { Group, Row } from "@/components/kit";
import { PasswordReset } from "@/components/password-reset";
import { Card, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { authClient } from "@/lib/auth-client";
import { useAppLock } from "@/lib/lock";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";

/** You → Settings: time zone, password, two-step sign-in, app lock (moved here from the long You page). */
export default function Settings() {
  const c = useTheme();
  const { me, reload } = useMe();
  const lock = useAppLock();
  const [pwOpen, setPwOpen] = useState(false);
  const [pwDone, setPwDone] = useState(false);
  if (!me) return <Screen />;
  const save = (fn: () => Promise<unknown>) => void fn().then(() => reload()).catch((e: unknown) => Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again"));
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "Settings", headerBackTitle: "You" }} />
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 48 }}>
        <Group>
          <Row icon="globe" label="Time zone" hint="Due dates and reminders use this. Working the US shift from India? Pick the US zone you work in." right={tzLabel(me.timezone)}
            onPress={() => showSheet("Time zone", TIMEZONES.map((z) => ({ label: z.label, checked: z.id === me.timezone, onPress: () => save(() => rpc("me.personal", { timezone: z.id })) })))} />
          <Row icon="key" label="Set or change password" hint="Sign in with a password instead of a code each time" onPress={() => { setPwDone(false); setPwOpen(true); }} />
          <Row icon="shield" label="Two-step sign-in" hint="A code from an authenticator app too" onPress={() => router.push("/security" as never)} last={me.appLock !== "allowed"} />
          {me.appLock === "allowed" && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingHorizontal: 16, paddingVertical: 8 }}>
              <View style={{ flex: 1 }}>
                <T size={16}>App lock</T>
                <T size={12} tone="text2">Ask for Face ID / fingerprint / PIN when Connect opens</T>
              </View>
              <Switch accessibilityLabel="App lock" value={lock.enabled} trackColor={{ true: c.brand }} onValueChange={(v) => void lock.setEnabled(v).then((err) => err && Alert.alert(err))} />
            </View>
          )}
        </Group>
        {(pwOpen || pwDone) && (
          <Card style={{ marginHorizontal: 16, gap: 12 }}>
            <T size={16} weight="700">Password</T>
            {pwDone ? (
              <T tone="success">Password saved. Other devices were signed out — sign in there with your email and password.</T>
            ) : (
              <PasswordReset
                initialEmail={me.user.email}
                lockEmail
                onCancel={() => setPwOpen(false)}
                onDone={async (e, pw) => {
                  await authClient.signIn.email({ email: e, password: pw }); // saving signs out every device; sign this one back in
                  setPwOpen(false);
                  setPwDone(true);
                }}
              />
            )}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
