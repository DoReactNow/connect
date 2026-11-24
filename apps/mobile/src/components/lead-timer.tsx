import { useEffect, useState } from "react";
import { Pill } from "./kit";
import { T } from "./ui";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}
const late = (ms: number) => {
  const m = Math.ceil(-ms / 60000);
  return m < 60 ? `${m} min late` : m < 2880 ? `${Math.floor(m / 60)}h ${m % 60}m late` : `${Math.floor(m / 1440)}d late`;
};

/** Reply-limit countdown (e.g. "Reply in 11:42" / "4 min late"). */
export function LeadTimer({ dueAt, repliedAt, size = 13 }: { dueAt: string | null; repliedAt: string | null; size?: number }) {
  const now = useNow(!!dueAt && !repliedAt);
  if (repliedAt) return <T tone="success" size={size} weight="600">Replied</T>;
  if (!dueAt) return null;
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) return <T tone="danger" size={size} weight="700">{late(ms)}</T>;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return <T tone={m < 5 ? "danger" : "brandText"} size={size} weight="700">Reply in {m}:{String(s).padStart(2, "0")}</T>;
}

/** The same timer as a pill with a clock (design p8.py → sla: green replied, amber running, red late). */
export function LeadTimerPill({ dueAt, repliedAt, receivedAt }: { dueAt: string | null; repliedAt: string | null; receivedAt: string }) {
  const now = useNow(!!dueAt && !repliedAt);
  if (repliedAt) {
    const m = Math.max(1, Math.round((new Date(repliedAt).getTime() - new Date(receivedAt).getTime()) / 60000));
    return <Pill icon="clock" tone="success" label={m < 120 ? `Replied in ${m}m` : "Replied"} />;
  }
  if (!dueAt) return null;
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) return <Pill icon="clock" tone="danger" label={late(ms)} />;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return <Pill icon="clock" tone={m < 5 ? "danger" : "warning"} label={m >= 10 ? `${m} min left` : `${m}:${String(s).padStart(2, "0")} left`} />;
}
