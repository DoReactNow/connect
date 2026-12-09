"use client";

import { btn } from "../ui";
import { useT } from "@/lib/i18n/client";

/** "Couldn't load this" + Try again, instead of "Loading…" forever when a request fails (QA P1-13). */
export function LoadError({ onRetry, className = "p-8" }: { onRetry: () => void; className?: string }) {
  const t = useT();
  return (
    <div role="alert" className={`flex flex-col items-center gap-2 text-center text-[13px] text-text2 ${className}`}>
      <span>{t("common.loadFailed")}</span>
      <button type="button" onClick={onRetry} className={`${btn.secondary} h-8 px-3 text-[13px]`}>{t("common.retry")}</button>
    </div>
  );
}
