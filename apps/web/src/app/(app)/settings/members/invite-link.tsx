"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { Switch } from "@/components/switch";
import { btn, field } from "@/components/ui";
import { inviteLinkAction, type InviteLinkState } from "../people-actions";
import { confirmDialog } from "@/components/dialog";
import { useT } from "@/lib/i18n/client";

/**
 * Reusable invite link (/join/<token>). Off until an admin turns it on. `compact` = the create-organisation wizard
 * (design OrgWizard3 "Or share a link"); the full version (Members → Invite people) also has Reset and allowed domains.
 */
export function InviteLinkPanel({ initial, compact }: { initial: InviteLinkState; compact?: boolean }) {
  const t = useT();
  const [link, setLink] = useState(initial);
  const [domains, setDomains] = useState(initial.domains.join(", "));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const on = Boolean(link.url);

  const run = (op: Parameters<typeof inviteLinkAction>[0]) =>
    start(async () => {
      setMsg(null);
      const r = await inviteLinkAction(op);
      if (r.ok) {
        setLink(r.link);
        setDomains(r.link.domains.join(", "));
        setCopied(false);
        setMsg({ ok: true, text: r.message });
      } else setMsg({ ok: false, text: r.error });
    });
  const copy = async () => {
    if (!link.url) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      setMsg({ ok: false, text: t("admin.link.copyFailed") });
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <span className="flex-1 text-[13px] font-semibold">{compact ? t("admin.link.orShare") : t("admin.link.inviteLink")}</span>
        <Switch checked={on} disabled={pending} label={t("admin.link.inviteLink")} onChange={(next) => run(next ? "enable" : "disable")} />
      </div>
      {on ? (
        <>
          <div className="flex gap-2">
            <input readOnly value={link.url!} aria-label={t("admin.link.inviteLink")} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 truncate rounded-md border border-border bg-well px-3 text-[13px] text-text2" />
            <button type="button" onClick={copy} className={`${btn.secondary} h-10 shrink-0 px-3.5 text-[13px]`}>
              <Icon name="link" size={16} />
              {copied ? t("common.copied") : t("admin.link.copyLink")}
            </button>
          </div>
          <span className="text-[12px] text-text2">
            {link.domains.length ? t("admin.link.joinDomains", { domains: link.domains.map((d) => `@${d}`).join(", ") }) : t("admin.link.joinAnyone")}
            {compact && ` ${t("admin.link.compactHint")}`}
          </span>
          {!compact && (
            <>
              <label htmlFor="link-domains" className="mt-2 text-[13px] font-semibold">{t("admin.link.onlyDomains")}</label>
              <div className="flex gap-2">
                <input id="link-domains" value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="company.com, company.in" className={`${field} h-10 min-w-0 flex-1 text-sm`} />
                <button type="button" disabled={pending || domains.trim() === link.domains.join(", ")} onClick={() => run({ domains })} className={`${btn.secondary} h-10 shrink-0 px-3.5 text-[13px]`}>{t("common.save")}</button>
              </div>
              <span className="text-[12px] text-text2">{t("admin.link.leaveEmpty")}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={async () => { if (await confirmDialog({ title: t("admin.link.resetTitle"), body: t("admin.link.resetBody"), confirmLabel: t("admin.link.resetConfirm"), danger: true })) run("reset"); }}
                  className={`${btn.secondary} h-9 px-3 text-[13px]`}
                >
                  {t("admin.link.resetLink")}
                </button>
                <button type="button" disabled={pending} onClick={() => run("disable")} className={`${btn.ghost} h-9 px-3 text-[13px] text-danger`}>{t("admin.link.turnOff")}</button>
              </div>
            </>
          )}
        </>
      ) : (
        <span className="text-[12px] text-text2">{t("admin.link.off")}</span>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-[12px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
