import { en } from "./en";
import { hi } from "./hi";

/**
 * Tiny translations, no library: en.ts holds the English text by area, hi.ts the same keys in Hindi (TypeScript
 * makes hi.ts cover every key). t("chats.title"), t("chat.members", { count: 3 }) — {name} fills in a value, and an
 * entry shaped { one, other } picks by `count`.
 */
export type Lang = "en" | "hi";
export const LANGS: Lang[] = ["en", "hi"];
/** Each language in its own words (the Language sheet shows these, never translated). */
export const LANG_NAME: Record<Lang, string> = { en: "English", hi: "हिन्दी" };

type Plural = { one: string; other: string };
type Leaf = string | Plural;
/** "tabs.home" | "chat.members" | … — every path to a string (or plural) in en.ts. */
type Paths<T> = { [K in keyof T & string]: T[K] extends Leaf ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
export type TKey = Paths<typeof en>;
export type TVars = Record<string, string | number | null | undefined>;

const DICTS: Record<Lang, unknown> = { en, hi };

// The language of the signed-in person (MeProvider sets it before the screens render). Sign-in screens stay English.
let current: Lang = "en";
export function setLanguage(l: unknown) {
  current = l === "hi" ? "hi" : "en";
}
export const currentLanguage = () => current;
/** Locale for Intl dates: Hindi month / day names, ordinary 0–9 digits. */
export const localeOf = (l: Lang = current) => (l === "hi" ? "hi-IN" : "en-IN");
/** Extra Intl options for that locale (keeps Latin digits in Hindi). */
export const intlExtra = (l: Lang = current): Intl.DateTimeFormatOptions => (l === "hi" ? { numberingSystem: "latn" } : {});

function lookup(lang: Lang, key: string): Leaf | undefined {
  let v: unknown = DICTS[lang];
  for (const part of key.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[part] : undefined;
  return typeof v === "string" || (v && typeof v === "object" && "other" in v) ? (v as Leaf) : undefined;
}

// The app's name in the texts below ("JD Connect"); Android shows "Connect" (lib/brand.ts, Google Play naming rule).
let brandName = "JD Connect";
export function setBrandName(name: string) {
  brandName = name;
}
const branded = (s: string) => (brandName === "JD Connect" ? s : s.replace(/JD Connect/g, brandName));

export function translate(lang: Lang, key: TKey, vars?: TVars): string {
  const leaf = lookup(lang, key) ?? lookup("en", key) ?? key;
  let s: string;
  if (typeof leaf === "string") s = leaf;
  else {
    const n = Number(vars?.count ?? 0);
    // Hindi treats 0 and 1 as singular; English only 1
    s = (lang === "hi" ? n === 0 || n === 1 : n === 1) ? leaf.one : leaf.other;
  }
  s = branded(s);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] == null ? m : String(vars[k]))) : s;
}

/** For code outside components (Alert titles in lib/ files): uses the current language. */
export const t = (key: TKey, vars?: TVars) => translate(current, key, vars);

export type TFn = ((key: TKey, vars?: TVars) => string) & { lang: Lang; locale: string };
export function makeT(lang: Lang): TFn {
  const f = ((key: TKey, vars?: TVars) => translate(lang, key, vars)) as TFn;
  f.lang = lang;
  f.locale = localeOf(lang);
  return f;
}
