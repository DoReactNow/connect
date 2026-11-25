"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelReminderAction } from "@/app/(app)/chat/actions";
import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";

export interface PendingReminder {
  id: string;
  label: string;
  authorName: string;
  where: string;
  text: string;
  url: string;
}

/** Activity → my pending "Remind me" reminders, soonest first, each with Cancel. */
export function PendingReminders({ items }: { items: PendingReminder[] }) {
  const router = useRouter();
  const t = useT();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const shown = items.filter((r) => !gone.has(r.id));
  if (!shown.length) return null;
  const cancel = (id: string) =>
    start(async () => {
      const r = await cancelReminderAction(id);
      if (!r.ok) return setError(r.error);
      setGone((g) => new Set(g).add(id));
      router.refresh();
    });
  return (
    <div aria-label={t("activity.pendingReminders")}>
      <h2 className="px-2.5 pt-4 pb-1.5 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{t("activity.reminders")}</h2>
      <ul>
        {shown.map((r) => (
          <li key={r.id} className="flex items-start gap-3 rounded-xl py-2 pr-3 pl-3.5 hover:bg-hover">
            <span aria-hidden className="mt-0.5 inline-flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-tint text-brand-text"><Icon name="bell" size={17} strokeWidth={2} /></span>
            <Link href={r.url} className="min-w-0 flex-1">
              <span className="block text-[14px] leading-5 font-medium text-text">{t("activity.reminderLine", { label: r.label, author: r.authorName, where: r.where })}</span>
              <span className="mt-0.5 block truncate text-[13px] text-text2">{r.text}</span>
            </Link>
            <button type="button" onClick={() => cancel(r.id)} className="mt-0.5 shrink-0 rounded-lg px-2 py-1 text-[12px] font-semibold text-danger hover:bg-hover">{t("common.cancel")}</button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="px-3.5 text-[12px] text-danger">{error}</p>}
    </div>
  );
}
