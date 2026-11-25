/**
 * window.connectDesktop — the only thing the web page can reach in the desktop shell.
 * The web app calls it when present (apps/web/src/components/notification-bell.tsx and components/desktop/*);
 * in a normal browser it's undefined.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

/** Listen on a channel; returns a function that stops listening (React effects clean up with it). */
function listen<T>(channel: string, cb: (v: T) => void) {
  const h = (_e: IpcRendererEvent, v: T) => cb(v);
  ipcRenderer.on(channel, h);
  return () => void ipcRenderer.removeListener(channel, h);
}

contextBridge.exposeInMainWorld("connectDesktop", {
  isDesktop: true,
  platform: process.platform,
  /** This window is a pop-out conversation (board DPopout), not the main window. */
  isPopout: process.argv.includes("--connect-popout"),
  /** Dock / taskbar / menu-bar count: unread mentions + DMs (notifications). */
  setBadge: (count: number) => ipcRenderer.send("connect:badge", Number(count) || 0),
  /** Native notification; ignored while the window is focused or notifications are paused from the tray. */
  notify: (n: { title: string; body?: string; url?: string; id?: string; kind?: string }) =>
    ipcRenderer.send("connect:notify", { title: String(n?.title ?? ""), body: String(n?.body ?? ""), url: n?.url ?? null, id: n?.id ?? null, kind: n?.kind ?? null }),
  /** Window title, e.g. "Connect — #product-launch". */
  setTitle: (title: string) => ipcRenderer.send("connect:title", String(title ?? "")),
  /** Organisation, other organisations and my status — for the tray / menu-bar menu. */
  setContext: (c: { org: { id: string; name: string }; orgs: { id: string; name: string }[]; status: string }) => ipcRenderer.send("connect:context", c),
  /** Things the tray menu or a notification button asks the page to do (set status, switch organisation, reply…). */
  onCommand: (cb: (cmd: Record<string, unknown>) => void) => listen("connect:command", cb),
  /** Pause native notifications until a time (ms since 1970), or null to resume. */
  pauseUntil: (ts: number | null) => ipcRenderer.send("connect:pause-until", ts),
  /** Windows custom title bar: colours of the minimise / maximise / close buttons. */
  setTitleBarColors: (c: { color: string; symbolColor: string }) => ipcRenderer.send("connect:titlebar", c),
  onFullscreen: (cb: (on: boolean) => void) => listen("connect:fullscreen", cb),
  /** Pop-out window: keep above other apps. Resolves to the new state. */
  setKeepOnTop: (on: boolean) => ipcRenderer.invoke("connect:keep-on-top", Boolean(on)) as Promise<boolean>,
  /** Pop-out window: show this conversation in the main window and close the pop-out. */
  returnToMain: (path: string) => ipcRenderer.send("connect:return-main", String(path ?? "/")),
  onUpdateReady: (cb: (info: { version: string }) => void) => listen("connect:update-ready", cb),
  restartToUpdate: () => ipcRenderer.send("connect:restart-to-update"),
  /** 0.3.5+: every notification becomes a system banner (even with Connect in front), so the page skips its own box. */
  alwaysNativeNotify: true,
  retry: (url?: string) => ipcRenderer.send("connect:retry", url ?? null),
  /** Offline screen: open the server status page in the normal browser. */
  openStatus: () => ipcRenderer.send("connect:open-status"),
  /** Offline screen: save the connection log to a file. */
  saveLog: (text: string) => ipcRenderer.invoke("connect:save-log", String(text ?? "")) as Promise<boolean>,
  /** Auto-away: true after 10 minutes without keyboard / mouse anywhere on the computer, or when it's locked / asleep. */
  onIdle: (cb: (idle: boolean) => void) => listen("connect:idle", cb),
  idleState: () => ipcRenderer.invoke("connect:idle-state") as Promise<boolean>,
  /** A download finished (the shell saved it to Downloads); the page can show a small notice. */
  onDownloadDone: (cb: (d: { id: string; name: string }) => void) => listen("connect:download-done", cb),
  openDownloads: () => ipcRenderer.send("connect:downloads-window"),
  info: () =>
    ipcRenderer.invoke("connect:info") as Promise<{ version: string; platform: string; appUrl: string; updateReady: string | null; keepOnTop: boolean; fullscreen: boolean }>,
});
