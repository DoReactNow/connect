"use client";

/**
 * In-app replacement for window.confirm / window.prompt.
 *   if (!(await confirmDialog({ title: "Delete?", danger: true }))) return;
 *   const name = await promptDialog({ title: "Rename", initial: "Old" }); // null = cancelled
 * <DialogHost/> is mounted once (inside RealtimeProvider). If it isn't on the page, the native dialog is used.
 */
import { useEffect, useRef, useState } from "react";
import { btn, field } from "./ui";
import { useT } from "@/lib/i18n/client";

type ConfirmOpts = { title: string; body?: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean };
type PromptOpts = { title: string; body?: React.ReactNode; label?: string; initial?: string; placeholder?: string; confirmLabel?: string; required?: boolean };
type Req =
  | ({ kind: "confirm"; id: number; resolve: (v: boolean) => void } & ConfirmOpts)
  | ({ kind: "prompt"; id: number; resolve: (v: string | null) => void } & PromptOpts);

let push: ((r: Req) => void) | null = null;
let seq = 0;

/** Splits a one-line question ("Archive this? People can still read it.") into a short title + body. */
export function splitQuestion(text: string): { title: string; body?: string } {
  const m = /^(.{3,90}?[?.])\s+(.+)$/s.exec(text.trim());
  return m && m[1] && m[2] ? { title: m[1], body: m[2] } : { title: text };
}

export function confirmDialog(opts: ConfirmOpts): Promise<boolean> {
  if (!push) return Promise.resolve(typeof window !== "undefined" && window.confirm(typeof opts.body === "string" ? `${opts.title}\n\n${opts.body}` : opts.title));
  return new Promise((resolve) => push!({ kind: "confirm", id: ++seq, resolve, ...opts }));
}

export function promptDialog(opts: PromptOpts): Promise<string | null> {
  if (!push) return Promise.resolve(typeof window !== "undefined" ? window.prompt(opts.label ?? opts.title, opts.initial ?? "") : null);
  return new Promise((resolve) => push!({ kind: "prompt", id: ++seq, resolve, ...opts }));
}

export function DialogHost() {
  const [queue, setQueue] = useState<Req[]>([]);
  useEffect(() => {
    push = (r) => setQueue((q) => [...q, r]);
    return () => { push = null; };
  }, []);
  const cur = queue[0];
  if (!cur) return null;
  const done = (v: boolean | string | null) => {
    if (cur.kind === "confirm") cur.resolve(v === true);
    else cur.resolve(typeof v === "string" ? v : null);
    setQueue((q) => q.slice(1));
  };
  return <DialogBox key={cur.id} req={cur} onDone={done} />;
}

function DialogBox({ req, onDone }: { req: Req; onDone: (v: boolean | string | null) => void }) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(req.kind === "prompt" ? req.initial ?? "" : "");
  const cancel = () => onDone(req.kind === "confirm" ? false : null);
  const ok = () => {
    if (req.kind === "confirm") return onDone(true);
    if (req.required !== false && !value.trim()) return;
    onDone(value);
  };
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const el = boxRef.current?.querySelector<HTMLElement>("input,[data-autofocus]");
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
    return () => { if (back && document.contains(back)) back.focus(); };
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
    else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.target as HTMLElement).tagName !== "BUTTON") { e.preventDefault(); ok(); }
    else if (e.key === "Tab") {
      // keep focus inside the dialog
      const items = Array.from(boxRef.current?.querySelectorAll<HTMLElement>("input,button") ?? []).filter((x) => !(x as HTMLButtonElement).disabled);
      if (!items.length) return;
      const first = items[0]!, last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  const danger = req.kind === "confirm" && req.danger;
  const label = req.confirmLabel ?? (req.kind === "prompt" ? t("common.save") : danger ? t("common.delete") : t("common.ok"));
  return (
    <div data-dialog-host className="fixed inset-0 z-[60] flex items-start justify-center bg-black/30 p-4 pt-[14vh]" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby={req.body ? "dlg-body" : undefined} onKeyDown={onKey}
        className="w-full max-w-[420px] rounded-xl border border-border bg-raised p-5 shadow-overlay">
        <h2 id="dlg-title" className="text-[16px] font-bold text-text">{req.title}</h2>
        {req.body && <div id="dlg-body" className="mt-1.5 text-[14px] leading-relaxed text-text2">{req.body}</div>}
        {req.kind === "prompt" && (
          <label className="mt-4 block">
            {req.label && <span className="mb-1.5 block text-[13px] font-semibold text-text2">{req.label}</span>}
            <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={req.placeholder} aria-label={req.label ?? req.title} className={`${field} h-10 text-[14px]`} />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={cancel} className={`${btn.secondary} h-9 px-3.5 text-[13px] whitespace-nowrap`}>{(req.kind === "confirm" && req.cancelLabel) || t("common.cancel")}</button>
          <button type="button" data-autofocus onClick={ok} disabled={req.kind === "prompt" && req.required !== false && !value.trim()}
            className={danger ? "inline-flex h-9 items-center justify-center rounded-md bg-danger px-3.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90" : `${btn.primary} h-9 px-3.5 text-[13px]`}>
            {label}
          </button>
        </div>
      </div>
    </div>
  );
}
