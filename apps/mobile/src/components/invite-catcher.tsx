import { router } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import { api, orgReady } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useMe } from "@/lib/me";
import { onPendingInvite, takePendingInvite } from "@/lib/pending-invite";

/**
 * Accepts an invite link that opened the app (store build 2026-12-09), once the person is signed in — same as the
 * Start screen's "Accept invite" (POST /api/m/start). Already in another organisation: switch to the new one, like
 * You → Switch organisation. Plain English on purpose: this can run before the person's language is known.
 */
export function InviteCatcher({ noOrg }: { noOrg: boolean }) {
  const { reload } = useMe();
  useEffect(() => {
    const accept = async () => {
      const id = takePendingInvite();
      if (!id) return;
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
    void accept();
    return onPendingInvite(() => void accept());
  }, [noOrg, reload]);
  return null;
}
