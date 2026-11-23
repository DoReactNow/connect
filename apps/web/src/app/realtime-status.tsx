"use client";

import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { RealtimeEvent, type HelloPayload } from "@connect/shared";

const url = process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:4001";

export function RealtimeStatus() {
  const [status, setStatus] = useState("Connecting to realtime server…");

  useEffect(() => {
    const socket = io(url, { transports: ["websocket"] });
    socket.on(RealtimeEvent.Hello, (p: HelloPayload) => setStatus(`Realtime connected (protocol v${p.protocol})`));
    socket.on("connect_error", () => setStatus(`Realtime server not reachable at ${url}`));
    return () => {
      socket.disconnect();
    };
  }, []);

  return (
    <span className="inline-flex items-center gap-2">
      <span className={`h-2 w-2 rounded-full ${status.startsWith("Realtime connected") ? "bg-online" : "bg-offline"}`} />
      {status}
    </span>
  );
}
