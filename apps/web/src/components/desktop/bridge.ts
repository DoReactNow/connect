/**
 * window.connectDesktop — set by the Connect desktop app (apps/desktop/src/preload.ts); undefined in a normal browser.
 * Keep this type in step with preload.ts.
 */
export type DesktopCommand =
  | { type: "status"; status: "available" | "away" | "dnd" }
  | { type: "switch-org"; id: string }
  | { type: "pause-custom" }
  | { type: "reply"; conversationId: string; threadRootId: string | null; text: string; notificationId: string | null }
  | { type: "mark-read"; conversationId: string; notificationId: string | null }
  | { type: "accept-task"; key: string; notificationId: string | null };

export type DesktopBridge = {
  isDesktop: true;
  platform: string;
  isPopout: boolean;
  setBadge: (n: number) => void;
  notify: (n: { title: string; body?: string; url?: string; id?: string; kind?: string }) => void;
  setTitle?: (title: string) => void;
  setContext?: (c: { org: { id: string; name: string }; orgs: { id: string; name: string }[]; status: string }) => void;
  onCommand?: (cb: (cmd: DesktopCommand) => void) => () => void;
  pauseUntil?: (ts: number | null) => void;
  setTitleBarColors?: (c: { color: string; symbolColor: string }) => void;
  onFullscreen?: (cb: (on: boolean) => void) => () => void;
  setKeepOnTop?: (on: boolean) => Promise<boolean>;
  returnToMain?: (path: string) => void;
  onUpdateReady?: (cb: (info: { version: string }) => void) => (() => void) | void;
  restartToUpdate?: () => void;
  /** Desktop 0.3.5+: shows a system banner for every notification, even with the window in front. */
  alwaysNativeNotify?: boolean;
  onIdle?: (cb: (idle: boolean) => void) => () => void;
  idleState?: () => Promise<boolean>;
  onDownloadDone?: (cb: (d: { id: string; name: string }) => void) => () => void;
  openDownloads?: () => void;
  info?: () => Promise<{ version: string; platform: string; appUrl: string; updateReady?: string | null; keepOnTop?: boolean; fullscreen?: boolean }>;
};

export const desktop = () => (typeof window === "undefined" ? undefined : (window as unknown as { connectDesktop?: DesktopBridge }).connectDesktop);

/** Same RPC the phone app uses (apps/web/src/app/api/m/rpc/route.ts) — works with the browser's session cookie. */
export async function rpc<T = unknown>(action: string, ...args: unknown[]): Promise<T> {
  const r = await fetch("/api/m/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, args }) });
  const d = (await r.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
  const res = d.result as { ok?: boolean; error?: string } | undefined;
  if (res && typeof res === "object" && res.ok === false) throw new Error(res.error ?? "Failed");
  return d.result as T;
}

/** Ask the notification bell to reload (after a native-notification button marked something read). */
export const NOTIFICATIONS_CHANGED = "connect:notifications-changed";

/**
 * Room at the top of the window for Connect's own bars (Windows title bar, pop-out header, offline banner).
 * The layout's root (data-app-root) moves down by the total; see the CSS in desktop-chrome.tsx.
 */
const shifts: Record<string, number> = {};
export function setTopSpace(name: "bar" | "banner", px: number) {
  if (typeof document === "undefined") return;
  shifts[name] = px;
  const root = document.documentElement;
  root.style.setProperty(`--connect-${name}`, `${px}px`);
  if (Object.values(shifts).some((v) => v > 0)) root.dataset.connectShift = "";
  else delete root.dataset.connectShift;
}
