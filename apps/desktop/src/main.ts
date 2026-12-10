/**
 * Connect desktop (macOS + Windows): an Electron window around the web app with the native extras the
 * desktop boards ask for — tray/menu-bar icon + unread badge, native notifications (reply / Mark read / Accept),
 * status + organisation + pause from the tray, one running copy, connect:// links, pop-out windows,
 * a custom Windows title bar, an offline screen and auto-update. extras.ts: auto-away when the computer is idle or
 * locked, open at login, find in page (⌘F) and a Downloads window.
 *
 * Several accounts side by side (accounts.ts): every account is a WebContentsView with its own session inside the
 * one main window. The window's own page is the accounts strip (static/accounts.html); with one account the view
 * covers the whole window, so it looks and works exactly like before. Dock menu / Windows jump list: new message,
 * status, pause. Connect files the page opens in a new window (PDFs, images) show in a preview window (openPreview).
 *
 * Web app ⇄ shell bridge: preload.ts exposes window.connectDesktop (badge, notifications, title, tray context,
 * commands, pop-out pin / return, update). The page side lives in apps/web/src/components/desktop/*.
 * App URL: https://app.jdconnect.in; when run from the source folder (not installed) CONNECT_URL env or --url=
 * (open:local = http://localhost:3000). policy.ts holds the small testable rules (links, permissions, offline wait).
 */
import { app, BrowserWindow, net, Menu, Notification, powerMonitor, Tray, WebContentsView, dialog, nativeImage, nativeTheme, ipcMain, shell, session, screen, type MenuItemConstructorOptions, type NativeImage, type Session, type WebContents } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { brandTitle, deepLinkToPath, downloadUrlOf, filenameFromDisposition, isFilePreview, PROTOCOL, safePath } from "./links";
import { ACTION_ARG, actionFromArgv, chatTarget, notificationButtons, taskKey, type NoteAction, type ShellAction } from "./actions";
import { accountLabel, addAccount, badgeSum, initials, MAX_ACCOUNTS, moveAccount, normalizeAccounts, pickActive, removeAccount, renameAccount, setAccountOrg, type Account } from "./accounts";
import { appUrlFrom, navigationFor, offlineWait, permissionAllowed, windowStateToSave, type WindowState } from "./policy";
import { challengeOf, handoffCode, handoffUrl, HANDOFF_WAIT_MS, newSecret, nextFrom, providerFor, type Provider } from "./handoff";
import { describeError, pageUrl, ReportGate, reportBody, reportKey, type DesktopReport } from "./report";
import { badgeText, blank, drawCountBadge, drawDot, fillCircle, GREY, RED, recolor, type Bitmap, type RGB } from "./badge";
import { applySpellLanguages, attachContextMenu, closeFind, isStoreBuild, onDownloadStart, openAtLogin, openAtLoginItem, openDownloads, openFind, readSettings, refreshAutostart, registerSession, setOpenAtLogin, setupDownloads, setupIdle, spellMenu, startedHidden, writeSettings } from "./extras";

// ---------- name + where settings live ----------

/** The name people see (0.4.0: "Connect" → "JD Connect", same as the phone app and the Microsoft Store). */
const PRODUCT = "JD Connect";
// Internally the app stays "Connect", so nobody is signed out or loses settings on the update to 0.4.0:
//  - the settings / sign-in folder (cookies, accounts, window size) stays <appData>/Connect,
//  - the macOS keychain key that encrypts the sign-in cookies ("Connect Safe Storage", fuse enableCookieEncryption)
//    and the Linux keyring entry keep their names (Electron names them after app.name).
// Must run before anything reads these paths and before the single-instance lock (its lock file lives there too).
app.setName("Connect");
{
  const data = path.join(app.getPath("appData"), "Connect");
  app.setPath("userData", data);
  app.setPath("sessionData", data);
}

// CONNECT_URL / --url= only when running from the source folder; an installed copy always opens app.jdconnect.in
const APP_URL = appUrlFrom(app.isPackaged, process.env, process.argv);
const ORIGIN = APP_URL.origin;
const STATIC = path.join(__dirname, "..", "static");
/** Only the app's own screens (static/*.html) may load from file:// — never any other file on the computer. */
function isOwnStatic(u: string) {
  try {
    return u.startsWith("file:") && fileURLToPath(new URL(u)).startsWith(STATIC + path.sep);
  } catch {
    return false;
  }
}
const isMac = process.platform === "darwin";
const isWin = process.platform === "win32";
// Board DWindows: Connect draws its own 36px title bar (search in the middle); Windows keeps its real buttons on the right.
// CONNECT_NATIVE_FRAME=1 brings back the normal Windows frame if the custom bar ever misbehaves.
const winCustomBar = isWin && process.env.CONNECT_NATIVE_FRAME !== "1";
const WIN_BAR = 36;
const STRIP_W = 72; // accounts strip, only with 2+ accounts

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let unread = 0; // all accounts added up
let pausedUntil: number | null = null;
let updateReady: string | null = null; // version waiting to install
let quitting = false;
let pendingPath: string | null = null;
type Ctx = { org: { id: string; name: string }; orgs: { id: string; name: string }[]; status: string };
/** The active account's organisation + my status, for the tray menu (each account's page sends its own). */
let ctx: Ctx | null = null;
let pendingStatus: string | null = null; // a jump-list "Set status" that arrived before the page was ready

// ---------- accounts (one WebContentsView + session each) ----------

type Live = { view: WebContentsView; unread: number; ctx: Ctx | null; title: string; titlebar: { color: string; symbolColor: string } | null; ready: boolean };
let accounts: Account[] = [];
let activeId = "main";
const views = new Map<string, Live>();
const multi = () => accounts.length > 1;
const sessionOf = (a: Account): Session => (a.partition ? session.fromPartition(a.partition) : session.defaultSession);
const activeLive = () => views.get(activeId) ?? null;
/** The page of the account on screen (null before the window exists). */
const activePage = (): WebContents | null => {
  const v = activeLive()?.view.webContents;
  return v && !v.isDestroyed() ? v : null;
};
/** Which account a page belongs to: its main view, or (pop-outs, previews) the same session. */
function accountOf(wc: WebContents): string | null {
  for (const [id, l] of views) if (l.view.webContents === wc) return id;
  const a = accounts.find((x) => sessionOf(x) === wc.session);
  return a ? a.id : null;
}
const isAccountView = (wc: WebContents) => [...views.values()].some((l) => l.view.webContents === wc);
/** A Connect page of one of the accounts (main view or pop-out), showing the Connect site — not a preview or a tool. */
const isConnectPage = (wc: WebContents) => accountOf(wc) !== null && sameOrigin(wc.getURL());
/** The offline screen (static/offline.html) inside an account's view. */
const isOfflineScreen = (wc: WebContents) => isAccountView(wc) && isOwnStatic(wc.getURL());
const labelOf = (id: string) => accountLabel(accounts, id);

function saveAccounts() {
  writeSettings({ ...readSettings(), accounts, activeAccount: activeId });
}
function loadAccounts() {
  const s = readSettings();
  accounts = normalizeAccounts(s.accounts);
  activeId = pickActive(accounts, s.activeAccount);
}

// ---------- crash reports (report.ts → <origin>/api/client-errors) ----------

const reportGate = new ReportGate(); // same error once per 10 minutes, at most 20 an hour
const waitingReports: DesktopReport[] = []; // before the app is ready (net needs it)
/** Fire and forget: never throws, never waits. Installed copies only (a copy run from the source folder is testing). */
function report(r: DesktopReport) {
  try {
    if (!app.isPackaged && process.env.CONNECT_REPORT_ERRORS !== "1") return;
    if (!reportGate.allow(reportKey(r))) return;
    if (!app.isReady()) {
      if (waitingReports.length < 5) waitingReports.push(r);
      return;
    }
    const body = JSON.stringify(reportBody(r, app.getVersion(), `${process.platform} ${os.release()} ${process.arch} · Electron ${process.versions.electron}`));
    void net.fetch(new URL("/api/client-errors", ORIGIN).toString(), { method: "POST", headers: { "content-type": "application/json" }, body }).catch(() => {});
  } catch {}
}
function sendWaitingReports() {
  for (const r of waitingReports.splice(0)) {
    try {
      const body = JSON.stringify(reportBody(r, app.getVersion(), `${process.platform} ${os.release()} ${process.arch} · Electron ${process.versions.electron}`));
      void net.fetch(new URL("/api/client-errors", ORIGIN).toString(), { method: "POST", headers: { "content-type": "application/json" }, body }).catch(() => {});
    } catch {}
  }
}
// Errors in the app's own code: write them down and report them instead of Electron's error box
process.on("uncaughtException", (err) => {
  const d = describeError(err);
  try { log(`error: ${d.message}`); } catch {}
  report({ kind: "uncaughtException", ...d });
});
process.on("unhandledRejection", (reason) => {
  const d = describeError(reason);
  try { log(`unhandled promise: ${d.message}`); } catch {}
  report({ kind: "unhandledRejection", ...d });
});

/** Recent problems, for "Share logs" on the offline screen. */
const logLines: string[] = [];
function log(line: string) {
  logLines.push(`${new Date().toISOString()} ${line}`);
  if (logLines.length > 200) logLines.shift();
}

// ---------- one running copy + connect:// links ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
// Microsoft Store copy (MSIX): connect:// comes from the package manifest (electron-builder.yml → protocols), and
// writing it into the registry as well would point the link at the package's private install folder (QA S9).
if (!isStoreBuild) {
  if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  else app.setAsDefaultProtocolClient(PROTOCOL);
}
// Notifications on Windows (QA S3). The Store copy gets its app ID from the package — setting our own there would
// break its toasts. The .exe copy: our app ID (= appId in electron-builder.yml, not Zulip's "in.jdconnect.desktop";
// needed for notification buttons) and a FIXED toast activator ID: without it Electron makes up a new one every run,
// so clicking a toast in the Action Center after Connect restarted did nothing. Never change this GUID (the
// uninstaller removes it: build/installer.nsh).
const TOAST_ACTIVATOR_CLSID = "{CD6F36A1-A634-4824-B2A0-25FC5F761893}";
if (isWin && !isStoreBuild) {
  app.setAppUserModelId("in.jdconnect.app.desktop");
  try {
    app.setToastActivatorCLSID(TOAST_ACTIVATOR_CLSID);
  } catch (err) {
    log(`toast activator: ${(err as Error).message}`);
  }
}

/** Open a Connect path in an account (default: the one on screen), switching to it first. */
function openPath(p: string, accountId?: string) {
  if (!win) {
    pendingPath = p;
    return;
  }
  const id = accountId && views.has(accountId) ? accountId : activeId;
  if (id !== activeId) switchAccount(id);
  void views.get(id)?.view.webContents.loadURL(new URL(p, ORIGIN).toString());
  showWindow();
}

app.on("second-instance", (_e, argv) => {
  const action = actionFromArgv(argv); // Windows jump list
  if (action) return runAction(action);
  const link = argv.find((a) => a.startsWith(`${PROTOCOL}://`));
  const code = link ? handoffCode(link) : null; // back from signing in in the browser
  if (code) return void finishBrowserSignIn(code);
  const p = link ? deepLinkToPath(link) : null;
  if (p) openPath(p);
  else showWindow();
});
app.on("open-url", (e, link) => {
  e.preventDefault();
  const code = handoffCode(link);
  if (code) return void finishBrowserSignIn(code);
  const p = deepLinkToPath(link);
  if (p) openPath(p);
});

// ---------- window ----------

const stateFile = () => path.join(app.getPath("userData"), "window.json");
/** Size, place and maximised state from last time (policy.ts → windowStateToSave). */
function loadBounds(): WindowState | undefined {
  try {
    const b = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as WindowState;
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
function openExternal(url: string) {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:" || u.protocol === "tel:") void shell.openExternal(u.toString());
  } catch {}
}

/** partition: the account's session ("" = default session). */
function webPrefs(partition = ""): Electron.WebPreferences {
  return { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, ...(partition ? { partition } : {}) };
}

/** Rules for every Connect page (account views, pop-outs): which links stay, which open in the browser or the preview. */
function guardPage(wc: WebContents, partition: string, isMainView: boolean) {
  // Links to other sites open in the normal browser; Connect links stay here; Connect files open in the preview.
  wc.setWindowOpenHandler(({ url }) => {
    if (isFilePreview(url, ORIGIN)) {
      openPreview(url, partition);
      return { action: "deny" };
    }
    if (sameOrigin(url)) return { action: "allow", overrideBrowserWindowOptions: popoutOptions(partition) };
    openExternal(url);
    return { action: "deny" };
  });
  // The same rules for links the page follows and for server redirects (QA P2: a redirect used to skip them).
  // From the sign-in page, Continue with Google / Microsoft / SSO signs in in the normal browser instead (Google
  // blocks sign-in inside apps like this one) and comes back with a one-time code (handoff.ts). Elsewhere:
  // Connect + Microsoft sign-in stay in the window; Google sign-in gets a notice; anything else opens in the browser.
  const guardNav = (e: Electron.Event, url: string) => {
    const where = navigationFor(url, ORIGIN);
    if (where === "stay" && sameOrigin(url)) return;
    const provider = isMainView ? providerFor(url, wc.getURL(), ORIGIN) : null;
    if (provider) {
      e.preventDefault();
      return startBrowserSignIn(wc, provider);
    }
    if (where === "stay") return;
    e.preventDefault();
    if (where === "google") googleSignInNotice(wc);
    else openExternal(url);
  };
  wc.on("will-navigate", (e) => {
    if (!isOwnStatic(e.url)) guardNav(e, e.url);
  });
  wc.on("will-redirect", (e) => {
    if (e.isMainFrame) guardNav(e, e.url);
  });
  wc.on("did-create-window", (child) => guardWindow(child, partition));
  // ⌘⇧O / Ctrl+Shift+O also works when the Windows menu bar is hidden by the custom title bar
  wc.on("before-input-event", (e, input) => {
    if (!isMainView || input.type !== "keyDown" || !input.shift || !(isMac ? input.meta : input.control) || input.key.toLowerCase() !== "o") return;
    e.preventDefault();
    popOut();
  });
  wc.on("did-finish-load", () => {
    if (sameOrigin(wc.getURL())) offlineTries.delete(wc); // back online: the offline screen starts at 8 s again
  });
  // A crashed page used to stay blank until Ctrl+R (QA P2). Load it again; if it keeps crashing (3 times in a
  // minute), the main window shows the offline screen with Retry and a pop-out closes.
  const crashes: number[] = [];
  wc.on("render-process-gone", (_e, d) => {
    log(`page stopped: ${d.reason} (${d.exitCode})`);
    if (d.reason === "clean-exit" || wc.isDestroyed()) return;
    report({ kind: "render-process-gone", message: `Page stopped: ${d.reason}`, url: pageUrl(wc.getURL()), extra: { reason: d.reason, exitCode: d.exitCode } });
    const now = Date.now();
    while (crashes.length && now - crashes[0]! > 60_000) crashes.shift();
    crashes.push(now);
    if (crashes.length < 3) return wc.reload();
    if (isMainView) showOffline(wc, wc.getURL(), "crashed", "The page stopped working");
    else BrowserWindow.fromWebContents(wc)?.close();
  });
  // A frozen page: ask whether to wait or reload (the box goes away by itself if the page recovers).
  let hang: AbortController | null = null;
  wc.on("unresponsive", () => {
    if (hang) return;
    log("page not responding");
    report({ kind: "unresponsive", message: "Page not responding", url: pageUrl(wc.getURL()) });
    hang = new AbortController();
    const owner = isMainView ? win : BrowserWindow.fromWebContents(wc);
    const opts: Electron.MessageBoxOptions = {
      type: "warning",
      buttons: ["Reload", "Wait"],
      defaultId: 1,
      cancelId: 1,
      message: `${PRODUCT} isn’t responding`,
      detail: "The page is busy. Wait a moment, or reload it (a message you were typing may be lost).",
      signal: hang.signal,
    };
    void (owner && !owner.isDestroyed() ? dialog.showMessageBox(owner, opts) : dialog.showMessageBox(opts))
      .then((r) => {
        // A frozen page can't reload itself: stop it; render-process-gone above loads it again
        if (r.response === 0 && !wc.isDestroyed()) wc.forcefullyCrashRenderer();
      })
      .catch(() => {})
      .finally(() => (hang = null));
  });
  wc.on("responsive", () => hang?.abort());
  attachContextMenu(wc);
}

/**
 * Google refuses to sign anyone in inside an app window ("disallowed_useragent", QA S10), so the Google page never
 * loads here. Coming back from the browser into the app needs a hand-off on the website (not built yet), so for now:
 * email code / password here, or Connect in the browser with Google.
 */
let googleNoticeOpen = false;
function googleSignInNotice(wc: WebContents) {
  if (googleNoticeOpen) return;
  googleNoticeOpen = true;
  const owner = BrowserWindow.fromWebContents(wc) ?? win;
  const opts: Electron.MessageBoxOptions = {
    type: "info",
    buttons: ["Use my email instead", "Open Connect in my browser"],
    defaultId: 0,
    cancelId: 0,
    message: `Google sign-in doesn’t work inside the ${PRODUCT} app`,
    detail: "Google only allows it in a web browser. Here, sign in with your work email: you’ll get a code (or use your password). Or open Connect in your browser and continue with Google there.",
  };
  void (owner && !owner.isDestroyed() ? dialog.showMessageBox(owner, opts) : dialog.showMessageBox(opts))
    .then((r) => {
      if (r.response === 1) openExternal(new URL("/sign-in", ORIGIN).toString());
      else if (!wc.isDestroyed() && !sameOrigin(wc.getURL())) void wc.loadURL(new URL("/sign-in", ORIGIN).toString());
    })
    .catch(() => {})
    .finally(() => (googleNoticeOpen = false));
}

/** Failed tries in a row per page, so the offline screen waits longer each time (policy.ts → offlineWait). */
const offlineTries = new WeakMap<WebContents, number>();
/** The offline screen (static/offline.html) in a page; Retry loads `url` again (connect:retry: only Connect's own pages). */
function showOffline(wc: WebContents, url: string, code: string, desc: string) {
  const attempt = offlineTries.get(wc) ?? 0;
  offlineTries.set(wc, attempt + 1);
  void wc.loadFile(path.join(STATIC, "offline.html"), { query: { url: url || ORIGIN, code, desc, version: app.getVersion(), wait: String(offlineWait(attempt)) } });
}

/** A separate window showing a Connect page (pop-out). */
function guardWindow(w: BrowserWindow, partition: string) {
  guardPage(w.webContents, partition, false);
  // The page sends "Connect — #channel" itself (connect:title); don't let every <title>Connect</title> overwrite it.
  w.on("page-title-updated", (e) => {
    if (sameOrigin(w.webContents.getURL())) e.preventDefault();
  });
}

/** Board DPopout: 480 × 760, conversation only; the page draws a slim header with Keep on top + Return to main window. */
function popoutOptions(partition = ""): Electron.BrowserWindowConstructorOptions {
  return {
    width: 480,
    height: 760,
    minWidth: 360,
    minHeight: 420,
    title: PRODUCT,
    autoHideMenuBar: true,
    ...(isMac ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 14, y: 13 } } : {}),
    webPreferences: { ...webPrefs(partition), additionalArguments: ["--connect-popout"] },
  };
}

/** The current conversation in its own small window (⌘⇧O / Ctrl+Shift+O). */
function popOut() {
  const page = activePage();
  const acc = accounts.find((a) => a.id === activeId);
  if (!page || !acc) return;
  const url = page.getURL();
  if (!sameOrigin(url)) return;
  const u = new URL(url);
  u.searchParams.set("popout", "1");
  const child = new BrowserWindow(popoutOptions(acc.partition));
  guardWindow(child, acc.partition);
  void child.loadURL(u.toString());
}

// ---------- sign in with Google / Microsoft / SSO in the browser (handoff.ts) ----------

/** The one sign-in waiting for the browser. The secret never leaves this process except to /api/desktop/exchange. */
let pendingHandoff: { secret: string; accountId: string; next: string; url: string; at: number } | null = null;
let lastHandoffAt = 0;
/** A script world of our own for the exchange call, so scripts on the page can't watch it. */
const HANDOFF_WORLD = 1077;

function startBrowserSignIn(wc: WebContents, provider: Provider) {
  const accountId = accountOf(wc) ?? activeId;
  const next = nextFrom(wc.getURL());
  const secret = newSecret();
  const url = handoffUrl(ORIGIN, provider, challengeOf(secret), next);
  pendingHandoff = { secret, accountId, next, url, at: Date.now() };
  log(`sign-in with ${provider} continues in the browser`);
  void shell.openExternal(url);
  // The sign-in page was waiting for the provider; show it fresh (its buttons work again if the person comes back)
  if (sameOrigin(wc.getURL())) wc.reload();
  const name = provider === "google" ? "Google" : provider === "microsoft" ? "Microsoft" : "single sign-on";
  if (!win) return;
  void dialog
    .showMessageBox(win, {
      type: "info",
      buttons: ["OK", "Open the browser again"],
      defaultId: 0,
      cancelId: 0,
      message: "Continue in your browser",
      detail: `Your web browser opened to sign in with ${name}. When you’re done there, ${PRODUCT} signs you in by itself.`,
    })
    .then((r) => {
      if (r.response === 1 && pendingHandoff?.url === url) void shell.openExternal(url);
    });
}

/** connect://auth?code=… came back from the browser: trade code + secret for this app's own session. */
async function finishBrowserSignIn(code: string) {
  const p = pendingHandoff;
  showWindow();
  // The browser may open the same link twice (page + "Open JD Connect" button): only the first one counts
  if (!p && Date.now() - lastHandoffAt < 2 * 60_000) return;
  if (!p || Date.now() - p.at > HANDOFF_WAIT_MS) {
    pendingHandoff = null;
    log("sign-in link from the browser, but no sign-in was waiting");
    if (win) void dialog.showMessageBox(win, { type: "warning", message: "Sign-in didn’t finish", detail: `Start again in ${PRODUCT}: choose Continue with Google, Microsoft or SSO on the sign-in screen.` });
    return;
  }
  pendingHandoff = null; // one try per secret (the server uses the code up either way)
  lastHandoffAt = Date.now();
  const id = views.has(p.accountId) ? p.accountId : activeId;
  if (id !== activeId) switchAccount(id);
  const wc = views.get(id)?.view.webContents;
  if (!wc || wc.isDestroyed()) return;
  // The exchange runs from the account's own page so the new session cookie lands in that account's session
  if (!sameOrigin(wc.getURL())) await wc.loadURL(new URL("/sign-in", ORIGIN).toString()).catch(() => {});
  const body = JSON.stringify({ code, secret: p.secret });
  const js = `fetch("/api/desktop/exchange",{method:"POST",headers:{"content-type":"application/json"},credentials:"include",cache:"no-store",body:${JSON.stringify(body)}}).then(r=>r.status,()=>0)`;
  const status = await wc.executeJavaScriptInIsolatedWorld(HANDOFF_WORLD, [{ code: js }], true).catch(() => 0);
  if (status === 200) {
    void wc.loadURL(new URL(p.next, ORIGIN).toString());
    return;
  }
  log(`browser sign-in hand-off failed (${String(status)})`);
  if (win)
    void dialog.showMessageBox(win, {
      type: "warning",
      message: "Couldn’t finish signing in",
      detail: status === 429 ? "Too many tries. Wait a minute, then start again." : `The sign-in link expired or was already used. Start again in ${PRODUCT}: choose Continue with Google, Microsoft or SSO.`,
    });
}

// ---------- file preview (PDFs, images) ----------

const previews = new Set<BrowserWindow>();

/** A Connect file in a clean window of its own, signed in with the same account (Electron shows PDFs itself). */
function openPreview(url: string, partition: string) {
  const area = screen.getDisplayMatching(win?.getBounds() ?? screen.getPrimaryDisplay().bounds).workArea;
  const p = new BrowserWindow({
    width: Math.min(960, area.width - 40),
    height: Math.min(1100, area.height - 40),
    minWidth: 360,
    minHeight: 300,
    title: "File preview",
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0F1218" : "#F4F6FA",
    // No preload: the file is shown as it is, with no access to the desktop bridge.
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, plugins: true, ...(partition ? { partition } : {}) },
  });
  previews.add(p);
  p.on("closed", () => previews.delete(p));
  const wc = p.webContents;
  const save = () => wc.downloadURL(downloadUrlOf(url));
  wc.setWindowOpenHandler(({ url: u }) => {
    if (!sameOrigin(u)) openExternal(u); // links inside a PDF
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, u) => {
    if (u === url) return;
    e.preventDefault();
    if (!sameOrigin(u)) openExternal(u);
  });
  wc.on("before-input-event", (e, input) => {
    if (input.type !== "keyDown") return;
    const mod = isMac ? input.meta : input.control;
    if (input.key === "Escape" || (mod && input.key.toLowerCase() === "w")) {
      e.preventDefault();
      p.close();
    } else if (mod && input.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
  });
  attachContextMenu(wc, () => [
    { label: "Save to Downloads", accelerator: "CmdOrCtrl+S", click: save },
    { label: "Close preview", accelerator: "Esc", click: () => p.close() },
  ]);
  // The file's real name for the title (the address only has its id)
  let name: string | null = null;
  p.on("page-title-updated", (e) => {
    e.preventDefault();
    p.setTitle(name ?? "File preview");
  });
  void wc.session
    .fetch(url, { method: "HEAD" })
    .then((r) => {
      name = filenameFromDisposition(r.headers.get("content-disposition"));
      if (name && !p.isDestroyed()) p.setTitle(name);
    })
    .catch(() => {});
  void p.loadURL(url);
}

// Something that can't be shown (a .zip, a .docx…) downloads instead: close the empty preview window.
onDownloadStart((wc) => {
  for (const p of previews) if (!p.isDestroyed() && p.webContents === wc) setTimeout(() => !p.isDestroyed() && p.close(), 50);
});

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b?.width ?? 1280,
    height: b?.height ?? 820,
    x: b?.x,
    y: b?.y,
    minWidth: 780, // stay above the phone layout (768 px) so the rail and title bar always show
    minHeight: 520,
    title: PRODUCT,
    show: false,
    backgroundColor: "#0000",
    // Board DMac: traffic lights sit in the rail (the page adds a drag strip and room for them).
    // Board DWindows: hidden title bar; the real Windows buttons are drawn over the page's 36px bar.
    titleBarStyle: isMac ? "hiddenInset" : winCustomBar ? "hidden" : "default",
    ...(isMac ? { trafficLightPosition: { x: 12, y: 14 } } : {}),
    ...(winCustomBar ? { titleBarOverlay: { color: "#FFFFFF", symbolColor: "#141824", height: WIN_BAR } } : {}),
    autoHideMenuBar: !isMac,
    // The window's own page is the accounts strip; each account's Connect page is a view on top (addAccountView).
    webPreferences: { preload: path.join(__dirname, "tools-preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  const w = win;
  w.on("page-title-updated", (e) => e.preventDefault()); // the active account's page sets the title (connect:title)
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  void w.webContents.loadFile(path.join(STATIC, "accounts.html"));
  const hidden = startedHidden() && !pendingPath; // opened by the computer at login: stay in the tray / menu bar
  let shown = false;
  reopenMaximized = Boolean(b?.maximized);
  const firstShow = () => {
    if (shown || hidden || w.isDestroyed()) return;
    shown = true;
    showMaximizedIfWas();
    w.show();
  };
  setTimeout(firstShow, 4000); // slow network: show the window anyway
  w.on("close", (e) => {
    try {
      // The normal (not maximised) size and place, plus "was maximised" (QA P3: it always came back un-maximised)
      fs.writeFileSync(stateFile(), JSON.stringify(windowStateToSave(w.getNormalBounds(), w.isMaximized())));
    } catch {}
    if (!quitting) {
      e.preventDefault(); // keep running in the tray / dock so notifications still arrive
      w.hide();
    }
  });
  // Windows is shutting down / restarting / signing out (QA S8): let the window close so Windows isn't told
  // "Connect is preventing shutdown", and quit properly so a downloaded update installs (autoInstallOnAppQuit).
  w.on("session-end", () => {
    quitting = true;
    app.quit();
  });
  w.on("focus", () => {
    w.flashFrame(false);
    activePage()?.focus(); // keys go to the Connect page, not the strip
  });
  for (const ev of ["resize", "maximize", "unmaximize", "restore", "enter-full-screen", "leave-full-screen"] as const) w.on(ev as "resize", layout);
  w.on("enter-full-screen", () => views.forEach((l) => l.view.webContents.send("connect:fullscreen", true)));
  w.on("leave-full-screen", () => views.forEach((l) => l.view.webContents.send("connect:fullscreen", false)));
  for (const a of accounts) addAccountView(a, a.id === activeId ? (pendingPath ?? "/") : "/", a.id === activeId ? firstShow : undefined);
  pendingPath = null;
  layout();
}

/** One account's Connect page inside the main window. */
function addAccountView(a: Account, startPath: string, onFirstPaint?: () => void) {
  if (!win) return;
  const s = sessionOf(a);
  setupSession(s);
  const view = new WebContentsView({ webPreferences: webPrefs(a.partition) });
  const wc = view.webContents;
  const l: Live = { view, unread: 0, ctx: null, title: PRODUCT, titlebar: null, ready: false };
  views.set(a.id, l);
  guardPage(wc, a.partition, true);
  wc.once("dom-ready", () => {
    l.ready = true;
    onFirstPaint?.();
  });
  wc.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */ || url.startsWith("file:")) return;
    log(`could not load ${url}: ${desc} (${code})${multi() ? ` [${labelOf(a.id)}]` : ""}`);
    showOffline(wc, url, String(code), desc);
    onFirstPaint?.();
  });
  // Windows: pages without Connect's title bar (sign-in, offline screen) still get a strip to drag the window by.
  if (winCustomBar)
    wc.on("dom-ready", () => {
      void wc.insertCSS(`html::before{content:"";position:fixed;top:0;left:0;right:0;height:${WIN_BAR}px;-webkit-app-region:drag;z-index:1}`);
    });
  view.setVisible(a.id === activeId);
  win.contentView.addChildView(view);
  void wc.loadURL(new URL(startPath, ORIGIN).toString());
}

const setupSessions = new WeakSet<Session>();
/** Same rules for every account's session: permissions, user agent, spelling, downloads. */
function setupSession(s: Session) {
  if (setupSessions.has(s)) return;
  setupSessions.add(s);
  // Permissions the web app may ask for (policy.ts → ALLOWED_PERMISSIONS; no camera / microphone, no calls in
  // Connect) — only for the Connect site itself: the page AND the frame asking (QA P2: a frame from another site
  // inside a Connect page used to get them too). The check handler answers "do I have it?" with the same rules.
  s.setPermissionRequestHandler((wc, permission, cb, details) => {
    cb(sameOrigin(wc.getURL()) && permissionAllowed(permission, details.requestingUrl, ORIGIN));
  });
  s.setPermissionCheckHandler((_wc, permission, requestingOrigin) => permissionAllowed(permission, requestingOrigin, ORIGIN));
  const ua = session.defaultSession.getUserAgent();
  s.setUserAgent(ua.includes("ConnectDesktop/") ? ua : `${ua} ConnectDesktop/${app.getVersion()}`);
  registerSession(s);
}

/** Views fill the window; with 2+ accounts they start right of the strip. Only the active one is visible. */
function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  const x = multi() ? STRIP_W : 0;
  for (const [id, l] of views) {
    l.view.setBounds({ x, y: 0, width: Math.max(0, w! - x), height: h! });
    l.view.setVisible(id === activeId);
  }
}

function switchAccount(id: string) {
  if (!win || !views.has(id)) return;
  if (id !== activeId) {
    closeFind(win);
    activeId = id;
    saveAccounts();
  }
  layout();
  const l = activeLive()!;
  win.setTitle(l.title);
  if (winCustomBar && l.titlebar) win.setTitleBarOverlay({ ...l.titlebar, height: WIN_BAR });
  ctx = l.ctx;
  if (win.isFocused()) l.view.webContents.focus();
  accountsChanged();
}

/** Strip, menus and tray after any change to the list, the active account or a count. */
function accountsChanged() {
  pushStrip();
  refreshTray();
  createMenu();
}

function stripState() {
  return {
    items: accounts.map((a) => {
      const label = labelOf(a.id);
      return { id: a.id, label, initials: initials(label), unread: views.get(a.id)?.unread ?? 0, active: a.id === activeId };
    }),
    canAdd: accounts.length < MAX_ACCOUNTS,
  };
}
function pushStrip() {
  if (win && !win.isDestroyed()) win.webContents.send("connect:accounts", stripState());
}

/** File → Add another account…: a fresh session at the sign-in page. */
function addAnotherAccount() {
  if (!win) createWindow();
  const r = addAccount(accounts);
  if (!r) {
    void dialog.showMessageBox(win!, { type: "info", message: `${PRODUCT} can keep up to ${MAX_ACCOUNTS} accounts side by side.`, detail: "Remove one first (right-click it in the accounts strip)." });
    return;
  }
  accounts = r.list;
  addAccountView(r.account, "/sign-in");
  switchAccount(r.account.id); // saves the list too
  showWindow();
}

/** Right-click → Sign out & remove: sign out on the server, forget the session's cookies and storage, drop the view. */
async function removeAccountAsk(id: string) {
  const l = views.get(id);
  const a = accounts.find((x) => x.id === id);
  if (!win || !l || !a || accounts.length < 2) return;
  const label = labelOf(id);
  const r = await dialog.showMessageBox(win, {
    type: "question",
    buttons: ["Sign out & remove", "Cancel"],
    defaultId: 0,
    cancelId: 1,
    message: `Sign out of “${label}” and remove it?`,
    detail: `${PRODUCT} signs this account out on this computer and forgets it. Nothing is deleted from Connect itself — you can add it again any time.`,
  });
  if (r.response !== 0) return;
  closeFind(win);
  const wc = l.view.webContents;
  if (sameOrigin(wc.getURL()))
    await Promise.race([
      wc.executeJavaScript(`fetch("/api/auth/sign-out",{method:"POST",headers:{"content-type":"application/json"},body:"{}",credentials:"include"}).then(()=>true,()=>false)`, true).catch(() => false),
      new Promise((res) => setTimeout(res, 3000)),
    ]);
  const s = sessionOf(a);
  for (const w of BrowserWindow.getAllWindows()) if (w !== win && !w.isDestroyed() && w.webContents.session === s) w.close(); // its pop-outs and previews
  const index = accounts.findIndex((x) => x.id === id);
  accounts = removeAccount(accounts, id);
  views.delete(id);
  if (win.contentView.children.includes(l.view)) win.contentView.removeChildView(l.view);
  wc.close();
  await s.clearStorageData().catch(() => {});
  await s.clearCache().catch(() => {});
  const next = pickActive(accounts, activeId === id ? undefined : activeId, index);
  activeId = next;
  saveAccounts();
  updateBadge();
  switchAccount(next);
}

let renameWin: BrowserWindow | null = null;
let renaming: string | null = null;
function renameAsk(id: string) {
  if (!win || !views.has(id)) return;
  renameWin?.close();
  renaming = id;
  renameWin = new BrowserWindow({
    parent: win,
    modal: !isMac,
    width: 380,
    height: 210,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: "Rename account",
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "tools-preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  renameWin.on("closed", () => {
    renameWin = null;
    renaming = null;
  });
  void renameWin.loadFile(path.join(STATIC, "rename.html"));
}

function accountMenu(id: string) {
  if (!win || !views.has(id)) return;
  const i = accounts.findIndex((a) => a.id === id);
  Menu.buildFromTemplate([
    { label: labelOf(id), enabled: false },
    { type: "separator" },
    { label: "Open", click: () => switchAccount(id) },
    { label: "Rename…", click: () => renameAsk(id) },
    { label: "Move up", enabled: i > 0, click: () => { accounts = moveAccount(accounts, id, -1); saveAccounts(); accountsChanged(); } },
    { label: "Move down", enabled: i < accounts.length - 1, click: () => { accounts = moveAccount(accounts, id, 1); saveAccounts(); accountsChanged(); } },
    { type: "separator" },
    { label: "Sign out & remove…", enabled: accounts.length > 1, click: () => void removeAccountAsk(id) },
  ]).popup({ window: win });
}

ipcMain.handle("connect:accounts-list", (e) => (win && e.sender === win.webContents ? stripState() : null));
ipcMain.on("connect:account-switch", (e, id: unknown) => {
  if (win && e.sender === win.webContents && typeof id === "string") switchAccount(id);
});
ipcMain.on("connect:account-menu", (e, id: unknown) => {
  if (win && e.sender === win.webContents && typeof id === "string") accountMenu(id);
});
ipcMain.on("connect:account-add", (e) => {
  if (win && e.sender === win.webContents) addAnotherAccount();
});
ipcMain.handle("connect:rename-info", (e) => {
  if (!renameWin || e.sender !== renameWin.webContents || !renaming) return null;
  const a = accounts.find((x) => x.id === renaming);
  return { name: a?.name ?? "", placeholder: a?.org ?? `Account ${accounts.findIndex((x) => x.id === renaming) + 1}` };
});
ipcMain.on("connect:rename-save", (e, name: unknown) => {
  if (!renameWin || e.sender !== renameWin.webContents) return;
  if (renaming && typeof name === "string") {
    accounts = renameAccount(accounts, renaming, name);
    saveAccounts();
    accountsChanged();
  }
  renameWin.close();
});

/** Maximised last time: maximise when the window first appears (it may start hidden in the tray). */
let reopenMaximized = false;
function showMaximizedIfWas() {
  if (!reopenMaximized || !win || win.isDestroyed()) return;
  reopenMaximized = false;
  win.maximize();
}

function showWindow() {
  if (!win) createWindow();
  showMaximizedIfWas();
  if (win!.isMinimized()) win!.restore();
  win!.show();
  win!.focus();
}

/** Ask an account's page (default: the one on screen) to do something with its session. False when no Connect page is open. */
function sendCommand(cmd: Record<string, unknown>, accountId: string = activeId) {
  const wc = views.get(accountId)?.view.webContents;
  if (!wc || wc.isDestroyed() || !sameOrigin(wc.getURL())) return false;
  wc.send("connect:command", cmd);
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

/** Dock / taskbar / tray = every account's unread added up. */
function updateBadge() {
  setBadge(badgeSum([...views.values()].map((l) => l.unread)));
}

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
  tray.setToolTip(`${PRODUCT}${unread ? ` · ${unread} unread` : ""}${until ? ` · notifications paused until ${until}` : ""}`);
  const c = ctx;
  const template: MenuItemConstructorOptions[] = [
    { label: c?.org.name ? `${c.org.name} · ${unreadText}` : unreadText, enabled: false },
    { label: `Open ${PRODUCT}`, accelerator: isMac ? "Cmd+O" : "Ctrl+O", click: showWindow },
    { type: "separator" },
    ...statusItems(),
    { type: "separator" },
    pauseMenu(until),
    ...(multi()
      ? [{
          label: "Switch account",
          submenu: accounts.map<MenuItemConstructorOptions>((a) => {
            const n = views.get(a.id)?.unread ?? 0;
            return { label: `${labelOf(a.id)}${n ? ` (${n})` : ""}`, type: "radio", checked: a.id === activeId, click: () => { switchAccount(a.id); showWindow(); } };
          }),
        }]
      : []),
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
    openAtLoginItem(() => { refreshTray(); createMenu(); }),
    // Store copy: Microsoft updates it, so there's never a "Restart to update" (QA S1)
    ...(updateReady && !isStoreBuild ? [{ type: "separator" as const }, { label: `Restart to update (${PRODUCT} ${updateReady})`, click: restartToUpdate }] : []),
    { type: "separator" },
    { label: `Quit ${PRODUCT}`, accelerator: isMac ? "Cmd+Q" : "Alt+F4", click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
  updateDockMenu(until);
}

/** Board DTray statuses (tray, dock menu). Busy / Invisible aren't decided yet, so they're left out. */
function statusItems(): MenuItemConstructorOptions[] {
  const c = ctx;
  return STATUS.map<MenuItemConstructorOptions>((s) => ({
    label: s.label,
    type: "checkbox",
    checked: c?.status === s.id,
    enabled: Boolean(c),
    icon: dotIcon(s.id, s.color),
    click: () => setStatus(s.id),
  }));
}

function setStatus(status: string) {
  const c = ctx;
  if (!c || !sendCommand({ type: "status", status })) {
    pendingStatus = status; // sent as soon as the page reports in (connect:context)
    return showWindow();
  }
  pendingStatus = null;
  c.status = status;
  refreshTray();
}

function pauseMenu(until: string | null): MenuItemConstructorOptions {
  return {
    label: until ? `Notifications paused until ${until}` : "Pause notifications",
    submenu: [
      { label: "For 30 minutes", click: () => pauseFor(30 * 60_000) },
      { label: "For 1 hour", click: () => pauseFor(60 * 60_000) },
      { label: "Until tomorrow 9 AM", click: () => pauseFor("tomorrow9") },
      { label: "Custom…", click: () => { showWindow(); sendCommand({ type: "pause-custom" }); } },
      { type: "separator" },
      { label: "Resume notifications", enabled: paused(), click: () => { pausedUntil = null; setBadge(unread); } },
    ],
  };
}

// ---------- dock menu (macOS) / jump list (Windows) ----------

function newMessage() {
  showWindow();
  const page = activePage();
  let onChat = false;
  try {
    onChat = Boolean(page && sameOrigin(page.getURL()) && new URL(page.getURL()).pathname.startsWith("/chat"));
  } catch {}
  // On the chat pages the sidebar's "New message" dialog listens for this (components/chat/chat-shell.tsx); elsewhere /chat?new=1 opens it.
  if (onChat) void page!.executeJavaScript(`window.dispatchEvent(new CustomEvent("connect:new-message"))`).catch(() => openPath("/chat?new=1"));
  else openPath("/chat?new=1");
}

function runAction(a: ShellAction) {
  if (a.type === "new-message") return newMessage();
  if (a.type === "status") return setStatus(a.status);
  if (a.type === "pause") return pauseFor(a.minutes * 60_000);
  pausedUntil = null;
  setBadge(unread);
}

function updateDockMenu(until: string | null) {
  if (!isMac || !app.dock) return;
  app.dock.setMenu(
    Menu.buildFromTemplate([
      { label: "New message", click: newMessage },
      { type: "separator" },
      ...statusItems(),
      { type: "separator" },
      pauseMenu(until),
      ...(multi() ? [{ type: "separator" as const }, ...accounts.map<MenuItemConstructorOptions>((a) => ({ label: labelOf(a.id), type: "checkbox", checked: a.id === activeId, click: () => { switchAccount(a.id); showWindow(); } }))] : []),
    ]),
  );
}

/** Windows taskbar right-click: each task starts Connect again with --connect-action=…, the running copy picks it up. */
function setupJumpList() {
  if (!isWin) return;
  const base = process.defaultApp && process.argv[1] ? [`"${path.resolve(process.argv[1])}"`] : [];
  const task = (title: string, action: string, description: string): Electron.Task => ({
    program: process.execPath,
    arguments: [...base, `${ACTION_ARG}${action}`].join(" "),
    title,
    description,
    iconPath: process.execPath,
    iconIndex: 0,
  });
  try {
    app.setUserTasks([
      task("New message", "new-message", `Start a new message in ${PRODUCT}`),
      task("Available", "status:available", "Set your status to Available"),
      task("Away", "status:away", "Set your status to Away"),
      task("Do not disturb", "status:dnd", "Set your status to Do not disturb"),
      task("Pause notifications for 1 hour", "pause:60", "No pop-up notifications for an hour"),
      task("Resume notifications", "resume", "Show notifications again"),
    ]);
  } catch (err) {
    log(`jump list: ${(err as Error).message}`);
  }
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
const liveNotes: Notification[] = [];

ipcMain.on("connect:badge", (e, n: unknown) => {
  // Each account's own page (pop-outs run the same page and would count twice)
  for (const l of views.values())
    if (l.view.webContents === e.sender) {
      l.unread = Math.max(0, Math.floor(Number(n)) || 0);
      updateBadge();
      if (multi()) pushStrip();
    }
});
ipcMain.on("connect:notify", (e, raw: unknown) => {
  if (!win || !isAccountView(e.sender)) return; // pop-outs run the same page; one notification is enough
  const acc = accountOf(e.sender)!;
  const n = (raw ?? {}) as { title?: unknown; body?: unknown; url?: unknown; id?: unknown; kind?: unknown };
  if (paused() || !Notification.isSupported()) return;
  const url = safePath(n.url);
  const kind = typeof n.kind === "string" ? n.kind : "";
  const notificationId = typeof n.id === "string" && /^[0-9a-f-]{36}$/i.test(n.id) ? n.id : null;
  const chat = chatTarget(url);
  // Like Slack: always a system banner (Mac Notification Centre / Windows Action Center), even with Connect in
  // front — except a message in the very chat you're looking at right now.
  if (chat && acc === activeId && win.isFocused() && win.isVisible()) {
    let open = "";
    try { open = new URL(e.sender.getURL()).pathname; } catch { /* no page */ }
    if (open === `/chat/${chat.conversationId}`) return;
  }
  const key = taskKey(url);
  // Board DToasts: chat → reply + Open / Mark read; new task → Accept / Open. Only buttons we can actually carry out.
  const b = notificationButtons(kind, process.platform);
  const buttons = b.actions.filter((a) => (a.id === "open" ? Boolean(url) : a.id === "mark-read" ? Boolean(chat) : Boolean(key)));
  const reply = b.reply && Boolean(chat);
  // With several accounts, say which one it's for (macOS: the line under the title)
  const who = multi() ? labelOf(acc) : "";
  const title = String(n.title ?? PRODUCT).slice(0, 120);
  const note = new Notification({
    title: who && !isMac ? `${title} · ${who}` : title,
    ...(who && isMac ? { subtitle: who } : {}),
    body: String(n.body ?? "").slice(0, 300),
    silent: false,
    actions: buttons.map((a) => ({ type: "button" as const, text: a.text })),
    hasReply: reply,
    replyPlaceholder: "Reply…",
  });
  liveNotes.push(note);
  if (liveNotes.length > 50) liveNotes.shift();
  const done = () => {
    const i = liveNotes.indexOf(note);
    if (i >= 0) liveNotes.splice(i, 1);
  };
  const show = () => {
    switchAccount(acc);
    showWindow();
  };
  const run = (id: NoteAction) => {
    if (id === "open") return url ? openPath(url, acc) : show();
    const ok = id === "mark-read" ? sendCommand({ type: "mark-read", conversationId: chat!.conversationId, notificationId }, acc) : sendCommand({ type: "accept-task", key, notificationId }, acc);
    if (!ok && url) openPath(url, acc); // no Connect page loaded (offline screen) — open it instead
  };
  note.on("click", () => {
    done();
    if (url) openPath(url, acc);
    else show();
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
    const sent = sendCommand({ type: "reply", conversationId: chat.conversationId, threadRootId: kind === "chat.thread" ? chat.messageId : null, text: body, notificationId }, acc);
    if (!sent && url) openPath(url, acc);
  });
  note.show();
  if (!isMac && !win.isFocused()) win.flashFrame(true); // only to get attention, not while you're using Connect (QA P3)
});

ipcMain.on("connect:title", (e, t: unknown) => {
  if (typeof t !== "string") return;
  // The page sends "Connect — #channel"; the window shows the app's name ("JD Connect — #channel")
  const title = brandTitle(t.slice(0, 200), PRODUCT);
  for (const [id, l] of views)
    if (l.view.webContents === e.sender) {
      l.title = title;
      if (id === activeId) win?.setTitle(title);
      return;
    }
  const w = BrowserWindow.fromWebContents(e.sender); // a pop-out
  if (w && w !== win) w.setTitle(title);
});

ipcMain.on("connect:context", (e, raw: unknown) => {
  if (!win || !isAccountView(e.sender)) return;
  const acc = accountOf(e.sender)!;
  const l = views.get(acc)!;
  const c = raw as Partial<Ctx> | null;
  const org = (o: unknown) => (o && typeof o === "object" && typeof (o as { id?: unknown }).id === "string" ? { id: String((o as { id: string }).id), name: String((o as { name?: unknown }).name ?? "").slice(0, 80) } : null);
  const current = org(c?.org);
  if (!current) {
    l.ctx = null;
  } else {
    const orgs = (Array.isArray(c?.orgs) ? c.orgs : []).map(org).filter((o): o is { id: string; name: string } => Boolean(o)).slice(0, 50);
    l.ctx = { org: current, orgs, status: typeof c?.status === "string" ? c.status : "available" };
  }
  if (acc === activeId) ctx = l.ctx;
  // The strip shows the organisation's initials unless the person renamed the account
  const next = setAccountOrg(accounts, acc, l.ctx?.org.name ?? null);
  if (next !== accounts && l.ctx) {
    accounts = next;
    saveAccounts();
    accountsChanged();
  } else refreshTray();
  if (acc === activeId && pendingStatus && l.ctx) setStatus(pendingStatus);
});

ipcMain.on("connect:pause-until", (e, ts: unknown) => {
  if (!isConnectPage(e.sender)) return;
  if (ts === null) pausedUntil = null;
  else if (typeof ts === "number" && ts > Date.now() && ts < Date.now() + 14 * 86400_000) pausedUntil = ts;
  setBadge(unread);
});

ipcMain.on("connect:titlebar", (e, raw: unknown) => {
  if (!winCustomBar || !win || !isAccountView(e.sender)) return;
  const acc = accountOf(e.sender)!;
  const c = (raw ?? {}) as { color?: unknown; symbolColor?: unknown };
  const ok = (v: unknown): v is string => typeof v === "string" && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(v.trim());
  if (!ok(c.color) || !ok(c.symbolColor)) return;
  const colors = { color: c.color.trim(), symbolColor: c.symbolColor.trim() };
  views.get(acc)!.titlebar = colors;
  if (acc === activeId) win.setTitleBarOverlay({ ...colors, height: WIN_BAR });
});

ipcMain.handle("connect:keep-on-top", (e, on: unknown) => {
  if (isAccountView(e.sender)) return false;
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w === win) return false;
  w.setAlwaysOnTop(Boolean(on), "floating");
  return w.isAlwaysOnTop();
});

ipcMain.on("connect:return-main", (e, p: unknown) => {
  if (isAccountView(e.sender)) return;
  const w = BrowserWindow.fromWebContents(e.sender);
  const acc = accountOf(e.sender) ?? undefined; // the pop-out's own account
  const clean = safePath(p);
  if (clean) {
    const u = new URL(clean, ORIGIN);
    u.searchParams.delete("popout");
    openPath(u.pathname + u.search, acc);
  } else {
    if (acc) switchAccount(acc);
    showWindow();
  }
  if (w && w !== win) w.close();
});

// ---------- menu ----------

/** The page a menu command is for: the active account in the main window, else the focused pop-out / preview. */
function focusedPage(): WebContents | null {
  const f = BrowserWindow.getFocusedWindow();
  if (f && f !== win && !f.isDestroyed()) return f.webContents;
  return activePage();
}
const zoomBy = (d: number) => {
  const p = focusedPage();
  if (p) p.setZoomLevel(d === 0 ? 0 : Math.max(-5, Math.min(5, p.getZoomLevel() + d)));
};

function createMenu() {
  const acctItems: MenuItemConstructorOptions[] = multi()
    ? [
        { type: "separator" },
        ...accounts.map<MenuItemConstructorOptions>((a, i) => ({
          label: labelOf(a.id),
          type: "checkbox",
          checked: a.id === activeId,
          ...(i < 9 ? { accelerator: `CmdOrCtrl+${i + 1}` } : {}),
          click: () => {
            switchAccount(a.id);
            showWindow();
          },
        })),
      ]
    : [];
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [{
          label: PRODUCT,
          submenu: [
            { role: "about" as const, label: `About ${PRODUCT}` },
            { type: "separator" as const },
            { label: "Open at Login", type: "checkbox" as const, checked: openAtLogin(), click: (item: Electron.MenuItem) => { setOpenAtLogin(item.checked); refreshTray(); } },
            { type: "separator" as const },
            { role: "services" as const },
            { type: "separator" as const },
            { role: "hide" as const, label: `Hide ${PRODUCT}` },
            { role: "hideOthers" as const },
            { role: "unhide" as const },
            { type: "separator" as const },
            { role: "quit" as const, label: `Quit ${PRODUCT}` },
          ],
        }]
      : []),
    {
      label: "File",
      submenu: [
        { label: "New message", click: newMessage }, // the page's own shortcut is ⌘⇧K / Ctrl+Shift+K
        { label: "Add another account…", click: addAnotherAccount },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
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
        {
          label: "Find…",
          accelerator: "CmdOrCtrl+F",
          click: () => {
            const f = BrowserWindow.getFocusedWindow() ?? win;
            openFind(f, f === win ? activePage() : null);
          },
        },
        // Spellcheck languages (Windows / Linux; a Mac uses its own System Settings → Keyboard → Spelling)
        ...(!isMac
          ? [{ label: "Spelling languages", submenu: spellMenu(createMenu) }]
          : []),
        ...(!isMac ? [{ type: "separator" as const }, openAtLoginItem(() => { refreshTray(); createMenu(); })] : []),
      ],
    },
    {
      label: "View",
      submenu: [
        { label: "Pop out this conversation", accelerator: "CmdOrCtrl+Shift+O", click: popOut },
        { label: "Downloads", accelerator: isMac ? "Cmd+Shift+J" : "Ctrl+Shift+J", click: openDownloads },
        { type: "separator" },
        // Not the built-in roles: those act on the window's own page, which is the accounts strip
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => focusedPage()?.reload() },
        { label: "Force Reload", accelerator: "Shift+CmdOrCtrl+R", click: () => focusedPage()?.reloadIgnoringCache() },
        ...(app.isPackaged ? [] : [{ label: "Toggle Developer Tools", accelerator: isMac ? "Alt+Cmd+I" : "Ctrl+Shift+I", click: () => focusedPage()?.toggleDevTools() }]),
        { type: "separator" },
        { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: () => zoomBy(0) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+Plus", click: () => zoomBy(0.5) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+=", visible: false, acceleratorWorksWhenHidden: true, click: () => zoomBy(0.5) },
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => zoomBy(-0.5) },
        { role: "togglefullscreen" },
      ],
    },
    {
      role: "windowMenu",
      submenu: [
        { role: "minimize" },
        ...(isMac ? [{ role: "zoom" as const }] : []),
        ...acctItems,
        { type: "separator" },
        { label: "Add another account…", click: addAnotherAccount },
        ...(isMac ? [{ type: "separator" as const }, { role: "front" as const }] : [{ role: "close" as const }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- auto-update ----------

function restartToUpdate() {
  if (!updateReady || isStoreBuild) return;
  quitting = true;
  // Windows: install quietly (no installer window) and open Connect again straight after
  autoUpdater.quitAndInstall(true, true);
}

function setupUpdates() {
  // Microsoft Store copy: the Store installs updates itself and rejects apps that update themselves; our feed would
  // also put a second (.exe) copy next to the Store one (QA S1).
  if (isStoreBuild) return;
  if (!app.isPackaged || process.env.CONNECT_NO_UPDATE === "1") return;
  // Test builds ("dir" target) have no update feed file; installers (dmg/zip/nsis) do.
  if (!fs.existsSync(path.join(process.resourcesPath, "app-update.yml"))) return;
  // Updates over the air (Windows + Linux; Mac once the app is signed): download in the background, install when
  // Connect restarts or quits — nobody has to download an installer again.
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-downloaded", (info) => {
    updateReady = info.version;
    refreshTray();
    // Board DUpdate: the page shows "Connect X is ready" with Restart to update / Later
    views.forEach((l) => l.view.webContents.send("connect:update-ready", { version: info.version }));
    if (Notification.isSupported() && !win?.isFocused()) new Notification({ title: `${PRODUCT} update ready`, body: `Version ${info.version} installs when you restart ${PRODUCT}.` }).show();
  });
  autoUpdater.on("error", (err) => {
    log(`update check failed: ${err.message}`);
    console.error("[updater]", err.message);
  });
  const check = () => void autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 3600_000); // every hour
  powerMonitor.on("resume", check); // laptop opened again after sleep
}

ipcMain.on("connect:restart-to-update", (e) => {
  if (isConnectPage(e.sender)) restartToUpdate();
});

// ---------- start ----------

app.setAboutPanelOptions({ applicationName: PRODUCT, applicationVersion: app.getVersion(), copyright: "© 2026 JD Fusion", website: ORIGIN });

app.whenReady().then(() => {
  sendWaitingReports();
  setupSession(session.defaultSession);
  loadAccounts();
  const link = process.argv.find((a) => a.startsWith(`${PROTOCOL}://`));
  // A sign-in code from the browser can't be used after a restart (its secret was only in memory): just open the app
  if (link && !handoffCode(link)) pendingPath = deepLinkToPath(link);
  const startAction = actionFromArgv(process.argv); // jump list used while Connect wasn't running
  if (startAction?.type === "new-message") pendingPath = "/chat?new=1";
  createMenu();
  createTray();
  createWindow();
  if (startAction && startAction.type !== "new-message") runAction(startAction);
  setupJumpList();
  setupUpdates();
  applySpellLanguages();
  refreshAutostart(); // Linux: "open at login" points at the new install folder
  setupIdle(); // auto-away from the computer's idle time / screen lock
  setupDownloads(() => win, activePage);
  // macOS / Linux shutdown or restart: same as Windows' session-end above
  powerMonitor.on("shutdown", () => {
    quitting = true;
    app.quit();
  });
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
ipcMain.on("connect:retry", (e, url: unknown) => {
  if (!isAccountView(e.sender)) return;
  void e.sender.loadURL(typeof url === "string" && sameOrigin(url) ? url : new URL("/", ORIGIN).toString());
});
// Offline screen → "Check status": the server's health page in the normal browser
ipcMain.on("connect:open-status", (e) => {
  if (isOfflineScreen(e.sender)) void shell.openExternal(new URL("/api/health", ORIGIN).toString());
});
// Offline screen → "Share logs": save what went wrong to a text file the person can send to support
ipcMain.handle("connect:save-log", async (e, text: unknown) => {
  if (!isOfflineScreen(e.sender)) return false; // only the offline screen asks (QA P2: any page could open the dialog)
  const body = [
    `${PRODUCT} ${app.getVersion()} (desktop) · ${process.platform} ${os.release()} ${process.arch} · Electron ${process.versions.electron}`,
    `App: ${ORIGIN}`,
    "",
    typeof text === "string" ? text.slice(0, 5000) : "",
    "",
    "Recent events:",
    ...logLines,
  ].join("\n");
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const opts = { title: `Save ${PRODUCT} log`, defaultPath: path.join(app.getPath("downloads"), `connect-log-${stamp}.txt`), filters: [{ name: "Text", extensions: ["txt"] }] };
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
