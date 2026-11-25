"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Icon } from "./icons";
import { useT } from "@/lib/i18n/client";

function initials(name: string) {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}
type Org = { id: string; name: string; slug: string; role: string; members: number; unread: number; current: boolean };
const TONES = ["bg-info-tint text-info", "bg-success-tint text-success", "bg-warn-tint text-warning", "bg-danger-tint text-danger", "bg-tint text-brand-text"];
const tone = (id: string) => TONES[id.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
const pill = "tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] font-bold text-on-brand";

/**
 * Organisation tile (rail) / name (phone top bar) and the switcher (design p4.py → org_switcher): 320px menu with
 * member counts and unread counts per organisation, then Join / Create. The rail tile's badge counts unread
 * direct messages and mentions in your *other* organisations (this one's are on Chats).
 */
export function OrgSwitcher({ current, variant = "bar" }: { current: { id: string; name: string }; variant?: "bar" | "rail" }) {
  const router = useRouter();
  const t = useT();
  const { data: authOrgs } = authClient.useListOrganizations();
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    void fetch("/api/chat/orgs", { cache: "no-store" }).then(async (r) => r.ok && setOrgs(((await r.json()) as { orgs: Org[] }).orgs)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const i = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => { clearInterval(i); window.removeEventListener("focus", load); };
  }, [load, current.id]);
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  async function choose(id: string) {
    setOpen(false);
    if (id === current.id) return;
    await authClient.organization.setActive({ organizationId: id });
    router.refresh();
  }

  const list: Org[] = orgs ?? (authOrgs ?? []).map((o) => ({ id: o.id, name: o.name, slug: o.slug, role: "", members: 0, unread: 0, current: o.id === current.id }));
  const elsewhere = list.filter((o) => o.id !== current.id).reduce((n, o) => n + o.unread, 0);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={variant === "rail" ? `${t("nav.orgSwitchLabel", { name: current.name })}${elsewhere ? `, ${t("nav.orgUnreadElsewhere", { count: elsewhere })}` : ""}` : undefined}
        title={variant === "rail" ? current.name : undefined}
        className={variant === "rail"
          ? "relative inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand text-[14px] font-extrabold text-on-brand hover:bg-brand-hover"
          : "inline-flex h-9 items-center gap-2 rounded-md px-2 hover:bg-hover"}
      >
        {variant === "rail" ? (
          <>
            {initials(current.name)}
            {elsewhere > 0 && <span className={`${pill} absolute -top-[5px] -right-1.5 ring-2 ring-surface`}>{elsewhere > 99 ? "99+" : elsewhere}</span>}
          </>
        ) : (
          <>
            <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-md bg-tint text-[12px] font-bold text-brand-text">
              {initials(current.name)}
              {elsewhere > 0 && <span aria-hidden className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-surface" />}
            </span>
            <span className="max-w-[160px] truncate text-[14px] font-semibold">{current.name}</span>
            <Icon name="down" size={14} strokeWidth={2} className="text-muted" />
          </>
        )}
      </button>
      {open && (
        <div role="menu" aria-label={t("nav.switchOrg")} className={`absolute z-40 w-[320px] max-w-[calc(100vw-24px)] rounded-2xl border border-border bg-surface p-2 shadow-overlay dark:bg-raised ${variant === "rail" ? "top-0 left-full ml-2" : "left-0 mt-2"}`}>
          <div className="px-2.5 pt-2 pb-1.5 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{t("nav.yourOrgs")}</div>
          {list.map((o) => {
            const cur = o.id === current.id;
            return (
              <button key={o.id} type="button" role="menuitemradio" aria-checked={cur} onClick={() => choose(o.id)}
                className={`flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left ${cur ? "bg-tint" : "hover:bg-hover"}`}>
                <span className={`inline-flex h-9 w-9 flex-none items-center justify-center rounded-[10px] text-[13px] font-extrabold ${cur ? "bg-brand text-on-brand" : tone(o.id)}`}>{initials(o.name)}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-bold text-text">{o.name}</span>
                  <span className="tnum truncate text-[12px] text-text2">{o.slug}{o.members ? ` · ${t("nav.members", { count: o.members })}` : ""}</span>
                </span>
                {!cur && o.unread > 0 && <span className={pill} aria-label={t("nav.unread", { count: o.unread })}>{o.unread > 99 ? "99+" : o.unread}</span>}
                {cur && <Icon name="check" size={16} strokeWidth={2} className="text-brand-text" />}
              </button>
            );
          })}
          <div role="separator" className="my-1.5 h-px bg-border" />
          <Link href="/create-organisation" role="menuitem" onClick={() => setOpen(false)} className="flex h-[38px] w-full items-center gap-3 rounded-[10px] px-2.5 text-[14px] text-text hover:bg-hover">
            <Icon name="userplus" size={17} className="text-text2" />{t("nav.joinOrg")}
          </Link>
          <Link href="/create-organisation" role="menuitem" onClick={() => setOpen(false)} className="flex h-[38px] w-full items-center gap-3 rounded-[10px] px-2.5 text-[14px] text-text hover:bg-hover">
            <Icon name="plus" size={17} className="text-text2" />{t("nav.createOrgShort")}
          </Link>
        </div>
      )}
    </div>
  );
}
