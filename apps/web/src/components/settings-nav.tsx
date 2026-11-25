"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "./icons";
import { useT } from "@/lib/i18n/client";

export type SettingsGroup = { label: string; items: { href: string; label: string; icon: IconName }[] };

/** Settings sidebar from the design boards (design/generator/p5.py → settings): title, search, grouped links. */
export function SettingsNav({ groups }: { groups: SettingsGroup[] }) {
  const path = usePathname();
  const t = useT();
  const [q, setQ] = useState("");
  const ql = q.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => !ql || i.label.toLowerCase().includes(ql) || g.label.toLowerCase().includes(ql)) })).filter((g) => g.items.length);
  const isOn = (href: string) => (href === "/settings" ? path === "/settings" : path === href || path.startsWith(href + "/"));
  return (
    <>
      <nav aria-label={t("settings.title")} className="hidden min-h-0 w-[220px] flex-none lg:w-[248px] xl:w-[280px] overflow-y-auto rounded-2xl border border-border bg-surface px-2.5 py-3.5 md:block">
        <h2 className="px-2.5 pt-0.5 pb-1 text-[18px] leading-6 font-bold">{t("settings.title")}</h2>
        <div className="mt-2 px-0.5">
          <label htmlFor="settings-search" className="sr-only">{t("settings.search")}</label>
          <input id="settings-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("settings.search")} className="h-[34px] w-full rounded-[10px] border border-border bg-well px-2.5 text-[13px] outline-none focus:border-brand" />
        </div>
        {shown.map((g) => (
          <div key={g.label}>
            <div className="px-2.5 pt-4 pb-1 text-[11px] font-bold tracking-[.05em] text-text2 uppercase">{g.label}</div>
            {g.items.map((i) => {
              const on = isOn(i.href);
              return (
                <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
                  className={`flex h-[34px] items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] ${on ? "bg-tint font-bold text-brand-text" : "font-medium text-text hover:bg-hover"}`}>
                  <Icon name={i.icon} size={16} className={`flex-none ${on ? "text-brand-text" : "text-text2"}`} /><span className="truncate">{i.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
        {!shown.length && <p className="px-2.5 pt-4 text-[13px] text-muted">{t("settings.noMatch")}</p>}
      </nav>
      {/* Phones: the sidebar becomes a scrolling row of links */}
      <nav aria-label={t("settings.title")} className="flex flex-none gap-1.5 overflow-x-auto border-b border-border bg-surface px-3 py-2 md:hidden">
        {groups.flatMap((g) => g.items).map((i) => (
          <Link key={i.href} href={i.href} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${isOn(i.href) ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)]"}`}>
            <Icon name={i.icon} size={14} />{i.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
