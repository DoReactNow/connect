"use client";

import { useEffect, useState, useTransition } from "react";
import { deletionPlanAction, requestAccountDeletionAction } from "@/app/account-actions";
import { useT } from "@/lib/i18n/client";

/** "Delete my account" button + confirm step (Settings → Profile and the public /delete-account page). */
export function DeleteAccount({ email }: { email: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Only owner somewhere: say which organisation closes, or who becomes its owner
  const [plan, setPlan] = useState<{ orgName: string; newOwner: string | null }[] | null>(null);
  useEffect(() => {
    if (open) void deletionPlanAction().then(setPlan, () => setError(t("common.somethingWrong")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 h-9 rounded-lg border border-danger px-3 text-[13px] font-semibold text-danger hover:bg-danger-tint">
        {t("settings.profile.deleteButton")}
      </button>
    );
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger-tint/40 p-4">
      <p className="text-[13px] text-text">
        {t("settings.profile.deleteWarning")}
      </p>
      {plan?.map((p) => (
        <p key={p.orgName} className="text-[13px] font-semibold text-danger">
          {p.newOwner ? t("settings.profile.deleteHandsOver", { org: p.orgName, name: p.newOwner }) : t("settings.profile.deleteCloses", { org: p.orgName })}
        </p>
      ))}
      <label className="text-[13px] font-semibold" htmlFor="del-reason">{t("settings.profile.deleteWhy")} <span className="font-normal text-muted">{t("settings.profile.deleteWhyNote")}</span></label>
      <textarea id="del-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} className="rounded-lg border border-border bg-surface p-2 text-[14px] text-text" />
      <label className="text-[13px] font-semibold" htmlFor="del-confirm">{t("settings.profile.deleteType")} <span className="font-normal">{email}</span></label>
      <input id="del-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="h-9 rounded-lg border border-border bg-surface px-2 text-[14px] text-text" />
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending || !plan || typed.trim().toLowerCase() !== email.toLowerCase()}
          onClick={() => start(async () => {
            const r = await requestAccountDeletionAction(reason.trim() || undefined);
            if (r.ok) window.location.href = "/sign-in?deleted=1";
            else setError(r.error);
          })}
          className="h-9 rounded-lg bg-danger px-3 text-[13px] font-semibold text-white disabled:opacity-50">
          {pending ? t("settings.profile.deleting") : t("settings.profile.deleteTitle")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg px-3 text-[13px] font-semibold text-text2 hover:bg-hover">{t("common.cancel")}</button>
      </div>
    </div>
  );
}
