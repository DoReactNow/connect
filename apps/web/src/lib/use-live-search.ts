"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const WAIT_MS = 250;

/**
 * A search box that searches while typing, with the text kept in the page address as ?q=.
 * Everything else in the address (tab, filters) is kept. Clearing the box searches for nothing straight away.
 */
export function useLiveSearch() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get("q") ?? "");
  const ref = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Typed, but not in the address yet. */
  const wanted = useRef<string | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const search = useCallback((text: string) => {
    stop();
    const p = new URLSearchParams(window.location.search);
    const q = text.trim();
    wanted.current = q === (p.get("q") ?? "") ? null : q;
    if (q) p.set("q", q);
    else p.delete("q");
    const s = p.toString();
    // replace, not push: Back should leave the search, not step through every letter
    router.replace(s ? `${path}?${s}` : path, { scroll: false });
  }, [path, router, stop]);

  useEffect(() => {
    const q = params.get("q") ?? "";
    if (wanted.current === q) wanted.current = null;
    if (wanted.current !== null) {
      // Still typing: leave the box alone, a slow answer must not overwrite it.
      // Already left the box (a tab or filter was clicked before the last letters were searched): search them there too.
      if (document.activeElement !== ref.current) search(wanted.current);
      return;
    }
    // The address changed some other way (menu, Back): show what is really being searched
    setValue((v) => (v.trim() === q ? v : q));
  }, [params, search]);

  const change = (text: string) => {
    setValue(text);
    stop();
    wanted.current = text.trim();
    if (!text.trim()) search("");
    else timer.current = setTimeout(() => search(text), WAIT_MS);
  };

  return {
    ref,
    value,
    change,
    /** Enter, or leaving the box: don't wait. */
    flush: () => { if (timer.current) search(value); },
    /** Drop letters not searched yet (the page is being closed). */
    cancel: () => { stop(); wanted.current = null; },
    clear: () => { change(""); ref.current?.focus(); },
  };
}
