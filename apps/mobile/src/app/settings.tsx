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
import { useT } from "@/lib/i18n";

/** You → Settings: time zone, password, two-step sign-in, app lock (moved here from the long You page). */
export default function Settings() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const lock = useAppLock();
  const [pwOpen, setPwOpen] = useState(false);
  const [pwDone, setPwDone] = useState(false);
  if (!me) return <Screen />;
  const save = (fn: () => Promise<unknown>) => void fn().then(() => reload()).catch((e: unknown) => Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain")));
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: t("settings.title"), headerBackTitle: t("tabs.you") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: 48 }}>
        <Group>
          <Row icon="globe" label={t("settings.timeZone")} hint={t("settings.timeZoneHint")} right={tzLabel(me.timezone)}
            onPress={() => showSheet(t("settings.timeZone"), TIMEZONES.map((z) => ({ label: z.label, checked: z.id === me.timezone, onPress: () => save(() => rpc("me.personal", { timezone: z.id })) })))} />
          <Row icon="key" label={t("settings.password")} hint={t("settings.passwordHint")} onPress={() => { setPwDone(false); setPwOpen(true); }} />
          <Row icon="shield" label={t("settings.twoStep")} hint={t("settings.twoStepHint")} onPress={() => router.push("/security" as never)} last={me.appLock !== "allowed"} />
          {me.appLock === "allowed" && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingHorizontal: 16, paddingVertical: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={16}>{t("settings.appLock")}</T>
                <T size={12} tone="text2">{t("settings.appLockHint")}</T>
              </View>
              <Switch accessibilityLabel={t("settings.appLock")} value={lock.enabled} trackColor={{ true: c.brand }} onValueChange={(v) => void lock.setEnabled(v).then((err) => err && Alert.alert(err))} />
            </View>
          )}
        </Group>
        {(pwOpen || pwDone) && (
          <Card style={{ marginHorizontal: 16, gap: 12 }}>
            <T size={16} weight="700">{t("settings.passwordTitle")}</T>
            {pwDone ? (
              <T tone="success">{t("settings.passwordSaved")}</T>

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
