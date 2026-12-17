"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";

const WAIT_MS = 250;

/** Leads search box: filters the list while typing; clearing it brings the full list back. View and filters are kept. */
export function LeadSearch() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const t = useT();
  const [value, setValue] = useState(params.get("q") ?? "");
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  // The address changed some other way (Leads in the rail, Back): show what is really being searched.
  // Never while the person is in the box, or a slow answer would overwrite what they are typing.
  useEffect(() => {
    if (document.activeElement !== input.current) setValue(params.get("q") ?? "");
  }, [params]);

  const search = (text: string) => {
    stop();
    const p = new URLSearchParams(window.location.search);
    const q = text.trim();
    if (q) p.set("q", q);
    else p.delete("q");
    const s = p.toString();
    // replace, not push: Back should leave the search, not step through every letter
    router.replace(s ? `${path}?${s}` : path, { scroll: false });
  };
  const change = (text: string) => {
    setValue(text);
    stop();
    if (!text.trim()) search("");
    else timer.current = setTimeout(() => search(text), WAIT_MS);
  };

  return (
    <form role="search" className="relative min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); search(value); }}>
      <label htmlFor="q" className="sr-only">{t("leads.search")}</label>
      <Icon name="search" size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input ref={input} id="q" name="q" value={value} autoComplete="off" placeholder={t("leads.searchPh")}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape" && value) change(""); }}
        onBlur={() => { if (timer.current) search(value); }}
        className="h-9 w-full rounded-[10px] border border-border bg-well pr-8 pl-8 text-[13px] outline-none focus:border-brand" />
      {value && (
        <button type="button" aria-label={t("leads.clear")} onClick={() => { change(""); input.current?.focus(); }}
          className="absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-text"><Icon name="x" size={14} /></button>
      )}
    </form>
  );
}
