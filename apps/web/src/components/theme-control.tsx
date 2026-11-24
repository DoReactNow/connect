"use client";

import { useEffect, useState, useTransition } from "react";
import { saveTheme } from "@/app/(app)/settings/org-actions";
import { applyTheme, readTheme, type ThemePref } from "@/lib/theme";

const OPTIONS: [ThemePref, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];

/** Light / Dark / System switch — applies at once and is saved to the account (follows you to the phone app). */
export function ThemeControl({ size = "sm" }: { size?: "sm" | "md" }) {
  const [pref, setPref] = useState<ThemePref>("system");
  const [, start] = useTransition();
  useEffect(() => {
    setPref(readTheme());
    const on = (e: Event) => setPref((e as CustomEvent<ThemePref>).detail);
    window.addEventListener("connect-theme", on);
    return () => window.removeEventListener("connect-theme", on);
  }, []);
  const pad = size === "md" ? "px-3 py-1.5 text-[14px]" : "px-2 py-1 text-[13px]";
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-md bg-well p-0.5 shadow-[inset_0_0_0_1px_var(--c-border)]">
      {OPTIONS.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={pref === v}
          onClick={() => {
            applyTheme(v);
            setPref(v);
            start(() => void saveTheme(v));
          }}
          className={`rounded ${pad} font-semibold ${pref === v ? "bg-surface text-text shadow-[0_1px_2px_rgba(0,0,0,.12)]" : "text-text2 hover:text-text"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Keeps this browser in step with the choice saved on the account (e.g. changed on the phone). */
export function ThemeSync({ saved }: { saved: ThemePref }) {
  useEffect(() => {
    applyTheme(saved); // also starts following the computer's setting when "system"
  }, [saved]);
  return null;
}
