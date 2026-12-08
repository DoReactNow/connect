import { t } from "@/lib/i18n/core";

/** "just now", "5m ago", "3h ago", "2d ago" — Signed-in devices → last active (phone parity C5, 2026-12-09). */
export function agoText(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (min < 1) return t("account.justNow");
  if (min < 60) return t("account.minutesAgo", { count: min });
  const h = Math.floor(min / 60);
  if (h < 24) return t("account.hoursAgo", { count: h });
  return t("account.daysAgo", { count: Math.floor(h / 24) });
}
