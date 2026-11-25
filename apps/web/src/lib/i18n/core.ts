/**
 * Connect's small interface-language layer (R2-11): English (source) and Hindi. No dependency.
 *   Strings live in parts/<area>.ts (one `en` object + one `hi` object per area) and are joined in en.ts / hi.ts.
 *   Keys are dotted paths: t("home.needsYou"), t("chat.membersCount", { count: 3 }).
 *   Variables: "{name}" in a string is replaced by vars.name. Plurals: a leaf may be { one, other } and is picked
 *   with Intl.PluralRules on vars.count (Hindi treats 0 and 1 as "one").
 * Server components: `const t = await getT()` (lib/i18n/server.ts). Client components: `const t = useT()`
 * (lib/i18n/client.tsx), or `tNow()` inside plain event handlers / helpers.
 * Never translate people's names, channel names, message content or the brand "Connect".
 */
import { en } from "./en";
import { hi } from "./hi";

export type Language = "en" | "hi";
export type Plural = { one: string; other: string };
type Leaf = string | Plural;

/** The same keys as `T`, with any wording: what every other language must provide. */
export type Shape<T> = { [K in keyof T]: T[K] extends string ? string : T[K] extends Plural ? Plural : Shape<T[K]> };

type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends Leaf ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every valid key, e.g. "home.needsYou". */
export type TKey = Paths<typeof en>;
export type TVars = Record<string, string | number | null | undefined>;
export type TFn = (key: TKey, vars?: TVars) => string;

const DICTS: Record<Language, unknown> = { en, hi };

export const asLanguage = (v: unknown): Language => (v === "hi" ? "hi" : "en");

/** Locale for Intl dates: Hindi month/day names but Western digits. */
export const dateLocale = (lang: Language) => (lang === "hi" ? "hi-IN-u-nu-latn" : "en-IN");

function lookup(dict: unknown, key: string): Leaf | undefined {
  let o: unknown = dict;
  for (const k of key.split(".")) {
    if (o && typeof o === "object") o = (o as Record<string, unknown>)[k];
    else return undefined;
  }
  return typeof o === "string" || (o && typeof o === "object" && "other" in (o as object)) ? (o as Leaf) : undefined;
}

const rules: Partial<Record<Language, Intl.PluralRules>> = {};

export function translate(lang: Language, key: string, vars?: TVars): string {
  const v = lookup(DICTS[lang], key) ?? lookup(en, key);
  if (v === undefined) return key;
  let s: string;
  if (typeof v === "string") s = v;
  else {
    const n = Number(vars?.count ?? 0);
    const pr = (rules[lang] ??= new Intl.PluralRules(lang === "hi" ? "hi-IN" : "en-IN"));
    s = pr.select(n) === "one" ? v.one : v.other;
  }
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

export function makeT(lang: Language): TFn {
  return (key, vars) => translate(lang, key, vars);
}
