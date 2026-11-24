/**
 * Connect desktop (macOS + Windows): an Electron window around the web app with the native extras the
 * desktop boards ask for — tray/menu-bar icon + unread badge, native notifications, pause notifications,
 * one running copy, connect:// links, pop-out windows, an offline screen and auto-update.
 *
 * Web app ⇄ shell bridge: preload.ts exposes window.connectDesktop (setBadge, notify).
 * App URL: CONNECT_URL env (open:local = http://localhost:3000), otherwise https://app.jdconnect.in.
 */
import { app, BrowserWindow, Menu, Notification, Tray, nativeImage, ipcMain, shell, session, screen, type MenuItemConstructorOptions } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import path from "node:path";
import { deepLinkToPath, PROTOCOL, safePath } from "./links";

const APP_URL = new URL(process.env.CONNECT_URL || argValue("--url") || "https://app.jdconnect.in");
const ORIGIN = APP_URL.origin;
// Sign-in pages that must open inside the window (they redirect back to Connect)
const AUTH_HOSTS = ["accounts.google.com", "login.microsoftonline.com", "login.live.com"];
const STATIC = path.join(__dirname, "..", "static");
const isMac = process.platform === "darwin";

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let unread = 0;
let pausedUntil: number | null = null;
let updateReady = false;
let quitting = false;
let pendingPath: string | null = null;

function argValue(name: string) {
  const a = process.argv.find((x) => x.startsWith(`${name}=`));
  return a ? a.slice(name.length + 1) : null;
}

// ---------- one running copy + connect:// links ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
else app.setAsDefaultProtocolClient(PROTOCOL);

function openPath(p: string) {
  if (!win) {
    pendingPath = p;
    return;
  }
  void win.loadURL(new URL(p, ORIGIN).toString());
  showWindow();
}

app.on("second-instance", (_e, argv) => {
  const link = argv.find((a) => a.startsWith(`${PROTOCOL}://`));
  const p = link ? deepLinkToPath(link) : null;
  if (p) openPath(p);
  else showWindow();
});
app.on("open-url", (e, link) => {
  e.preventDefault();
  const p = deepLinkToPath(link);
  if (p) openPath(p);
});

// ---------- window ----------

const stateFile = () => path.join(app.getPath("userData"), "window.json");
function loadBounds(): Electron.Rectangle | undefined {
  try {
    const b = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as Electron.Rectangle;
    const visible = screen.getAllDisplays().some((d) => b.x >= d.bounds.x - 50 && b.y >= d.bounds.y - 50 && b.x < d.bounds.x + d.bounds.width && b.y < d.bounds.y + d.bounds.height);
    return visible ? b : undefined;
  } catch {
    return undefined;
  }
}

const sameOrigin = (url: string) => {
  try {
    return new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
};
const isAuthHost = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && AUTH_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
};
function openExternal(url: string) {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:" || u.protocol === "tel:") void shell.openExternal(u.toString());
  } catch {}
}

function webPrefs(): Electron.WebPreferences {
  return { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true };
}

function guard(w: BrowserWindow) {
  // Links to other sites open in the normal browser; Connect links stay here.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (sameOrigin(url)) return { action: "allow", overrideBrowserWindowOptions: popoutOptions() };
    openExternal(url);
    return { action: "deny" };
  });
  w.webContents.on("will-navigate", (e, url) => {
    if (sameOrigin(url) || isAuthHost(url) || url.startsWith("file:")) return;
    e.preventDefault();
    openExternal(url);
  });
  w.webContents.on("did-create-window", (child) => guard(child));
}

function popoutOptions(): Electron.BrowserWindowConstructorOptions {
  return { width: 420, height: 640, minWidth: 340, minHeight: 420, title: "Connect", autoHideMenuBar: true, webPreferences: webPrefs() };
}

/** Board DPopout: the current conversation in its own small window (⌘⇧O / Ctrl+Shift+O). */
function popOut() {
  if (!win) return;
  const url = win.webContents.getURL();
  if (!sameOrigin(url)) return;
  const child = new BrowserWindow(popoutOptions());
  guard(child);
  void child.loadURL(url);
}

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b?.width ?? 1280,
    height: b?.height ?? 820,
    x: b?.x,
    y: b?.y,
    minWidth: 760,
    minHeight: 520,
    title: "Connect",
    show: false,
    backgroundColor: "#0000",
    titleBarStyle: isMac ? "hiddenInset" : "default", // board DMac: traffic lights over the sidebar
    trafficLightPosition: { x: 14, y: 14 },
    autoHideMenuBar: !isMac,
    webPreferences: webPrefs(),
  });
  guard(win);
  win.once("ready-to-show", () => win?.show());
  win.on("close", (e) => {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(win!.getBounds()));
    } catch {}
    if (!quitting) {
      e.preventDefault(); // keep running in the tray / dock so notifications still arrive
      win!.hide();
    }
  });
  win.webContents.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */ || url.startsWith("file:")) return;
    void win!.loadFile(path.join(STATIC, "offline.html"), { query: { url, code: String(code), desc, version: app.getVersion() } });
  });
  win.on("focus", () => win?.flashFrame(false));
  void win.loadURL(new URL(pendingPath ?? "/", ORIGIN).toString());
  pendingPath = null;
}

function showWindow() {
  if (!win) createWindow();
  if (win!.isMinimized()) win!.restore();
  win!.show();
  win!.focus();
}

// ---------- badge, tray, pause notifications ----------

const paused = () => pausedUntil !== null && Date.now() < pausedUntil;

function badgeText(n: number) {
  return n <= 0 ? "" : n > 9 ? "9+" : String(n);
}

function setBadge(n: number) {
  unread = Math.max(0, Math.floor(n) || 0);
  if (isMac) {
    app.dock?.setBadge(badgeText(unread));
    tray?.setTitle(unread ? ` ${badgeText(unread)}` : "");
  } else {
    app.setBadgeCount(unread); // Linux / Windows taskbar (where supported)
    if (win && process.platform === "win32") {
      const dot = nativeImage.createFromPath(path.join(STATIC, paused() ? "badge-grey.png" : "badge.png"));
      win.setOverlayIcon(unread ? dot : null, unread ? `${unread} unread` : "");
    }
  }
  refreshTray();
}

function pauseFor(ms: number | "tomorrow9") {
  if (ms === "tomorrow9") {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    pausedUntil = d.getTime();
  } else pausedUntil = Date.now() + ms;
  setBadge(unread);
}

function refreshTray() {
  if (!tray) return;
  const until = paused() ? new Date(pausedUntil!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
  tray.setToolTip(`Connect${unread ? ` · ${unread} unread` : ""}${until ? ` · notifications paused until ${until}` : ""}`);
  const template: MenuItemConstructorOptions[] = [
    { label: unread ? `${unread} unread` : "No unread", enabled: false },
    { type: "separator" },
    { label: "Open Connect", accelerator: isMac ? "Cmd+O" : "Ctrl+O", click: showWindow },
    {
      label: until ? `Notifications paused until ${until}` : "Pause notifications",
      submenu: [
        { label: "For 30 minutes", click: () => pauseFor(30 * 60_000) },
        { label: "For 1 hour", click: () => pauseFor(60 * 60_000) },
        { label: "Until tomorrow 9 AM", click: () => pauseFor("tomorrow9") },
        { type: "separator" },
        { label: "Resume notifications", enabled: paused(), click: () => { pausedUntil = null; setBadge(unread); } },
      ],
    },
    { label: "Set status or switch organisation in the app…", click: showWindow },
    ...(updateReady ? [{ type: "separator" as const }, { label: "Restart to update", click: () => { quitting = true; autoUpdater.quitAndInstall(); } }] : []),
    { type: "separator" },
    { label: "Quit Connect", accelerator: isMac ? "Cmd+Q" : "Alt+F4", click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(STATIC, isMac ? "trayTemplate.png" : "tray-win.png"));
  if (isMac) icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.on("click", () => (isMac ? tray?.popUpContextMenu() : showWindow()));
  refreshTray();
}

// ---------- notifications from the web app ----------

ipcMain.on("connect:badge", (_e, n: unknown) => setBadge(Number(n)));
ipcMain.on("connect:notify", (_e, raw: unknown) => {
  const n = (raw ?? {}) as { title?: unknown; body?: unknown; url?: unknown };
  if (paused() || !Notification.isSupported()) return;
  if (win?.isFocused() && win.isVisible()) return; // the in-app toast already shows it
  const note = new Notification({ title: String(n.title ?? "Connect").slice(0, 120), body: String(n.body ?? "").slice(0, 300), silent: false });
  const url = safePath(n.url);
  note.on("click", () => (url ? openPath(url) : showWindow()));
  note.show();
  if (!isMac) win?.flashFrame(true);
});

// ---------- menu ----------

function createMenu() {
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { label: "Pop out this conversation", accelerator: "CmdOrCtrl+Shift+O", click: popOut },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- auto-update ----------

function setupUpdates() {
  if (!app.isPackaged || process.env.CONNECT_NO_UPDATE === "1") return;
  // Test builds ("dir" target) have no update feed file; installers (dmg/zip/nsis) do.
  if (!fs.existsSync(path.join(process.resourcesPath, "app-update.yml"))) return;
  autoUpdater.autoDownload = true;
  autoUpdater.on("update-downloaded", (info) => {
    updateReady = true;
    refreshTray();
    win?.webContents.send("connect:update-ready", { version: info.version });
    if (Notification.isSupported()) new Notification({ title: "Connect update ready", body: `Version ${info.version} installs when you restart Connect.` }).show();
  });
  autoUpdater.on("error", (err) => console.error("[updater]", err.message));
  const check = () => void autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 4 * 3600_000);
}

ipcMain.on("connect:restart-to-update", () => {
  if (!updateReady) return;
  quitting = true;
  autoUpdater.quitAndInstall();
});

// ---------- start ----------

app.whenReady().then(() => {
  // Permissions the web app may ask for. No camera / microphone (no calls in Connect).
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    const ok = sameOrigin(wc.getURL()) && ["notifications", "clipboard-sanitized-write", "fullscreen"].includes(permission);
    cb(ok);
  });
  session.defaultSession.setUserAgent(`${session.defaultSession.getUserAgent()} ConnectDesktop/${app.getVersion()}`);
  const link = process.argv.find((a) => a.startsWith(`${PROTOCOL}://`));
  if (link) pendingPath = deepLinkToPath(link);
  createMenu();
  createTray();
  createWindow();
  setupUpdates();
  setInterval(() => {
    if (pausedUntil !== null && !paused()) {
      pausedUntil = null; // pause ran out
      setBadge(unread);
    }
  }, 60_000);
});

app.on("activate", showWindow); // dock icon click (macOS)
app.on("before-quit", () => {
  quitting = true;
});
app.on("window-all-closed", () => {
  // stay in the tray / menu bar
});
// Offline screen (static/offline.html) → try the page again (only Connect's own pages)
ipcMain.on("connect:retry", (_e, url: unknown) => void win?.loadURL(typeof url === "string" && sameOrigin(url) ? url : new URL("/", ORIGIN).toString()));
ipcMain.handle("connect:info", () => ({ version: app.getVersion(), platform: process.platform, appUrl: ORIGIN }));
