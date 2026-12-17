"use client";

import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";
import { useLiveSearch } from "@/lib/use-live-search";

/** Leads search box: filters the list while typing; clearing it brings the full list back. View and filters are kept. */
export function LeadSearch() {
  const t = useT();
  const s = useLiveSearch();
  return (
    <form role="search" className="relative min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); s.flush(); }}>
      <label htmlFor="q" className="sr-only">{t("leads.search")}</label>
      <Icon name="search" size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input ref={s.ref} id="q" name="q" value={s.value} autoComplete="off" placeholder={t("leads.searchPh")}
        onChange={(e) => s.change(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape" && s.value) s.clear(); }}
        onBlur={s.flush}
        className="h-9 w-full rounded-[10px] border border-border bg-well pr-8 pl-8 text-[13px] outline-none focus:border-brand" />
      {s.value && (
        <button type="button" aria-label={t("leads.clear")} onClick={s.clear}
          className="absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-text"><Icon name="x" size={14} /></button>
      )}
    </form>
  );
}
