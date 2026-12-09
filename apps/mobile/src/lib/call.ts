import { Alert, Linking, Platform } from "react-native";
import { showSheet } from "./sheet";
import { t } from "./i18n/core";

/**
 * Call a customer (decision 4): offer RingCentral when it's installed, the phone's dialer, and — on Android — the
 * system chooser so any other calling app can be picked. Calls `after` once the person comes back, to log the call.
 */
export async function callNumber(phone: string, after?: () => void) {
  const num = phone.replace(/[^\d+]/g, "");
  const rc = `rcmobile://call?number=${encodeURIComponent(num)}`;
  const hasRc = await Linking.canOpenURL(rc).catch(() => false);
  const open = async (url: string) => {
    try {
      await Linking.openURL(url);
      after?.();
    } catch {
      Alert.alert(t("lead.couldntCall"), t("lead.noCallApp"));
    }
  };
  const options: { label: string; url: string }[] = [];
  // Only when it's installed (QA 2026-12-10). Android needs the rcmobile scheme in <queries> to be able to tell
  // (app.json → android.intentFilters isn't it; see plugins/withAndroidQueries.js) — older builds without it simply
  // don't offer RingCentral; the system chooser ("Other calling app") still reaches it.
  if (hasRc) options.push({ label: "RingCentral", url: rc });
  options.push({ label: Platform.OS === "ios" ? t("lead.phoneApp") : t("lead.phoneOther"), url: `tel:${num}` });
  if (options.length === 1) return open(options[0]!.url);
  showSheet(t("lead.callWith", { phone }),
 options.map((o) => ({ label: o.label, icon: "call" as const, onPress: () => void open(o.url) })));
}
