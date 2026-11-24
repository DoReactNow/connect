"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";

type Opt = { id: string; label: string };
type SP = Record<string, string | undefined>;

const DATES: Opt[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
];

/**
 * Filter chips for search results (design p2.py → results): From, In, Date, Has, Mentions me, then the result
 * count and the sort ("Most relevant" / "Newest first"). Each choice reloads the page with new URL filters.
 */
export function SearchFilters({ sp, people, convs, meId, summary }: { sp: SP; people: Opt[]; convs: Opt[]; meId: string; summary: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState<null | "from" | "in" | "date" | "has" | "sort">(null);
  const [filter, setFilter] = useState("");
  const [after, setAfter] = useState(sp.after ?? "");
  const [before, setBefore] = useState(sp.before ?? "");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setFilter("");
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const go = (patch: SP) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v);
    setOpen(null);
    router.push(`/search?${p.toString()}`);
  };
  const fromName = sp.from ? (sp.from === meId ? "me" : people.find((p) => p.id === sp.from)?.label) : null;
  const inName = sp.in ? convs.find((c) => c.id === sp.in)?.label : null;
  const dateName = sp.date ? DATES.find((d) => d.id === sp.date)?.label : sp.after || sp.before ? [sp.after && `from ${sp.after}`, sp.before && `to ${sp.before}`].filter(Boolean).join(" ") : null;
  const hasName = sp.has === "file" ? "a file" : null;

  const chipCls = (on: boolean) =>
    `inline-flex h-8 items-center gap-1.5 rounded-full text-[13px] font-semibold ${on ? "bg-tint pr-2 pl-3 text-brand-text" : "bg-surface pr-2.5 pl-3 text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`;
  const chip = (key: "from" | "in" | "date" | "has", label: string, value: string | null | undefined, clear: SP) => (
    <span className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)} className={chipCls(Boolean(value))}>
        {value ? `${label}: ${value}` : label}
        {value ? (
          <span role="button" tabIndex={0} aria-label={`Clear ${label} filter`} onClick={(e) => { e.stopPropagation(); go(clear); }} onKeyDown={(e) => e.key === "Enter" && (e.stopPropagation(), go(clear))} className="inline-flex rounded-full hover:bg-surface">
            <Icon name="x" size={14} strokeWidth={2} />
          </span>
        ) : (
          <Icon name="down" size={14} strokeWidth={2} />
        )}
      </button>
      {open === key && <div className="absolute top-full left-0 z-30 mt-1.5 w-[280px] rounded-xl border border-border bg-raised p-1.5 shadow-overlay">{menu(key)}</div>}
    </span>
  );
  const pickList = (opts: Opt[], onPick: (id: string) => void, placeholder: string) => {
    const shown = opts.filter((o) => o.label.toLowerCase().includes(filter.toLowerCase())).slice(0, 40);
    return (
      <>
        <input autoFocus value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={placeholder} aria-label={placeholder}
          className="mb-1 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] outline-none focus:border-brand" />
        <ul role="listbox" className="max-h-[260px] overflow-y-auto">
          {shown.map((o) => (
            <li key={o.id}>
              <button type="button" role="option" aria-selected={false} onClick={() => onPick(o.id)} className="flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
                <span className="truncate">{o.label}</span>
              </button>
            </li>
          ))}
          {!shown.length && <li className="px-2.5 py-2 text-[13px] text-muted">No match.</li>}
        </ul>
      </>
    );
  };
  const option = (label: string, on: boolean, onClick: () => void) => (
    <button type="button" role="option" aria-selected={on} onClick={onClick} className={`flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-left text-[13px] font-semibold hover:bg-hover ${on ? "text-brand-text" : "text-text"}`}>
      {label}{on && <Icon name="check" size={15} strokeWidth={2} />}
    </button>
  );
  function menu(key: "from" | "in" | "date" | "has") {
    if (key === "from") return pickList([{ id: meId, label: "Me" }, ...people.filter((p) => p.id !== meId)], (id) => go({ from: id }), "Find a person");
    if (key === "in") return pickList(convs, (id) => go({ in: id }), "Find a channel or conversation");
    if (key === "has") return <div role="listbox">{option("A file", sp.has === "file", () => go({ has: sp.has === "file" ? "" : "file" }))}</div>;
    return (
      <div>
        <div role="listbox">
          {option("Any time", !sp.date && !sp.after && !sp.before, () => go({ date: "", after: "", before: "" }))}
          {DATES.map((d) => option(d.label, sp.date === d.id, () => go({ date: d.id, after: "", before: "" })))}
        </div>
        <div className="mt-1 border-t border-border px-1 pt-2 pb-1">
          <div className="mb-1.5 text-[12px] font-semibold text-text2">Between dates</div>
          <div className="flex items-center gap-1.5">
            <input type="date" aria-label="After" value={after} onChange={(e) => setAfter(e.target.value)} className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-[12px]" />
            <input type="date" aria-label="Before" value={before} onChange={(e) => setBefore(e.target.value)} className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-[12px]" />
          </div>
          <button type="button" onClick={() => go({ date: "", after, before })} disabled={!after && !before} className="mt-2 h-8 w-full rounded-lg bg-brand text-[12px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50">Apply dates</button>
        </div>
      </div>
    );
  }
  const relevant = sp.sort !== "new";
  return (
    <div ref={ref} role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      {chip("from", "From", fromName, { from: "" })}
      {chip("in", "In", inName, { in: "" })}
      {chip("date", "Date", dateName, { date: "", after: "", before: "" })}
      {chip("has", "Has", hasName, { has: "" })}
      <button type="button" aria-pressed={sp.mentions === "me"} onClick={() => go({ mentions: sp.mentions === "me" ? "" : "me" })} className={chipCls(sp.mentions === "me")}>
        <Icon name="at" size={14} strokeWidth={2} />Mentions me
      </button>
      <span className="flex-1" />
      {summary && <span className="tnum text-[13px] text-text2">{summary}</span>}
      <span className="relative">
        <button type="button" aria-haspopup="listbox" aria-expanded={open === "sort"} onClick={() => setOpen(open === "sort" ? null : "sort")} className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[13px] font-semibold text-text hover:bg-hover">
          {relevant ? "Most relevant" : "Newest first"}<Icon name="down" size={14} strokeWidth={2} />
        </button>
        {open === "sort" && (
          <div role="listbox" className="absolute top-full right-0 z-30 mt-1.5 w-[180px] rounded-xl border border-border bg-raised p-1.5 shadow-overlay">
            {option("Most relevant", relevant, () => go({ sort: "" }))}
            {option("Newest first", !relevant, () => go({ sort: "new" }))}
          </div>
        )}
      </span>
    </div>
  );
}
