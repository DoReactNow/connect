"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import { pickModalFocusTarget, trapTab } from "./modal-focus";

/** Open modals, newest last: Escape and Tab belong to the top one only (a modal opened from a modal). */
const stack: symbol[] = [];

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const me = Symbol("modal");
    stack.push(me);
    const opener = document.activeElement as HTMLElement | null; // focus goes back here when the modal closes
    const key = (e: KeyboardEvent) => {
      if (stack.at(-1) !== me) return;
      // An in-app confirm / prompt dialog (components/dialog.tsx) on top handles its own keys
      if (document.querySelector("[data-dialog-host] [role=dialog]")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === "Tab" && boxRef.current) {
        const list = [...boxRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
        const target = trapTab(list, document.activeElement, e.shiftKey);
        if (target) {
          e.preventDefault();
          target.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    pickModalFocusTarget(bodyRef.current, closeRef.current)?.focus();
    return () => {
      document.removeEventListener("keydown", key);
      const i = stack.indexOf(me);
      if (i !== -1) stack.splice(i, 1);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-[min(10vh,48px)]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} my-auto max-h-[calc(100dvh-32px)] overflow-y-auto rounded-xl border border-border bg-raised p-5 shadow-overlay`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[18px] font-bold">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t("common.close")} className="rounded-md px-2 py-1 text-text2 hover:bg-hover">✕</button>
        </div>
        <div ref={bodyRef}>{children}</div>
      </div>
    </div>
  );
}
