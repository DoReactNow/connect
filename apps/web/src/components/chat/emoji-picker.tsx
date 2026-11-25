"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EMOJI_GROUPS, searchEmoji } from "@connect/shared/emoji";
import { QUICK_REACTIONS } from "@connect/shared/reactions";
import { CustomEmojiImg, useChatExtras } from "./extras";
import { EmojiAdminModal } from "./emoji-admin";
import { useT } from "@/lib/i18n/client";
import type { TKey } from "@/lib/i18n/core";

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
export function EmojiPicker({ onPick, onClose, className = "", custom = true }: { onPick: (emoji: string) => void; onClose: () => void; className?: string; /** Offer the team's own emoji (":name:") — off where only real emoji fit (status) */ custom?: boolean }) {
  const [q, setQ] = useState("");
  const t = useT();
  const extras = useChatExtras();
  const team = custom ? extras.emoji : [];
  const [admin, setAdmin] = useState(false);
  const [tab, setTab] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [recents] = useState(recent);
  useEffect(() => {
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-emoji-admin]") && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[data-emoji-admin]") && onClose();
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  const found = useMemo(() => searchEmoji(q), [q]);
  const teamFound = q ? team.filter((e) => e.name.includes(q.trim().toLowerCase().replace(/^:|:$/g, ""))) : team;
  const pick = (e: string) => {
    remember(e);
    onPick(e);
  };
  const cell = (e: { char: string; name: string }) => (
    <button key={e.char} type="button" title={e.name} aria-label={e.name} onClick={() => pick(e.char)} className="flex h-8 w-8 items-center justify-center rounded-md text-[20px] hover:bg-hover">{e.char}</button>
  );
  const teamCell = (e: { name: string; url: string }) => (
    <button key={e.name} type="button" title={`:${e.name}:`} aria-label={`:${e.name}:`} onClick={() => pick(`:${e.name}:`)} className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-hover">
      <CustomEmojiImg name={e.name} url={e.url} size={22} />
    </button>
  );
  // "Your team" (the organisation's own emoji) first when there are any
  const groups: { group: string; label: string; items: { char: string; name: string }[] }[] = [
    ...(team.length ? [{ group: "Your team", label: t("message.emoji.yourTeam"), items: [] as { char: string; name: string }[] }] : []),
    { group: "Recent", label: t("message.emoji.recent"), items: recents.filter((c) => !c.startsWith(":") || team.some((x) => `:${x.name}:` === c)).map((c) => ({ char: c, name: t("message.emoji.recentlyUsed") })) },
    ...EMOJI_GROUPS.map((g) => ({ ...g, label: t(`message.emoji.groups.${g.group}` as TKey) })),
  ];
  const tabs = [...(team.length ? ["⭐"] : []), "🕘", "😀", "👋", "🐶", "🍔", "✈️", "⚽", "💡", "❤️"];
  const glyph = (c: { char: string; name: string }) => {
    const m = /^:([a-z0-9_-]{2,32}):$/.exec(c.char);
    const t = m ? team.find((x) => x.name === m[1]) : undefined;
    return t ? teamCell(t) : cell(c);
  };
  return (
    <div ref={box} role="dialog" aria-label={t("message.emoji.dialog")} className={`z-30 flex w-[320px] flex-col rounded-xl border border-border bg-raised shadow-overlay ${className}`}>
      <div className="p-2 pb-1">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("message.emoji.search")} aria-label={t("message.emoji.search")}
          className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] text-text outline-none focus:border-brand" />
      </div>
      {!q && (
        <div role="tablist" className="flex justify-between border-b border-border px-2 pb-1">
          {groups.map((g, i) => (
            <button key={g.group} type="button" role="tab" aria-selected={tab === i} title={g.label} onClick={() => setTab(i)}
              className={`flex h-7 w-7 items-center justify-center rounded-md text-[15px] ${tab === i ? "bg-tint" : "opacity-70 hover:bg-hover hover:opacity-100"}`}>{tabs[i]}</button>
          ))}
        </div>
      )}
      <div className="h-[220px] overflow-y-auto p-2">
        {q ? (
          found.length || teamFound.length ? <div className="grid grid-cols-8 gap-0.5">{teamFound.map(teamCell)}{found.map(cell)}</div> : <p className="pt-8 text-center text-[13px] text-muted">{t("message.emoji.none", { q })}</p>
        ) : (
          <>
            <p className="mb-1 px-0.5 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{groups[Math.min(tab, groups.length - 1)]!.label}</p>
            <div className="grid grid-cols-8 gap-0.5">
              {groups[Math.min(tab, groups.length - 1)]!.group === "Your team" ? team.map(teamCell) : groups[Math.min(tab, groups.length - 1)]!.items.map(glyph)}
            </div>
          </>
        )}
      </div>
      {custom && extras.canManage && (
        <div className="border-t border-border px-2 py-1.5">
          <button type="button" onClick={() => setAdmin(true)} className="text-[12px] font-semibold text-brand-text hover:underline">{t("message.emoji.add")}</button>
        </div>
      )}
      {admin && <EmojiAdminModal onClose={() => setAdmin(false)} />}
    </div>
  );
}
