"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";

type Opt = { id: string; name: string };
export type LeadFilterOptions = { sources: Opt[]; teams: Opt[]; locations: Opt[]; agents: Opt[]; states: string[]; canSeeUnassigned: boolean };
export type LeadFilterValues = { source?: string; team?: string; loc?: string; agent?: string; status?: string; st?: string; from?: string; to?: string };

const KEYS = ["source", "team", "loc", "agent", "status", "st", "from", "to"] as const;
const STATUSES = ["new", "contacted", "quoted", "won", "lost"] as const;
const TZ = "Asia/Kolkata";

/** YYYY-MM-DD in India time, `daysAgo` days back. */
const dayIST = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86400000).toLocaleDateString("en-CA", { timeZone: TZ });
const PRESETS = [
  { key: "today", label: "Today", from: () => dayIST(0), to: () => dayIST(0) },
  { key: "yesterday", label: "Yesterday", from: () => dayIST(1), to: () => dayIST(1) },
  { key: "7d", label: "Last 7 days", from: () => dayIST(6), to: () => dayIST(0) },
  { key: "30d", label: "Last 30 days", from: () => dayIST(29), to: () => dayIST(0) },
] as const;
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * Lead filters (Leads inbox + dashboard): one "Filters" button that opens a panel — website, team, office, person,
 * status, US state, received date (presets or a custom range) — and the active filters as removable chips.
 * Each list only offers what this person may see (Lead access). Changes apply straight away; the view, search and
 * dashboard range are kept.
 */
export function LeadFilterBar({ path, keep, values, options, showStatus = true, showDates = true, align = "right", children }: { path: string; keep: Record<string, string | undefined>; values: LeadFilterValues; options: LeadFilterOptions; showStatus?: boolean; showDates?: boolean; align?: "left" | "right"; children?: React.ReactNode }) {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const go = (patch: Partial<LeadFilterValues>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(keep)) if (v) p.set(k, v);
    const next = { ...values, ...patch };
    for (const k of KEYS) if (next[k]) p.set(k, next[k]!);
    const s = p.toString();
    router.push(s ? `${path}?${s}` : path);
  };
  const clearAll = () => go(Object.fromEntries(KEYS.map((k) => [k, undefined])));

  const nameOf = (list: Opt[], id?: string) => list.find((o) => o.id === id)?.name ?? id ?? "";
  const preset = PRESETS.find((p) => values.from === p.from() && values.to === p.to());
  const dateLabel = !values.from && !values.to ? null : preset ? preset.label : `${values.from ? fmtDay(values.from) : "…"} – ${values.to ? fmtDay(values.to) : "…"}`;
  const chips: { key: string; label: string; clear: Partial<LeadFilterValues> }[] = [
    values.source ? { key: "source", label: nameOf(options.sources, values.source), clear: { source: undefined } } : null,
    values.team ? { key: "team", label: nameOf(options.teams, values.team), clear: { team: undefined } } : null,
    values.loc ? { key: "loc", label: nameOf(options.locations, values.loc), clear: { loc: undefined } } : null,
    values.agent ? { key: "agent", label: values.agent === "none" ? t("leads.nobody") : nameOf(options.agents, values.agent), clear: { agent: undefined } } : null,
    values.status ? { key: "status", label: t(`leads.status.${values.status}` as "leads.status.new"), clear: { status: undefined } } : null,
    values.st ? { key: "st", label: values.st, clear: { st: undefined } } : null,
    dateLabel ? { key: "date", label: dateLabel, clear: { from: undefined, to: undefined } } : null,
  ].filter((c): c is NonNullable<typeof c> => Boolean(c));

  const pill = (on: boolean) => `inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors ${on ? "bg-brand text-on-brand" : "bg-hover text-text2 hover:text-text"}`;
  const Pick = ({ label, k, opts, any }: { label: string; k: keyof LeadFilterValues; opts: { v: string; l: string }[]; any: string }) =>
    opts.length ? (
      <label className="flex flex-col gap-1">
        <span className="text-[12px] font-semibold text-text2">{label}</span>
        <span className="relative">
          <select value={values[k] ?? ""} onChange={(e) => go({ [k]: e.target.value || undefined })}
            className="h-9 w-full appearance-none rounded-[10px] border border-border2 bg-surface pr-8 pl-3 text-[13px] font-medium text-text outline-none focus:border-brand">
            <option value="">{any}</option>
            {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
          <Icon name="down" size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted" />
        </span>
      </label>
    ) : null;

  return (
    <div>
      <div className="flex items-center gap-2">
        {children /* the search box sits to the left of the button */}
        <div ref={ref} className="relative flex-none">
          <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold ${chips.length ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover hover:text-text"}`}>
            <Icon name="filter" size={15} />
            {t("leads.filters")}
            {chips.length > 0 && <span className="tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-on-brand">{chips.length}</span>}
          </button>
          {open && (
            <div role="dialog" aria-label={t("leads.filters")} className={`absolute ${align === "left" ? "left-0" : "right-0"} z-30 mt-2 w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border border-border bg-raised p-4 shadow-overlay`}>
              <div className="flex flex-col gap-3">
                {options.sources.length > 1 && (
                  <div>
                    <div className="mb-1.5 text-[12px] font-semibold text-text2">{t("leads.website")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={pill(!values.source)} onClick={() => go({ source: undefined })}>{t("leads.allSites")}</button>
                      {options.sources.map((s) => <button key={s.id} type="button" className={pill(values.source === s.id)} onClick={() => go({ source: values.source === s.id ? undefined : s.id })}>{s.name}</button>)}
                    </div>
                  </div>
                )}
                {showStatus && (
                  <div>
                    <div className="mb-1.5 text-[12px] font-semibold text-text2">{t("leads.statusLabel")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {STATUSES.map((s) => <button key={s} type="button" className={pill(values.status === s)} onClick={() => go({ status: values.status === s ? undefined : s })}>{t(`leads.status.${s}`)}</button>)}
                    </div>
                  </div>
                )}
                {showDates && (
                  <div>
                    <div className="mb-1.5 text-[12px] font-semibold text-text2">{t("leads.received")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESETS.map((p) => <button key={p.key} type="button" className={pill(preset?.key === p.key)} onClick={() => { setCustom(false); go(preset?.key === p.key ? { from: undefined, to: undefined } : { from: p.from(), to: p.to() }); }}>{p.label}</button>)}
                      <button type="button" className={pill(custom || Boolean(dateLabel && !preset))} onClick={() => setCustom((c) => !c)}>{t("leads.customDates")}</button>
                    </div>
                    {(custom || (dateLabel && !preset)) && (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1 text-[12px] font-semibold text-text2">{t("leads.dateFrom")}
                          <input type="date" value={values.from ?? ""} max={values.to} onChange={(e) => go({ from: e.target.value || undefined })} className="h-9 rounded-[10px] border border-border2 bg-surface px-2 text-[13px] font-medium text-text outline-none focus:border-brand" />
                        </label>
                        <label className="flex flex-col gap-1 text-[12px] font-semibold text-text2">{t("leads.dateTo")}
                          <input type="date" value={values.to ?? ""} min={values.from} onChange={(e) => go({ to: e.target.value || undefined })} className="h-9 rounded-[10px] border border-border2 bg-surface px-2 text-[13px] font-medium text-text outline-none focus:border-brand" />
                        </label>
                      </div>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Pick label={t("leads.team")} k="team" any={t("leads.allTeams")} opts={options.teams.map((o) => ({ v: o.id, l: o.name }))} />
                  <Pick label={t("leads.office")} k="loc" any={t("leads.allLocations")} opts={options.locations.map((o) => ({ v: o.id, l: o.name }))} />
                  <Pick label={t("leads.person")} k="agent" any={t("leads.allAgents")} opts={[...(options.canSeeUnassigned ? [{ v: "none", l: t("leads.nobody") }] : []), ...options.agents.map((o) => ({ v: o.id, l: o.name }))]} />
                  <Pick label={t("leads.usState")} k="st" any={t("leads.allStates")} opts={options.states.map((s) => ({ v: s, l: s }))} />
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                <button type="button" disabled={!chips.length} onClick={clearAll} className="text-[13px] font-semibold text-text2 hover:text-text disabled:opacity-40">{t("leads.clearFilters")}</button>
                <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-[10px] bg-brand px-4 text-[13px] font-semibold text-on-brand">{t("leads.done")}</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {chips.map((c) => (
            <span key={c.key} className="inline-flex h-7 items-center gap-1 rounded-full bg-tint pr-1 pl-2.5 text-[12px] font-semibold text-brand-text">
              {c.label}
              <button type="button" aria-label={`${t("leads.clearFilters")}: ${c.label}`} onClick={() => go(c.clear)} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-surface"><Icon name="x" size={12} /></button>
            </span>
          ))}
          {chips.length > 1 && <button type="button" onClick={clearAll} className="h-7 px-1.5 text-[12px] font-semibold text-text2 hover:text-text">{t("leads.clearAll")}</button>}
        </div>
      )}
    </div>
  );
}
