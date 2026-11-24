"use client";

import { useRouter } from "next/navigation";

export function MarkAllRead() {
  const router = useRouter();
  return (
    <button type="button" onClick={async () => { await fetch("/api/notifications", { method: "POST" }); router.refresh(); }} className="rounded-md px-3 py-1.5 text-[13px] font-semibold text-brand-text hover:bg-tint">
      Mark all read
    </button>
  );
}
