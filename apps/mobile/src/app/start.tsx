import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api, orgReady } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { API_URL } from "@/lib/config";

type Start = {
  email: string;
  domainOrg: { id: string; name: string; domain: string; members: number } | null;
  invites: { id: string; orgName: string; role: string }[];
  orgs: { id: string; name: string }[];
  canCreate: boolean;
};

/**
 * Get started (same as the website's /start): signed in but not in an organisation yet.
 * Your company is on Connect → "Join <company>"; invites → Accept; otherwise create one on the website.
 */
export default function GetStarted() {
  const c = useTheme();
  const [data, setData] = useState<Start | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fetchStart = useCallback(() => api<Start>("/api/m/start").then((d) => { setData(d); setError(null); }).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void fetchStart(); }, [fetchStart]);
  const load = () => void fetchStart();
  const go = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await api("/api/m/start", { method: "POST", body: JSON.stringify(body) });
      orgReady(); // the app opens in that organisation
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't join — try again.");
    } finally {
      setBusy(null);
    }
  };
  const card = { borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 16, gap: 10, backgroundColor: c.surface } as const;
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
          <T size={26} weight="700" style={{ marginTop: 16 }}>Get started</T>
          <T tone="text2">{data ? `Signed in as ${data.email}.` : "Checking your company…"}</T>
          {data?.domainOrg ? (
            <View style={[card, { borderColor: c.brand, backgroundColor: c.tint }]}>
              <T size={18} weight="700">{data.domainOrg.name}</T>
              <T tone="text2" size={13}>{data.domainOrg.members} {data.domainOrg.members === 1 ? "person" : "people"} · for everyone with an @{data.domainOrg.domain} email</T>
              <Button label={busy === "join" ? "Joining…" : `Join ${data.domainOrg.name}`} busy={busy === "join"} onPress={() => void go("join", { join: true })} />
            </View>
          ) : null}
          {data?.orgs.map((o) => (
            <View key={o.id} style={card}>
              <T tone="text2" size={13}>You’re in</T>
              <T size={18} weight="700">{o.name}</T>
              <Button label={busy === o.id ? "Opening…" : `Open ${o.name}`} busy={busy === o.id} onPress={() => void go(o.id, { open: o.id })} />
            </View>
          ))}
          {data?.invites.map((i) => (
            <View key={i.id} style={card}>
              <T tone="text2" size={13}>Invite</T>
              <T size={18} weight="700">{i.orgName}</T>
              <Button label={busy === i.id ? "Joining…" : "Accept invite"} busy={busy === i.id} onPress={() => void go(i.id, { invite: i.id })} />
            </View>
          ))}
          {data && !data.domainOrg && !data.orgs.length && !data.invites.length ? (
            <View style={card}>
              <T weight="600">Set up Connect for your team</T>
              <T tone="text2" size={14}>
                {data.canCreate
                  ? "Create your company’s space on the website (about a minute), then come back here. Joining a team that already uses Connect? Ask its admin to invite you."
                  : "Ask your company’s admin to invite you."}
              </T>
              {data.canCreate ? <Button kind="secondary" label="Create an organisation" onPress={() => void Linking.openURL(`${API_URL}/start`)} /> : null}
            </View>
          ) : null}
          {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
          {data ? (
            <Pressable onPress={load} accessibilityRole="button"><T tone="brandText" weight="600" style={{ textAlign: "center" }}>Check again</T></Pressable>
          ) : null}
          <Button kind="secondary" label="Use a different email" onPress={() => void authClient.signOut()} />
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
