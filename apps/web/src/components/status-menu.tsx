"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RealtimeEvent } from "@connect/shared";
import { clearOutOfOfficeAction, setOutOfOfficeAction, setStatusAction } from "@/app/(app)/status-actions";
import { useRealtime } from "./realtime-provider";
import { StatusDot, type Dot } from "./chat/chat-shell";
import { toast } from "./toast";
import { btn, fieldBase } from "./ui";
import { useDateLocale, useT } from "@/lib/i18n/client";
import type { TKey } from "@/lib/i18n/core";

/** My own status as the menus show it (layout → myStatus). */
export type MyStatus = { status: string; text: string | null; emoji: string | null; expiresAt?: string | null; oooUntil?: string | null; oooLabel?: string | null; oooMessage?: string | null };
type Kind = "available" | "away" | "busy" | "dnd" | "invisible";

// Decision R2-3: Available, Away, Busy, Do not disturb, Invisible
const KINDS: { k: Kind; label: TKey; hint: TKey | ""; dot: Dot }[] = [
  { k: "available", label: "nav.status.available", hint: "", dot: "online" },
  { k: "away", label: "nav.status.away", hint: "nav.status.awayHint", dot: "idle" },
  { k: "busy", label: "nav.status.busy", hint: "nav.status.busyHint", dot: "busy" },
  { k: "dnd", label: "nav.status.dnd", hint: "nav.status.dndHint", dot: "dnd" },
  { k: "invisible", label: "nav.status.invisible", hint: "nav.status.invisibleHint", dot: "invisible" },
];
const CLEAR = [["30m", "nav.status.c30m"], ["1h", "nav.status.c1h"], ["4h", "nav.status.c4h"], ["today", "nav.status.cToday"], ["week", "nav.status.cWeek"], ["never", "nav.status.cNever"]] as const;
type Clear = (typeof CLEAR)[number][0];

/** Today as YYYY-MM-DD in this browser (the server uses my profile's time zone for the end of that day). */
const todayISO = (d = new Date()) => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function StatusMenu({ current }: { current: MyStatus }) {
  const router = useRouter();
  const t = useT();
  const locale = useDateLocale();
  const { socket } = useRealtime();
  const [pending, start] = useTransition();
  const [text, setText] = useState(current.text ?? "");
  const [emoji, setEmoji] = useState(current.emoji ?? "💬");
  const [clear, setClear] = useState<Clear>(current.expiresAt ? "today" : "never");
  const [oooOpen, setOooOpen] = useState(false);
  const [oooDate, setOooDate] = useState(current.oooUntil ? todayISO(new Date(new Date(current.oooUntil).getTime() - 1)) : "");
  const [oooMsg, setOooMsg] = useState(current.oooMessage ?? "");
  const kind = (KINDS.some((x) => x.k === current.status) ? current.status : "available") as Kind;

  const save = (status: Kind, custom?: { text: string | null }) =>
    start(async () => {
      const txt = custom ? custom.text : current.text;
      const r = await setStatusAction({ status, text: txt, emoji: custom ? emoji : current.emoji, clearAfter: clear });
      if (!r.ok) return void toast.error(r.error, t("nav.status.errChange"));
      // Invisible: tell the live server now (others see me Offline straight away; it also ends with "Clear after")
      socket?.emit(RealtimeEvent.PresenceSet, { invisible: r.data.status === "invisible", until: r.data.expiresAt });
      router.refresh();
    });
  const saveOoo = () =>
    start(async () => {
      if (!oooDate) return void toast.error(t("nav.status.errPickDate"));
      const r = await setOutOfOfficeAction({ until: oooDate, message: oooMsg.trim() || null });
      if (!r.ok) return void toast.error(r.error, t("nav.status.errOoo"));
      toast(t("nav.status.oooUntil", { date: r.data.label }), { tone: "success" });
      setOooOpen(false);
      router.refresh();
    });
  const endOoo = () =>
    start(async () => {
      const r = await clearOutOfOfficeAction();
      if (!r.ok) return void toast.error(r.error, t("nav.status.errEndOoo"));
      setOooDate("");
      setOooMsg("");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-1">
      <div className="text-[12px] font-semibold text-muted">{t("nav.status.title")}</div>
      {KINDS.map((o) => (
        <button key={o.k} type="button" disabled={pending} onClick={() => save(o.k)} title={o.hint ? t(o.hint) : undefined} aria-pressed={kind === o.k}
          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover ${kind === o.k ? "bg-tint font-semibold" : ""}`}>
          <StatusDot dot={o.dot} size={11} ring="border-transparent" />
          <span className="flex-1 truncate">{t(o.label)}</span>
          {kind === o.k && current.expiresAt && <span className="text-[11px] font-normal text-muted">{t("nav.status.until", { time: new Date(current.expiresAt).toLocaleString(locale, { weekday: "short", hour: "numeric", minute: "2-digit" }) })}</span>}
        </button>
      ))}
      <form
        className="mt-1 flex flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          save(kind, { text: text.trim() || null });
        }}
      >
        <div className="flex gap-1">
          <input aria-label={t("nav.status.emoji")} value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 4))} className={`${fieldBase} h-8 w-12 text-center`} />
          <input aria-label={t("nav.status.custom")} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("nav.status.placeholder")} maxLength={80} className={`${fieldBase} h-8 flex-1 text-[13px]`} />
        </div>
        <div className="flex items-center gap-1">
          <select aria-label={t("nav.status.clearAfter")} value={clear} onChange={(e) => setClear(e.target.value as Clear)} className={`${fieldBase} h-8 flex-1 text-[12px]`}>
            {CLEAR.map(([k, l]) => <option key={k} value={k}>{t("nav.status.clearAfterOpt", { label: t(l) })}</option>)}
          </select>
          <button type="submit" disabled={pending} className="rounded-md bg-brand px-2 py-1 text-[12px] font-semibold text-on-brand whitespace-nowrap">{t("nav.status.set")}</button>
          {(current.text || kind !== "available") && (
            <button type="button" disabled={pending} onClick={() => { setText(""); save("available", { text: null }); }} className="rounded-md px-2 py-1 text-[12px] text-text2 hover:bg-hover whitespace-nowrap">{t("nav.status.clear")}</button>
          )}
        </div>
      </form>

      {/* Out of office: until a date + auto-reply to direct messages */}
      <div className="mt-2 border-t border-border pt-2">
        {current.oooLabel && !oooOpen ? (
          <div className="flex items-center gap-2 rounded-md bg-warn-tint px-2 py-1.5 text-[12px] font-semibold text-warning">
            <span className="flex-1">{t("nav.status.oooUntil", { date: current.oooLabel })}</span>
            <button type="button" disabled={pending} onClick={() => setOooOpen(true)} className="rounded px-1.5 py-0.5 hover:bg-hover">{t("common.edit")}</button>
            <button type="button" disabled={pending} onClick={endOoo} className="rounded px-1.5 py-0.5 hover:bg-hover">{t("nav.status.oooEnd")}</button>
          </div>
        ) : !oooOpen ? (
          <button type="button" onClick={() => setOooOpen(true)} className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-[13px] font-semibold text-text hover:bg-hover">{t("nav.status.oooSet")}</button>
        ) : (
          <form className="flex flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); saveOoo(); }}>
            <div className="text-[12px] font-semibold text-muted">{t("nav.status.ooo")}</div>
            <label className="flex items-center gap-2 text-[12px] text-text2">
              {t("nav.status.backAfter")}
              <input type="date" required min={todayISO()} value={oooDate} onChange={(e) => setOooDate(e.target.value)} aria-label={t("nav.status.backAfter")} className={`${fieldBase} tnum h-8 flex-1 text-[12px]`} />
            </label>
            <textarea value={oooMsg} onChange={(e) => setOooMsg(e.target.value)} maxLength={500} rows={3} aria-label={t("nav.status.autoReply")} placeholder={t("nav.status.defaultOoo")}
              className={`${fieldBase} w-full resize-none py-1.5 text-[12px]`} />
            <p className="text-[11px] text-muted">{t("nav.status.oooHelp")}</p>
            <div className="flex justify-end gap-1">
              <button type="button" onClick={() => setOooOpen(false)} className={`${btn.ghost} h-7 px-2 text-[12px]`}>{t("common.cancel")}</button>
              <button type="submit" disabled={pending} className={`${btn.primary} h-7 px-2.5 text-[12px]`}>{t("common.save")}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
