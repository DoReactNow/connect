"use client";

import { useRouter } from "next/navigation";

/** "← Back" on Support / Terms / Privacy (QA 26 Nov: no way back from Support in the desktop app). */
export function LegalBack() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
      className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[14px] font-semibold text-brand-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"
    >
      <span aria-hidden>←</span> Back
    </button>
  );
}
