"use client";

/**
 * The web side of the Connect desktop app (apps/desktop). Mounted once in the (app) layout; in a normal browser it only
 * handles ?popout=1 and the shared CSS.
 * - DMac: drag strip + room in the rail for the traffic lights (window uses titleBarStyle hiddenInset).
 * - DWindows: 36px title bar "Connect — #channel" with "Search or jump to… Ctrl K" (opens the command palette);
 *   Windows draws its own minimise / maximise / close buttons on the right (titleBarOverlay).
 * - DPopout: conversation only, slim header with Keep on top + Return to main window.
 * - DTray: tells the shell my organisation, other organisations and status; carries out tray / notification commands.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RealtimeEvent } from "@connect/shared";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { useRealtime } from "@/components/realtime-provider";
import { btn, field } from "@/components/ui";
import { desktop, NOTIFICATIONS_CHANGED, rpc, setTopSpace, type DesktopCommand } from "./bridge";
import { useT } from "@/lib/i18n/client";

const WIN_BAR = 36;
const POPOUT_BAR = 40;

const CSS = `
.connect-drag{-webkit-app-region:drag}
.connect-drag button,.connect-drag a,.connect-nodrag{-webkit-app-region:no-drag}
:root{--connect-top:calc(var(--connect-bar,0px) + var(--connect-banner,0px))}
html[data-connect-shift] [data-app-root]{height:calc(100dvh - var(--connect-top));margin-top:var(--connect-top);transform:translateZ(0)}
html[data-desktop="darwin"]:not([data-fullscreen]):not([data-popout]) nav[data-rail]{padding-top:44px}
html[data-desktop="darwin"]:not([data-fullscreen]):not([data-popout]) .connect-offline{padding-left:84px}
html[data-popout] [data-app-root]>div>header:first-child{display:none}
html[data-popout] [data-app-root] .fixed.top-14{top:0!important}
html[data-popout] a[data-back-to-chats]{display:none}
`;

type Conv = { id: string; kind: string; name: string | null; member_ids: string[] | null };
type Person = { id: string; name: string };
const convCache = new Map<string, Conv>();
const people = new Map<string, string>();
const looked = new Set<string>();

async function loadConversations() {
  const [c, d] = await Promise.all([
    fetch("/api/chat/conversations", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { conversations: [] })) as Promise<{ conversations: Conv[] }>,
    people.size ? null : (fetch("/api/chat/directory", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { people: [] })) as Promise<{ people: Person[] }>),
  ]);
  for (const x of c.conversations ?? []) convCache.set(x.id, x);
  for (const p of d?.people ?? []) people.set(p.id, p.name);
}

function conversationTitle(c: Conv, meId: string) {
  if (c.kind === "channel" || c.kind === "private") return `#${c.name ?? "channel"}`;
  const others = (c.member_ids ?? []).filter((u) => u !== meId).map((u) => people.get(u) ?? "Someone");
  if (c.kind === "dm") return others[0] ?? "Note to self";
  return c.name || others.slice(0, 3).join(", ") + (others.length > 3 ? ` +${others.length - 3}` : "");
}

const SECTIONS: Record<string, string> = { chat: "Chat", tasks: "Tasks", leads: "Leads", activity: "Activity", settings: "Settings", search: "Search" };
function sectionTitle(path: string) {
  const seg = path.split("/")[1] ?? "";
  if (!seg) return "Home";
  return SECTIONS[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1).replace(/-/g, " ");
}

/** "Connect — #product-launch" for the window title, the Windows title bar and the pop-out header. */
function usePageTitle(meId: string) {
  const pathname = usePathname();
  const [title, setTitle] = useState(() => sectionTitle(pathname));
  useEffect(() => {
    let live = true;
    const id = /^\/chat\/([0-9a-f-]{36})/i.exec(pathname)?.[1];
    if (!id) return void setTitle(sectionTitle(pathname));
    const show = () => live && convCache.has(id) && setTitle(conversationTitle(convCache.get(id)!, meId));
    if (convCache.has(id)) show();
    else {
      setTitle("Chat");
      if (!looked.has(id)) {
        looked.add(id);
        void loadConversations().then(show).catch(() => {});
      }
    }
    return () => {
      live = false;
    };
  }, [pathname, meId]);
  return title;
}

export function DesktopChrome({ meId, org }: { meId: string; org: { id: string; name: string } }) {
  const tr = useT();
  const router = useRouter();
  const { socket } = useRealtime();
  const [platform, setPlatform] = useState<string | null>(null); // null = normal browser
  const [popout, setPopout] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [keepOnTop, setKeepOnTop] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const title = usePageTitle(meId);
  const status = useRef<{ status: string; text: string | null; emoji: string | null }>({ status: "available", text: null, emoji: null });
  const orgs = useRef<{ id: string; name: string }[]>([]);

  // Where are we: desktop app (which OS), pop-out window, browser ?popout=1
  useEffect(() => {
    const d = desktop();
    let p = Boolean(d?.isPopout);
    try {
      if (new URLSearchParams(location.search).get("popout") === "1") sessionStorage.setItem("connect-popout", "1");
      p ||= sessionStorage.getItem("connect-popout") === "1";
    } catch {}
    setPlatform(d ? d.platform : null);
    setPopout(p);
    void d?.info?.().then((i) => {
      setFullscreen(Boolean(i.fullscreen));
      setKeepOnTop(Boolean(i.keepOnTop));
    });
    return d?.onFullscreen?.(setFullscreen);
  }, []);

  // html attributes the CSS above keys off, and room for our bar at the top
  useEffect(() => {
    const h = document.documentElement;
    if (platform) h.dataset.desktop = platform;
    else delete h.dataset.desktop;
    if (popout) h.dataset.popout = "";
    else delete h.dataset.popout;
    if (fullscreen) h.dataset.fullscreen = "";
    else delete h.dataset.fullscreen;
    setTopSpace("bar", popout ? POPOUT_BAR : platform === "win32" ? WIN_BAR : 0);
  }, [platform, popout, fullscreen]);

  useEffect(() => {
    if (platform) desktop()?.setTitle?.(`JD Connect — ${title}`);
  }, [platform, title]);

  // Windows: minimise / maximise / close in the theme's colours (follows light / dark)
  useEffect(() => {
    if (platform !== "win32" || popout) return;
    const apply = () => {
      const s = getComputedStyle(document.documentElement);
      const color = s.getPropertyValue("--c-surface").trim();
      const symbolColor = s.getPropertyValue("--c-text").trim();
      if (color && symbolColor) desktop()?.setTitleBarColors?.({ color, symbolColor });
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", apply);
    };
  }, [platform, popout]);

  // Tray menu: organisation, organisations to switch to, my status
  const pushContext = useCallback(() => {
    desktop()?.setContext?.({ org, orgs: orgs.current.length ? orgs.current : [org], status: status.current.status });
  }, [org]);

  useEffect(() => {
    if (!platform || popout) return;
    pushContext();
    void fetch("/api/m/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { orgs?: { id: string; name: string }[]; status?: { status: string; text: string | null; emoji: string | null } } | null) => {
        if (!d) return;
        orgs.current = (d.orgs ?? []).map((o) => ({ id: o.id, name: o.name }));
        if (d.status) status.current = d.status;
        pushContext();
      })
      .catch(() => {});
  }, [platform, popout, pushContext]);

  // My status changed somewhere else (status menu, phone) → keep the tray's check mark right
  useEffect(() => {
    if (!socket || !platform || popout) return;
    const onPresence = (p: { userId: string; custom?: { status: string; text: string | null; emoji: string | null } }) => {
      if (p.userId !== meId || !p.custom) return;
      status.current = { status: p.custom.status, text: p.custom.text, emoji: p.custom.emoji };
      pushContext();
    };
    socket.on(RealtimeEvent.PresenceUpdate, onPresence);
    return () => void socket.off(RealtimeEvent.PresenceUpdate, onPresence);
  }, [socket, platform, popout, meId, pushContext]);

  // Tray / notification buttons → do it with this page's session
  useEffect(() => {
    const d = desktop();
    if (!d?.onCommand || popout) return;
    const markNotification = async (id: string | null) => {
      if (id) await rpc("activity.read", [id]).catch(() => {});
      window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
    };
    return d.onCommand(async (cmd: DesktopCommand) => {
      try {
        if (cmd.type === "status") {
          await rpc("me.status", { status: cmd.status, text: status.current.text, emoji: status.current.emoji });
          status.current = { ...status.current, status: cmd.status };
          pushContext();
          router.refresh();
        } else if (cmd.type === "switch-org") {
          await authClient.organization.setActive({ organizationId: cmd.id });
          location.assign("/");
        } else if (cmd.type === "pause-custom") {
          setPauseOpen(true);
        } else if (cmd.type === "reply") {
          await rpc("chat.send", { conversationId: cmd.conversationId, body: cmd.text, threadRootId: cmd.threadRootId, clientId: crypto.randomUUID() });
          await rpc("chat.read", cmd.conversationId, 2147483647).catch(() => {});
          await markNotification(cmd.notificationId);
        } else if (cmd.type === "mark-read") {
          await rpc("chat.read", cmd.conversationId, 2147483647);
          await markNotification(cmd.notificationId);
        } else if (cmd.type === "accept-task") {
          const r = await fetch(`/api/tasks/${encodeURIComponent(cmd.key)}`, { cache: "no-store" });
          const t = r.ok ? ((await r.json()) as { task?: { id: string; status: string } }).task : undefined;
          if (!t) throw new Error("Task not found");
          if (t.status === "todo") await rpc("task.status", t.id, "in_progress");
          await markNotification(cmd.notificationId);
        }
      } catch (e) {
        console.warn("[desktop]", cmd.type, e);
        if (cmd.type === "reply" || cmd.type === "mark-read") router.push(`/chat/${cmd.conversationId}`); // show it so nothing is lost
        if (cmd.type === "accept-task") router.push(`/tasks?t=${encodeURIComponent(cmd.key)}`);
      }
    });
  }, [popout, pushContext, router]);

  const openPalette = () => window.dispatchEvent(new Event("connect:palette"));
  const here = () => location.pathname + location.search.replace(/([?&])popout=1(&|$)/, "$1").replace(/[?&]$/, "");

  return (
    <>
      <style>{CSS}</style>

      {/* DMac: the window has no title bar — drag by the top edge and the corner above the rail */}
      {platform === "darwin" && !popout && !fullscreen && (
        <>
          <div aria-hidden className="connect-drag fixed top-0 right-0 left-16 z-[60] h-3" />
          <div aria-hidden className="connect-drag fixed top-0 left-0 z-[60] h-10 w-16" />
        </>
      )}

      {/* DWindows title bar; the real Windows buttons sit over the empty right-hand column */}
      {platform === "win32" && !popout && (
        <div className="connect-drag fixed inset-x-0 top-0 z-[60] grid h-9 grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-surface select-none">
          <div className="flex min-w-0 items-center gap-2 pl-3.5">
            <Logo size={16} withName={false} />
            <span className="text-[12px] font-semibold">JD Connect</span>
            <span className="truncate text-[12px] text-text2">— {title}</span>
          </div>
          <button type="button" onClick={openPalette}
            className="inline-flex h-[26px] w-[420px] max-w-[40vw] items-center gap-2 rounded-md bg-surface px-2.5 text-[12px] text-muted shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover">
            <Icon name="search" size={13} />
            <span className="flex-1 truncate text-left">{tr("nav.desktop.searchOrJump")}</span>
            <span>Ctrl K</span>
          </button>
          <span />
        </div>
      )}

      {/* DPopout header */}
      {popout && (
        <div className={`connect-drag fixed inset-x-0 top-0 z-[60] flex h-10 items-center gap-2 border-b border-border bg-surface pr-2 select-none ${platform === "darwin" ? "pl-[84px]" : "pl-3"}`}>
          <span className="min-w-0 flex-1 truncate text-center text-[13px] font-semibold">{title}</span>
          {platform && desktop()?.setKeepOnTop && (
            <button type="button" aria-pressed={keepOnTop} aria-label={tr("nav.desktop.keepOnTop")} title={keepOnTop ? tr("nav.desktop.stopKeepOnTop") : tr("nav.desktop.keepOnTopTitle")}
              onClick={() => void desktop()!.setKeepOnTop!(!keepOnTop).then(setKeepOnTop)}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md ${keepOnTop ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover hover:text-text"}`}>
              <Icon name="pin" size={15} />
            </button>
          )}
          <button type="button" aria-label={tr("nav.desktop.returnToMain")} title={tr("nav.desktop.returnToMain")}
            onClick={() => {
              const d = desktop();
              if (d?.returnToMain) return d.returnToMain(here());
              try { sessionStorage.removeItem("connect-popout"); } catch {}
              location.assign(here());
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text2 hover:bg-hover hover:text-text">
            <Icon name="panel" size={15} />
          </button>
        </div>
      )}

      {pauseOpen && <PauseDialog onClose={() => setPauseOpen(false)} />}
    </>
  );
}

/** Tray → Pause notifications → Custom… */
function PauseDialog({ onClose }: { onClose: () => void }) {
  const tr = useT();
  const pad = (n: number) => String(n).padStart(2, "0");
  const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const [value, setValue] = useState(() => local(new Date(Date.now() + 2 * 3600_000)));
  const ts = new Date(value).getTime();
  const ok = Number.isFinite(ts) && ts > Date.now() && ts < Date.now() + 14 * 86400_000;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/30 p-4 pt-[14vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form role="dialog" aria-modal="true" aria-labelledby="pause-title"
        onSubmit={(e) => { e.preventDefault(); if (!ok) return; desktop()?.pauseUntil?.(ts); onClose(); }}
        className="w-[360px] max-w-full rounded-lg border border-border bg-raised p-5 shadow-overlay">
        <h2 id="pause-title" className="flex items-center gap-2 text-[16px] font-bold"><Icon name="pause" size={18} />{tr("nav.desktop.pauseTitle")}</h2>
        <p className="mt-1 text-[13px] text-text2">{tr("nav.desktop.pauseBody")}</p>
        <label htmlFor="pause-until" className="mt-4 block text-[13px] font-semibold">{tr("nav.desktop.until")}</label>
        <input id="pause-until" type="datetime-local" autoFocus value={value} min={local(new Date())} onChange={(e) => setValue(e.target.value)} className={`${field} mt-1`} />
        {!ok && <p className="mt-1 text-[12px] text-danger">{tr("nav.desktop.pickTime")}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn.secondary} h-9 px-4 text-[13px]`}>{tr("common.cancel")}</button>
          <button type="submit" disabled={!ok} className={`${btn.primary} h-9 px-4 text-[13px]`}>{tr("nav.desktop.pause")}</button>
        </div>
      </form>
    </div>
  );
}
