/**
 * Connect desktop (macOS + Windows): an Electron window around the web app with the native extras the
 * desktop boards ask for — tray/menu-bar icon + unread badge, native notifications (reply / Mark read / Accept),
 * status + organisation + pause from the tray, one running copy, connect:// links, pop-out windows,
 * a custom Windows title bar, an offline screen and auto-update. extras.ts: auto-away when the computer is idle or
 * locked, open at login, find in page (⌘F) and a Downloads window.
 *
 * Web app ⇄ shell bridge: preload.ts exposes window.connectDesktop (badge, notifications, title, tray context,
 * commands, pop-out pin / return, update). The page side lives in apps/web/src/components/desktop/*.
 * App URL: CONNECT_URL env (open:local = http://localhost:3000), otherwise https://app.jdconnect.in.
 */
import { app, BrowserWindow, Menu, Notification, Tray, dialog, nativeImage, nativeTheme, ipcMain, shell, session, screen, type MenuItemConstructorOptions, type NativeImage } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deepLinkToPath, PROTOCOL, safePath } from "./links";
import { chatTarget, notificationButtons, taskKey, type NoteAction } from "./actions";
import { badgeText, blank, drawCountBadge, drawDot, fillCircle, GREY, RED, recolor, type Bitmap, type RGB } from "./badge";
import { applySpellLanguages, attachContextMenu, openAtLogin, openDownloads, openFind, setOpenAtLogin, setSpellLanguages, setupDownloads, setupIdle, SPELL_CHOICES, spellLanguages, startedHidden } from "./extras";

const APP_URL = new URL(process.env.CONNECT_URL || argValue("--url") || "https://app.jdconnect.in");
const ORIGIN = APP_URL.origin;
// Sign-in pages that must open inside the window (they redirect back to Connect)
const AUTH_HOSTS = ["accounts.google.com", "login.microsoftonline.com", "login.live.com"];
const STATIC = path.join(__dirname, "..", "static");
const isMac = process.platform === "darwin";
const isWin = process.platform === "win32";
// Board DWindows: Connect draws its own 36px title bar (search in the middle); Windows keeps its real buttons on the right.
// CONNECT_NATIVE_FRAME=1 brings back the normal Windows frame if the custom bar ever misbehaves.
const winCustomBar = isWin && process.env.CONNECT_NATIVE_FRAME !== "1";
const WIN_BAR = 36;

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let unread = 0;
let pausedUntil: number | null = null;
let updateReady: string | null = null; // version waiting to install
let quitting = false;
let pendingPath: string | null = null;
type Ctx = { org: { id: string; name: string }; orgs: { id: string; name: string }[]; status: string };
let ctx: Ctx | null = null; // from the page: organisation + my status, for the tray menu

/** Recent problems, for "Share logs" on the offline screen. */
const logLines: string[] = [];
function log(line: string) {
  logLines.push(`${new Date().toISOString()} ${line}`);
  if (logLines.length > 200) logLines.shift();
}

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
if (isWin) app.setAppUserModelId("in.jdconnect.desktop"); // = appId in electron-builder.yml; needed for notification buttons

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
  // The page sends "Connect — #channel" itself (connect:title); don't let every <title>Connect</title> overwrite it.
  w.on("page-title-updated", (e) => {
    if (sameOrigin(w.webContents.getURL())) e.preventDefault();
  });
  // ⌘⇧O / Ctrl+Shift+O also works when the Windows menu bar is hidden by the custom title bar
  w.webContents.on("before-input-event", (e, input) => {
    if (w !== win || input.type !== "keyDown" || !input.shift || !(isMac ? input.meta : input.control) || input.key.toLowerCase() !== "o") return;
    e.preventDefault();
    popOut();
  });
  w.webContents.on("render-process-gone", (_e, d) => log(`page stopped: ${d.reason} (${d.exitCode})`));
  attachContextMenu(w.webContents);
}

/** Board DPopout: 480 × 760, conversation only; the page draws a slim header with Keep on top + Return to main window. */
function popoutOptions(): Electron.BrowserWindowConstructorOptions {
  return {
    width: 480,
    height: 760,
    minWidth: 360,
    minHeight: 420,
    title: "Connect",
    autoHideMenuBar: true,
    ...(isMac ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 14, y: 13 } } : {}),
    webPreferences: { ...webPrefs(), additionalArguments: ["--connect-popout"] },
  };
}

/** The current conversation in its own small window (⌘⇧O / Ctrl+Shift+O). */
function popOut() {
  if (!win) return;
  const url = win.webContents.getURL();
  if (!sameOrigin(url)) return;
  const u = new URL(url);
  u.searchParams.set("popout", "1");
  const child = new BrowserWindow(popoutOptions());
  guard(child);
  void child.loadURL(u.toString());
}

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b?.width ?? 1280,
    height: b?.height ?? 820,
    x: b?.x,
    y: b?.y,
    minWidth: 780, // stay above the phone layout (768 px) so the rail and title bar always show
    minHeight: 520,
    title: "Connect",
    show: false,
    backgroundColor: "#0000",
    // Board DMac: traffic lights sit in the rail (the page adds a drag strip and room for them).
    // Board DWindows: hidden title bar; the real Windows buttons are drawn over the page's 36px bar.
    titleBarStyle: isMac ? "hiddenInset" : winCustomBar ? "hidden" : "default",
    ...(isMac ? { trafficLightPosition: { x: 12, y: 14 } } : {}),
    ...(winCustomBar ? { titleBarOverlay: { color: "#FFFFFF", symbolColor: "#141824", height: WIN_BAR } } : {}),
    autoHideMenuBar: !isMac,
    webPreferences: webPrefs(),
  });
  guard(win);
  const hidden = startedHidden() && !pendingPath; // opened by the computer at login: stay in the tray / menu bar
  win.once("ready-to-show", () => {
    if (!hidden) win?.show();
  });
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
    log(`could not load ${url}: ${desc} (${code})`);
    void win!.loadFile(path.join(STATIC, "offline.html"), { query: { url, code: String(code), desc, version: app.getVersion() } });
  });
  win.on("focus", () => win?.flashFrame(false));
  win.on("enter-full-screen", () => win?.webContents.send("connect:fullscreen", true));
  win.on("leave-full-screen", () => win?.webContents.send("connect:fullscreen", false));
  // Windows: pages without Connect's title bar (sign-in, offline screen) still get a strip to drag the window by.
  if (winCustomBar)
    win.webContents.on("dom-ready", () => {
      void win?.webContents.insertCSS(`html::before{content:"";position:fixed;top:0;left:0;right:0;height:${WIN_BAR}px;-webkit-app-region:drag;z-index:1}`);
    });
  void win.loadURL(new URL(pendingPath ?? "/", ORIGIN).toString());
  pendingPath = null;
}

function showWindow() {
  if (!win) createWindow();
  if (win!.isMinimized()) win!.restore();
  win!.show();
  win!.focus();
}

/** Ask the page in the main window to do something (it has the signed-in session). False when no Connect page is open. */
function sendCommand(cmd: Record<string, unknown>) {
  if (!win || !sameOrigin(win.webContents.getURL())) return false;
  win.webContents.send("connect:command", cmd);
  return true;
}

// ---------- badge images ----------

const toImage = (b: Bitmap, scaleFactor = 1) => nativeImage.createFromBitmap(b.data, { width: b.width, height: b.height, scaleFactor });
function toBitmap(img: NativeImage, scaleFactor = 1): Bitmap | null {
  const data = Buffer.from(img.toBitmap({ scaleFactor }));
  const { width, height } = img.getSize(scaleFactor);
  return width * height * 4 === data.length ? { data, width, height } : null;
}

let trayTemplate: NativeImage | null = null;
/** macOS menu bar: the template glyph; with unread, the glyph plus a red dot (grey while paused) — board DTray. */
function macTrayImage() {
  trayTemplate ??= (() => {
    const i = nativeImage.createFromPath(path.join(STATIC, "trayTemplate.png"));
    i.setTemplateImage(true);
    return i;
  })();
  if (!unread) return trayTemplate;
  const b = toBitmap(trayTemplate, 2) ?? toBitmap(trayTemplate, 1);
  if (!b) return trayTemplate;
  recolor(b, nativeTheme.shouldUseDarkColors ? [255, 255, 255] : [0, 0, 0]);
  drawDot(b, paused() ? GREY : RED);
  return toImage(b, b.width > 20 ? 2 : 1);
}

let dockIcon: NativeImage | null | undefined;
let dockCustom = false;
/** macOS dock: red count normally; while paused a grey count drawn on the icon (the dock badge itself is always red). */
function updateDock() {
  if (!isMac || !app.dock) return;
  const text = badgeText(unread);
  if (dockIcon === undefined) {
    const i = nativeImage.createFromPath(path.join(STATIC, "app-icon.png"));
    dockIcon = i.isEmpty() ? null : i.resize({ width: 256, height: 256 });
  }
  if (paused() && text && dockIcon) {
    const b = toBitmap(dockIcon);
    if (b) {
      drawCountBadge(b, text, GREY, 0.36);
      app.dock.setBadge("");
      app.dock.setIcon(toImage(b));
      dockCustom = true;
      return;
    }
  }
  if (dockCustom && dockIcon) app.dock.setIcon(dockIcon);
  dockCustom = false;
  app.dock.setBadge(text);
}

/** Windows taskbar: count pill on the icon (grey while paused). */
function winOverlay() {
  if (!win || !isWin) return;
  const text = badgeText(unread);
  if (!text) return win.setOverlayIcon(null, "");
  const b = blank(32, 32);
  drawCountBadge(b, text, paused() ? GREY : RED);
  win.setOverlayIcon(toImage(b, 2), `${unread} unread${paused() ? " (notifications paused)" : ""}`);
}

const STATUS: { id: string; label: string; color: RGB }[] = [
  { id: "available", label: "Available", color: [0x16, 0xa3, 0x4a] },
  { id: "away", label: "Away", color: [0xf5, 0x9e, 0x0b] },
  { id: "dnd", label: "Do not disturb", color: [0xdc, 0x26, 0x26] },
];
const dotIcons = new Map<string, NativeImage>();
function dotIcon(id: string, color: RGB) {
  if (!dotIcons.has(id)) {
    const b = blank(32, 32);
    fillCircle(b, 16, 16, 9, color);
    dotIcons.set(id, toImage(b, 2));
  }
  return dotIcons.get(id)!;
}

// ---------- badge, tray, pause notifications ----------

const paused = () => pausedUntil !== null && Date.now() < pausedUntil;

function setBadge(n: number) {
  unread = Math.max(0, Math.floor(n) || 0);
  if (isMac) {
    updateDock();
    tray?.setImage(macTrayImage());
  } else {
    app.setBadgeCount(unread); // Linux / Windows taskbar (where supported)
    winOverlay();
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
  const until = paused() ? new Date(pausedUntil!).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : null;
  const unreadText = unread ? `${unread} unread` : "No unread";
  tray.setToolTip(`Connect${unread ? ` · ${unread} unread` : ""}${until ? ` · notifications paused until ${until}` : ""}`);
  const c = ctx;
  const template: MenuItemConstructorOptions[] = [
    { label: c?.org.name ? `${c.org.name} · ${unreadText}` : unreadText, enabled: false },
    { label: "Open Connect", accelerator: isMac ? "Cmd+O" : "Ctrl+O", click: showWindow },
    { type: "separator" },
    // Board DTray statuses. Busy / Invisible aren't decided yet, so they're left out.
    ...STATUS.map<MenuItemConstructorOptions>((s) => ({
      label: s.label,
      type: "checkbox",
      checked: c?.status === s.id,
      enabled: Boolean(c),
      icon: dotIcon(s.id, s.color),
      click: () => {
        if (!c || !sendCommand({ type: "status", status: s.id })) return showWindow();
        c.status = s.id;
        refreshTray();
      },
    })),
    { type: "separator" },
    {
      label: until ? `Notifications paused until ${until}` : "Pause notifications",
      submenu: [
        { label: "For 30 minutes", click: () => pauseFor(30 * 60_000) },
        { label: "For 1 hour", click: () => pauseFor(60 * 60_000) },
        { label: "Until tomorrow 9 AM", click: () => pauseFor("tomorrow9") },
        { label: "Custom…", click: () => { showWindow(); sendCommand({ type: "pause-custom" }); } },
        { type: "separator" },
        { label: "Resume notifications", enabled: paused(), click: () => { pausedUntil = null; setBadge(unread); } },
      ],
    },
    {
      label: "Switch organisation",
      enabled: Boolean(c?.orgs.length),
      submenu: (c?.orgs ?? []).map<MenuItemConstructorOptions>((o) => ({
        label: o.name || "Organisation",
        type: "radio",
        checked: o.id === c?.org.id,
        click: () => {
          if (o.id === c?.org.id) return showWindow();
          if (sendCommand({ type: "switch-org", id: o.id })) showWindow();
        },
      })),
    },
    { label: "Downloads", click: openDownloads },
    { label: "Open at login", type: "checkbox", checked: openAtLogin(), click: (item) => { setOpenAtLogin(item.checked); refreshTray(); createMenu(); } },
    ...(updateReady ? [{ type: "separator" as const }, { label: `Restart to update (Connect ${updateReady})`, click: restartToUpdate }] : []),
    { type: "separator" },
    { label: "Quit Connect", accelerator: isMac ? "Cmd+Q" : "Alt+F4", click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  tray = new Tray(isMac ? macTrayImage() : nativeImage.createFromPath(path.join(STATIC, "tray-win.png")));
  tray.on("click", () => (isMac ? tray?.popUpContextMenu() : showWindow()));
  if (isMac) nativeTheme.on("updated", () => tray?.setImage(macTrayImage()));
  refreshTray();
}

// ---------- notifications from the web app ----------

// Keep a reference to recent notifications, or their buttons stop working once JS garbage-collects the object
// (on Windows a toast can be answered from the Action Center long after it left the screen).
const live: Notification[] = [];

ipcMain.on("connect:badge", (e, n: unknown) => {
  if (win && e.sender === win.webContents) setBadge(Number(n));
});
ipcMain.on("connect:notify", (e, raw: unknown) => {
  if (!win || e.sender !== win.webContents) return; // pop-outs run the same page; one notification is enough
  const n = (raw ?? {}) as { title?: unknown; body?: unknown; url?: unknown; id?: unknown; kind?: unknown };
  if (paused() || !Notification.isSupported()) return;
  if (win.isFocused() && win.isVisible()) return; // the in-app toast already shows it
  const url = safePath(n.url);
  const kind = typeof n.kind === "string" ? n.kind : "";
  const notificationId = typeof n.id === "string" && /^[0-9a-f-]{36}$/i.test(n.id) ? n.id : null;
  const chat = chatTarget(url);
  const key = taskKey(url);
  // Board DToasts: chat → reply + Open / Mark read; new task → Accept / Open. Only buttons we can actually carry out.
  const b = notificationButtons(kind, process.platform);
  const buttons = b.actions.filter((a) => (a.id === "open" ? Boolean(url) : a.id === "mark-read" ? Boolean(chat) : Boolean(key)));
  const reply = b.reply && Boolean(chat);
  const note = new Notification({
    title: String(n.title ?? "Connect").slice(0, 120),
    body: String(n.body ?? "").slice(0, 300),
    silent: false,
    actions: buttons.map((a) => ({ type: "button" as const, text: a.text })),
    hasReply: reply,
    replyPlaceholder: "Reply…",
  });
  live.push(note);
  if (live.length > 50) live.shift();
  const done = () => {
    const i = live.indexOf(note);
    if (i >= 0) live.splice(i, 1);
  };
  const run = (id: NoteAction) => {
    if (id === "open") return url ? openPath(url) : showWindow();
    const ok = id === "mark-read" ? sendCommand({ type: "mark-read", conversationId: chat!.conversationId, notificationId }) : sendCommand({ type: "accept-task", key, notificationId });
    if (!ok && url) openPath(url); // no Connect page loaded (offline screen) — open it instead
  };
  note.on("click", () => {
    done();
    if (url) openPath(url);
    else showWindow();
  });
  note.on("action", (details, index) => {
    done();
    const a = buttons[details?.actionIndex ?? index];
    if (a) run(a.id);
  });
  note.on("reply", (details, text) => {
    done();
    const body = String(details?.reply ?? text ?? "").trim();
    if (!body || !chat) return;
    const sent = sendCommand({ type: "reply", conversationId: chat.conversationId, threadRootId: kind === "chat.thread" ? chat.messageId : null, text: body, notificationId });
    if (!sent && url) openPath(url);
  });
  note.show();
  if (!isMac) win.flashFrame(true);
});

ipcMain.on("connect:title", (e, t: unknown) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && typeof t === "string") w.setTitle(t.slice(0, 200) || "Connect");
});

ipcMain.on("connect:context", (e, raw: unknown) => {
  if (!win || e.sender !== win.webContents) return;
  const c = raw as Partial<Ctx> | null;
  const org = (o: unknown) => (o && typeof o === "object" && typeof (o as { id?: unknown }).id === "string" ? { id: String((o as { id: string }).id), name: String((o as { name?: unknown }).name ?? "").slice(0, 80) } : null);
  const current = org(c?.org);
  if (!current) {
    ctx = null;
  } else {
    const orgs = (Array.isArray(c?.orgs) ? c.orgs : []).map(org).filter((o): o is { id: string; name: string } => Boolean(o)).slice(0, 50);
    ctx = { org: current, orgs, status: typeof c?.status === "string" ? c.status : "available" };
  }
  refreshTray();
});

ipcMain.on("connect:pause-until", (_e, ts: unknown) => {
  if (ts === null) pausedUntil = null;
  else if (typeof ts === "number" && ts > Date.now() && ts < Date.now() + 14 * 86400_000) pausedUntil = ts;
  setBadge(unread);
});

ipcMain.on("connect:titlebar", (e, raw: unknown) => {
  if (!winCustomBar || !win || e.sender !== win.webContents) return;
  const c = (raw ?? {}) as { color?: unknown; symbolColor?: unknown };
  const ok = (v: unknown): v is string => typeof v === "string" && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(v.trim());
  if (ok(c.color) && ok(c.symbolColor)) win.setTitleBarOverlay({ color: c.color.trim(), symbolColor: c.symbolColor.trim(), height: WIN_BAR });
});

ipcMain.handle("connect:keep-on-top", (e, on: unknown) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w === win) return false;
  w.setAlwaysOnTop(Boolean(on), "floating");
  return w.isAlwaysOnTop();
});

ipcMain.on("connect:return-main", (e, p: unknown) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  const clean = safePath(p);
  if (clean) {
    const u = new URL(clean, ORIGIN);
    u.searchParams.delete("popout");
    openPath(u.pathname + u.search);
  } else showWindow();
  if (w && w !== win) w.close();
});

// ---------- menu ----------

function createMenu() {
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [{
          label: app.name,
          submenu: [
            { role: "about" as const },
            { type: "separator" as const },
            { label: "Open at Login", type: "checkbox" as const, checked: openAtLogin(), click: (item: Electron.MenuItem) => { setOpenAtLogin(item.checked); refreshTray(); } },
            { type: "separator" as const },
            { role: "services" as const },
            { type: "separator" as const },
            { role: "hide" as const },
            { role: "hideOthers" as const },
            { role: "unhide" as const },
            { type: "separator" as const },
            { role: "quit" as const },
          ],
        }]
      : []),
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "selectAll" },
        { type: "separator" },
        // Find in page: a small bar over the top-right of the window (extras.ts → static/find.html)
        { label: "Find…", accelerator: "CmdOrCtrl+F", click: () => openFind(BrowserWindow.getFocusedWindow() ?? win) },
        // Spellcheck languages (Windows / Linux; a Mac uses its own System Settings → Keyboard → Spelling)
        ...(!isMac
          ? [{
              label: "Spelling languages",
              submenu: SPELL_CHOICES.map((l) => ({
                label: l.label,
                type: "checkbox" as const,
                checked: spellLanguages().includes(l.code),
                click: (item: Electron.MenuItem) => {
                  const cur = spellLanguages().filter((c) => c !== l.code);
                  setSpellLanguages(item.checked ? [...cur, l.code] : cur.length ? cur : ["en-US"]);
                  createMenu();
                },
              })),
            }]
          : []),
        ...(!isMac ? [{ type: "separator" as const }, { label: "Open at login", type: "checkbox" as const, checked: openAtLogin(), click: (item: Electron.MenuItem) => { setOpenAtLogin(item.checked); refreshTray(); } }] : []),
      ],
    },
    {
      label: "View",
      submenu: [
        { label: "Pop out this conversation", accelerator: "CmdOrCtrl+Shift+O", click: popOut },
        { label: "Downloads", accelerator: isMac ? "Cmd+Shift+J" : "Ctrl+Shift+J", click: openDownloads },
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

function restartToUpdate() {
  if (!updateReady) return;
  quitting = true;
  autoUpdater.quitAndInstall();
}

function setupUpdates() {
  if (!app.isPackaged || process.env.CONNECT_NO_UPDATE === "1") return;
  // Test builds ("dir" target) have no update feed file; installers (dmg/zip/nsis) do.
  if (!fs.existsSync(path.join(process.resourcesPath, "app-update.yml"))) return;
  autoUpdater.autoDownload = true;
  autoUpdater.on("update-downloaded", (info) => {
    updateReady = info.version;
    refreshTray();
    // Board DUpdate: the page shows "Connect X is ready" with Restart to update / Later
    win?.webContents.send("connect:update-ready", { version: info.version });
    if (Notification.isSupported() && !win?.isFocused()) new Notification({ title: "Connect update ready", body: `Version ${info.version} installs when you restart Connect.` }).show();
  });
  autoUpdater.on("error", (err) => {
    log(`update check failed: ${err.message}`);
    console.error("[updater]", err.message);
  });
  const check = () => void autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 4 * 3600_000);
}

ipcMain.on("connect:restart-to-update", restartToUpdate);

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
  applySpellLanguages();
  setupIdle(); // auto-away from the computer's idle time / screen lock
  setupDownloads(() => win);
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
// Offline screen → "Check status": the server's health page in the normal browser
ipcMain.on("connect:open-status", () => void shell.openExternal(new URL("/api/health", ORIGIN).toString()));
// Offline screen → "Share logs": save what went wrong to a text file the person can send to support
ipcMain.handle("connect:save-log", async (_e, text: unknown) => {
  const body = [
    `Connect ${app.getVersion()} (desktop) · ${process.platform} ${os.release()} ${process.arch} · Electron ${process.versions.electron}`,
    `App: ${ORIGIN}`,
    "",
    typeof text === "string" ? text.slice(0, 5000) : "",
    "",
    "Recent events:",
    ...logLines,
  ].join("\n");
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const opts = { title: "Save Connect log", defaultPath: path.join(app.getPath("downloads"), `connect-log-${stamp}.txt`), filters: [{ name: "Text", extensions: ["txt"] }] };
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, body);
  shell.showItemInFolder(r.filePath);
  return true;
});
ipcMain.handle("connect:info", (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  return { version: app.getVersion(), platform: process.platform, appUrl: ORIGIN, updateReady, keepOnTop: Boolean(w?.isAlwaysOnTop()), fullscreen: Boolean(w?.isFullScreen()) };
});
