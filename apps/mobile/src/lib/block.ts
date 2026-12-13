import { Alert } from "react-native";
import { rpc } from "@/lib/rpc";
import { t } from "@/lib/i18n/core";

/**
 * Block / unblock a person (App Store rule 1.2, 2026-12-13): their messages are hidden for me and we can't send each
 * other direct messages (rpc "chat.block"). `done` reloads "me", which holds the list of people I blocked.
 */
export function blockMenu(person: { userId: string; name: string }, blocked: boolean, done: () => unknown) {
  const run = (on: boolean) =>
    void rpc("chat.block", person.userId, on)
      .then(() => done())
      .catch((e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain")));
  if (blocked) return run(false);
  Alert.alert(t("block.ask", { name: person.name }), t("block.body"), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("block.block"), style: "destructive", onPress: () => run(true) },
  ]);
}
