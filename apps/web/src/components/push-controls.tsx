"use client";

import { useEffect, useState, useTransition } from "react";
import { btn } from "./ui";
import { useRealtime } from "./realtime-provider";

type PushState = "checking" | "unsupported" | "blocked" | "off" | "on" | "no-key";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function PushControls({ vapidPublicKey, sendTest }: { vapidPublicKey: string; sendTest: () => Promise<{ ok: boolean; message: string }> }) {
  const { status } = useRealtime();
  const [push, setPush] = useState<PushState>("checking");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      if (!vapidPublicKey) return setPush("no-key");
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setPush("unsupported");
      if (Notification.permission === "denied") return setPush("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setPush(sub && Notification.permission === "granted" ? "on" : "off");
      if (sub) void fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) });
    })().catch(() => setPush("unsupported"));
  }, [vapidPublicKey]);

  async function enable() {
    setMsg(null);
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return setPush(perm === "denied" ? "blocked" : "off");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) }));
    const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) });
    setPush(r.ok ? "on" : "off");
    if (!r.ok) setMsg("Could not save this device. Try again.");
  }

  const label: Record<PushState, string> = {
    checking: "Checking…",
    unsupported: "This browser can’t show desktop notifications.",
    blocked: "Notifications are blocked for this site. Allow them in the browser’s site settings.",
    off: "Desktop notifications are off on this device.",
    on: "Desktop notifications are on for this device.",
    "no-key": "Web Push isn’t configured on the server (VAPID keys missing).",
  };

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2 text-[14px]">
        <li className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${status === "connected" ? "bg-online" : status === "connecting" ? "bg-away" : "bg-offline"}`} />
          Live connection: {status === "connected" ? "connected" : status === "connecting" ? "connecting…" : "offline"}
        </li>
        <li className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${push === "on" ? "bg-online" : push === "off" || push === "checking" ? "bg-away" : "bg-offline"}`} />
          {label[push]}
        </li>
      </ul>
      <div className="flex flex-wrap gap-2">
        {push === "off" && (
          <button type="button" onClick={enable} className={`${btn.secondary} h-10 px-4 text-sm`}>Turn on desktop notifications</button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await sendTest();
              setMsg(r.message);
            })
          }
          className={`${btn.primary} h-10 px-4 text-sm`}
        >
          {pending ? "Sending…" : "Send test notification"}
        </button>
      </div>
      {msg && <p role="status" className="text-[13px] text-text2">{msg}</p>}
    </div>
  );
}
