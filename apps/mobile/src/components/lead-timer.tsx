import { useEffect, useState } from "react";
import { Pill } from "./kit";
import { T } from "./ui";
import { useT } from "@/lib/i18n";
import { t } from "@/lib/i18n/core";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
const late = (ms: number) => {
  const m = Math.ceil(-ms / 60000);
  return m < 60 ? t("leads.minLate", { n: m }) : m < 2880 ? t("leads.hmLate", { h: Math.floor(m / 60), m: m % 60 }) : t("leads.dLate", { n: Math.floor(m / 1440) });
};

/** Reply-limit countdown (e.g. "Reply in 11:42" / "4 min late"). */
export function LeadTimer({ dueAt, repliedAt, size = 13 }: { dueAt: string | null; repliedAt: string | null; size?: number }) {
  const now = useNow(!!dueAt && !repliedAt);
  const tt = useT();
  if (repliedAt) return <T tone="success" size={size} weight="600">{tt("leads.replied")}</T>;
  if (!dueAt) return null;
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) return <T tone="danger" size={size} weight="700">{late(ms)}</T>;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return <T tone={m < 5 ? "danger" : "brandText"} size={size} weight="700">{tt("leads.replyIn", { time: `${m}:${String(s).padStart(2, "0")}` })}</T>;
}

/** The same timer as a pill with a clock (design p8.py → sla: green replied, amber running, red late). */
export function LeadTimerPill({ dueAt, repliedAt, receivedAt }: { dueAt: string | null; repliedAt: string | null; receivedAt: string }) {
  const now = useNow(!!dueAt && !repliedAt);
  const tt = useT();
  if (repliedAt) {
    const m = Math.max(1, Math.round((new Date(repliedAt).getTime() - new Date(receivedAt).getTime()) / 60000));
    return <Pill icon="clock" tone="success" label={m < 120 ? tt("leads.repliedIn", { n: m }) : tt("leads.replied")} />;
  }
  if (!dueAt) return null;
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) return <Pill icon="clock" tone="danger" label={late(ms)} />;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return <Pill icon="clock" tone={m < 5 ? "danger" : "warning"} label={m >= 10 ? tt("leads.minLeft", { n: m }) : tt("leads.timeLeft", { time: `${m}:${String(s).padStart(2, "0")}` })} />;

}
