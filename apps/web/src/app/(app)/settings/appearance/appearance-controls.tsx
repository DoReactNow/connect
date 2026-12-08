"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/toast";
import { useEffect, useState, useTransition } from "react";
import tokens from "@connect/tokens/tokens.json";
import { applyTheme, readTheme, type ThemePref } from "@/lib/theme";
import { saveTheme } from "../org-actions";
import { tNow, useT } from "@/lib/i18n/client";

type Pal = Record<string, string>;
const LIGHT = tokens.color.light as Pal;
const DARK = tokens.color.dark as Pal;

/** A small picture of the app in one theme (board SetAppearance → theme()). Colours come from tokens.json. */
function Preview({ c }: { c: Pal }) {
  return (
    <span className="flex h-[110px] gap-2 rounded-xl p-3" style={{ background: c.bg }}>
      <span className="w-[18px] rounded-md" style={{ background: c.surface }} />
      <span className="flex flex-1 flex-col gap-1.5 rounded-lg p-2.5" style={{ background: c.surface }}>
        <span className="h-1.5 w-3/5 rounded-[3px]" style={{ background: c.offline }} />
        <span className="h-3.5 w-[70%] self-end rounded-md" style={{ background: c.brand }} />
        <span className="h-3.5 w-[55%] rounded-md opacity-60" style={{ boxShadow: `inset 0 0 0 1px ${c.offline}` }} />
      </span>
    </span>
  );
}

/** Theme tiles: Light / Dark / System. Applies at once and is saved to the account (the phone app follows it). */
export function ThemeTiles() {
  const t = useT();
  const [pref, setPref] = useState<ThemePref>("system");
  const [, start] = useTransition();
  useEffect(() => {
    setPref(readTheme());
    const on = (e: Event) => setPref((e as CustomEvent<ThemePref>).detail);
    window.addEventListener("connect-theme", on);
    return () => window.removeEventListener("connect-theme", on);
  }, []);
  const tile = (v: ThemePref, label: string, art: React.ReactNode) => {
    const on = pref === v;
    return (
      <button
        key={v}
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => {
          applyTheme(v);
          setPref(v);
          start(() => void saveTheme(v));
        }}
        className="flex min-w-0 flex-1 flex-col gap-2.5 text-left"
      >
        <span className={`block overflow-hidden rounded-xl ${on ? "shadow-[0_0_0_2px_var(--c-brand)]" : "shadow-[0_0_0_1px_var(--c-border)]"}`}>{art}</span>
        <span className="flex items-center gap-2 text-[14px] font-semibold">
          <span aria-hidden className={`h-4 w-4 rounded-full ${on ? "shadow-[inset_0_0_0_5px_var(--c-brand)]" : "shadow-[inset_0_0_0_1.5px_var(--c-border2)]"}`} />
          {label}
        </span>
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label={t("settings.appearance.theme")} className="mt-3 flex flex-col gap-4 sm:flex-row">
      {tile("light", t("settings.appearance.light"), <Preview c={LIGHT} />)}
      {tile("dark", t("settings.appearance.dark"), <Preview c={DARK} />)}
      {tile(
        "system",
        t("settings.appearance.system"),
        <span className="relative block h-[110px]">
          <span className="absolute inset-0" style={{ clipPath: "polygon(0 0, 62% 0, 38% 100%, 0 100%)" }}><Preview c={LIGHT} /></span>
          <span className="absolute inset-0" style={{ clipPath: "polygon(62% 0, 100% 0, 100% 100%, 38% 100%)" }}><Preview c={DARK} /></span>
        </span>,
      )}
    </div>
  );
}

type Result = { ok: boolean; message?: string; error?: string };

/** Two-option segmented control that saves on change (board seg()). */
export function SaveSegment({ label, options, value, action }: { label: string; options: [string, string][]; value: string; action: (v: string) => Promise<Result> }) {
  const router = useRouter();
  const [v, setV] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => setV(value), [value]);
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span role="alert" className="text-[12px] text-danger">{error}</span>}
      <span role="radiogroup" aria-label={label} className="inline-flex gap-0.5 rounded-[10px] bg-hover p-0.5">
        {options.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={v === k}
            disabled={pending}
            onClick={() => {
              if (k === v) return;
              const before = v;
              setV(k);
              setError(null);
              start(async () => {
                const r = await action(k);
                if (!r.ok) { setV(before); setError(r.error ?? tNow("settings.form.couldntSave")); } else { toast(tNow("common.saved"), { tone: "success", duration: 2000 }); router.refresh(); }
              });
            }}
            className={`h-8 rounded-[8px] px-3 text-[13px] font-semibold whitespace-nowrap ${v === k ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`}
          >
            {l}
          </button>
        ))}
      </span>
    </span>
  );
}

/** Time zone dropdown that saves on change. */
export function SaveSelect({ id, label, options, value, action }: { id: string; label: string; options: { id: string; label: string }[]; value: string; action: (v: string) => Promise<Result> }) {
  const router = useRouter();
  const [v, setV] = useState(value);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {msg && <span role="status" className={`text-[12px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
      <select
        id={id}
        aria-label={label}
        value={v}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const before = v;
          setV(next);
          start(async () => {
            const r = await action(next);
            setMsg({ ok: r.ok, text: r.ok ? (r.message ?? tNow("settings.form.saved")) : (r.error ?? tNow("settings.form.couldntSave")) });
            if (!r.ok) setV(before);
            else router.refresh();
          });
        }}
        className="h-9 w-[300px] max-w-full rounded-[10px] border border-border2 bg-surface px-2 text-[13px]"
      >
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </span>
  );
}

/** Applies a choice to <html data-…> at once (the server saves it to the account; other devices pick it up). */
function setHtml(attr: "density" | "textSize" | "accent", v: string) {
  document.documentElement.dataset[attr] = v;
  if (attr === "density") try { localStorage.setItem("connect.density", v); } catch {} // keeps the account menu's quick toggle in step
}

/** Segmented control that previews on the page straight away (density, text size). */
export function LiveSegment({ label, attr, options, value, action }: { label: string; attr: "density" | "textSize"; options: [string, string][]; value: string; action: (v: string) => Promise<Result> }) {
  return <SaveSegment label={label} options={options} value={value} action={async (v) => { setHtml(attr, v); const r = await action(v); if (!r.ok) setHtml(attr, value); return r; }} />;
}

/** Accent colour swatches. The colours are the tokens themselves (CSS variables), so they match both themes. */
export function AccentPicker({ value, action }: { value: string; action: (v: string) => Promise<Result> }) {
  const t = useT();
  const [v, setV] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const SW: [string, string, string][] = [["indigo", t("settings.appearance.accents.indigo"), "var(--brand-600)"], ["blue", t("settings.appearance.accents.blue"), "var(--c-info)"], ["green", t("settings.appearance.accents.green"), "var(--c-success)"], ["amber", t("settings.appearance.accents.amber"), "var(--c-warning)"], ["rose", t("settings.appearance.accents.rose"), "var(--c-danger)"]];
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span role="alert" className="text-[12px] text-danger">{error}</span>}
      <span role="radiogroup" aria-label={t("settings.appearance.accent")} className="inline-flex gap-2">
        {SW.map(([k, l, c]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={v === k}
            aria-label={l}
            title={l}
            disabled={pending}
            onClick={() => {
              if (k === v) return;
              const before = v;
              setV(k);
              setHtml("accent", k);
              setError(null);
              start(async () => {
                const r = await action(k);
                if (!r.ok) { setV(before); setHtml("accent", before); setError(r.error ?? tNow("settings.form.couldntSave")); }
              });
            }}
            className={`h-7 w-7 rounded-full ${v === k ? "shadow-[0_0_0_2px_var(--c-surface),0_0_0_4px_var(--c-text)]" : "shadow-[inset_0_0_0_1px_var(--c-border2)]"}`}
            style={{ background: c }}
          />
        ))}
      </span>
    </span>
  );
}
