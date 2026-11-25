"use client";

import { useEffect, useRef, useState } from "react";
import { fieldBase } from "../ui";
import { useT } from "@/lib/i18n/client";

type Gif = { id: string; title: string; url: string; preview: string; width: number; height: number };

/**
 * Composer GIF button → search Giphy through our server (/api/chat/gifs, rating G/PG; trending when empty).
 * Picking one sends a message whose text is the GIF's address; messages show it as an animated picture.
 */
export function GifPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const t = useT();
  const [gifs, setGifs] = useState<Gif[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      setError(null);
      void fetch(`/api/chat/gifs?q=${encodeURIComponent(q.trim())}`, { cache: "no-store" })
        .then(async (r) => {
          const j = (await r.json().catch(() => ({}))) as { gifs?: Gif[]; error?: string };
          if (!live) return;
          if (!r.ok) setError(j.error ?? t("message.gifs.loadFailed"));
          else setGifs(j.gifs ?? []);
        })
        .catch(() => live && setError(t("message.gifs.offline")));
    }, q ? 350 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, t]);
  return (
    <div ref={box} role="dialog" aria-label={t("message.gifs.dialog")} className="absolute bottom-full left-0 z-30 mb-1 flex w-[340px] flex-col rounded-xl border border-border bg-raised shadow-overlay">
      <div className="p-2 pb-1">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("message.gifs.search")} aria-label={t("message.gifs.search")} className={`${fieldBase} h-8 w-full px-2.5 text-[13px]`} />
      </div>
      <div className="h-[260px] overflow-y-auto p-2 pt-1">
        {error ? (
          <p className="pt-8 text-center text-[13px] text-danger">{error}</p>
        ) : !gifs ? (
          <p className="pt-8 text-center text-[13px] text-muted">{t("common.loading")}</p>
        ) : !gifs.length ? (
          <p className="pt-8 text-center text-[13px] text-muted">{t("message.gifs.none", { q })}</p>
        ) : (
          <div className="columns-2 gap-1.5">
            {gifs.map((g) => (
              <button key={g.id} type="button" title={g.title} aria-label={g.title || "GIF"} onClick={() => onPick(g.url)} className="mb-1.5 block w-full overflow-hidden rounded-lg bg-well hover:opacity-90">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.preview} alt="" loading="lazy" referrerPolicy="no-referrer" className="block w-full" style={{ aspectRatio: `${g.width} / ${g.height}` }} />
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="border-t border-border px-2.5 py-1 text-right text-[10px] font-semibold tracking-wide text-muted">{t("message.gifs.powered")}</p>
    </div>
  );
}
