"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { isActivityNotification, RealtimeEvent, type NotificationPayload } from "@connect/shared";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import { useRealtime } from "./realtime-provider";
import { toast as showToast } from "./toast";
import { desktop, NOTIFICATIONS_CHANGED } from "./desktop/bridge";
import { tNow, useDateLocale, useT } from "@/lib/i18n/client"; // Connect desktop app bridge; undefined in a browser

type Item = NotificationPayload & { read: boolean };

/** window event: the bell's unread count (the rail adds the Chats count for the desktop app's badge). */
export const BELL_COUNT = "connect:bell-count";


function timeAgo(iso: string, locale: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return tNow("time.now");
  if (s < 3600) return tNow("time.minutesShort", { count: Math.floor(s / 60) });
  if (s < 86400) return tNow("time.hoursShort", { count: Math.floor(s / 3600) });
  return new Date(iso).toLocaleDateString(locale);
}

export function NotificationBell({ variant = "button" }: { variant?: "button" | "rail" }) {
  const pathname = usePathname();
  const t = useT();
  const locale = useDateLocale();
  const { socket } = useRealtime();
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<NotificationPayload | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/notifications", { cache: "no-store" });
    if (!r.ok) return;
    const d = (await r.json()) as { items: Item[]; unread: number };
    setItems(d.items);
    setUnread(d.unread);
  }, []);

  useEffect(() => {
    void load();
    window.addEventListener(NOTIFICATIONS_CHANGED, load); // a desktop notification button marked something read
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, load);
  }, [load]);

  // Moving to another page often marks things read (opening a chat, Activity): re-check the count
  // (not on the first render — the effect above already loaded it)
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    void load();
  }, [pathname, load]);

  // Two bells are mounted (rail + narrow-screen header); only the rail one drives the desktop app, so each
  // notification shows once and the dock / taskbar badge has one owner
  const owner = variant === "rail";
  useEffect(() => {
    // The rail adds the Chats count and sets the dock / taskbar / menu-bar number in the desktop app
    if (owner) window.dispatchEvent(new CustomEvent(BELL_COUNT, { detail: unread }));
  }, [unread, owner]);

  useEffect(() => {
    if (!socket) return;
    const onNew = (n: NotificationPayload) => {
      // Messages count on the Chats icon and lead alerts on Leads, not the bell (they still pop up below and on the desktop)
      if (isActivityNotification(n.kind)) {
        setItems((prev) => [{ ...n, read: false }, ...prev.filter((p) => p.id !== n.id)].slice(0, 20));
        setUnread((u) => u + 1);
      }
      if (owner) desktop()?.notify({ title: n.title, body: n.body ?? "", url: n.url ?? undefined, id: n.id, kind: n.kind }); // desktop app: native notification (kind picks its buttons)
      // Desktop 0.3.5+: the system banner shows it — no second box inside the window (older apps keep the box)
      if (!desktop()?.alwaysNativeNotify && !(n.url && location.pathname + location.search === n.url.split("?")[0] && document.visibilityState === "visible")) setToast(n);
    };
    socket.on(RealtimeEvent.NotificationNew, onNew);
    socket.on(RealtimeEvent.NotificationRead, load); // read here, in another tab, or on the phone
    socket.on("connect", load); // catch up on anything missed while offline
    return () => {
      socket.off(RealtimeEvent.NotificationNew, onNew);
      socket.off(RealtimeEvent.NotificationRead, load);
      socket.off("connect", load);
    };
  }, [socket, load, owner]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function markAllRead() {
    setItems((p) => p.map((i) => ({ ...i, read: true })));
    setUnread(0);
    const r = await fetch("/api/notifications", { method: "POST" }).catch(() => null);
    if (!r?.ok) {
      void load(); // put the real count back
      showToast(t("activity.couldntMarkAll"), { tone: "error" });
    }
  }

  const toastEl = toast && (
    <div role="status" className="fixed right-4 bottom-4 z-30 w-[340px] max-w-[calc(100vw-32px)] rounded-lg border border-border bg-raised p-4 shadow-overlay">
      <div className="text-[13px] font-semibold">{toast.title}</div>
      {toast.body && <div className="mt-0.5 text-[13px] text-text2">{toast.body}</div>}
    </div>
  );

  if (variant === "rail") {
    const on = pathname.startsWith("/activity");
    return (
      <>
        <Link href="/activity" title={t("nav.activity")} aria-label={unread ? t("activity.activityUnread", { count: unread }) : t("nav.activity")} aria-current={on ? "page" : undefined} className={`rail ${on ? "rail-on" : ""}`}>
          <Icon name="bell" size={20} />
          <span className="rail-label">{t("nav.activity")}</span>
          {unread > 0 && !on && <RailBadge n={unread} />}
        </Link>
        {toastEl}
      </>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={unread ? t("activity.notificationsUnread", { count: unread }) : t("activity.notifications")}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-text2 hover:bg-hover hover:text-text"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] leading-[18px] font-bold text-white tnum">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-[340px] max-w-[calc(100vw-32px)] overflow-hidden rounded-lg border border-border bg-raised shadow-overlay">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="font-bold">{t("activity.notifications")}</span>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} className="text-[13px] font-semibold text-brand-text hover:underline">{t("activity.markAllRead")}</button>
            )}
          </div>
          <ul className="max-h-[360px] overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-muted">{t("activity.allCaughtUp")}</li>}
            <li className="border-t border-border"><Link href="/activity" onClick={() => setOpen(false)} className="block px-4 py-2 text-center text-[13px] font-semibold text-brand-text hover:bg-hover">{t("activity.seeAllActivity")}</Link></li>
            {items.map((n) => (
              <li key={n.id} className="border-b border-border last:border-0">
                <Link
                  href={`/activity/open/${n.id}`}
                  prefetch={false}
                  onClick={() => {
                    setOpen(false);
                    // Mark read here straight away; the server does it as the link opens
                    if (!n.read) {
                      setItems((p) => p.map((i) => (i.id === n.id ? { ...i, read: true } : i)));
                      setUnread((u) => Math.max(0, u - 1));
                    }
                  }}
                  className={`flex gap-3 px-4 py-3 hover:bg-hover ${n.read ? "" : "bg-tint/40"}`}>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-brand"}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold">{n.title}</span>
                    <span className="shrink-0 text-[12px] text-muted">{timeAgo(n.createdAt, locale)}</span>
                  </div>
                  {n.body && <p className="mt-0.5 line-clamp-2 text-[13px] text-text2">{n.body}</p>}
                </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {toastEl}
    </div>
  );
}

/** Red count on a rail icon (design: top 3px, right 2px, 18px pill, ring in the rail colour). */
export function RailBadge({ n }: { n: number }) {
  return (
    <span className="tnum absolute top-[1px] right-[5px] flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-[5px] text-[10px] font-bold text-white ring-2 ring-surface">
      {n > 99 ? "99+" : n}
    </span>
  );
}
