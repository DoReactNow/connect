import { Stack } from "expo-router";
import { useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { Btn, Pill } from "@/components/kit";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDateTime } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";
import { endSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { agoText } from "@/components/account/ago";

type Session = { id: string; device: string; ip: string | null; lastActive: string; createdAt: string; current: boolean };

/**
 * You → Signed-in devices (phone parity C5, 2026-12-09) — same as the website's Settings → Security → "Where you’re
 * signed in": every live session with device, IP and last active, "This phone" on this one, Sign out on the others and
 * "Sign out all other devices". Not cached on the phone (always the live list).
 */
export default function Devices() {
  const c = useTheme();
  const t = useT();
  const { data, error, reload, refreshing } = useApi<{ sessions: Session[] }>("/api/m/sessions", { cache: false });
  const [busy, setBusy] = useState<string | null>(null);
  const header = <Stack.Screen options={{ headerShown: true, title: t("account.devices") }} />;
  if (!data && error) return <Screen>{header}<Empty title={t("account.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /></Screen>;
  if (!data) return <Screen>{header}<DetailSkeleton /></Screen>;

  const list = data.sessions;
  const others = list.filter((s) => !s.current);
  const run = (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    void fn()
      .then(() => reload())
      .catch((e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain")))
      .finally(() => setBusy(null));
  };
  const signOut = (s: Session) =>
    Alert.alert(t("account.signOutAsk", { device: s.device }), t("account.signOutBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("account.signOut"), style: "destructive", onPress: () => run(s.id, () => rpc("me.signOutSession", s.id)) },
    ]);
  // This phone: the same sign-out as You → Sign out (stops notifications here first, then clears the saved copy)
  const signOutHere = () =>
    Alert.alert(t("you.signOutAsk"), t("you.signOutBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("account.signOut"), style: "destructive", onPress: () => void endSession() },
    ]);
  const signOutOthers = () =>
    Alert.alert(t("account.signOutOthersAsk"), t("account.signOutOthersBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("account.signOutOthers"), style: "destructive", onPress: () => run("others", () => rpc("me.signOutOthers")) },
    ]);

  return (
    <Screen>
      {header}
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 48 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />}>
        <T size={13} weight="700" tone="text2" style={{ marginHorizontal: 16, marginBottom: 8, letterSpacing: 0.5 }}>{t("account.whereSignedIn", { count: list.length })}</T>
        <View style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 16, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
          {list.map((s, i) => (
            <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 12, paddingVertical: 12, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderBottomColor: c.border, opacity: busy === s.id ? 0.6 : 1 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: "700", flexShrink: 1 }} numberOfLines={2}>{s.device}</Text>
                  {s.current ? <Pill label={t("account.thisPhone")} tone="success" /> : null}
                </View>
                <T size={13} tone="text2">{[s.ip ? t("account.ip", { ip: s.ip }) : null, t("account.active", { when: agoText(s.lastActive) })].filter(Boolean).join(" · ")}</T>
                <T size={12} tone="muted">{t("account.signedInOn", { date: fmtDateTime(s.createdAt, { day: "numeric", month: "short" }) })}</T>
              </View>
              <Btn label={t("account.signOut")} kind="s" height={34} size={13} busy={busy === s.id} disabled={!!busy} onPress={() => (s.current ? signOutHere() : signOut(s))} />
            </View>
          ))}
        </View>
        {others.length ? (
          <View style={{ marginHorizontal: 16 }}>
            <Btn label={t("account.signOutOthers")} kind="danger" icon="logout" busy={busy === "others"} disabled={!!busy} onPress={signOutOthers} />
          </View>
        ) : (
          <T size={13} tone="muted" style={{ marginHorizontal: 16, textAlign: "center" }}>{t("account.onlyHere")}</T>
        )}
      </ScrollView>
    </Screen>
  );
}
