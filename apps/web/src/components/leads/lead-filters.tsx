"use client";

import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

type Opt = { id: string; name: string };
export type LeadFilterOptions = { sources: Opt[]; teams: Opt[]; locations: Opt[]; agents: Opt[]; states: string[]; canSeeUnassigned: boolean };
export type LeadFilterValues = { source?: string; team?: string; loc?: string; agent?: string; status?: string; st?: string; from?: string; to?: string };

const KEYS = ["source", "team", "loc", "agent", "status", "st", "from", "to"] as const;

/**
 * Lead filters (Lead access, 2026-11-26): website · team · location · person · status · US state · dates.
 * Each list only has what this person may see. Changing one keeps the others (and the view / search).
 * `path` = /leads or /leads/dashboard; `keep` = other query values to keep (view, q, range…).
 */
export function LeadFilterBar({ path, keep, values, options, showStatus = true }: { path: string; keep: Record<string, string | undefined>; values: LeadFilterValues; options: LeadFilterOptions; showStatus?: boolean }) {
  const router = useRouter();
  const t = useT();
  const go = (patch: Partial<LeadFilterValues>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(keep)) if (v) p.set(k, v);
    const next = { ...values, ...patch };
    for (const k of KEYS) if (next[k]) p.set(k, next[k]!);
    const s = p.toString();
    router.push(s ? `${path}?${s}` : path);
  };
  const any = KEYS.some((k) => values[k]);
  const sel = (on: boolean) => `h-8 max-w-[160px] min-w-0 rounded-[9px] border bg-surface px-2 text-[12px] font-semibold ${on ? "border-brand text-brand-text" : "border-border2 text-text2"}`;
  const Select = ({ k, label, all, opts }: { k: keyof LeadFilterValues; label: string; all: string; opts: { v: string; l: string }[] }) =>
    opts.length ? (
      <label className="contents">
        <span className="sr-only">{label}</span>
        <select aria-label={label} value={values[k] ?? ""} onChange={(e) => go({ [k]: e.target.value || undefined })} className={sel(Boolean(values[k]))}>
          <option value="">{all}</option>
          {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
      </label>
    ) : null;
  const statuses = (["new", "contacted", "quoted", "won", "lost"] as const).map((s) => ({ v: s, l: t(`leads.status.${s}`) }));
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("leads.filters")}>
      <Select k="source" label={t("leads.website")} all={t("leads.allSites")} opts={options.sources.map((o) => ({ v: o.id, l: o.name }))} />
      <Select k="team" label={t("leads.allTeams")} all={t("leads.allTeams")} opts={options.teams.map((o) => ({ v: o.id, l: o.name }))} />
      <Select k="loc" label={t("leads.allLocations")} all={t("leads.allLocations")} opts={options.locations.map((o) => ({ v: o.id, l: o.name }))} />
      <Select k="agent" label={t("leads.allAgents")} all={t("leads.allAgents")} opts={[...(options.canSeeUnassigned ? [{ v: "none", l: t("leads.nobody") }] : []), ...options.agents.map((o) => ({ v: o.id, l: o.name }))]} />
      {showStatus && <Select k="status" label={t("leads.allStatuses")} all={t("leads.allStatuses")} opts={statuses} />}
      <Select k="st" label={t("leads.allStates")} all={t("leads.allStates")} opts={options.states.map((s) => ({ v: s, l: s }))} />
      <label className="inline-flex items-center gap-1 text-[12px] text-text2">
        {t("leads.dateFrom")}
        <input type="date" value={values.from ?? ""} max={values.to} onChange={(e) => go({ from: e.target.value || undefined })} className={`${sel(Boolean(values.from))} max-w-[130px]`} />
      </label>
      <label className="inline-flex items-center gap-1 text-[12px] text-text2">
        {t("leads.dateTo")}
        <input type="date" value={values.to ?? ""} min={values.from} onChange={(e) => go({ to: e.target.value || undefined })} className={`${sel(Boolean(values.to))} max-w-[130px]`} />
      </label>
      {any && (
        <button type="button" onClick={() => go(Object.fromEntries(KEYS.map((k) => [k, undefined])))} className="h-8 rounded-[9px] px-2 text-[12px] font-semibold text-brand-text hover:bg-hover">
          {t("leads.clearFilters")}
        </button>
      )}
    </div>
  );
}
