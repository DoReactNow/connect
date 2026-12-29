"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { btn } from "@/components/ui";

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const input = "h-9 rounded-[10px] border border-border2 bg-surface px-2 text-[13px] font-medium text-text outline-none focus:border-brand";

/** Lead dashboard period: any dates. Leaving one side empty means "from the start" or "until now". */
export function CustomDates({ from, to, keep, on }: { from?: string; to?: string; keep: string; on: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [a, setA] = useState(from ?? "");
  const [b, setB] = useState(to ?? "");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const label = !on ? "Custom dates" : from && to ? `${day(from)} – ${day(to)}` : from ? `From ${day(from)}` : `Until ${day(to!)}`;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="dialog" aria-current={on ? "true" : undefined} onClick={() => setOpen(!open)}
        className={`inline-flex h-8 items-center rounded-[8px] px-3 text-[13px] font-semibold ${on ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`}>{label}</button>
      {open && (
        <form role="dialog" aria-label="Custom dates" className="absolute right-0 z-30 mt-2 flex w-[320px] max-w-[calc(100vw-32px)] flex-col gap-3 rounded-2xl border border-border bg-raised p-4 shadow-overlay"
          onSubmit={(e) => { e.preventDefault(); setOpen(false); router.push(`/leads/dashboard?range=custom${a ? `&from=${a}` : ""}${b ? `&to=${b}` : ""}${keep}`); }}>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex min-w-0 flex-col gap-1 text-[12px] font-semibold text-text2">From<input type="date" name="from" value={a} max={b || undefined} onChange={(e) => setA(e.target.value)} className={input} /></label>
            <label className="flex min-w-0 flex-col gap-1 text-[12px] font-semibold text-text2">To<input type="date" name="to" value={b} min={a || undefined} onChange={(e) => setB(e.target.value)} className={input} /></label>
          </div>
          <button disabled={!a && !b} className={`${btn.primary} h-9 text-[13px]`}>Show these dates</button>
        </form>
      )}
    </div>
  );
}
