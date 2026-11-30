"use client";

import { useEffect, useRef } from "react";
import { pickModalFocusTarget } from "./modal-focus";

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    document.addEventListener("keydown", esc);
    pickModalFocusTarget(bodyRef.current, closeRef.current)?.focus();
    return () => document.removeEventListener("keydown", esc);
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-[min(10vh,48px)]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} my-auto max-h-[calc(100dvh-32px)] overflow-y-auto rounded-xl border border-border bg-raised p-5 shadow-overlay`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[18px] font-bold">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="rounded-md px-2 py-1 text-text2 hover:bg-hover">✕</button>
        </div>
        <div ref={bodyRef}>{children}</div>
      </div>
    </div>
  );
}
