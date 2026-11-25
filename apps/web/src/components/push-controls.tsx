"use client";

import { useEffect, useState, useTransition } from "react";
import { btn } from "./ui";
import { useRealtime } from "./realtime-provider";
import { useT } from "@/lib/i18n/client";

type PushState = "checking" | "unsupported" | "blocked" | "off" | "on" | "no-key";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function PushControls({ vapidPublicKey, sendTest }: { vapidPublicKey: string; sendTest: () => Promise<{ ok: boolean; message: string }> }) {
  const { status } = useRealtime();
  const t = useT();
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
    if (!r.ok) setMsg(t("settings.notif.push.couldNotSave"));
  }

  const label: Record<PushState, string> = {
    checking: t("settings.notif.push.checking"),
    unsupported: t("settings.notif.push.unsupported"),
    blocked: t("settings.notif.push.blocked"),
    off: t("settings.notif.push.off"),
    on: t("settings.notif.push.on"),
    "no-key": t("settings.notif.push.noKey"),
  };

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2 text-[14px]">
        <li className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${status === "connected" ? "bg-online" : status === "connecting" ? "bg-away" : "bg-offline"}`} />
          {t("settings.notif.push.live")} {status === "connected" ? t("settings.notif.push.connected") : status === "connecting" ? t("settings.notif.push.connecting") : t("settings.notif.push.offline")}
        </li>
        <li className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${push === "on" ? "bg-online" : push === "off" || push === "checking" ? "bg-away" : "bg-offline"}`} />
          {label[push]}
        </li>
      </ul>
      <div className="flex flex-wrap gap-2">
        {push === "off" && (
          <button type="button" onClick={enable} className={`${btn.secondary} h-10 px-4 text-sm`}>{t("settings.notif.push.turnOn")}</button>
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
          {pending ? t("settings.notif.push.sending") : t("settings.notif.push.sendTest")}
        </button>
      </div>
      {msg && <p role="status" className="text-[13px] text-text2">{msg}</p>}
    </div>
  );
}
