"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Pill } from "@/components/settings-ui";
import { btn, fieldBase } from "@/components/ui";

export type AppCard = { mark: string; tone: string; name: string; blurb: string; category: string; state: "installed" | "add" | "soon"; href?: string };

/** Board SetIntegrations → Directory: search, category chips, logo tiles with Installed / Add. */
export function Directory({ apps }: { apps: AppCard[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const cats = ["All", ...[...new Set(apps.map((a) => a.category))]];
  const ql = q.trim().toLowerCase();
  const shown = apps.filter((a) => (cat === "All" || a.category === cat) && (!ql || `${a.name} ${a.blurb}`.toLowerCase().includes(ql)));
  return (
    <>
      <div className="mb-3.5 flex flex-wrap gap-2">
        <div className="relative flex min-w-[200px] flex-1 items-center">
          <Icon name="search" size={15} className="absolute left-2.5 text-muted" />
          <label htmlFor="app-search" className="sr-only">Search apps</label>
          <input id="app-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps" className={`${fieldBase} h-[38px] w-full pl-8 text-[13px]`} />
        </div>
        <div role="group" aria-label="Category" className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={`h-[38px] rounded-full px-3 text-[13px] font-semibold ${cat === c ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`}>{c}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => (
          <article key={a.name} className="flex flex-col gap-2.5 rounded-[14px] border border-border bg-surface p-4">
            <div className="flex items-center gap-2.5">
              <span aria-hidden className={`flex h-10 w-10 flex-none items-center justify-center rounded-[11px] text-[13px] font-extrabold ${a.tone}`}>{a.mark}</span>
              <strong className="min-w-0 flex-1 truncate text-[15px]">{a.name}</strong>
              <span className="text-[11px] font-semibold text-muted">{a.category}</span>
            </div>
            <p className="flex-1 text-[13px] leading-[19px] text-text2">{a.blurb}</p>
            <div className="flex items-center justify-end gap-2">
              {a.state === "installed" ? (
                <>
                  <Link href={a.href!} className="text-[12px] font-semibold text-brand-text hover:underline">Manage</Link>
                  <Pill tone="success" small><Icon name="check" size={11} strokeWidth={3} />Installed</Pill>
                </>
              ) : a.state === "add" ? (
                <Link href={a.href!} className={`${btn.secondary} h-[30px] gap-1 px-2.5 text-[12px]`}><Icon name="plus" size={14} />Add</Link>
              ) : (
                <Pill small>Coming soon</Pill>
              )}
            </div>
          </article>
        ))}
        {shown.length === 0 && <p className="text-[13px] text-muted">No apps match.</p>}
      </div>
    </>
  );
}
