"use client";

import { useTransition } from "react";
import { markNotificationsRead } from "../home-actions";
import { useT } from "@/lib/i18n/client";

export function MarkOneRead({ id }: { id: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => markNotificationsRead([id]))}
      aria-label={t("activity.markAsRead")}
      title={t("activity.markAsRead")}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-surface text-[13px] text-text2 shadow-sm hover:bg-hover hover:text-text"
    >
      ✓
    </button>
  );
}

/** Mark only the items this filter shows as read. */
export function MarkShownRead({ ids }: { ids: string[] }) {
  const t = useT();
  const [pending, start] = useTransition();
  if (!ids.length) return null;
  return (
    <button type="button" disabled={pending} onClick={() => start(() => markNotificationsRead(ids))} className="rounded-md px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap text-text2 hover:bg-hover">
      {t("activity.markTheseRead")}
    </button>
  );
}
