"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { InstallApp } from "./install-app";
import { StatusMenu, type MyStatus } from "./status-menu";
import { StatusDot } from "./chat/chat-shell";
import { ThemeControl } from "./theme-control";
import { saveDensity } from "@/app/(app)/settings/appearance-actions";
import { useT } from "@/lib/i18n/client";
import type { NavAccess } from "@/lib/permission-gates";

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function UserMenu({ name, email, image, role, isAdmin, nav, leadsOn, status, variant = "bar" }: { name: string; email: string; image?: string | null; role: string; isAdmin: boolean; nav: NavAccess; leadsOn: boolean; status: MyStatus; variant?: "bar" | "rail" }) {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // ⌘⇧S / Ctrl+Shift+S (command-palette.tsx): open the menu with the status choices — only the copy on screen
  // (the rail's on wide screens, the top bar's on phones)
  useEffect(() => {
    const on = () => {
      if (ref.current && ref.current.offsetParent !== null) setOpen(true);
    };
    window.addEventListener("connect:set-status", on);
    return () => window.removeEventListener("connect:set-status", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function setDensity(d: "comfortable" | "compact") {
    document.documentElement.dataset.density = d;
    save("connect.density", d);
    void saveDensity(d).catch(() => {}); // same setting as Settings → Appearance, on every device
  }

  const statusLabel = (["available", "away", "busy", "dnd", "invisible"] as const).includes(status.status as "away") ? t(`nav.status.${status.status as "away"}`) : status.status;
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const opt = "rounded-md px-2 py-1 text-[13px] font-semibold text-text2 hover:bg-hover";

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={t("nav.accountMenu", { status: statusLabel })} title={`${name} · ${statusLabel}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-[13px] font-bold text-on-brand">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed-in avatar route, already small
          <img src={image} alt="" referrerPolicy="no-referrer" draggable={false} className="h-full w-full rounded-full object-cover" />
        ) : initials}
        {variant === "rail" && (
          <span aria-hidden className="absolute -right-0.5 -bottom-0.5 inline-flex"><StatusDot dot={status.status === "away" ? "idle" : status.status === "busy" ? "busy" : status.status === "dnd" ? "dnd" : status.status === "invisible" ? "invisible" : "online"} size={12} /></span>
        )}
      </button>
      {open && (
        <div className={`absolute z-30 max-h-[80vh] ${variant === "rail" ? "bottom-0 left-full ml-2" : "right-0 mt-2"} w-[280px] overflow-y-auto rounded-lg border border-border bg-raised p-3 shadow-overlay`}>
          <div className="truncate font-semibold">{name}</div>
          <div className="truncate text-[13px] text-text2">{email}</div>
          <div className="mt-1 text-[12px] font-semibold text-muted capitalize">{role}{status.text ? ` · ${status.emoji ?? ""} ${status.text}` : ""}</div>
          {status.oooLabel && <div className="mt-1 text-[12px] font-semibold text-warning">{t("nav.oooUntil", { date: status.oooLabel })}</div>}
          <div className="mt-3 border-t border-border pt-3"><StatusMenu current={status} /></div>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-border pt-3 text-[14px] font-semibold md:hidden">
            <Link href="/chat" onClick={() => setOpen(false)}>{t("nav.chat")}</Link>
            {nav.tasks && <Link href="/tasks" onClick={() => setOpen(false)}>{t("nav.tasks")}</Link>}
            <Link href="/activity" onClick={() => setOpen(false)}>{t("nav.activity")}</Link>
            <Link href="/" onClick={() => setOpen(false)}>{t("nav.home")}</Link>
            <Link href="/search" onClick={() => setOpen(false)}>{t("nav.search")}</Link>
            {nav.team && <Link href="/team" onClick={() => setOpen(false)}>{t("nav.team")}</Link>}
          </div>
          <Link href="/settings/profile" onClick={() => setOpen(false)} className="mt-3 block rounded-md border-t border-border pt-3 text-[14px] font-semibold text-text hover:text-brand-text">
            {t("nav.myProfile")}
          </Link>
          {leadsOn && (
            <Link href="/leads" onClick={() => setOpen(false)} className="mt-3 block rounded-md border-t border-border pt-3 text-[14px] font-semibold text-text hover:text-brand-text md:hidden">
              {t("nav.leads")}
            </Link>
          )}
          {isAdmin && (
            <Link href="/settings" onClick={() => setOpen(false)} className="mt-3 block rounded-md border-t border-border pt-3 text-[14px] font-semibold text-text hover:text-brand-text">
              {t("nav.orgSettings")}
            </Link>
          )}
          <InstallApp />
          <div className="mt-3 border-t border-border pt-3 text-[12px] font-semibold text-muted">{t("nav.theme")}</div>
          <div className="mt-1"><ThemeControl /></div>
          <div className="mt-3 text-[12px] font-semibold text-muted">{t("nav.density")}</div>
          <div className="mt-1 flex gap-1">
            <button type="button" className={opt} onClick={() => setDensity("comfortable")}>{t("nav.comfortable")}</button>
            <button type="button" className={opt} onClick={() => setDensity("compact")}>{t("nav.compact")}</button>
          </div>
          <button
            type="button"
            onClick={async () => {
              await authClient.signOut();
              router.replace("/sign-in");
              router.refresh();
            }}
            className="mt-3 w-full rounded-md border-t border-border px-2 pt-3 text-left text-[14px] font-semibold text-danger"
          >
            {t("nav.signOut")}
          </button>
        </div>
      )}
    </div>
  );
}
