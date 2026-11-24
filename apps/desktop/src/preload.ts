/**
 * window.connectDesktop — the only thing the web page can reach in the desktop shell.
 * The web app calls it when present (apps/web/src/components/notification-bell.tsx); in a normal browser it's undefined.
 */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("connectDesktop", {
  isDesktop: true,
  platform: process.platform,
  /** Dock / taskbar / menu-bar count: unread mentions + DMs (notifications). */
  setBadge: (count: number) => ipcRenderer.send("connect:badge", Number(count) || 0),
  /** Native notification; ignored while the window is focused or notifications are paused from the tray. */
  notify: (n: { title: string; body?: string; url?: string }) => ipcRenderer.send("connect:notify", { title: String(n?.title ?? ""), body: String(n?.body ?? ""), url: n?.url ?? null }),
  onUpdateReady: (cb: (info: { version: string }) => void) => ipcRenderer.on("connect:update-ready", (_e, info) => cb(info)),
  restartToUpdate: () => ipcRenderer.send("connect:restart-to-update"),
  retry: (url?: string) => ipcRenderer.send("connect:retry", url ?? null),
  info: () => ipcRenderer.invoke("connect:info") as Promise<{ version: string; platform: string; appUrl: string }>,
});
