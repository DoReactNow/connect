"use client";

import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

export function MarkAllRead() {
  const router = useRouter();
  const t = useT();
  return (
    <button type="button" onClick={async () => { await fetch("/api/notifications", { method: "POST" }); router.refresh(); }} className="rounded-md px-3 py-1.5 text-[13px] whitespace-nowrap font-semibold text-brand-text hover:bg-tint">
      {t("activity.markAllRead")}
    </button>
  );
}
