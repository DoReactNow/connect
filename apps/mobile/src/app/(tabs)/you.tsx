import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, Group, Pill, Row, TopBar } from "@/components/kit";
import { Screen } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useAppearance, type ThemePref } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { liveStatusText, PAUSE_TEXT, pausedUntil, useMe } from "@/lib/me";
import { registerForPush, setAppBadge, unregisterPush, type PushHealth } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { fmtTime } from "@/lib/dates";

const ROLES: Record<string, string> = { owner: "Owner", admin: "Admin", manager: "Manager", member: "Member", guest: "Guest" };
const THEMES: Record<ThemePref, string> = { system: "System", light: "Light", dark: "Dark" };

/**
 * You (design MYou): profile card with the status button, then grouped rows — custom status, Pause notifications,
 * Notifications, Notification health, Appearance, Switch organisation, Settings, Help & feedback, Sign out.
 */
export default function You() {
  const c = useTheme();
  const { me, reload } = useMe();
  const appearance = useAppearance();
  const [health, setHealth] = useState<PushHealth | null>(null);
  useEffect(() => {
    void registerForPush().then(setHealth);
  }, []);
  if (!me) return <Screen />;
  const fail = (e: unknown) => Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again");
  const st = me.status.status;
  const tone = st === "available" ? { bg: c.successTint, fg: c.success, dot: c.online, label: "Available" } : st === "away" ? { bg: c.warnTint, fg: c.warning, dot: c.away, label: "Away" } : { bg: c.dangerTint, fg: c.danger, dot: c.busy, label: "Do not disturb" };
  const custom = liveStatusText(me);
  const paused = pausedUntil(me);
  const tz = me.timezone;
  const timeOf = (d: Date) => fmtTime(d, tz);
  const pause = (minutes: number | null) =>
    void (async () => {
      if (minutes == null) await rpc("me.status", { status: "available" });
      else await rpc("me.status", { status: "dnd", text: PAUSE_TEXT, emoji: "🔕", expiresInMinutes: minutes });
      await reload();
    })().catch(fail);
  // Until 8 AM tomorrow in my time zone
  const untilMorning = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return 24 * 60 - (Number(p.hour) * 60 + Number(p.minute)) + 8 * 60;
  };
  const pauseSheet = () =>
    showSheet("Pause notifications", [
      { label: "For 30 minutes", icon: "pause", onPress: () => pause(30) },
      { label: "For 1 hour", icon: "pause", onPress: () => pause(60) },
      { label: "For 3 hours", icon: "pause", onPress: () => pause(180) },
      { label: "Until tomorrow morning", hint: "8:00 AM", icon: "moon", onPress: () => pause(untilMorning()) },
      ...(paused ? [{ label: "Resume notifications", icon: "bell" as const, onPress: () => pause(null) }] : []),
    ], { subtitle: "New-lead alerts still come through." });
  const issue = health && !health.registered;
  const healthSheet = () =>
    health?.registered
      ? Alert.alert("Notifications are working", "This phone gets push notifications from Connect.")
      : Alert.alert("Not receiving push", `${health?.reason ?? "Notifications are off."}${Platform.OS === "android" ? "\n\nXiaomi, Oppo, Vivo, Realme: also allow Connect to run in the background (Settings → Apps → Connect → Battery → No restrictions)." : ""}`, [
          { text: "Not now", style: "cancel" },
          { text: "Try again", onPress: () => void registerForPush().then(setHealth) },
          { text: "Open Settings", onPress: () => void Linking.openSettings() },
        ]);
  const themeSheet = () =>
    showSheet("Appearance", (["system", "light", "dark"] as ThemePref[]).map((v) => ({
      label: THEMES[v],
      icon: v === "dark" ? "moon" as const : v === "light" ? "smile" as const : "monitor" as const,
      checked: appearance.pref === v,
      onPress: () => {
        appearance.setPref(v);
        void rpc("me.theme", v).then(() => reload()).catch(fail);
      },
    })), { subtitle: "System follows your phone. The website uses this too." });
  const orgSheet = () => showSheet("Switch organisation", me.orgs.map((o) => ({ label: o.name, icon: "building" as const, checked: o.id === me.org.id, right: ROLES[o.role], onPress: () => void authClient.organization.setActive({ organizationId: o.id }).then(() => reload()) })));
  const signOut = () =>
    Alert.alert("Sign out of Connect?", "You’ll stop getting notifications on this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void unregisterPush().then(() => authClient.signOut()) },
    ]);
  // Delete my account (App Store / Google Play rule): signs out everywhere now; an admin removes the personal data
  const deleteAccount = () =>
    Alert.alert(
      "Delete your account?",
      "You’ll be signed out on every device and switched off in every organisation straight away. Your admin then removes your name, email, password, phones and profile — or it happens automatically after 30 days. Messages and tasks you wrote stay with your company as “Deleted user”.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete my account",
          style: "destructive",
          onPress: () =>
            void rpc("me.deleteAccount")
              .then(() => setAppBadge(0))
              .then(() => authClient.signOut())
              .catch((e: unknown) => Alert.alert("Couldn’t delete your account", e instanceof Error ? e.message : "Try again")),
        },
      ],
    );
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <TopBar title="You" />
        <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
          {/* Profile card: avatar with presence, name, role · organisation, status button */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, margin: 16, padding: 16, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
            <Avatar id={me.user.id} name={me.user.name || me.user.email} size={60} presence={st === "away" ? "away" : st === "dnd" ? "busy" : "online"} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: c.text, fontSize: 19, fontWeight: "800" }} numberOfLines={1}>{me.user.name || me.user.email}</Text>
              <Text style={{ color: c.text2, fontSize: 13 }} numberOfLines={1}>{ROLES[me.role] ?? me.role} · {me.org.name}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Status: ${tone.label}. Change`} onPress={() => router.push("/status")}
                style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, height: 30, paddingHorizontal: 12, borderRadius: 999, backgroundColor: tone.bg }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone.dot }} />
                <Text style={{ color: tone.fg, fontSize: 13, fontWeight: "700" }}>{tone.label}</Text>
                <Icon name="down" size={14} color={tone.fg} strokeWidth={2} />
              </Pressable>
            </View>
          </View>

          <Group>
            <Row icon="smile" label={custom && !paused ? `${me.status.emoji ? `${me.status.emoji} ` : ""}${custom}` : "Set a custom status"} onPress={() => router.push("/status")} />
            <Row icon="pause" label="Pause notifications" right={paused ? `Until ${timeOf(paused)}` : "Off"} onPress={pauseSheet} last />
          </Group>
          <Group>
            <Row icon="bell" label="Notifications" onPress={() => router.push("/notification-settings" as never)} />
            <Row icon="circlecheck" label="Notification health" right={health ? <Pill align="center" label={issue ? "1 issue" : "OK"} tone={issue ? "warning" : "success"} /> : undefined} onPress={healthSheet} />
            <Row icon="moon" label="Appearance" right={THEMES[appearance.pref]} onPress={themeSheet} last />
          </Group>
          <Group>
            {me.orgs.length > 1 ? <Row icon="building" label="Switch organisation" right={`${me.orgs.length} orgs`} onPress={orgSheet} /> : null}
            <Row icon="settings" label="Settings" hint="Time zone, password, two-step sign-in, app lock" onPress={() => router.push("/settings" as never)} />
            <Row icon="help" label="Help & feedback" onPress={() => router.push("/help" as never)} last />
          </Group>
          <Group>
            <Row icon="logout" label="Sign out" danger onPress={signOut} />
            <Row icon="x" label="Delete my account" danger onPress={deleteAccount} last />
          </Group>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
