"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "../realtime-provider";

/** Re-render the page when any lead in this org changes (debounced). */
export function LiveRefresh() {
  const router = useRouter();
  const { socket } = useRealtime();
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!socket) return;
    const on = () => {
      if (t.current) clearTimeout(t.current);
      t.current = setTimeout(() => router.refresh(), 600);
    };
    socket.on(RealtimeEvent.LeadChanged, on);
    socket.on("connect", on);
    const tick = setInterval(on, 60_000); // timers and "past limit" lists move on their own
    return () => {
      socket.off(RealtimeEvent.LeadChanged, on);
      socket.off("connect", on);
      clearInterval(tick);
    };
  }, [socket, router]);
  return null;
}
