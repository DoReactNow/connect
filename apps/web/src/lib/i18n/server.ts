import "server-only";
import { cache } from "react";
import { appearanceForRequest } from "../appearance";
import { asLanguage, dateLocale, makeT, type Language, type TFn } from "./core";

/** The signed-in person's interface language (Settings → Appearance → Language). Once per request. */
export const getLang = cache(async (): Promise<Language> => asLanguage((await appearanceForRequest()).language));

/** Server components / pages: `const t = await getT(); t("home.needsYou")`. */
export const getT = cache(async (): Promise<TFn> => makeT(await getLang()));

/** Intl locale for dates on the server ("en-IN" or Hindi with Western digits). */
export const getDateLocale = async () => dateLocale(await getLang());
