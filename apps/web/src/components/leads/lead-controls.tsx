"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { assignLeadAction, logReplyAction, setAvailabilityAction, updateLeadAction } from "@/app/(app)/leads/actions";
import { Icon } from "../icons";
import { btn, field, fieldBase } from "../ui";

const STATUSES = [
  ["new", "New"],
  ["contacted", "Contacted"],
  ["quoted", "Quoted"],
  ["won", "Won"],
  ["lost", "Lost"],
] as const;

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Failed");
      else {
        after?.();
        router.refresh();
      }
    });
  return { pending, error, run };
}

export function AssignControl({ leadId, current, members, canManage }: { leadId: string; current: string | null; members: { userId: string; name: string; away: boolean }[]; canManage: boolean }) {
  const { pending, error, run } = useAction();
  if (!canManage) return null;
  return (
    <div>
      <label htmlFor="assignee" className="sr-only">Assign to</label>
      <select
        id="assignee"
        disabled={pending}
        value={current ?? ""}
        onChange={(e) => run(() => assignLeadAction(leadId, e.target.value || null))}
        className={`${field} h-[30px] w-auto text-[12px]`}
      >
        <option value="">Unassigned</option>
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.name}
            {m.away ? " (away)" : ""}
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
  if (!canEdit) return <p className="text-[13px] text-muted">Only the assigned person or a manager can update this lead.</p>;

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

  // Design board "Leads inbox" → Update response: status chips, one-line note, Follow-up, Save update
  return (
    <div>
      <div className="mb-2 text-[13px] font-bold">Update response</div>
      <div role="radiogroup" aria-label="Lead status" className="mb-2.5 flex flex-wrap gap-1.5">
        {STATUSES.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={s === v} onClick={() => setS(v)}
            className={`inline-flex h-8 items-center rounded-full px-3 text-[13px] font-semibold ${s === v ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border2 bg-surface py-1 pr-1 pl-3 focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint">
        <label htmlFor="note" className="sr-only">Note</label>
        <input id="note" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); run(() => updateLeadAction(leadId, { status: s, note, followUpAt: fuIso() }), () => setNote("")); } }}
          placeholder="What did the customer say? e.g. Quoted $1,450 incl. shipping, calling back 2 PM EST"
          className="h-9 min-w-[200px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted focus-visible:outline-none" />
        <button type="button" onClick={() => setShowFu((x) => !x)} aria-expanded={showFu} className={`${btn.secondary} h-[34px] gap-1.5 px-3 text-[13px] ${fu ? "text-brand-text" : ""}`}>
          <Icon name="calendar" size={15} />{fu ? "Follow-up set" : "Follow-up"}
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => updateLeadAction(leadId, { status: s, note, followUpAt: fuIso() }), () => setNote(""))} className={`${btn.primary} h-[34px] px-3.5 text-[13px]`}>
          {pending ? "Saving…" : "Save update"}
        </button>
      </div>
      {showFu && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="text-[13px] font-semibold" htmlFor="fu">Follow-up (IST)</label>
          <input id="fu" type="datetime-local" value={fu} onChange={(e) => setFu(e.target.value)} className={`${fieldBase} h-9 text-[14px]`} />
          {fu && <button type="button" onClick={() => setFu("")} className={`${btn.ghost} h-9 px-2 text-[13px] text-text2`}>Clear</button>}
        </div>
      )}
      <div className="mt-2 flex items-center gap-1.5 text-[12px] text-muted"><Icon name="circlecheck" size={13} strokeWidth={2} className="text-success" />Updates also sync to the {siteName} dashboard</div>
      {error && <p role="alert" className="mt-1 text-[13px] text-danger">{error}</p>}
    </div>
  );
}

export function LogReplyButtons({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
  const { pending, error, run } = useAction();
  if (!canEdit) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={pending} onClick={() => run(() => logReplyAction(leadId, "call"))} className={`${btn.secondary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>
        <Icon name="phone" size={14} />I called them
      </button>
      <button type="button" disabled={pending} onClick={() => run(() => logReplyAction(leadId, "sms"))} className={`${btn.secondary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>
        <Icon name="chat" size={14} />I texted them
      </button>
      {error && <p role="alert" className="w-full text-[13px] text-danger">{error}</p>}
    </div>
  );
}

export function AvailabilityToggle({ status, onShift }: { status: "available" | "away"; onShift: boolean }) {
  const { pending, run } = useAction();
  const away = status === "away";
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(() => setAvailabilityAction(away ? "available" : "away"))}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover`}
      title="Away people are skipped by automatic assignment"
    >
      <span className={`h-2 w-2 rounded-full ${away ? "bg-away" : onShift ? "bg-online" : "bg-offline"}`} />
      {away ? "Away" : onShift ? "On shift" : "Available (off shift)"}
    </button>
  );
}
