"use client";

/**
 * One app-wide toast. Call from anywhere (client code):
 *   toast("Couldn't pin — try again", { tone: "error" });
 *   toast("Saved", { tone: "success", action: { label: "Undo", onClick: undo } });
 * <ToastHost/> is mounted once (inside RealtimeProvider). Auto-hides after 4s, shows at most 3.
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { tNow } from "@/lib/i18n/client";

export type ToastTone = "error" | "success" | "info";
type ToastOpts = { tone?: ToastTone; action?: { label: string; onClick: () => void }; duration?: number };
type Item = { id: number; message: string } & ToastOpts;

const listeners = new Set<(t: Item) => void>();
let seq = 0;

export function toast(message: string, opts: ToastOpts = {}) {
  const item: Item = { id: ++seq, message, tone: "info", ...opts };
  if (!listeners.size) { if (typeof console !== "undefined") console.warn("[toast]", message); return; }
  listeners.forEach((l) => l(item));
}
/** Shorthand for a failed action: shows the server's message, or a fallback. */
toast.error = (message?: string | null, fallback?: string) => toast(message || fallback || tNow("common.somethingWrong"), { tone: "error" });

export function ToastHost() {
  const [items, setItems] = useState<Item[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const dismiss = (id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  };
  const arm = (t: Item) => timers.current.set(t.id, setTimeout(() => dismiss(t.id), t.duration ?? 4000));
  useEffect(() => {
    const t = timers.current;
    const add = (item: Item) => {
      setItems((list) => [...list.filter((x) => x.message !== item.message), item].slice(-3));
      arm(item);
    };
    listeners.add(add);
    return () => { listeners.delete(add); t.forEach(clearTimeout); t.clear(); };
  }, []);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-[var(--tabbar-h)] z-[70] flex flex-col items-center gap-2 p-3 sm:inset-x-auto sm:right-0 sm:items-end sm:p-5">
      {items.map((t) => (
        <div key={t.id} onMouseEnter={() => clearTimeout(timers.current.get(t.id))} onMouseLeave={() => arm(t)}
          className="pointer-events-auto flex w-full max-w-[380px] items-start gap-2.5 rounded-xl border border-border bg-raised px-3.5 py-3 text-[14px] text-text shadow-overlay">
          <span className={`mt-px ${t.tone === "error" ? "text-danger" : t.tone === "success" ? "text-success" : "text-brand-text"}`}>
            <Icon name={t.tone === "error" ? "alert" : t.tone === "success" ? "circlecheck" : "info"} size={17} strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1 leading-snug">{t.message}</span>
          {t.action && (
            <button type="button" onClick={() => { t.action!.onClick(); dismiss(t.id); }} className="flex-none text-[13px] font-semibold text-brand-text hover:underline">{t.action.label}</button>
          )}
          <button type="button" onClick={() => dismiss(t.id)} aria-label={tNow("common.dismiss")} className="-mr-1 flex-none rounded-md p-0.5 text-muted hover:bg-hover hover:text-text">
            <Icon name="x" size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
