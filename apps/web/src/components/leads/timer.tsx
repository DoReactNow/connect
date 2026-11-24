"use client";

import { useEffect, useState } from "react";
import { Icon } from "../icons";

function mins(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "6 min left" / "Overdue 9m" / "Replied in 4m". */
export function ReplyTimer({ timed, receivedAt, dueAt, repliedAt, closed, size = "sm" }: { timed: boolean; receivedAt: string; dueAt: string | null; repliedAt: string | null; closed?: boolean; size?: "sm" | "md" }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timed || repliedAt || closed) return;
    const i = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(i);
  }, [timed, repliedAt, closed]);

  const cls = `tnum inline-flex items-center gap-1 whitespace-nowrap ${size === "md" ? "h-7 px-2.5 text-[13px]" : "h-[22px] px-2 text-[12px]"}`;
  const clock = <Icon name="clock" size={12} strokeWidth={2} />;
  if (repliedAt)
    return <span className={`rounded-full bg-success-tint font-semibold text-success ${cls}`}>{clock}Replied in {mins(new Date(repliedAt).getTime() - new Date(receivedAt).getTime())}</span>;
  if (!timed || !dueAt || closed) return null;
  const left = new Date(dueAt).getTime() - now;
  if (left <= 0) return <span className={`rounded-full bg-danger-tint font-semibold text-danger ${cls}`}>{clock}Overdue {mins(left)}</span>;
  const warn = left < 5 * 60000;
  return (
    <span className={`rounded-full font-semibold ${warn ? "bg-warn-tint text-warning" : "bg-tint text-brand-text"} ${cls}`}>
      {clock}{size === "md" ? "First reply due in " : ""}{Math.max(1, Math.ceil(left / 60000))} min{size === "md" ? "" : " left"}
    </span>
  );
}
