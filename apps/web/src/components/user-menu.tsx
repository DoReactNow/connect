"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { InstallApp } from "./install-app";
import { StatusMenu } from "./status-menu";
import { ThemeControl } from "./theme-control";

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function UserMenu({ name, email, role, isAdmin, leadsOn, status, variant = "bar" }: { name: string; email: string; role: string; isAdmin: boolean; leadsOn: boolean; status: { status: string; text: string | null; emoji: string | null }; variant?: "bar" | "rail" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function setDensity(d: "comfortable" | "compact") {
    document.documentElement.dataset.density = d;
    save("connect.density", d);
  }

  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const opt = "rounded-md px-2 py-1 text-[13px] font-semibold text-text2 hover:bg-hover";

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={`Account menu. Your status: ${status.status}`} title={`${name} · ${status.status}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-[13px] font-bold text-on-brand">
        {initials}
        {variant === "rail" && (
          <span aria-hidden className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2 ring-surface ${status.status === "away" ? "bg-away" : status.status === "dnd" ? "bg-busy" : "bg-online"}`} />
        )}
      </button>
      {open && (
        <div className={`absolute z-30 max-h-[80vh] ${variant === "rail" ? "bottom-0 left-full ml-2" : "right-0 mt-2"} w-[280px] overflow-y-auto rounded-lg border border-border bg-raised p-3 shadow-overlay`}>
          <div className="truncate font-semibold">{name}</div>
          <div className="truncate text-[13px] text-text2">{email}</div>
          <div className="mt-1 text-[12px] font-semibold text-muted capitalize">{role}{status.text ? ` · ${status.emoji ?? ""} ${status.text}` : ""}</div>
          <div className="mt-3 border-t border-border pt-3"><StatusMenu current={status} /></div>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-border pt-3 text-[14px] font-semibold md:hidden">
            <Link href="/chat" onClick={() => setOpen(false)}>Chat</Link>
            <Link href="/tasks" onClick={() => setOpen(false)}>Tasks</Link>
            <Link href="/activity" onClick={() => setOpen(false)}>Activity</Link>
            <Link href="/" onClick={() => setOpen(false)}>Home</Link>
            <Link href="/search" onClick={() => setOpen(false)}>Search</Link>
            {["owner", "admin", "manager"].includes(role) && <Link href="/team" onClick={() => setOpen(false)}>Team</Link>}
          </div>
          <Link href="/settings/profile" onClick={() => setOpen(false)} className="mt-3 block rounded-md border-t border-border pt-3 text-[14px] font-semibold text-text hover:text-brand-text">
            My profile
          </Link>
          {leadsOn && (
            <Link href="/leads" onClick={() => setOpen(false)} className="mt-3 block rounded-md border-t border-border pt-3 text-[14px] font-semibold text-text hover:text-brand-text md:hidden">
              Leads
            </Link>
          )}
          {isAdmin && (
            <Link href="/settings" onClick={() => setOpen(false)} className="mt-3 block rounded-md border-t border-border pt-3 text-[14px] font-semibold text-text hover:text-brand-text">
              Organisation settings
            </Link>
          )}
          <InstallApp />
          <div className="mt-3 border-t border-border pt-3 text-[12px] font-semibold text-muted">Theme</div>
          <div className="mt-1"><ThemeControl /></div>
          <div className="mt-3 text-[12px] font-semibold text-muted">Density</div>
          <div className="mt-1 flex gap-1">
            <button type="button" className={opt} onClick={() => setDensity("comfortable")}>Comfortable</button>
            <button type="button" className={opt} onClick={() => setDensity("compact")}>Compact</button>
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
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
