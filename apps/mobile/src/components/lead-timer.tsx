import { useEffect, useState } from "react";
import { T } from "./ui";

/** Reply-limit countdown (e.g. "Reply in 11:42" / "4 min late"). */
export function LeadTimer({ dueAt, repliedAt, size = 13 }: { dueAt: string | null; repliedAt: string | null; size?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!dueAt || repliedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [dueAt, repliedAt]);
  if (repliedAt) return <T tone="success" size={size} weight="600">Replied</T>;
  if (!dueAt) return null;
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) {
    const m = Math.ceil(-ms / 60000);
    return <T tone="danger" size={size} weight="700">{m < 60 ? `${m} min late` : m < 2880 ? `${Math.floor(m / 60)}h ${m % 60}m late` : `${Math.floor(m / 1440)}d late`}</T>;
  }
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return <T tone={m < 5 ? "danger" : "brandText"} size={size} weight="700">Reply in {m}:{String(s).padStart(2, "0")}</T>;
}
