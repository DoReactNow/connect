"use client";

import { RealtimeEvent } from "@connect/shared";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { pauseAiAction, sendTextAction } from "@/app/(app)/leads/actions";
import { useT } from "@/lib/i18n/client";
import { Icon } from "../icons";
import { shrinkImage } from "@/lib/shrink-image";
import { useRealtime } from "../realtime-provider";
import { btn, fieldBase } from "../ui";
import { useAction } from "./lead-controls";

type Msg = { id: string; at: string; from: "customer" | "staff" | "ai" | "auto"; text: string; failed?: boolean; files?: Attached[] };
type Attached = { id: string; name: string; mime: string };
type Thread = { messages: Msg[]; canText: boolean; canAttach?: boolean; why: string | null };
type Texts = { name: string; canAuto: boolean; paused: boolean; waitSeconds: number; handOff: string | null };

const MAX_FILES = 3;
const MAX_PHOTO = 480_000; // three of them fit in one text (1.5 MB at the phone company)

/** A picture in the chat, or a button to open it: a PDF, a video, or a picture this browser can't draw or that didn't load. */
function Shown({ src, name, image, customer }: { src: string; name: string; image: boolean; customer: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <a href={src} target="_blank" rel="noreferrer" className={`mb-1 block w-fit ${customer ? "" : "ml-auto"}`}>
      {image && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} onError={() => setBroken(true)} className="max-h-56 min-h-12 max-w-full rounded-2xl border border-border" />
      ) : (
        <span className="flex items-center gap-2 rounded-2xl border border-border bg-well px-3.5 py-2 text-[14px] font-semibold break-all"><Icon name="file" size={16} className="flex-none text-muted" />{name}</span>
      )}
    </a>
  );
}

/** The text chat with this customer, read live from the website the lead came from. Agents answer here (2026-12-30). */
export function TextsPanel({ leadId, canEdit, site, texts }: { leadId: string; canEdit: boolean; site: string; texts: Texts }) {
  const t = useT();
  const { socket } = useRealtime();
  const { pending, error, run } = useAction();
  const [thread, setThread] = useState<Thread | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState("");
  const sendId = useRef<string | null>(null);
  const [files, setFiles] = useState<Attached[]>([]);
  const [adding, setAdding] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const src = (f: Attached) => `/api/leads/${leadId}/texts/files/${f.id}`;
  const list = useRef<HTMLOListElement>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/leads/${leadId}/texts?pictures=1`, { cache: "no-store" });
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
  const add = async (picked: File[]) => {
    setFileError(null);
    setAdding(true);
    try {
      const room = MAX_FILES - files.length;
      if (picked.length > room) setFileError(t("leads.text.fileMax", { n: MAX_FILES }));
      for (const original of picked.slice(0, room)) {
        const form = new FormData();
        form.set("file", await shrinkImage(original, MAX_PHOTO, true));
        const r = await fetch(`/api/leads/${leadId}/texts/files`, { method: "POST", body: form }).catch(() => null);
        const a = (await r?.json().catch(() => null)) as (Attached & { error?: string }) | null;
        if (!r?.ok || !a?.id) {
          setFileError(a?.error ?? t("leads.text.fileFailed", { name: original.name }));
          break;
        }
        sendId.current = null;
        setFiles((x) => [...x, a]);
      }
    } finally {
      setAdding(false);
    }
  };
  const send = () => {
    sendId.current ??= crypto.randomUUID(); // the same id on a second try, so the customer can't get it twice
    run(() => sendTextAction(leadId, text, sendId.current!, files.map((f) => f.id)), () => {
      sendId.current = null;
      setText("");
      setFiles([]);
      setFileError(null);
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
        <ol ref={list} onLoadCapture={(e) => { const el = e.currentTarget; if (el.scrollHeight - el.scrollTop - el.clientHeight < 480) el.scrollTop = el.scrollHeight; }} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-4 before:mt-auto">
          {thread!.messages.map((m, i, all) => (
            <Fragment key={m.id}>
              {(i === 0 || day(all[i - 1]!) !== day(m)) && <li className="py-1 text-center text-[12px] font-semibold text-muted">{day(m)}</li>}
              <li className={`max-w-[85%] ${m.from === "customer" ? "self-start" : "self-end"}`}>
                {m.files?.map((f) => <Shown key={f.id} src={src(f)} name={m.from === "customer" ? t(f.mime.startsWith("image/") ? "leads.text.theirPicture" : "leads.text.theirFile") : f.name} image={f.mime.startsWith("image/")} customer={m.from === "customer"} />)}
                {m.text && <div className={`w-fit rounded-2xl px-3.5 py-2 text-[14px] leading-5 break-words whitespace-pre-wrap ${bubble[m.from]} ${m.from === "customer" ? "" : "ml-auto"}`}>{m.text}</div>}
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
            <>
            {files.length > 0 && (
              <ul className="mb-2 flex flex-wrap gap-2">
                {files.map((f) => (
                  <li key={f.id} className="relative">
                    {f.mime.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src(f)} alt={f.name} className="h-16 w-16 rounded-xl border border-border object-cover" />
                    ) : (
                      <span className="flex h-16 max-w-44 items-center gap-2 rounded-xl border border-border bg-well py-2 pr-6 pl-3 text-[12px] font-semibold"><Icon name="file" size={16} className="flex-none text-muted" /><span className="line-clamp-2 break-all">{f.name}</span></span>
                    )}
                    <button type="button" disabled={pending} aria-label={t("leads.text.fileRemove", { name: f.name })} onClick={() => { sendId.current = null; setFiles((x) => x.filter((y) => y.id !== f.id)); }} className="absolute -top-1.5 -right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-text2 hover:bg-hover"><Icon name="x" size={12} /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2">
              {thread.canAttach && (
                <>
                  <input ref={picker} type="file" multiple hidden accept="image/*,application/pdf" onChange={(e) => { void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
                  <button type="button" disabled={pending || adding || files.length >= MAX_FILES} aria-label={t("leads.text.attach")} title={t("leads.text.attach")} onClick={() => picker.current?.click()} className={`${btn.secondary} h-10 w-10 flex-none px-0`}><Icon name={adding ? "loader" : "plus"} size={18} className={adding ? "animate-spin" : ""} /></button>
                </>
              )}
              <textarea aria-label={t("leads.text.write")} placeholder={t(files.length ? "leads.text.writeWithFile" : "leads.text.write")} onPaste={(e) => { const pasted = Array.from(e.clipboardData.files); if (pasted.length && thread.canAttach && !pending && !adding) { e.preventDefault(); void add(pasted); } }} value={text} maxLength={1000} rows={2} onChange={(e) => { setText(e.target.value); sendId.current = null; }} className={`${fieldBase} min-h-[56px] flex-1 resize-none py-2 text-[14px] [field-sizing:content] max-h-40`} />
              <button type="button" disabled={pending || adding || (!text.trim() && !files.length)} onClick={send} className={`${btn.primary} h-10 px-4 text-[14px]`}>{t(pending ? "leads.text.sending" : "leads.text.send")}</button>
            </div>
            </>
          ) : (
            <p className="text-[13px] text-text2">{thread.why ?? t("leads.text.cantText")}</p>
          )}
        </div>
      )}
      {fileError && <p role="alert" className="flex-none px-5 pb-3 text-[13px] text-danger">{fileError}</p>}
      {error && <p role="alert" className="flex-none px-5 pb-3 text-[13px] text-danger">{error}</p>}
    </section>
  );
}
