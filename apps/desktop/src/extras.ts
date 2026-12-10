/**
 * Desktop extras from the Slack / Cliq gap list (docs/COMPARE_SLACK_CLIQ.md):
 *  - Auto-away: idle for 10 minutes on the whole computer (not just this window), or screen locked / asleep.
 *  - Open at login (off until the person turns it on; starts quietly in the tray / menu bar).
 *  - Find in page (⌘F / Ctrl+F): a small bar drawn by the shell (static/find.html), so it never matches itself.
 *  - Downloads: saved straight to the Downloads folder (never overwriting), a Downloads window
 *    (static/downloads.html, ⌘⇧J / Ctrl+Shift+J) with Open / Show in folder / Cancel, and a "Downloaded" notice.
 */
import { app, BrowserWindow, clipboard, ipcMain, Menu, Notification, powerMonitor, session, shell, webContents as allWebContents, WebContentsView, type DownloadItem, type MenuItemConstructorOptions, type Session, type WebContents } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { senderAllowed, spellChoices } from "./policy";

const STATIC = path.join(__dirname, "..", "static");
const isMac = process.platform === "darwin";
/** Installed from the Microsoft Store (an MSIX package): Windows sets process.windowsStore. */
export const isStoreBuild = Boolean((process as NodeJS.Process & { windowsStore?: boolean }).windowsStore);
const toolPrefs = () => ({ preload: path.join(__dirname, "tools-preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true });

// ---------- settings (userData/settings.json) ----------

export type Settings = {
  openAtLogin?: boolean;
  spellLanguages?: string[];
  /** Accounts side by side (accounts.ts → normalizeAccounts); missing = one account in the default session. */
  accounts?: unknown;
  activeAccount?: string;
};
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
export function readSettings(): Settings {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), "utf8")) as Settings;
  } catch {
    return {};
  }
}
export function writeSettings(s: Settings) {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(s));
  } catch {}
}

// ---------- spelling (right-click menu + languages) ----------

/** Languages Windows/Linux spellcheck in (macOS uses the system's own spellchecker and its language settings). */
export const SPELL_CHOICES: { code: string; label: string }[] = [
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "en-IN", label: "English (India)" },
  { code: "hi", label: "Hindi" },
];
export function spellLanguages(): string[] {
  const saved = readSettings().spellLanguages;
  return saved?.length ? saved : ["en-US"];
}
export function setSpellLanguages(codes: string[]) {
  writeSettings({ ...readSettings(), spellLanguages: codes });
  applySpellLanguages();
}
export function applySpellLanguages() {
  if (process.platform === "darwin") return;
  for (const s of sessions()) {
    const available = new Set(s.availableSpellCheckerLanguages);
    const pick = spellLanguages().filter((c) => available.has(c));
    try {
      s.setSpellCheckerLanguages(pick.length ? pick : ["en-US"]);
    } catch {}
  }
}

/**
 * Edit → Spelling languages (Windows / Linux). Built from the languages Electron can really check on this computer
 * (QA P3: Hindi / English (India) were offered even where there's no dictionary, so ticking them did nothing):
 * the office's usual ones first, every other one under "More languages".
 */
export function spellMenu(onChange: () => void): MenuItemConstructorOptions[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames(["en"], { type: "language" });
  } catch {}
  const { main, more } = spellChoices(session.defaultSession.availableSpellCheckerLanguages, SPELL_CHOICES, (c) => names?.of(c) ?? c);
  const on = spellLanguages();
  const item = (l: { code: string; label: string }): MenuItemConstructorOptions => ({
    label: l.label,
    type: "checkbox",
    checked: on.includes(l.code),
    click: (mi) => {
      const cur = spellLanguages().filter((c) => c !== l.code);
      setSpellLanguages(mi.checked ? [...cur, l.code] : cur.length ? cur : ["en-US"]);
      onChange();
    },
  });
  const items = main.map(item);
  if (more.length) items.push({ type: "separator" }, { label: "More languages", submenu: more.map(item) });
  return items.length ? items : [{ label: "No spelling dictionaries on this computer", enabled: false }];
}

// ---------- sessions (one per account; main.ts registers each) ----------

const extraSessions = new Set<Session>();
const sessions = () => [session.defaultSession, ...extraSessions];
let downloadsReady = false;
/** A new account's session: same spelling languages and the same Downloads handling as the default one. */
export function registerSession(s: Session) {
  if (s === session.defaultSession || extraSessions.has(s)) return;
  extraSessions.add(s);
  applySpellLanguages();
  if (downloadsReady) watchDownloads(s);
}

/**
 * Right-click menu like Slack / Cliq: spelling suggestions, "Add to dictionary", cut/copy/paste, copy link / image.
 * Electron shows no menu at all on its own.
 */
export function attachContextMenu(wc: WebContents, extra?: () => MenuItemConstructorOptions[]) {
  wc.on("context-menu", (_e, p) => {
    const items: MenuItemConstructorOptions[] = [];
    if (p.misspelledWord) {
      for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
      if (!p.dictionarySuggestions.length) items.push({ label: "No suggestions", enabled: false });
      items.push({ label: "Add to dictionary", click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
      items.push({ type: "separator" });
    }
    if (p.linkURL && /^https?:/i.test(p.linkURL)) {
      items.push({ label: "Open link in browser", click: () => void shell.openExternal(p.linkURL) });
      items.push({ label: "Copy link", click: () => clipboard.writeText(p.linkURL) });
      items.push({ type: "separator" });
    }
    if (p.mediaType === "image" && p.srcURL) {
      items.push({ label: "Copy image", click: () => wc.copyImageAt(p.x, p.y) });
      items.push({ label: "Save image as…", click: () => wc.downloadURL(p.srcURL) });
      items.push({ type: "separator" });
    }
    if (p.isEditable) {
      items.push({ role: "undo", enabled: p.editFlags.canUndo }, { role: "redo", enabled: p.editFlags.canRedo }, { type: "separator" });
      items.push({ role: "cut", enabled: p.editFlags.canCut }, { role: "copy", enabled: p.editFlags.canCopy }, { role: "paste", enabled: p.editFlags.canPaste }, { role: "selectAll" });
    } else if (p.selectionText.trim()) {
      items.push({ role: "copy" });
      if (process.platform === "darwin") items.push({ label: `Look up “${p.selectionText.trim().slice(0, 24)}”`, click: () => wc.showDefinitionForSelection() });
    }
    const more = extra?.() ?? [];
    if (more.length) items.push({ type: "separator" }, ...more);
    while (items.length && items[items.length - 1]!.type === "separator") items.pop();
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}

// ---------- auto-away ----------

export const IDLE_SECONDS = 10 * 60; // same 10 minutes as the website
let idle = false;
const idleListeners = new Set<(v: boolean) => void>();

function setIdle(v: boolean) {
  if (v === idle) return;
  idle = v;
  // Every page, including the accounts' views inside the main window (they aren't windows of their own)
  for (const wc of allWebContents.getAllWebContents()) if (!wc.isDestroyed()) wc.send("connect:idle", v);
  idleListeners.forEach((l) => l(v));
}
const check = () => setIdle(powerMonitor.getSystemIdleTime() >= IDLE_SECONDS || powerMonitor.getSystemIdleState(IDLE_SECONDS) === "locked");

export function setupIdle() {
  setInterval(check, 15_000);
  powerMonitor.on("lock-screen", () => setIdle(true));
  powerMonitor.on("suspend", () => setIdle(true));
  powerMonitor.on("unlock-screen", check);
  powerMonitor.on("resume", check);
  // New windows (and reloads) ask for the current state once
  ipcMain.handle("connect:idle-state", () => idle);
}
export const onIdleChange = (l: (v: boolean) => void) => idleListeners.add(l);

// ---------- open at login ----------

// File name kept from the old app ID so existing "open at login" settings keep working
const linuxAutostart = () => path.join(os.homedir(), ".config", "autostart", "in.jdconnect.desktop.desktop");

export function openAtLogin(): boolean {
  if (process.platform === "linux") return fs.existsSync(linuxAutostart());
  return app.getLoginItemSettings().openAtLogin;
}

export function setOpenAtLogin(on: boolean) {
  writeSettings({ ...readSettings(), openAtLogin: on });
  if (process.platform === "linux") {
    // Electron can't do this on Linux; the freedesktop autostart folder does the same job
    try {
      if (on) {
        fs.mkdirSync(path.dirname(linuxAutostart()), { recursive: true });
        fs.writeFileSync(linuxAutostart(), linuxAutostartEntry());
      } else fs.rmSync(linuxAutostart(), { force: true });
    } catch {}
    return;
  }
  app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] }); // Windows passes --hidden; macOS reports wasOpenedAtLogin
}

/**
 * The "Open at login" menu item (tray, and Edit menu on Windows / Linux).
 * Microsoft Store copy (QA S6): a packaged app can't use the registry "Run" key that setLoginItemSettings writes, so
 * the checkbox silently did nothing. The package declares a startup task instead (build/appx-startup.xml, off until
 * the person turns it on), and Windows keeps the on / off switch in Settings → Apps → Startup — reading or changing
 * it from here needs a native WinRT module, so the item opens that Settings page rather than show a tick that could
 * be wrong.
 */
export function openAtLoginItem(onChange: () => void): MenuItemConstructorOptions {
  if (isStoreBuild) return { label: "Open at login…", click: () => void shell.openExternal("ms-settings:startupapps") };
  return {
    label: "Open at login",
    type: "checkbox",
    checked: openAtLogin(),
    click: (item) => {
      setOpenAtLogin(item.checked);
      onChange();
    },
  };
}

const linuxAutostartEntry = () => `[Desktop Entry]\nType=Application\nName=JD Connect\nExec="${process.execPath}" --hidden\nX-GNOME-Autostart-enabled=true\n`;

/**
 * Linux: the autostart file holds the program's full path, and 0.4.0 ("JD Connect") installs to a new folder
 * (/opt/JD Connect). Rewrite an existing entry at start so "open at login" keeps working after the update.
 * (Windows keeps Connect.exe in the same folder; macOS login items follow the app.)
 */
export function refreshAutostart() {
  if (process.platform !== "linux" || !app.isPackaged) return;
  try {
    const file = linuxAutostart();
    if (!fs.existsSync(file)) return;
    const want = linuxAutostartEntry();
    if (fs.readFileSync(file, "utf8") !== want) fs.writeFileSync(file, want);
  } catch {}
}

/** Started by the computer at login: stay in the tray instead of opening the window. */
export const startedHidden = () => process.argv.includes("--hidden") || (isMac && app.getLoginItemSettings().wasOpenedAtLogin);

// ---------- find in page ----------

const finders = new WeakMap<BrowserWindow, WebContentsView>();
/** Which page the find bar searches (the active account's view in the main window, else the window itself). */
const findTargets = new WeakMap<BrowserWindow, WebContents>();
const watchedPages = new WeakSet<WebContents>();
const pageOf = (win: BrowserWindow) => {
  const p = findTargets.get(win);
  return p && !p.isDestroyed() ? p : win.webContents;
};
const FIND_W = 360;
const FIND_H = 48;

function place(win: BrowserWindow, view: WebContentsView) {
  const [w] = win.getContentSize();
  // Just under the conversation header + tabs, so the header buttons (search, pins, members) stay clickable
  view.setBounds({ x: Math.max(8, w - FIND_W - 16), y: process.platform === "win32" ? 160 : 124, width: FIND_W, height: FIND_H });
}

export function openFind(win: BrowserWindow | null, target?: WebContents | null) {
  if (!win || win.isDestroyed()) return;
  const old = pageOf(win);
  const page = target && !target.isDestroyed() ? target : win.webContents;
  if (old !== page) old.stopFindInPage("clearSelection"); // switched account since last time
  findTargets.set(win, page);
  let view = finders.get(win);
  if (!view) {
    view = new WebContentsView({ webPreferences: toolPrefs() });
    view.setBackgroundColor("#00000000");
    finders.set(win, view);
    const v = view;
    win.on("resize", () => place(win, v));
    void v.webContents.loadFile(path.join(STATIC, "find.html"));
  }
  if (!watchedPages.has(page)) {
    watchedPages.add(page);
    page.on("found-in-page", (_e, r) => {
      const v = finders.get(win);
      if (v && !v.webContents.isDestroyed() && pageOf(win) === page) v.webContents.send("connect:find-result", { active: r.activeMatchOrdinal, matches: r.matches });
    });
    page.on("did-start-navigation", (_e, _url, inPlace, isMainFrame) => {
      if (isMainFrame && !inPlace && pageOf(win) === page) closeFind(win); // a new page: old matches are gone
    });
  }
  // Always the top view (an account view may have been added after the find bar)
  if (win.contentView.children.includes(view)) win.contentView.removeChildView(view);
  win.contentView.addChildView(view);
  place(win, view);
  view.webContents.focus();
  view.webContents.send("connect:find-focus");
}

export function closeFind(win: BrowserWindow) {
  const view = finders.get(win);
  if (!view || !win.contentView.children.includes(view)) return;
  const page = pageOf(win);
  if (!page.isDestroyed()) page.stopFindInPage("clearSelection");
  win.contentView.removeChildView(view);
  page.focus();
}

const winOfFinder = (wc: WebContents) => BrowserWindow.getAllWindows().find((w) => finders.get(w)?.webContents === wc) ?? null;

ipcMain.on("connect:find", (e, raw: unknown) => {
  const win = winOfFinder(e.sender);
  const o = (raw ?? {}) as { text?: unknown; forward?: unknown; next?: unknown };
  const text = typeof o.text === "string" ? o.text.slice(0, 200) : "";
  if (!win) return;
  const page = pageOf(win);
  if (!text) {
    page.stopFindInPage("clearSelection");
    e.sender.send("connect:find-result", { active: 0, matches: 0 });
    return;
  }
  // Electron: findNext = "start a new search" (typing); false = go to the next / previous match (Enter, arrows)
  page.findInPage(text, { forward: o.forward !== false, findNext: !o.next });
});
ipcMain.on("connect:find-close", (e) => {
  const win = winOfFinder(e.sender);
  if (win) closeFind(win);
});

// ---------- downloads ----------

type Dl = { id: string; name: string; path: string; url: string; total: number; received: number; state: "progressing" | "completed" | "cancelled" | "interrupted"; startedAt: number; doneAt?: number };
const downloads: Dl[] = [];
const items = new Map<string, DownloadItem>();
let dlWin: BrowserWindow | null = null;
const dlFile = () => path.join(app.getPath("userData"), "downloads.json");

function saveDownloads() {
  try {
    fs.writeFileSync(dlFile(), JSON.stringify(downloads.filter((d) => d.state !== "progressing").slice(0, 50)));
  } catch {}
}
function pushDownloads() {
  if (dlWin && !dlWin.isDestroyed()) dlWin.webContents.send("connect:downloads", downloads);
}

/** "report.pdf" → "report (1).pdf" while a file with that name already exists. */
function freePath(dir: string, name: string) {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 180) || "download";
  const ext = path.extname(clean);
  const base = clean.slice(0, clean.length - ext.length);
  let p = path.join(dir, clean);
  for (let i = 1; fs.existsSync(p) || downloads.some((d) => d.path === p && d.state === "progressing"); i++) p = path.join(dir, `${base} (${i})${ext}`);
  return p;
}

let mainWindowOf: () => BrowserWindow | null = () => null;
let activePageOf: () => WebContents | null = () => null;
const downloadStartListeners = new Set<(wc: WebContents | null) => void>();
/** Called with the page a download started from (main.ts closes an empty file-preview window). */
export const onDownloadStart = (l: (wc: WebContents | null) => void) => downloadStartListeners.add(l);

function watchDownloads(s: Session) {
  s.on("will-download", (_e, item, wc) => {
    downloadStartListeners.forEach((l) => l(wc ?? null));
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const target = freePath(app.getPath("downloads"), item.getFilename());
    item.setSavePath(target); // straight to Downloads, no save dialog (like Slack and Cliq)
    const d: Dl = { id, name: path.basename(target), path: target, url: item.getURL(), total: item.getTotalBytes(), received: 0, state: "progressing", startedAt: Date.now() };
    downloads.unshift(d);
    if (downloads.length > 100) downloads.length = 100;
    items.set(id, item);
    pushDownloads();
    item.on("updated", (_ev, state) => {
      d.received = item.getReceivedBytes();
      d.total = item.getTotalBytes();
      if (state === "interrupted") d.state = "interrupted";
      pushDownloads();
    });
    item.once("done", (_ev, state) => {
      items.delete(id);
      d.state = state;
      d.received = item.getReceivedBytes();
      d.doneAt = Date.now();
      saveDownloads();
      pushDownloads();
      const w = mainWindowOf();
      if (state === "completed") {
        if (isMac) app.dock?.downloadFinished(target);
        if (Notification.isSupported() && !(w?.isFocused() ?? false)) {
          const n = new Notification({ title: "Downloaded", body: `${d.name} is in your Downloads folder.` });
          n.on("click", () => shell.showItemInFolder(target));
          n.show();
        }
        (activePageOf() ?? w?.webContents)?.send("connect:download-done", { id, name: d.name });
      }
    });
  });
}

/** mainWindow: for "is it focused"; activePage: the page that shows the small "Downloaded" notice. */
export function setupDownloads(mainWindow: () => BrowserWindow | null, activePage?: () => WebContents | null) {
  mainWindowOf = mainWindow;
  if (activePage) activePageOf = activePage;
  try {
    downloads.push(...(JSON.parse(fs.readFileSync(dlFile(), "utf8")) as Dl[]).filter((d) => d && typeof d.path === "string"));
  } catch {}
  downloadsReady = true;
  for (const s of sessions()) watchDownloads(s);

  // Only the Downloads window may list, open or cancel downloads (QA P2: any page could open a downloaded file).
  // "Open the Downloads window" itself stays open to the Connect page (its "Downloaded" notice uses it).
  const fromDlWin = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => senderAllowed(e.sender.id, [dlWin && !dlWin.isDestroyed() ? dlWin.webContents.id : null]);
  ipcMain.handle("connect:downloads-list", (e) => (fromDlWin(e) ? downloads : []));
  ipcMain.on("connect:download-open", (e, id: unknown) => {
    if (!fromDlWin(e)) return;
    const d = downloads.find((x) => x.id === id);
    if (d && d.state === "completed" && fs.existsSync(d.path)) void shell.openPath(d.path);
  });
  ipcMain.on("connect:download-show", (e, id: unknown) => {
    if (!fromDlWin(e)) return;
    const d = downloads.find((x) => x.id === id);
    if (d && fs.existsSync(d.path)) shell.showItemInFolder(d.path);
    else void shell.openPath(app.getPath("downloads"));
  });
  ipcMain.on("connect:download-cancel", (e, id: unknown) => {
    if (fromDlWin(e)) items.get(String(id))?.cancel();
  });
  ipcMain.on("connect:downloads-clear", (e) => {
    if (!fromDlWin(e)) return;
    for (let i = downloads.length - 1; i >= 0; i--) if (downloads[i]!.state !== "progressing") downloads.splice(i, 1);
    saveDownloads();
    pushDownloads();
  });
  ipcMain.on("connect:downloads-folder", (e) => {
    if (fromDlWin(e)) void shell.openPath(app.getPath("downloads"));
  });
  ipcMain.on("connect:downloads-window", () => openDownloads());
}

export function openDownloads() {
  if (dlWin && !dlWin.isDestroyed()) {
    dlWin.show();
    dlWin.focus();
    return;
  }
  dlWin = new BrowserWindow({ width: 440, height: 520, minWidth: 360, minHeight: 300, title: "Downloads", autoHideMenuBar: true, webPreferences: toolPrefs() });
  dlWin.on("closed", () => (dlWin = null));
  void dlWin.loadFile(path.join(STATIC, "downloads.html"));
}
