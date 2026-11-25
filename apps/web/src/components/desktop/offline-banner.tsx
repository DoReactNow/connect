"use client";

/**
 * Board DOffline — in the desktop app and the browser:
 * - no network: a banner "You're offline …" with "Retrying in Ns" and "Retry now";
 * - network fine but the live connection dropped: a "Reconnecting…" pill.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useRealtime } from "@/components/realtime-provider";
import { btn } from "@/components/ui";
import { setTopSpace } from "./bridge";
import { useT } from "@/lib/i18n/client";

const BANNER = 40;

export function OfflineBanner() {
  const tr = useT();
  const { socket, status } = useRealtime();
  const [online, setOnline] = useState(true);
  const [left, setLeft] = useState(8);
  const [checking, setChecking] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const wait = useRef(8);
  const everConnected = useRef(false);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const retry = useCallback(async () => {
    setChecking(true);
    try {
      const r = await fetch("/api/health", { cache: "no-store" });
      if (r.ok) {
        setOnline(true);
        if (socket && !socket.connected) socket.connect();
        return;
      }
    } catch {}
    finally {
      setChecking(false);
    }
    wait.current = Math.min(wait.current * 2, 120); // 8 s, 16 s, … up to 2 min
    setLeft(wait.current);
  }, [socket]);

  // Count down while offline, then check again by itself
  useEffect(() => {
    if (online) {
      wait.current = 8;
      setLeft(8);
      return;
    }
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [online]);
  useEffect(() => {
    if (!online && left === 0 && !checking) void retry();
  }, [online, left, checking, retry]);

  // Live connection: show "Reconnecting…" only after we had been connected, and only if it lasts more than 2 s
  useEffect(() => {
    if (status === "connected") {
      everConnected.current = true;
      setReconnecting(false);
      return;
    }
    if (!everConnected.current) return;
    const t = setTimeout(() => setReconnecting(true), 2000);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    setTopSpace("banner", online ? 0 : BANNER);
    return () => setTopSpace("banner", 0);
  }, [online]);

  if (!online)
    return (
      <div role="status" className="connect-offline fixed inset-x-0 top-[var(--connect-bar,0px)] z-[55] flex h-10 items-center gap-2.5 border-b border-border bg-warn-tint px-5 text-[13px] font-semibold text-warning">
        <Icon name="alert" size={16} strokeWidth={2} />
        {/* No outbox yet, so we don't promise that messages queue up — they can be sent again once back online. */}
        <span className="min-w-0 flex-1 truncate">{tr("nav.desktop.offline")}</span>
        <span className="tnum font-medium">{checking ? tr("nav.desktop.checking") : tr("nav.desktop.retryingIn", { count: left })}</span>
        <button type="button" disabled={checking} onClick={() => void retry()} className={`${btn.secondary} h-7 px-3 text-[12px] whitespace-nowrap`}>{tr("nav.desktop.retryNow")}</button>
      </div>
    );

  if (reconnecting && status !== "connected")
    return (
      <div role="status" className="pointer-events-none fixed top-[calc(var(--connect-top,0px)+18px)] left-1/2 z-[55] flex h-[34px] -translate-x-1/2 items-center gap-2 rounded-full bg-text px-3.5 text-[13px] font-semibold text-bg shadow-overlay">
        <Icon name="loader" size={15} strokeWidth={2.2} className="animate-spin" />
        {tr("nav.desktop.reconnecting")}
      </div>
    );

  return null;
}
