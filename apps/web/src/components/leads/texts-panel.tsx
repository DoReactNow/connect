"use client";

import { RealtimeEvent } from "@connect/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { pauseAiAction, sendTextAction } from "@/app/(app)/leads/actions";
import { useT } from "@/lib/i18n/client";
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
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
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
  return (
    <section aria-label={t("leads.text.title")} className="mt-4 rounded-xl border border-border bg-well p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-[15px] font-bold">{t("leads.text.title")}</h3>
        {texts.canAuto && <span className="text-[13px] text-text2">{t(texts.paused ? "leads.text.off" : "leads.text.on", { name: texts.name })}</span>}
        {texts.canAuto && canEdit && (
          <button type="button" disabled={pending} onClick={() => run(() => pauseAiAction(leadId, !texts.paused))} className={`${btn.secondary} h-8 px-3 text-[12px]`}>{t(texts.paused ? "leads.text.resume" : "leads.text.pause", { name: texts.name })}</button>
        )}
      </div>
      {texts.handOff && <p className="mt-2 rounded-lg bg-warn-tint px-3 py-2 text-[13px] font-semibold text-warning">{t("leads.text.needsYou", { why: texts.handOff })}</p>}
      {count > 0 && (
        <ol ref={list} className="mt-3 flex max-h-80 flex-col gap-2 overflow-y-auto">
          {thread!.messages.map((m) => (
            <li key={m.id} className={`max-w-[85%] ${m.from === "customer" ? "self-start" : "self-end"}`}>
              <div className={`rounded-xl px-3 py-2 text-[14px] leading-5 break-words whitespace-pre-wrap ${m.from === "customer" ? "border border-border bg-surface" : "bg-tint"}`}>{m.text}</div>
              <div className={`mt-0.5 text-[12px] text-muted ${m.from === "customer" ? "" : "text-right"}`}>
                {who(m)} · {new Date(m.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                {m.failed && <span className="font-semibold text-danger"> · {t("leads.text.notDelivered")}</span>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {failed ? (
        <p className="mt-2 text-[13px] text-danger">{t("leads.text.cantLoad", { site })} <button type="button" className="font-semibold underline" onClick={() => void load()}>{t("leads.text.retry")}</button></p>
      ) : (
        count === 0 && <p className="mt-2 text-[13px] text-text2">{t(thread ? "leads.text.none" : "leads.text.loading")}</p>
      )}
      {canEdit && thread && (thread.canText ? (
        <div className="mt-3 flex items-end gap-2">
          <textarea aria-label={t("leads.text.write")} placeholder={t("leads.text.write")} value={text} maxLength={1000} rows={2} onChange={(e) => { setText(e.target.value); sendId.current = null; }} className={`${fieldBase} min-h-[60px] flex-1 py-2`} />
          <button type="button" disabled={pending || !text.trim()} onClick={send} className={`${btn.primary} h-10 px-4 text-[14px]`}>{t(pending ? "leads.text.sending" : "leads.text.send")}</button>
        </div>
      ) : (
        <p className="mt-2 text-[13px] text-text2">{thread.why ?? t("leads.text.cantText")}</p>
      ))}
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
    </section>
  );
}
