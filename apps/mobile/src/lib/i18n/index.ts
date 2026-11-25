import { useMemo } from "react";
import { useMe } from "../me";
import { makeT, type Lang } from "./core";

export * from "./core";

/**
 * Translations in a component: const t = useT(); t("chats.title"). Follows the language saved on the account
 * (/api/m/me → language); before the server answers, the copy of "me" saved on the phone. Default English.
 */
export function useT() {
  const { me } = useMe();
  const lang: Lang = me?.language === "hi" ? "hi" : "en";
  return useMemo(() => makeT(lang), [lang]);
}
