"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EMOJI_GROUPS, searchEmoji } from "@connect/shared/emoji";
import { QUICK_REACTIONS } from "@connect/shared/reactions";

const RECENT_KEY = "connect.recentEmoji";
const DEFAULT_RECENT: string[] = [...QUICK_REACTIONS];

function recent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(v) && v.length ? v.filter((x): x is string => typeof x === "string").slice(0, 16) : DEFAULT_RECENT;
  } catch {
    return DEFAULT_RECENT;
  }
}
function remember(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 16)));
  } catch {}
}

/**
 * Full emoji picker (composer Emoji button + message reactions): search by name, Recent, then every group.
 * 1,000+ emoji from packages/shared/src/emoji.ts. Esc or a click outside closes it.
 */
export function EmojiPicker({ onPick, onClose, className = "" }: { onPick: (emoji: string) => void; onClose: () => void; className?: string }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [recents] = useState(recent);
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
  const found = useMemo(() => searchEmoji(q), [q]);
  const pick = (e: string) => {
    remember(e);
    onPick(e);
  };
  const cell = (e: { char: string; name: string }) => (
    <button key={e.char} type="button" title={e.name} aria-label={e.name} onClick={() => pick(e.char)} className="flex h-8 w-8 items-center justify-center rounded-md text-[20px] hover:bg-hover">{e.char}</button>
  );
  const groups = [{ group: "Recent", items: recents.map((c) => ({ char: c, name: "recently used" })) }, ...EMOJI_GROUPS];
  const tabs = ["🕘", "😀", "👋", "🐶", "🍔", "✈️", "⚽", "💡", "❤️"];
  return (
    <div ref={box} role="dialog" aria-label="Emoji" className={`z-30 flex w-[320px] flex-col rounded-xl border border-border bg-raised shadow-overlay ${className}`}>
      <div className="p-2 pb-1">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search emoji" aria-label="Search emoji"
          className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] text-text outline-none focus:border-brand" />
      </div>
      {!q && (
        <div role="tablist" className="flex justify-between border-b border-border px-2 pb-1">
          {groups.map((g, i) => (
            <button key={g.group} type="button" role="tab" aria-selected={tab === i} title={g.group} onClick={() => setTab(i)}
              className={`flex h-7 w-7 items-center justify-center rounded-md text-[15px] ${tab === i ? "bg-tint" : "opacity-70 hover:bg-hover hover:opacity-100"}`}>{tabs[i]}</button>
          ))}
        </div>
      )}
      <div className="h-[220px] overflow-y-auto p-2">
        {q ? (
          found.length ? <div className="grid grid-cols-8 gap-0.5">{found.map(cell)}</div> : <p className="pt-8 text-center text-[13px] text-muted">No emoji for “{q}”</p>
        ) : (
          <>
            <p className="mb-1 px-0.5 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{groups[tab]!.group}</p>
            <div className="grid grid-cols-8 gap-0.5">{groups[tab]!.items.map(cell)}</div>
          </>
        )}
      </div>
    </div>
  );
}
