import { APP_NAME } from "@/lib/brand";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { activateOrg, CreateOrgWizard } from "@/components/account/create-org-wizard";
import { inviteIdFrom } from "@/components/account/invite-link";
import { Button, Field, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api, orgReady } from "@/lib/api";
import { endSession } from "@/lib/session";
import { confirmDeleteAccount } from "@/lib/delete-account";

type Start = {
  email: string;
  domainOrg: { id: string; name: string; domain: string; members: number } | null;
  invites: { id: string; orgName: string; role: string }[];
  orgs: { id: string; name: string }[];
  canCreate: boolean;
};

/**
 * Get started (same as the website's /start): signed in but not in an organisation yet.
 * Your company is on Connect → "Join <company>"; invites → Accept; otherwise create one.
 * Phone parity C6 (2026-12-09): "Have an invite link? Paste it" (a full /invite/<id> link or just the id), and
 * "Create an organisation" opens the new-organisation steps right here instead of the website (only when the office
 * network allows it — canCreate). Shown inline: this screen's stack has no other screens before you're in an organisation.
 */
export default function GetStarted() {
  const c = useTheme();
  const [data, setData] = useState<Start | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [link, setLink] = useState("");
  const [creating, setCreating] = useState(false);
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
  const acceptLink = () => {
    const id = inviteIdFrom(link);
    if (!id) return setError(/\/join\//.test(link) ? "That’s a team join link — open it in your phone’s browser to join." : "Paste the invite link from your email (it has /invite/ in it).");
    void go("link", { invite: id });
  };
  const card = { borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 16, gap: 10, backgroundColor: c.surface } as const;
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
            <T size={26} weight="700" style={{ marginTop: 16 }}>Get started</T>
            <T tone="text2">{data ? `Signed in as ${data.email}.` : "Checking your company…"}</T>
            {creating ? (
              <View style={card}>
                <CreateOrgWizard
                  onCancel={() => setCreating(false)}
                  onCreated={async (org) => {
                    await activateOrg(org.id);
                    orgReady(); // the app opens in the new organisation
                  }}
                />
              </View>
            ) : null}
            {!creating && data?.domainOrg ? (
              <View style={[card, { borderColor: c.brand, backgroundColor: c.tint }]}>
                <T size={18} weight="700">{data.domainOrg.name}</T>
                <T tone="text2" size={13}>{data.domainOrg.members} {data.domainOrg.members === 1 ? "person" : "people"} · for everyone with an @{data.domainOrg.domain} email</T>
                <Button label={busy === "join" ? "Joining…" : `Join ${data.domainOrg.name}`} busy={busy === "join"} onPress={() => void go("join", { join: true })} />
              </View>
            ) : null}
            {!creating && data?.orgs.map((o) => (
              <View key={o.id} style={card}>
                <T tone="text2" size={13}>You’re in</T>
                <T size={18} weight="700">{o.name}</T>
                <Button label={busy === o.id ? "Opening…" : `Open ${o.name}`} busy={busy === o.id} onPress={() => void go(o.id, { open: o.id })} />
              </View>
            ))}
            {!creating && data?.invites.map((i) => (
              <View key={i.id} style={card}>
                <T tone="text2" size={13}>Invite</T>
                <T size={18} weight="700">{i.orgName}</T>
                <Button label={busy === i.id ? "Joining…" : "Accept invite"} busy={busy === i.id} onPress={() => void go(i.id, { invite: i.id })} />
              </View>
            ))}
            {!creating && data && !data.domainOrg && !data.orgs.length && !data.invites.length ? (
              <View style={card}>
                <T weight="600">Set up {APP_NAME} for your team</T>
                <T tone="text2" size={14}>
                  {data.canCreate
                    ? `Create your company’s space here (about a minute). Joining a team that already uses ${APP_NAME}? Ask its admin to invite you.`
                    : "Ask your company’s admin to invite you."}
                </T>
                {data.canCreate ? <Button kind="secondary" label="Create an organisation" onPress={() => { setError(null); setCreating(true); }} /> : null}
              </View>
            ) : null}
            {!creating && data ? (
              pasting ? (
                <View style={card}>
                  <T weight="600">Paste your invite link</T>
                  <T tone="text2" size={13}>From the invite email — it looks like {"https://…/invite/…"}.</T>
                  <Field value={link} onChangeText={(v) => { setLink(v); setError(null); }} placeholder="https://…/invite/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" autoFocus
                    returnKeyType="go" onSubmitEditing={acceptLink} accessibilityLabel="Invite link" />
                  <Button label={busy === "link" ? "Joining…" : "Accept invite"} busy={busy === "link"} disabled={!link.trim()} onPress={acceptLink} />
                  <Pressable accessibilityRole="button" onPress={() => { setPasting(false); setLink(""); setError(null); }}><T tone="text2" weight="600" style={{ textAlign: "center" }}>Cancel</T></Pressable>
                </View>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => { setError(null); setPasting(true); }}>
                  <T tone="brandText" weight="600" style={{ textAlign: "center" }}>Have an invite link? Paste it</T>
                </Pressable>
              )
            ) : null}
            {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
            {data && !creating ? (
              <Pressable onPress={load} accessibilityRole="button"><T tone="brandText" weight="600" style={{ textAlign: "center" }}>Check again</T></Pressable>
            ) : null}
            <Button kind="secondary" label="Use a different email" onPress={() => void endSession()} />
            {data && !creating ? (
              <Pressable onPress={() => void confirmDeleteAccount()} accessibilityRole="button" hitSlop={8}><T tone="danger" weight="600" style={{ textAlign: "center" }}>Delete my account</T></Pressable>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}
