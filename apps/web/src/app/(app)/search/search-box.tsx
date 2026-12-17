"use client";

import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";
import { useLiveSearch } from "@/lib/use-live-search";

/** The big box on the Search page: results change while typing. Esc still closes the page (EscBack), as its Close button says. */
export function SearchBox({ placeholder }: { placeholder: string }) {
  const t = useT();
  const s = useLiveSearch();
  return (
    <form role="search" className="relative flex-1" onSubmit={(e) => { e.preventDefault(); s.flush(); }}>
      <label htmlFor="sq" className="sr-only">{t("search.search")}</label>
      <Icon name="search" size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
      {/* Not type="search": there Esc also empties the box, which would search again while the page is closing */}
      <input ref={s.ref} id="sq" name="q" value={s.value} maxLength={200} autoFocus autoComplete="off" enterKeyHint="search" placeholder={placeholder}
        onChange={(e) => s.change(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") s.cancel(); }}
        onBlur={s.flush}
        className="h-12 w-full rounded-xl border-2 border-brand bg-surface pr-12 pl-11 text-[15px] outline-none ring-[3px] ring-tint" />
      {s.value && (
        <button type="button" aria-label={t("leads.clear")} onClick={s.clear}
          className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-text"><Icon name="x" size={16} /></button>
      )}
    </form>
  );
}
