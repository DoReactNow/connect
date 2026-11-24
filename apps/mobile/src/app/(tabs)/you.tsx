import { TIMEZONES, tzLabel } from "@connect/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PasswordReset } from "@/components/password-reset";
import { Avatar } from "@/components/kit";
import { Button, Card, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useAppearance, type ThemePref } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { API_URL } from "@/lib/config";
import { useAppLock } from "@/lib/lock";
import { useMe, type Alerts } from "@/lib/me";
import { registerForPush, unregisterPush, type PushHealth } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";

const ROLES: Record<string, string> = { owner: "Owner", admin: "Admin", manager: "Manager", member: "Member", guest: "Guest" };
const STATUS: [("available" | "away" | "dnd"), string, string][] = [["available", "🟢", "Available"], ["away", "🟡", "Away — no new leads"], ["dnd", "⛔", "Do not disturb"]];

/** You (design MYou): status, time zone, notifications, app lock, organisation, sign out. */
export default function You() {
  const c = useTheme();
  const { me, reload } = useMe();
  const lock = useAppLock();
  const appearance = useAppearance();
  const [health, setHealth] = useState<PushHealth | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwDone, setPwDone] = useState(false);
  useEffect(() => {
    void registerForPush().then(setHealth);
  }, []);
  if (!me) return <Screen />;
  const fail = (e: unknown) => Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again");
  const save = (fn: () => Promise<unknown>) => void fn().then(() => reload()).catch(fail);
  const setAlert = (k: keyof Alerts, v: boolean) => {
    const a = { ...me.alerts, [k]: v };
    const task = k.startsWith("task");
    save(() => (task ? rpc("me.taskAlerts", { taskAssigned: a.taskAssigned, taskDueSoon: a.taskDueSoon, taskOverdue: a.taskOverdue, taskComments: a.taskComments, taskReview: a.taskReview }) : rpc("me.chatAlerts", { ...a, keywords: a.keywords.join(", "), dndDays: a.dndDays })));
  };
  const setStatus = (s: "available" | "away" | "dnd") =>
    save(async () => {
      await rpc("me.status", { status: s });
      if (me.features.leads && s !== "dnd") await rpc("lead.availability", s);
    });
  const sw = (label: string, k: keyof Alerts, hint?: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.three }}>
      <View style={{ flex: 1 }}>
        <T>{label}</T>
        {hint ? <T tone="text2" size={12}>{hint}</T> : null}
      </View>
      <Switch accessibilityLabel={label} value={Boolean(me.alerts[k])} onValueChange={(v) => setAlert(k, v)} trackColor={{ true: c.brand }} />
    </View>
  );
  const signOut = async () => {
    await unregisterPush();
    await authClient.signOut();
  };
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: Spacing.four, gap: Spacing.four, paddingBottom: 120 }}>
          <T size={30} weight="700">You</T>
          {/* Design board "Mobile · You": avatar with presence, name, role · organisation, status chip */}
          <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Avatar id={me.user.id} name={me.user.name || me.user.email} size={60} presence={me.status.status === "away" ? "away" : me.status.status === "dnd" ? "busy" : "online"} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T size={19} weight="700" numberOfLines={1}>{me.user.name || me.user.email}</T>
              <T tone="text2" size={13} numberOfLines={1}>{ROLES[me.role] ?? me.role} · {me.org.name}</T>
              <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: me.status.status === "available" ? c.successTint : me.status.status === "away" ? c.warnTint : c.dangerTint }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: me.status.status === "available" ? c.online : me.status.status === "away" ? c.away : c.busy }} />
                <T size={13} weight="700" style={{ color: me.status.status === "available" ? c.success : me.status.status === "away" ? c.warning : c.danger }}>{me.status.status === "available" ? "Available" : me.status.status === "away" ? "Away" : "Do not disturb"}</T>
              </View>
            </View>
          </Card>

          <Section title="Status">
            {STATUS.map(([k, dot, label]) => (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: me.status.status === k }} onPress={() => setStatus(k)} style={{ flexDirection: "row", gap: Spacing.two, paddingVertical: 6 }}>
                <T>{dot}</T>
                <T weight={me.status.status === k ? "700" : "400"} style={{ flex: 1 }}>{label}</T>
                {me.status.status === k && <T tone="brandText">✓</T>}
              </Pressable>
            ))}
          </Section>

          <Section title="Appearance">
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: Spacing.two }}>
              {([["system", "System"], ["light", "Light"], ["dark", "Dark"]] as [ThemePref, string][]).map(([v, label]) => {
                const on = appearance.pref === v;
                return (
                  <Pressable
                    key={v}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      appearance.setPref(v);
                      save(() => rpc("me.theme", v));
                    }}
                    style={{ flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center", backgroundColor: on ? c.tint : c.well, borderWidth: 1, borderColor: on ? c.brand : c.border }}
                  >
                    <T weight="600" tone={on ? "brandText" : "text2"}>{label}</T>
                  </Pressable>
                );
              })}
            </View>
            <T tone="text2" size={12}>System follows your phone’s setting. Saved to your account — the website uses it too.</T>
          </Section>

          <Section title="Time zone">
            <T tone="text2" size={13}>Due dates and reminders use this. Working the US shift from India? Pick the US zone you work in.</T>
            <Button kind="secondary" label={tzLabel(me.timezone)} onPress={() => showSheet("Time zone", TIMEZONES.map((z) => ({ label: z.label, onPress: () => save(() => rpc("me.personal", { timezone: z.id })) })))} />
          </Section>

          <Section title="Notifications on this phone">
            {health && (
              <T tone={health.registered ? "success" : "danger"} size={13}>
                {health.registered ? "✓ This phone gets push notifications" : `Not receiving push: ${health.reason ?? health.permission}`}
              </T>
            )}
            {health && !health.registered && health.permission !== "granted" && <Button kind="secondary" label="Open Settings" onPress={() => void Linking.openSettings()} />}
            {Platform.OS === "android" && (
              <View style={{ gap: 4 }}>
                <T tone="text2" size={13}>Xiaomi, Oppo, Vivo, Realme: allow Connect to run in the background, or lead alerts can arrive late. Settings → Apps → Connect → Battery → No restrictions / Allow background activity.</T>
                <Button kind="secondary" label="Open app settings" onPress={() => void Linking.openSettings()} />
              </View>
            )}
            {sw("Direct messages", "dms")}
            {sw("Mentions", "mentions", "@you, @here, @channel")}
            {sw("Thread replies", "threadReplies")}
            {sw("Tasks assigned to me", "taskAssigned")}
            {sw("Task due in 1 hour", "taskDueSoon")}
            {sw("Overdue tasks", "taskOverdue")}
            {sw("Task comments", "taskComments")}
            {sw("Reviews", "taskReview")}
            <T tone="muted" size={12}>Lead alerts always come through. Quiet hours are set on the website (Settings → Notifications).</T>
          </Section>

          <Section title="Password">
            {pwDone ? (
              <T tone="success">Password saved. Other devices were signed out — sign in there with your email and password.</T>
            ) : pwOpen ? (
              <PasswordReset
                initialEmail={me.user.email}
                lockEmail
                onCancel={() => setPwOpen(false)}
                onDone={async (e, pw) => {
                  await authClient.signIn.email({ email: e, password: pw }); // saving signs out every device; sign this one back in
                  setPwDone(true);
                }}
              />
            ) : (
              <>
                <T tone="text2" size={13}>Sign in with a password instead of a code each time. We’ll email you a code to confirm it’s you.</T>
                <Button kind="secondary" label="Set or change password" onPress={() => setPwOpen(true)} />
              </>
            )}
          </Section>

          <Section title="Two-step sign-in">
            <T tone="text2" size={13}>Ask for a code from an authenticator app too, so a stolen password or inbox isn’t enough.</T>
            <Button kind="secondary" label="Manage two-step sign-in" onPress={() => router.push("/security" as never)} />
          </Section>

          {me.appLock === "allowed" && (
            <Section title="App lock">
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.three }}>
                <T style={{ flex: 1 }}>Ask for Face ID / fingerprint / PIN when Connect opens</T>
                <Switch accessibilityLabel="App lock" value={lock.enabled} trackColor={{ true: c.brand }} onValueChange={(v) => void lock.setEnabled(v).then((err) => err && Alert.alert(err))} />
              </View>
            </Section>
          )}

          {me.orgs.length > 1 && (
            <Section title="Organisation">
              <Button kind="secondary" label={`${me.org.name} ▾`} onPress={() => showSheet("Switch organisation", me.orgs.map((o) => ({ label: o.name, onPress: () => void authClient.organization.setActive({ organizationId: o.id }).then(() => reload()) })))} />
            </Section>
          )}

          <View style={{ flexDirection: "row", justifyContent: "center", gap: Spacing.five }}>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${API_URL}/privacy`)}><T tone="brandText" weight="600">Privacy</T></Pressable>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${API_URL}/support`)}><T tone="brandText" weight="600">Support</T></Pressable>
          </View>
          <Button kind="secondary" label="Sign out" onPress={() => void signOut()} />
          <T tone="muted" size={12} style={{ textAlign: "center" }}>Connected to {API_URL.replace(/^https?:\/\//, "")}</T>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: Spacing.three }}>
      <T size={16} weight="700">{title}</T>
      {children}
    </Card>
  );
}
