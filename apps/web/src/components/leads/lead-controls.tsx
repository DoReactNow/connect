"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { assignLeadAction, deleteLeadAction, logReplyAction, setAvailabilityAction, updateLeadAction } from "@/app/(app)/leads/actions";
import { confirmDialog } from "../dialog";
import { Icon } from "../icons";
import { toast } from "../toast";
import { btn, field, fieldBase } from "../ui";
import { useT } from "@/lib/i18n/client";

const STATUSES = ["new", "contacted", "quoted", "won", "lost"] as const;

export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? t("leads.failed"));
      else {
        after?.();
        router.refresh();
      }
    });
  return { pending, error, run };
}

export function AssignControl({ leadId, current, members, canManage, asButton }: { leadId: string; current: string | null; members: { userId: string; name: string; away: boolean }[]; canManage: boolean; asButton?: boolean }) {
  const { pending, error, run } = useAction();
  const [open, setOpen] = useState(!asButton);
  const t = useT();
  if (!canManage) return null;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btn.secondary} h-[30px] px-3 text-[12px]`}>{current ? t("leads.reassign") : t("leads.assign")}</button>
    );
  return (
    <div>
      <label htmlFor="assignee" className="sr-only">{t("leads.assignTo")}</label>
      <select
        id="assignee"
        autoFocus={asButton}
        disabled={pending}
        value={current ?? ""}
        onChange={(e) => run(() => assignLeadAction(leadId, e.target.value || null), () => asButton && setOpen(false))}
        onBlur={() => asButton && !pending && setOpen(false)}
        className={`${field} h-[30px] w-auto text-[12px]`}
      >
        <option value="">{t("leads.unassigned")}</option>
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.name}
            {m.away ? t("leads.away") : ""}
          </option>
        ))}
      </select>
      {error && <p role="alert" className="mt-1 text-[13px] text-danger">{error}</p>}
    </div>
  );
}

export function UpdateForm({ leadId, status, followUpAt, canEdit, tz, siteName }: { leadId: string; status: string; followUpAt: string | null; canEdit: boolean; tz: string; siteName: string }) {
  const { pending, error, run } = useAction();
  const [s, setS] = useState(status);
  // Someone else changed the status: follow it, but keep the note being typed (the form is no longer remounted — QA P1-10)
  const [seenStatus, setSeenStatus] = useState(status);
  if (status !== seenStatus) {
    setSeenStatus(status);
    setS(status);
  }
  const [note, setNote] = useState("");
  const toLocalInput = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
    const g = (t: string) => p.find((x) => x.type === t)?.value;
    return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
  };
  const [fu, setFu] = useState(toLocalInput(followUpAt));
  const [showFu, setShowFu] = useState(false);
  const t = useT();
  if (!canEdit) return <p className="text-[13px] text-muted">{t("leads.onlyAssigned")}</p>;

  // datetime-local is wall-clock time in the org's time zone (IST) → ISO instant.
  const fuIso = () => {
    if (!fu) return null;
    const [date, time] = fu.split("T");
    const [y, mo, d] = date!.split("-").map(Number);
    const [h, mi] = time!.split(":").map(Number);
    const guess = Date.UTC(y!, mo! - 1, d!, h!, mi!);
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
    const offset = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) - guess;
    return new Date(guess - offset).toISOString();
  };

  const save = () => run(() => updateLeadAction(leadId, { status: s, note, followUpAt: fuIso() }), () => setNote(""));

  // Update response: status chips, a note for the team, Follow-up, Save update (in the details column since 2026-12-30)
  return (
    <div>
      <div className="mb-2 text-[13px] font-bold">{t("leads.updateResponse")}</div>
      <div role="radiogroup" aria-label={t("leads.leadStatus")} className="mb-2.5 flex flex-wrap gap-1">
        {STATUSES.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={s === v} onClick={() => setS(v)}
            className={`inline-flex h-[30px] items-center rounded-full px-2 text-[12px] font-semibold ${s === v ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
            {t(`leads.status.${v}`)}
          </button>
        ))}
      </div>
      <label htmlFor="note" className="sr-only">{t("leads.note")}</label>
      {/* Enter saves, Shift+Enter starts a new line */}
      <textarea id="note" value={note} rows={2} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!pending) save(); } }}
        placeholder={t("leads.notePh")}
        className={`${field} block max-h-40 min-h-[60px] resize-none py-2 text-[14px] leading-5 [field-sizing:content]`} />
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={() => setShowFu((x) => !x)} aria-expanded={showFu} className={`${btn.secondary} h-9 flex-1 gap-1.5 whitespace-nowrap px-3 text-[13px] ${fu ? "text-brand-text" : ""}`}>
          <Icon name="calendar" size={15} />{fu ? t("leads.followUpSetBtn") : t("leads.followUp")}
        </button>
        <button type="button" disabled={pending} onClick={save} className={`${btn.primary} h-9 flex-1 whitespace-nowrap px-3.5 text-[13px]`}>
          {pending ? t("leads.saving") : t("leads.saveUpdate")}
        </button>
      </div>
      {showFu && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="text-[13px] font-semibold" htmlFor="fu">{t("leads.followUpIst")}</label>
          <input id="fu" type="datetime-local" value={fu} onChange={(e) => setFu(e.target.value)} className={`${fieldBase} h-9 text-[14px]`} />
          {fu && <button type="button" onClick={() => setFu("")} className={`${btn.ghost} h-9 px-2 text-[13px] text-text2`}>{t("leads.clear")}</button>}
        </div>
      )}
      <div className="mt-2 flex items-center gap-1.5 text-[12px] text-muted"><Icon name="circlecheck" size={13} strokeWidth={2} className="text-success" />{t("leads.syncsTo", { site: siteName })}</div>
      {error && <p role="alert" className="mt-1 text-[13px] text-danger">{error}</p>}
    </div>
  );
}

export function LogReplyButtons({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
  const { pending, error, run } = useAction();
  const t = useT();
  if (!canEdit) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={pending} onClick={() => run(() => logReplyAction(leadId, "call"))} className={`${btn.secondary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>
        <Icon name="phone" size={14} />{t("leads.called")}
      </button>
      <button type="button" disabled={pending} onClick={() => run(() => logReplyAction(leadId, "sms"))} className={`${btn.secondary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>
        <Icon name="chat" size={14} />{t("leads.texted")}
      </button>
      {error && <p role="alert" className="w-full text-[13px] text-danger">{error}</p>}
    </div>
  );
}

/** Lead header "More" menu (board LeadsInbox → ibtn more): open on the website, copy a link, lead settings, delete (admins). */
export function LeadMoreMenu({ leadId, adminUrl, siteName, canManage, canDelete, name, listHref }: { leadId: string; adminUrl: string | null; siteName: string; canManage: boolean; canDelete: boolean; name: string; listHref: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const t = useT();
  const item = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-hover";
  const remove = async () => {
    setOpen(false);
    if (!(await confirmDialog({ title: t("leads.deleteAsk", { name }), body: t("leads.deleteBody", { site: siteName }), confirmLabel: t("leads.delete"), danger: true }))) return;
    const r = await deleteLeadAction(leadId).catch(() => ({ ok: false as const, error: t("leads.failed") }));
    if (!r.ok) return toast(r.error, { tone: "error" });
    toast(t("leads.deletedToast"), { tone: "success" });
    router.replace(listHref);
    router.refresh();
  };
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button type="button" aria-label={t("leads.more")} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover">
        <Icon name="more" size={18} />
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-20 mt-1 w-[240px] rounded-xl border border-border bg-raised p-1 shadow-overlay">
          {adminUrl && (
            <a role="menuitem" href={adminUrl} target="_blank" rel="noreferrer" className={item}><Icon name="link" size={15} className="text-text2" />{t("leads.openOn", { site: siteName })}</a>
          )}
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              void navigator.clipboard?.writeText(`${window.location.origin}/leads?id=${leadId}`).then(() => {
                setCopied(true);
                setTimeout(() => { setCopied(false); setOpen(false); }, 900);
              });
            }}
          >
            <Icon name={copied ? "check" : "copy"} size={15} className="text-text2" />{copied ? t("leads.linkCopied") : t("leads.copyLink")}
          </button>
          {canManage && <a role="menuitem" href="/settings/lead-sources" className={item}><Icon name="settings" size={15} className="text-text2" />{t("leads.leadSources")}</a>}
          {canManage && <a role="menuitem" href="/settings/leads" className={item}><Icon name="clock" size={15} className="text-text2" />{t("leads.shiftLimit")}</a>}
          {canDelete && <button type="button" role="menuitem" onClick={remove} className={`${item} text-danger`}><Icon name="x" size={15} />{t("leads.delete")}</button>}
        </div>
      )}
    </div>
  );
}

export function AvailabilityToggle({ status, onShift }: { status: "available" | "away"; onShift: boolean }) {
  const { pending, run } = useAction();
  const away = status === "away";
  const t = useT();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(() => setAvailabilityAction(away ? "available" : "away"))}
      className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover`}
      title={t("leads.awaySkipped")}
    >
      <span className={`h-2 w-2 rounded-full ${away ? "bg-away" : onShift ? "bg-online" : "bg-offline"}`} />
      {away ? t("leads.awayLabel") : onShift ? t("leads.onShift") : t("leads.availableOff")}
    </button>
  );
}
