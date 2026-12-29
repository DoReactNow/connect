"use client";

import { useEffect, useState } from "react";
import { answerCallAction, startCallAction } from "@/app/(app)/leads/actions";
import { useT } from "@/lib/i18n/client";
import { Icon } from "../icons";
import { btn } from "../ui";
import { useAction } from "./lead-controls";
import { mins } from "./timer";

type Call = {
  waitingSince: string;
  tapSeconds: number;
  extendMinutes: number;
  startedAt: string | null;
  dueAt: string | null; // set while the call needs an answer
  outcome: string | null;
  by: string | null;
  mine: boolean;
  hidden: boolean;
};

/** Ticks every second in the browser; null while the page is first drawn, so server and browser show the same thing. */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, []);
  return now;
}
const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const pretty = (p: string) => p.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1 ($1) $2-$3");
const tones = { brand: "bg-tint text-brand-text", warn: "bg-warn-tint text-warning", danger: "bg-danger-tint text-danger" };

function Pill({ tone, icon, children, size = "md" }: { tone: keyof typeof tones; icon: "clock" | "phone"; children: React.ReactNode; size?: "sm" | "md" }) {
  return (
    <span className={`tnum inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold ${tones[tone]} ${size === "md" ? "h-7 px-2.5 text-[13px]" : "h-[22px] px-2 text-[12px]"}`}>
      <Icon name={icon} size={12} strokeWidth={2} />{children}
    </span>
  );
}

/** In the lead list: "On a call 4:12" while someone is calling, or "Timer ran out". */
export function CallPill({ dueAt }: { dueAt: string }) {
  const now = useNow();
  const t = useT();
  const left = now === null ? 1 : new Date(dueAt).getTime() - now;
  if (left <= 0) return <Pill size="sm" tone="danger" icon="clock">{t("leads.call.ranOut")}</Pill>;
  return <Pill size="sm" tone={now !== null && left <= 60_000 ? "warn" : "brand"} icon="phone">{t("leads.call.onCall")}{now === null ? "" : ` ${clock(left)}`}</Pill>;
}

/**
 * Tap to call (2026-12-29). Agents call from landlines JD Connect can't see: tapping "Call customer" shows the number and
 * starts a timer; one tap says how it went. Everyone who can open the lead sees the timer.
 */
export function CallPanel({ leadId, canEdit, phone, call }: { leadId: string; canEdit: boolean; phone: string | null; call: Call }) {
  const { pending, error, run } = useAction();
  const now = useNow();
  const t = useT();
  const start = (incoming: boolean) => run(() => startCallAction(leadId, incoming));
  const answer = (a: string) => run(() => answerCallAction(leadId, a));
  const small = `${btn.secondary} h-9 gap-1.5 px-3 text-[13px]`;
  const box = "mt-4 rounded-xl border p-4";
  const err = error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>;
  const number = phone && !call.hidden && <a href={`tel:${phone}`} className="tnum mt-2 inline-block text-[22px] leading-7 font-bold text-brand-text">{pretty(phone)}</a>;

  if (!call.dueAt) {
    const waited = now === null ? null : now - new Date(call.waitingSince).getTime();
    const left = waited === null ? null : call.tapSeconds * 1000 - waited;
    const last = { no_answer: "leads.call.lastNoAnswer", wrong_number: "leads.call.lastWrong", no_update: "leads.call.lastNoUpdate" }[call.outcome ?? ""] as "leads.call.lastNoAnswer" | undefined;
    return (
      <section aria-label={t("leads.call.title")} className={`${box} border-border bg-well`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 text-[15px] font-bold">{t("leads.call.title")}</h3>
          {!last && left !== null && (left > 0 ? <Pill tone="warn" icon="clock">{t("leads.call.toCall", { time: clock(left) })}</Pill> : <Pill tone="danger" icon="clock">{t("leads.call.waiting", { time: mins(waited!) })}</Pill>)}
        </div>
        {(last || call.hidden) && <p className="mt-1 text-[13px] text-text2">{last ? t(last) : canEdit ? t("leads.call.tapHint") : t("leads.call.hiddenOther")}</p>}
        {number}
        {canEdit && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => start(false)} className={`${btn.primary} h-10 gap-2 px-4 text-[14px]`}><Icon name="phone" size={16} />{t(last ? "leads.call.again" : "leads.call.start")}</button>
            <button type="button" disabled={pending} onClick={() => start(true)} className={`${btn.secondary} h-10 px-3.5 text-[14px]`}>{t("leads.call.incoming")}</button>
          </div>
        )}
        {err}
      </section>
    );
  }

  const left = now === null ? null : new Date(call.dueAt).getTime() - now;
  const over = left !== null && left <= 0;
  const soon = left !== null && left <= 60_000;
  return (
    <section aria-label={t("leads.call.onCall")} className={`${box} ${over ? "border-danger" : soon ? "border-warning" : "border-brand"} bg-well`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-[15px] font-bold">{call.mine || !call.by ? t("leads.call.onCall") : t("leads.call.onCallWith", { name: call.by })}</h3>
        {left !== null && <Pill tone={over ? "danger" : soon ? "warn" : "brand"} icon="clock">{over ? t("leads.call.ranOut") : t("leads.call.left", { time: clock(left) })}</Pill>}
      </div>
      {number}
      {canEdit && (
        <>
          <p className={`mt-2 text-[13px] ${over || soon ? "font-semibold text-text" : "text-text2"}`}>{t(over ? "leads.call.ranOutAsk" : soon ? "leads.call.check" : "leads.call.how")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => answer("spoke")} className={`${btn.primary} h-9 px-3.5 text-[13px]`}>{t("leads.call.spoke")}</button>
            <button type="button" disabled={pending} onClick={() => answer("no_answer")} className={small}>{t("leads.call.noAnswer")}</button>
            <button type="button" disabled={pending} onClick={() => answer("still_talking")} className={small}>{t("leads.call.still", { count: call.extendMinutes })}</button>
            <button type="button" disabled={pending} onClick={() => answer("wrong_number")} className={small}>{t("leads.call.wrong")}</button>
            {over && <button type="button" disabled={pending} onClick={() => start(false)} className={small}><Icon name="phone" size={14} />{t("leads.call.again")}</button>}
          </div>
        </>
      )}
      {err}
    </section>
  );
}
