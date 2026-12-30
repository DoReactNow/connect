"use client";

import { RealtimeEvent } from "@connect/shared";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { pauseAiAction, sendTextAction } from "@/app/(app)/leads/actions";
import { useT } from "@/lib/i18n/client";
import { Icon } from "../icons";
import { useRealtime } from "../realtime-provider";
import { btn, fieldBase } from "../ui";
import { useAction } from "./lead-controls";

type Msg = { id: string; at: string; from: "customer" | "staff" | "ai" | "auto"; text: string; failed?: boolean };
type Thread = { messages: Msg[]; canText: boolean; why: string | null };
type Texts = { name: string; canAuto: boolean; paused: boolean; waitSeconds: number; handOff: string | null };

/** The text chat with this customer, read live from the website the lead came from. Agents answer here (2026-12-30). */
export function TextsPanel({ leadId, canEdit, site, texts }: { leadId: string; canEdit: boolean; site: string; texts: Texts }) {
  const t = useT();
  const { socket } = useRealtime();
  const { pending, error, run } = useAction();
  const [thread, setThread] = useState<Thread | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState("");
  const sendId = useRef<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/leads/${leadId}/texts`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setThread((await r.json()) as Thread);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [leadId]);
  useEffect(() => {
    void load();
    if (!socket) return;
    const on = (p: { id?: string }) => void (p?.id === leadId && load());
    socket.on(RealtimeEvent.LeadChanged, on);
    return () => void socket.off(RealtimeEvent.LeadChanged, on);
  }, [load, leadId, socket]);
  const count = thread?.messages.length ?? 0;
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const toEnd = () => void (el.scrollTop = el.scrollHeight);
    toEnd();
    const ro = new ResizeObserver(toEnd); // the tab was opened, or the box below grew: keep the newest text in view
    ro.observe(el);
    return () => ro.disconnect();
  }, [count]);
  const send = () => {
    sendId.current ??= crypto.randomUUID(); // the same id on a second try, so the customer can't get it twice
    run(() => sendTextAction(leadId, text, sendId.current!), () => {
      sendId.current = null;
      setText("");
      void load();
    });
  };
  const who = (m: Msg) => (m.from === "customer" ? t("leads.customer") : m.from === "ai" ? `${texts.name} (AI)` : m.from === "auto" ? t("leads.text.auto") : t("leads.text.staff"));
  const day = (m: Msg) => new Date(m.at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const bubble = { customer: "rounded-bl-[4px] border border-border bg-well", staff: "rounded-br-[4px] bg-brand text-on-brand", ai: "rounded-br-[4px] bg-tint", auto: "rounded-br-[4px] bg-tint" };
  return (
    <section aria-label={t("leads.text.title")} className="flex min-h-0 flex-1 flex-col">
      {texts.canAuto && (
        <div className="flex flex-none items-center gap-2 border-b border-border px-5 py-2">
          <span className={`h-2 w-2 flex-none rounded-full ${texts.paused ? "bg-offline" : "bg-online"}`} />
          <span className="min-w-0 flex-1 text-[13px] text-text2">{t(texts.paused ? "leads.text.off" : "leads.text.on", { name: texts.name })}</span>
          {canEdit && <button type="button" disabled={pending} onClick={() => run(() => pauseAiAction(leadId, !texts.paused))} className={`${btn.secondary} h-7 flex-none px-2.5 text-[12px]`}>{t(texts.paused ? "leads.text.resume" : "leads.text.pause", { name: texts.name })}</button>}
        </div>
      )}
      {texts.handOff && <p className="flex flex-none items-start gap-2 bg-warn-tint px-5 py-2.5 text-[13px] font-semibold text-warning"><Icon name="alert" size={15} className="mt-0.5" />{t("leads.text.needsYou", { why: texts.handOff })}</p>}
      {count > 0 && !failed && (
        <ol ref={list} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-4 before:mt-auto">
          {thread!.messages.map((m, i, all) => (
            <Fragment key={m.id}>
              {(i === 0 || day(all[i - 1]!) !== day(m)) && <li className="py-1 text-center text-[12px] font-semibold text-muted">{day(m)}</li>}
              <li className={`max-w-[85%] ${m.from === "customer" ? "self-start" : "self-end"}`}>
                <div className={`w-fit rounded-2xl px-3.5 py-2 text-[14px] leading-5 break-words whitespace-pre-wrap ${bubble[m.from]} ${m.from === "customer" ? "" : "ml-auto"}`}>{m.text}</div>
                <div className={`mt-1 text-[12px] text-muted ${m.from === "customer" ? "" : "text-right"}`}>
                  {who(m)} · {new Date(m.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  {m.failed && <span className="font-semibold text-danger"> · {t("leads.text.notDelivered")}</span>}
                </div>
              </li>
            </Fragment>
          ))}
        </ol>
      )}
      {(failed || count === 0) && (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-5 py-6 text-center text-[13px] text-text2">
          <Icon name="chat" size={24} className="text-muted" />
          {failed ? (
            <p className="text-danger">{t("leads.text.cantLoad", { site })} <button type="button" className="font-semibold underline" onClick={() => void load()}>{t("leads.text.retry")}</button></p>
          ) : (
            <p>{t(thread ? "leads.text.none" : "leads.text.loading")}</p>
          )}
        </div>
      )}
      {canEdit && thread && (
        <div className="flex-none border-t border-border px-5 py-3">
          {thread.canText ? (
            <div className="flex items-end gap-2">
              <textarea aria-label={t("leads.text.write")} placeholder={t("leads.text.write")} value={text} maxLength={1000} rows={2} onChange={(e) => { setText(e.target.value); sendId.current = null; }} className={`${fieldBase} min-h-[56px] flex-1 resize-none py-2 text-[14px] [field-sizing:content] max-h-40`} />
              <button type="button" disabled={pending || !text.trim()} onClick={send} className={`${btn.primary} h-10 px-4 text-[14px]`}>{t(pending ? "leads.text.sending" : "leads.text.send")}</button>
            </div>
          ) : (
            <p className="text-[13px] text-text2">{thread.why ?? t("leads.text.cantText")}</p>
          )}
        </div>
      )}
      {error && <p role="alert" className="flex-none px-5 pb-3 text-[13px] text-danger">{error}</p>}
    </section>
  );
}
