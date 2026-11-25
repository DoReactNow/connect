"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { Icon } from "../icons";
import { btn } from "../ui";
import { useT } from "@/lib/i18n/client";

type Att = ChatMessagePayload["attachments"][number];

/** Files the in-app preview can show (the file route serves these inline with ?inline=1). Never HTML or SVG. */
const PREVIEW = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain", "text/csv"]);
export const canPreview = (a: Pick<Att, "mime">) => PREVIEW.has(a.mime);

const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Preview window for chat files (PDF, pictures, text, CSV): Download, Open in new tab, Esc closes,
 * ← → move between the files of the same message.
 */
export function FilePreview({ files, start, onClose }: { files: Att[]; start: number; onClose: () => void }) {
  const list = files.filter(canPreview);
  const t = useT();
  const [i, setI] = useState(Math.max(0, list.findIndex((f) => f.id === files[start]?.id)));
  const a = list[i];
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const count = useRef(list.length);
  count.current = list.length;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      const n = count.current;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === "ArrowRight" && n > 1) setI((x) => (x + 1) % n);
      else if (e.key === "ArrowLeft" && n > 1) setI((x) => (x - 1 + n) % n);
    };
    document.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      if (back && document.contains(back)) back.focus();
    };
  }, []);
  if (!a) return null;
  const src = `/api/chat/files/${a.id}?inline=1`;
  const text = a.mime === "text/plain" || a.mime === "text/csv";
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/70" role="dialog" aria-modal="true" aria-label={t("message.file.previewOf", { name: a.name })} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} className="flex items-center gap-2 bg-surface px-4 py-2.5 shadow-overlay outline-none dark:bg-raised">
        <Icon name={a.mime.startsWith("image/") ? "image" : "file"} size={18} className="text-text2" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[14px] font-semibold text-text">{a.name}</span>
          <span className="tnum text-[12px] text-muted">{kb(a.size)}{list.length > 1 ? t("message.file.position", { i: i + 1, n: list.length }) : ""}</span>
        </span>
        <a href={`/api/chat/files/${a.id}?download=1`} className={`${btn.secondary} h-8 px-3 text-[13px]`}><Icon name="download" size={15} />{t("message.file.download")}</a>
        <a href={src} target="_blank" rel="noreferrer" className={`${btn.secondary} h-8 px-3 text-[13px] whitespace-nowrap`}>{t("message.file.openTab")}</a>
        <button type="button" onClick={onClose} aria-label={t("message.file.close")} title={t("message.file.closeTitle")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text2 hover:bg-hover hover:text-text"><Icon name="x" size={18} /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        {list.length > 1 && (
          <button type="button" aria-label={t("message.file.prev")} onClick={() => setI((x) => (x - 1 + list.length) % list.length)} className="absolute left-3 z-10 inline-flex h-10 w-10 rotate-180 items-center justify-center rounded-full bg-surface text-text shadow-overlay hover:bg-hover">
            <Icon name="right" size={20} />
          </button>
        )}
        {a.mime.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={a.id} src={src} alt={a.name} className="max-h-full max-w-full rounded-lg object-contain shadow-overlay" />
        ) : (
          <iframe key={a.id} src={src} title={a.name} className={`h-full w-full max-w-[1000px] rounded-lg border-0 shadow-overlay ${text ? "bg-surface" : "bg-well"}`} sandbox={text ? "" : undefined} />
        )}
        {list.length > 1 && (
          <button type="button" aria-label={t("message.file.next")} onClick={() => setI((x) => (x + 1) % list.length)} className="absolute right-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface text-text shadow-overlay hover:bg-hover">
            <Icon name="right" size={20} />
          </button>
        )}
      </div>
    </div>
  );
}
