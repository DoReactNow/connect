"use client";

import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

/** "Back" for error / not-found pages: browser back, or Home when there's nothing to go back to. */
export function BackButton({ className, label }: { className?: string; label?: string }) {
  const router = useRouter();
  const t = useT();
  return (
    <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))} className={className}>
      {label ?? t("common.back")}
    </button>
  );
}
