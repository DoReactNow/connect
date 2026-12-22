export type ThemePref = "system" | "light" | "dark";
/**
 * Light is the default (Amit 2026-12-22); Dark and System only when the person picks them. The key is "v2" because the
 * old one was filled with "system" for everybody, chosen or not. An old "light" / "dark" was a real choice: kept.
 */
const KEY = "connect.theme.v2";
const OLD_KEY = "connect.theme";

const systemDark = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;

export function readTheme(): ThemePref {
  try {
    const t = localStorage.getItem(KEY);
    if (t === "light" || t === "dark" || t === "system") return t;
    return localStorage.getItem(OLD_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

let mq: MediaQueryList | null = null;
const onSystemChange = () => {
  if (readTheme() === "system") document.documentElement.dataset.theme = systemDark() ? "dark" : "light";
};

/** Apply now, remember in this browser, and follow the computer's setting when "system". */
export function applyTheme(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {}
  document.documentElement.dataset.theme = pref === "system" ? (systemDark() ? "dark" : "light") : pref;
  if (!mq && typeof window !== "undefined" && window.matchMedia) {
    mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", onSystemChange);
  }
  window.dispatchEvent(new CustomEvent("connect-theme", { detail: pref }));
}

/** Runs before first paint (in <head>) so there's no flash of the wrong colours. */
export const themeBootScript = `try{var t=localStorage.getItem("${KEY}");if(!t)t=localStorage.getItem("${OLD_KEY}")==="dark"?"dark":"light";if(t==="system")t=(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";if(t!=="dark")t="light";document.documentElement.dataset.theme=t;var d=localStorage.getItem("connect.density");if(d)document.documentElement.dataset.density=d}catch(e){}`;
