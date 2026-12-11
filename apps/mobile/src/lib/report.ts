import { Alert } from "react-native";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { t } from "@/lib/i18n/core";

/**
 * Report a message or a person (App Store / Google Play rules for chat apps, 2026-12-12): pick a reason, the server
 * notifies the company's owners/admins and emails support (rpc "chat.report", same as the website).
 */
export function reportMenu(target: { messageId: string } | { userId: string; name: string }) {
  const send = (reason: string) =>
    void rpc("chat.report", { ...("messageId" in target ? { messageId: target.messageId } : { userId: target.userId }), reason })
      .then(() => Alert.alert(t("report.sent"), t("report.sentBody")))
      .catch((e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain")));
  const title = "messageId" in target ? t("report.whyMessage") : t("report.whyPerson", { name: target.name });
  showSheet(
    title,
    (["spam", "harassment", "inappropriate", "other"] as const).map((r) => ({ label: t(`report.${r}`), icon: "flag" as const, onPress: () => send(r) })),
  );
}
