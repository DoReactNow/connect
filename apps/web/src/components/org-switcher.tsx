"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";

function initials(name: string) {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

export function OrgSwitcher({ current, variant = "bar" }: { current: { id: string; name: string }; variant?: "bar" | "rail" }) {
  const router = useRouter();
  const { data: orgs } = authClient.useListOrganizations();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  async function choose(id: string) {
    setOpen(false);
    if (id === current.id) return;
    await authClient.organization.setActive({ organizationId: id });
    router.refresh();
  }

  const many = true; // always opens: switch organisation or create a new one (Phase 6)

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => many && setOpen((o) => !o)}
        aria-haspopup={many ? "listbox" : undefined}
        aria-expanded={many ? open : undefined}
        aria-label={variant === "rail" ? `Switch organisation: ${current.name}` : undefined}
        title={variant === "rail" ? current.name : undefined}
        className={variant === "rail"
          ? "inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand text-[14px] font-extrabold text-on-brand hover:bg-brand-hover"
          : `inline-flex h-9 items-center gap-2 rounded-md px-2 ${many ? "hover:bg-hover" : "cursor-default"}`}
      >
        {variant === "rail" ? (
          initials(current.name)
        ) : (
          <>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-tint text-[12px] font-bold text-brand-text">{initials(current.name)}</span>
            <span className="max-w-[160px] truncate text-[14px] font-semibold">{current.name}</span>
            {many && <span aria-hidden className="text-muted">▾</span>}
          </>
        )}
      </button>
      {open && orgs && (
        <ul role="listbox" className={`absolute z-30 w-[260px] ${variant === "rail" ? "top-0 left-full ml-2" : "left-0 mt-2"} rounded-lg border border-border bg-raised p-1 shadow-overlay`}>
          <li className="px-3 py-2 text-[12px] font-semibold text-muted">Switch organisation</li>
          {orgs.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                role="option"
                aria-selected={o.id === current.id}
                onClick={() => choose(o.id)}
                className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[14px] hover:bg-hover ${o.id === current.id ? "bg-tint" : ""}`}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-tint text-[11px] font-bold text-brand-text">{initials(o.name)}</span>
                <span className="flex-1 truncate">{o.name}</span>
                {o.id === current.id && <span className="text-brand-text">✓</span>}
              </button>
            </li>
          ))}
          <li role="separator" className="my-1 h-px bg-border" />
          <li>
            <Link href="/create-organisation" onClick={() => setOpen(false)} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[14px] hover:bg-hover">
              <span aria-hidden className="inline-flex h-6 w-6 items-center justify-center rounded bg-well text-[14px] font-bold text-text2">+</span>
              <span className="flex-1">Create organisation</span>
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}
