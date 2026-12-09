import { router } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import { api, orgReady } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useMe } from "@/lib/me";
import { onPendingInvite, takePendingInvite } from "@/lib/pending-invite";

/**
 * An invite link that opened the app (store build 2026-12-09): once the person is signed in, ask before joining
 * (QA 2026-12-10 — a link shouldn't add you to an organisation by itself), then accept it the same way as the Start
 * screen's "Accept invite" (POST /api/m/start). Already in another organisation: switch to the new one, like
 * You → Switch organisation. Plain English on purpose: this can run before the person's language is known.
 */
export function InviteCatcher({ noOrg }: { noOrg: boolean }) {
  const { reload } = useMe();
  useEffect(() => {
    let asking = false;
    const accept = async (id: string) => {
      try {
        const r = await api<{ ok: boolean; orgId: string }>("/api/m/start", { method: "POST", body: JSON.stringify({ invite: id }) });
        if (noOrg) return orgReady(); // the app opens in that organisation
        await authClient.organization.setActive({ organizationId: r.orgId });
        await reload();
        router.replace("/");
        Alert.alert("Invite accepted", "You've joined the organisation. Switch between organisations in You → Switch organisation.");
      } catch (e) {
        Alert.alert("Couldn't accept the invite", e instanceof Error ? e.message : "Try the link again, or ask the admin to invite you again.");
      }
    };
    const ask = async () => {
      if (asking) return;
      const id = takePendingInvite();
      if (!id) return;
      asking = true;
      // The organisation's name, when the invite is for this email (else a general question)
      const info = await api<{ invites?: { id: string; orgName: string }[] }>("/api/m/start").catch(() => null);
      const org = info?.invites?.find((x) => x.id === id)?.orgName;
      Alert.alert(org ? `Join ${org}?` : "Join this organisation?", "You opened an invite link. Join now? You can also do it later from the invite email.", [
        { text: "Not now", style: "cancel", onPress: () => void (asking = false) },
        { text: "Join", onPress: () => void accept(id).finally(() => (asking = false)) },
      ], { cancelable: false });
    };
    void ask();
    return onPendingInvite(() => void ask());
  }, [noOrg, reload]);
  return null;
}
