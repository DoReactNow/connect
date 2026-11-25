"use client";

import { createContext, useContext, useMemo } from "react";
import { asLanguage, dateLocale, makeT, type Language, type TFn } from "./core";

const Ctx = createContext<Language>("en");

// The language of the page, for code outside React (toast fallbacks, confirm dialogs opened from helpers).
let current: Language = "en";
if (typeof document !== "undefined") current = asLanguage(document.documentElement.lang);

/** Mounted in the (app) layout with the language from the server. Outside it everything is English. */
export function I18nProvider({ lang, children }: { lang: Language; children: React.ReactNode }) {
  current = lang;
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

/** Client components: `const t = useT(); t("chat.newMessage")`. */
export function useT(): TFn {
  const lang = useContext(Ctx);
  return useMemo(() => makeT(lang), [lang]);
}

export const useLang = () => useContext(Ctx);
/** Intl locale for dates in client components. */
export const useDateLocale = () => dateLocale(useContext(Ctx));

/** For plain functions and event handlers that can't call a hook. */
export function tNow(...args: Parameters<TFn>): string {
  return makeT(current)(...args);
}
export const langNow = () => current;
