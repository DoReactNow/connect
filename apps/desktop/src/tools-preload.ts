/**
 * window.connectTool — for the shell's own small pages (static/find.html, downloads.html, accounts.html, rename.html).
 * Not the web app.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

function listen<T>(channel: string, cb: (v: T) => void) {
  const h = (_e: IpcRendererEvent, v: T) => cb(v);
  ipcRenderer.on(channel, h);
  return () => void ipcRenderer.removeListener(channel, h);
}

contextBridge.exposeInMainWorld("connectTool", {
  platform: process.platform,
  // Find bar
  find: (text: string, opts: { forward?: boolean; next?: boolean } = {}) => ipcRenderer.send("connect:find", { text: String(text ?? ""), forward: opts.forward !== false, next: Boolean(opts.next) }),
  closeFind: () => ipcRenderer.send("connect:find-close"),
  onFindResult: (cb: (r: { active: number; matches: number }) => void) => listen("connect:find-result", cb),
  onFindFocus: (cb: () => void) => listen("connect:find-focus", cb),
  // Downloads window
  downloads: () => ipcRenderer.invoke("connect:downloads-list"),
  onDownloads: (cb: (list: unknown[]) => void) => listen("connect:downloads", cb),
  open: (id: string) => ipcRenderer.send("connect:download-open", String(id)),
  show: (id: string) => ipcRenderer.send("connect:download-show", String(id)),
  cancel: (id: string) => ipcRenderer.send("connect:download-cancel", String(id)),
  clear: () => ipcRenderer.send("connect:downloads-clear"),
  folder: () => ipcRenderer.send("connect:downloads-folder"),
  // Accounts strip (left edge of the main window, only with 2+ accounts)
  accounts: () => ipcRenderer.invoke("connect:accounts-list"),
  onAccounts: (cb: (state: unknown) => void) => listen("connect:accounts", cb),
  switchAccount: (id: string) => ipcRenderer.send("connect:account-switch", String(id)),
  accountMenu: (id: string) => ipcRenderer.send("connect:account-menu", String(id)),
  addAccount: () => ipcRenderer.send("connect:account-add"),
  // Rename window
  renameInfo: () => ipcRenderer.invoke("connect:rename-info") as Promise<{ name: string; placeholder: string }>,
  renameSave: (name: string | null) => ipcRenderer.send("connect:rename-save", name === null ? null : String(name)),
});
