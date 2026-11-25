"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { fieldBase } from "@/components/ui";
import { saveKeywords } from "../notification-actions";
import { useT } from "@/lib/i18n/client";

/** Keyword alerts as chips with "Add keyword" (board SetNotifications). Saves on every change. */
export function KeywordChips({ initial }: { initial: string[] }) {
  const router = useRouter();
  const t = useT();
  const [words, setWords] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (next: string[]) => {
    const before = words;
    setWords(next);
    setError(null);
    start(async () => {
      const r = await saveKeywords(next);
      if (!r.ok) {
        setWords(before);
        setError(r.error);
      } else router.refresh();
    });
  };
  const add = () => {
    const w = draft.trim().toLowerCase();
    if (w.length < 2 || w.length > 40) return setError(t("settings.notif.keywordLength"));
    if (words.length >= 20) return setError(t("settings.notif.keywordMax"));
    setDraft("");
    setAdding(false);
    if (!words.includes(w)) save([...words, w]);
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {words.map((k) => (
        <span key={k} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tint pr-1.5 pl-2.5 text-[13px] font-semibold text-brand-text">
          {k}
          <button type="button" disabled={pending} aria-label={t("settings.notif.removeKeyword", { word: k })} onClick={() => save(words.filter((x) => x !== k))} className="flex rounded-full hover:opacity-70">
            <Icon name="x" size={13} strokeWidth={2} />
          </button>
        </span>
      ))}
      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); add(); }} className="inline-flex items-center gap-1.5">
          <label htmlFor="kw-new" className="sr-only">{t("settings.notif.newKeyword")}</label>
          <input id="kw-new" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => !draft.trim() && setAdding(false)} onKeyDown={(e) => e.key === "Escape" && setAdding(false)} maxLength={40} placeholder={t("settings.notif.keywordPlaceholder")} className={`${fieldBase} h-7 w-[150px] rounded-full text-[13px]`} />
          <button type="submit" className="h-7 rounded-full bg-brand px-2.5 text-[12px] font-semibold text-on-brand">{t("common.add")}</button>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text">
          <Icon name="plus" size={13} />{t("settings.notif.addKeyword")}
        </button>
      )}
      {error && <span role="alert" className="text-[12px] text-danger">{error}</span>}
    </div>
  );
}
