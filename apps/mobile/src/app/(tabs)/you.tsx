import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, Group, Pill, PresenceDot, Row, TopBar } from "@/components/kit";
import { Screen } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useAppearance, type ThemePref } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { liveStatusText, PAUSE_TEXT, pausedUntil, statusLabel, useCan, useMe } from "@/lib/me";
import { registerForPush, unregisterPush, type PushHealth } from "@/lib/push";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { fmtTime, setTimePrefs } from "@/lib/dates";
import { endSession } from "@/lib/session";
import { getAppearancePrefs, setAppearancePrefs } from "@/lib/appearance-prefs";
import { LANG_NAME, LANGS, useT } from "@/lib/i18n";

const ROLE_KEYS = ["owner", "admin", "manager", "member", "guest"];

/**
 * You (design MYou): profile card with the status button, then grouped rows — custom status, Pause notifications,
 * Notifications, Notification health, Appearance, Switch organisation, Settings, Help & feedback, Sign out.
 * Phone parity C5 (2026-12-09): + Clock, Week starts on, Density (website Settings → Appearance), Signed-in devices,
 * and Team dashboard for owners / admins / managers.
 */
export default function You() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const can = useCan();
  const roleName = (r: string) => (ROLE_KEYS.includes(r) ? t(`you.roles.${r as "owner"}`) : r);
  const themeName = (v: ThemePref) => t(`you.themes.${v}`);
  const appearance = useAppearance();
  const [health, setHealth] = useState<PushHealth | null>(null);
  useEffect(() => {
    void registerForPush().then(setHealth);
  }, []);
  if (!me) return <Screen />;
  const fail = (e: unknown) => Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain"));
  const st = me.status.status;
  // R2-3: Available, Away, Busy, Do not disturb, Invisible (others see me Offline)
  const tone =
    st === "away" ? { bg: c.warnTint, fg: c.warning, dot: "away" as const }
    : st === "busy" || st === "dnd" ? { bg: c.dangerTint, fg: c.danger, dot: "busy" as const }
    : st === "invisible" ? { bg: c.hover, fg: c.text2, dot: "invisible" as const }
    : { bg: c.successTint, fg: c.success, dot: "online" as const };
  const toneLabel = statusLabel(st);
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
    showSheet(t("you.pauseNotifications"), [
      { label: t("you.for30m"), icon: "pause", onPress: () => pause(30) },
      { label: t("you.for1h"), icon: "pause", onPress: () => pause(60) },
      { label: t("you.for3h"), icon: "pause", onPress: () => pause(180) },
      { label: t("you.untilMorning"), hint: "8:00 AM", icon: "moon", onPress: () => pause(untilMorning()) },
      ...(paused ? [{ label: t("you.resume"), icon: "bell" as const, onPress: () => pause(null) }] : []),
    ], { subtitle: t("you.pauseSubtitle") });
  const issue = health && !health.registered;
  const healthSheet = () =>
    health?.registered
      ? Alert.alert(t("you.healthOk"), t("you.healthOkBody"))
      : Alert.alert(t("you.notReceiving"), `${health?.reason ?? t("you.notificationsOff")}${Platform.OS === "android" ? `\n\n${t("you.androidBattery")}` : ""}`, [
          { text: t("you.notNow"), style: "cancel" },
          { text: t("common.tryAgain"), onPress: () => void registerForPush().then(setHealth) },
          { text: t("you.openSettings"), onPress: () => void Linking.openSettings() },
        ]);
  const themeSheet = () =>
    showSheet(t("you.appearance"), (["system", "light", "dark"] as ThemePref[]).map((v) => ({
      label: themeName(v),
      icon: v === "dark" ? "moon" as const : v === "light" ? "smile" as const : "monitor" as const,
      checked: appearance.pref === v,
      onPress: () => {
        appearance.setPref(v);
        void rpc("me.theme", v).then(() => reload()).catch(fail);
      },
    })), { subtitle: t("you.appearanceSubtitle") });
  const prefSheet = <K extends "density" | "textSize" | "accent">(title: string, key: K, rpcName: string, options: { v: string; label: string }[]) =>
    showSheet(title, options.map((o) => ({
      label: o.label,
      checked: ((me as unknown as Record<string, string | undefined>)[key] ?? options[key === "density" ? 0 : key === "textSize" ? 1 : 0]!.v) === o.v,
      onPress: () => {
        setAppearancePrefs({ ...getAppearancePrefs(), [key]: o.v });
        void rpc(rpcName, o.v).then(() => reload()).catch(fail);
      },
    })), { subtitle: t("you.sameEverywhere") });
  // Clock / Week starts on: saved on the account, set here at once so times re-render, then "me" reloads (MeProvider
  // calls setTimePrefs with the saved values)
  const clock = me.clock === "24h" ? "24h" : "12h";
  const weekStart = me.weekStart === "sun" ? "sun" : "mon";
  const timeSheet = (title: string, subtitle: string, cur: string, rpcName: string, options: { v: string; label: string }[], apply: (v: string) => void) =>
    showSheet(title, options.map((o) => ({
      label: o.label,
      checked: cur === o.v,
      onPress: () => {
        if (o.v === cur) return;
        apply(o.v);
        void rpc(rpcName, o.v).then(() => reload()).catch(fail);
      },
    })), { subtitle });
  const canSeeTeam = can("view_dashboard"); // Settings → Roles (2026-12-09)
  // Language (English / हिन्दी): saved on the account, then "me" reloads and the whole app switches
  const lang = me.language === "hi" ? "hi" : "en";
  const languageSheet = () =>
    showSheet(t("you.language"), LANGS.map((v) => ({
      label: LANG_NAME[v],
      icon: "globe" as const,
      checked: lang === v,
      onPress: () => {
        if (v === lang) return;
        void rpc("me.language", v).then(() => reload()).catch((e: unknown) => Alert.alert(t("you.couldntChangeLanguage"), e instanceof Error ? e.message : t("common.tryAgain")));
      },
    })), { subtitle: t("you.languageSubtitle") });
  // + "New organisation" at the end, like the website's organisation switcher (phone parity C6)
  const orgSheet = () => showSheet(t("you.switchOrg"), [
    ...me.orgs.map((o) => ({ label: o.name, icon: "building" as const, checked: o.id === me.org.id, right: roleName(o.role), onPress: () => void authClient.organization.setActive({ organizationId: o.id }).then(() => reload()) })),
    { label: t("account.newOrg"), icon: "plus" as const, onPress: () => router.push("/create-org" as never) },
  ]);
  const signOut = () =>
    Alert.alert(t("you.signOutAsk"), t("you.signOutBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("you.signOut"), style: "destructive", onPress: () => void endSession() },
    ]);
  // Delete my account (App Store / Google Play rule): signs out everywhere now; an admin removes the personal data
  const deleteAccount = () =>
    Alert.alert(
      t("you.deleteAsk"),
      t("you.deleteBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("you.deleteMine"),
          style: "destructive",
          onPress: () =>
            void (async () => {
              // Stop this phone's notifications while the session still works (deleting ends it), then delete
              await unregisterPush();
              try {
                await rpc("me.deleteAccount");
              } catch (e) {
                void registerForPush().then(setHealth); // not deleted: keep getting notifications
                return Alert.alert(t("you.couldntDelete"), e instanceof Error ? e.message : t("common.tryAgain"));
              }
              await endSession({ server: false });
            })(),
        },
      ],
    );
  return (
    <Screen>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <TopBar title={t("you.title")} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 }}>
          {/* Profile card: avatar with presence, name, role · organisation, status button */}
          {/* Tap the card → Edit profile (photo, job title, department, phone numbers…) */}
          <Pressable accessibilityRole="button" accessibilityLabel={t("profile.editA11y")} onPress={() => router.push("/edit-profile" as never)}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, margin: 16, padding: 16, borderRadius: 18, backgroundColor: pressed ? c.hover : c.surface, borderWidth: 1, borderColor: c.border })}>
            <Avatar id={me.user.id} name={me.user.name || me.user.email} image={me.user.image ?? undefined} size={60} presence={tone.dot} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: c.text, fontSize: 19, fontWeight: "800" }} numberOfLines={1}>{me.user.name || me.user.email}</Text>
              <Text style={{ color: c.text2, fontSize: 13 }} numberOfLines={1}>{[me.user.title, me.user.department].filter(Boolean).join(" · ") || `${roleName(me.role)} · ${me.org.name}`}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("you.statusA11y", { label: toneLabel })} onPress={() => router.push("/status")}
                style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, height: 30, paddingHorizontal: 12, borderRadius: 999, backgroundColor: tone.bg }}>
                <PresenceDot presence={tone.dot} size={10} ring={tone.bg} />
                <Text style={{ color: tone.fg, fontSize: 13, fontWeight: "700" }}>{toneLabel}</Text>
                <Icon name="down" size={14} color={tone.fg} strokeWidth={2} />
              </Pressable>
              <Text style={{ color: c.brandText, fontSize: 13, fontWeight: "700", marginTop: 8 }}>{t("profile.edit")}</Text>
            </View>
            <Icon name="right" size={18} color={c.muted} />
          </Pressable>

          <Group>
            <Row icon="smile" label={custom && !paused ? `${me.status.emoji ? `${me.status.emoji} ` : ""}${custom === PAUSE_TEXT ? t("you.pausedText") : custom}` : t("you.setCustomStatus")} onPress={() => router.push("/status")} />
            <Row icon="calendar" label={t("you.outOfOffice")} right={me.status.oooLabel ? t("you.untilDate", { date: me.status.oooLabel }) : t("common.off")} onPress={() => router.push("/out-of-office" as never)} />
            <Row icon="pause" label={t("you.pauseNotifications")} right={paused ? t("you.untilDate", { date: timeOf(paused) }) : t("common.off")} onPress={pauseSheet} last />
          </Group>
          <Group>
            <Row icon="bell" label={t("you.notifications")} onPress={() => router.push("/notification-settings" as never)} />
            <Row icon="circlecheck" label={t("you.notificationHealth")} right={health ? <Pill align="center" label={issue ? t("you.oneIssue") : t("you.ok")} tone={issue ? "warning" : "success"} /> : undefined} onPress={healthSheet} />
            <Row icon="globe" label={t("you.language")} right={LANG_NAME[lang]} onPress={languageSheet} />
            <Row icon="moon" label={t("you.appearance")} right={themeName(appearance.pref)} onPress={themeSheet} />
            <Row icon="settings" label={t("you.textSize")} right={t(`you.sizes.${me.textSize ?? "default"}`)} onPress={() => prefSheet(t("you.textSize"), "textSize", "me.textSize", (["small", "default", "large"] as const).map((v) => ({ v, label: t(`you.sizes.${v}`) })))} />
            <Row icon="settings" label={t("you.accent")} right={t(`you.accents.${me.accent ?? "indigo"}`)} onPress={() => prefSheet(t("you.accent"), "accent", "me.accent", (["indigo", "blue", "green", "amber", "rose"] as const).map((v) => ({ v, label: t(`you.accents.${v}`) })))} />
            <Row icon="list" label={t("account.density")} right={t(`account.${me.density === "compact" ? "compact" : "comfortable"}`)} onPress={() => prefSheet(t("account.density"), "density", "me.density", (["comfortable", "compact"] as const).map((v) => ({ v, label: t(`account.${v}`) })))} />
            <Row icon="clock" label={t("account.clock")} right={t(clock === "24h" ? "account.h24" : "account.h12")}
              onPress={() => timeSheet(t("account.clock"), t("account.clockDesc"), clock, "me.clock", [{ v: "12h", label: t("account.h12") }, { v: "24h", label: t("account.h24") }], (v) => setTimePrefs(v, weekStart))} />
            <Row icon="calendar" label={t("account.weekStart")} right={t(weekStart === "sun" ? "account.sunday" : "account.monday")}
              onPress={() => timeSheet(t("account.weekStart"), t("account.weekStartDesc"), weekStart, "me.weekStart", [{ v: "mon", label: t("account.monday") }, { v: "sun", label: t("account.sunday") }], (v) => setTimePrefs(clock, v))} last />
          </Group>
          <Group>
            {me.orgs.length > 1 ? <Row icon="building" label={t("you.switchOrg")} right={t("you.nOrgs", { count: me.orgs.length })} onPress={orgSheet} /> : null}
            {canSeeTeam ? <Row icon="users" label={t("account.teamDashboard")} onPress={() => router.push("/team" as never)} /> : null}
            <Row icon="settings" label={t("you.settings")} hint={t("you.settingsHint")} onPress={() => router.push("/settings" as never)} />
            <Row icon="monitor" label={t("account.devices")} hint={t("account.devicesHint")} onPress={() => router.push("/devices" as never)} />
            <Row icon="help" label={t("you.help")} onPress={() => router.push("/help" as never)} last />
          </Group>
          <Group>
            <Row icon="logout" label={t("you.signOut")} danger onPress={signOut} />
            <Row icon="x" label={t("you.deleteMine")} danger onPress={deleteAccount} last />

          </Group>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
