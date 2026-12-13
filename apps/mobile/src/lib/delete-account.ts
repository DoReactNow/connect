import { Alert } from "react-native";
import { t } from "./i18n/core";
import { unregisterPush } from "./push";
import { rpc } from "./rpc";
import { endSession } from "./session";

type Plan = { orgName: string; newOwner: string | null }[];

/**
 * "Delete my account" (App Store 5.1.1(v) / Google Play): You tab, and the Get started screen for someone who isn't in
 * an organisation yet. Signs out everywhere now; an admin removes the personal data, or it happens after 30 days.
 * The only owner of an organisation is told first which one closes, or who becomes its owner.
 */
export async function confirmDeleteAccount(onFailed?: () => void) {
  const fail = (e: unknown) => Alert.alert(t("you.couldntDelete"), e instanceof Error ? e.message : t("common.tryAgain"));
  let plan: Plan;
  try {
    plan = await rpc<Plan>("me.deletionPlan");
  } catch (e) {
    return fail(e);
  }
  const orgs = plan.map((p) => (p.newOwner ? t("you.deleteHandsOver", { org: p.orgName, name: p.newOwner }) : t("you.deleteCloses", { org: p.orgName })));
  const run = async () => {
    // Stop this phone's notifications while the session still works (deleting ends it), then delete
    await unregisterPush();
    try {
      await rpc("me.deleteAccount");
    } catch (e) {
      onFailed?.();
      return fail(e);
    }
    await endSession({ server: false });
  };
  Alert.alert(t("you.deleteAsk"), [...orgs, t("you.deleteBody")].join("\n\n"), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("you.deleteMine"), style: "destructive", onPress: () => void run() },
  ]);
}
