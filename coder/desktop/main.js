// GO FARTHER FOR MAC AND WINDOWS (owner, 2026-11-06: "start making the desktop
// apps and mobile apps … so we don't stay behind"). Like Claude's desktop app:
// the site (gofarther.dev) in its own window, so every feature built on the
// site is here at once, with what only an app has on top: its own icon and
// window, a menu with the usual shortcuts, and links that open in the browser.
"use strict";

const { app, BaseWindow, BrowserWindow, WebContentsView, View, Menu, Tray, nativeImage, shell, session, ipcMain, dialog, Notification, powerMonitor, powerSaveBlocker, screen, nativeTheme, globalShortcut, systemPreferences, desktopCapturer, clipboard } = require("electron");
const CW = require("./coder-window");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { HOME, signinIdOf, connectorBackOf, isInsideApp, isSafeOutside, whereTo, fromAppFrame, guardIpc, mayAllow, mayCheckMedia, isAppRoute } = require("./links");
const { makeRoute } = require("./route");
const { makeKeys } = require("./key");
const { makeFolders } = require("./folders");
const { makeLocal, sweepPrivate } = require("./local");
const { makeAgentOta } = require("./agent-ota");
const { makeEnvs } = require("./envs");
const { makeUpdater, menuWords } = require("./updater");
const { makeQuitAsk } = require("./quit-ask");
const { makeDesk } = require("./desk");
const { makeDeskFiles } = require("./desk-files.js");
const { makeSentFiles } = require("./sent-files");
const { makePane } = require("./browser-pane");
const { makeScheduled } = require("./scheduled");
const { makeSessionCrons } = require("./session-crons");
const { writeWhole, readKept } = require("./keep-file.js");
const { makeAwake } = require("./awake");
const { makeMemory } = require("./memory");
const { bundledRipgrep } = require("./ripgrep");
const { bundledTools } = require("./tool-path");
const { makeBackground, STILL_ON } = require("./background");
const { makeRemote, hideOnClose, loginItem, startedHidden } = require("./remote");
const { makeLauncherSetup } = require("./launcher-setup");
const V = require("./voice");
const { makeAccount } = require("./account");
const SI = require("./voice-signin");
const VL = require("./voice-logic");
const VT = require("./voice-tools");
const VB = require("./voice-board");
const VTR = require("./voice-terms");
const CS = require("./computer");
const { makeComputer } = require("./computer-run");
const { makeNative } = require("./computer-native");
const { makeCapture, makeProbe } = require("./computer-shot");
const { makeVoiceComputer } = require("./computer-tools");
const { makeAppList, pickAppOptions, appNameOfPath } = require("./computer-apps");
const SA = require("./screen-agent");
const { floatEverywhere, compOverlayOptions, keepDock } = require("./float");
// (A STAND-IN SCREEN FOR TESTS ONLY, 2026-12-21: screen-fake.js, never in a packaged app; GOFARTHER_FAKE_SCREEN=1 from source.)
const FAKE_SCREEN = !app.isPackaged && process.env.GOFARTHER_FAKE_SCREEN === "1" && require("./screen-fake.js").fakeScreenOn({ packaged: app.isPackaged, env: process.env });
const SF = FAKE_SCREEN ? require("./screen-fake.js") : null;
const fakeNative = SF ? SF.makeFakeNative({ log: (m) => console.log("[fake screen] " + m) }) : null;
/** Screen control runs here: a Mac, Windows, or the test-only stand-in. */
const screenSupported = () => !!FAKE_SCREEN || process.platform === "darwin" || process.platform === "win32";
const { makeHookHub } = require("./hook-hub");
const W = require("./wipe");
// THE NEW LAYOUT (2026-12-22, on since 2026-12-23): one normal window for Coder and the Assistant, the voice view only for Screen
// control. ONE is the switch, read once in one-view.js; every branch on it below leaves today's app as it is when off.
const OV = require("./one-view");
const { windowBounds, carriedState } = require("./window-state");
const { contextMenu } = require("./context-menu");
const ONE = OV.isOn({ env: process.env, file: path.join(app.getPath("userData"), "one-view.json") });

// ONE WINDOW: opening the app again brings it to the front.
// (At once: after quit() the rest of this file still ran, and the start clears away private chats the open app is using. 2026-12-26.)
if (!app.requestSingleInstanceLock()) app.exit(0);

// DELETE ALL GO FARTHER DATA ON THIS COMPUTER (2026-12-19; wipe.js): asked for in the voice view's Profile panel (moved there from
// Coder's Settings, General, owner 2026-12-20), which left a note and
// restarted the app. Done here, before any store, chat, task or window exists, so nothing writes its file back. Only by the
// one instance that holds the lock. What it did is said once the app is ready.
let wipeDone = null;
if (app.hasSingleInstanceLock()) {
  let logs = "";
  try { logs = app.getPath("logs"); } catch { /* none */ }
  try { wipeDone = W.runPending({ userData: app.getPath("userData"), home: os.homedir(), logs, appName: app.getName() }); } catch { wipeDone = null; }
}

// CODER IS A WINDOW INSIDE THE VOICE VIEW (owner, 2026-12-19: "the desktop app becomes voice first"; coder-window.js). `win` is
// Coder's window: frameless, with the app's own thin bar on top (coder-bar.html: "Coder", – □ ✕), then gofarther.dev under it.
// The page's own layout is untouched: it is its own view under the bar, and the Browser pane's views sit in the same box as the
// page, so the page's numbers still fit them. `win.webContents` is the page's.
let win = null;
/** "open", "min" (– : hidden, Coder keeps working) or "off" (✕ : stopped, the window gone). */
let coderState = "open";
/** Where the logo was left (screen points), while Coder is hidden or off; null: at the window's corner. */
let coderLogo = null;
const stateFile = () => path.join(app.getPath("userData"), ONE ? "window.json" : "coder-window.json");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) || {}; } catch { return {}; } };
// (The new layout's first time: where Coder's small window was, and its zoom. window-state.js carriedState.)
const readState = () => (ONE ? carriedState(readJson(stateFile()), readJson(path.join(app.getPath("userData"), "coder-window.json")), workAreas(), (w, max) => CW.pageZoom(w, 0, max)) : readJson(stateFile()));
const workAreas = () => { const p = screen.getPrimaryDisplay(); return [p, ...screen.getAllDisplays().filter((d) => d.id !== p.id)].map((d) => ({ ...d.workArea, screen: d.bounds })); }; // (screen: where the voice view's controls are measured from, coder-window.js controlsLine)
let coderSaved = null;
/** Coder's place and size, kept for the next time (and the next start). */
function coderSave() {
  if (!win || win.isDestroyed()) return;
  try { coderSaved = { ...win.getNormalBounds(), maximized: win.isMaximized() || !!win.oneMax, zoomOffset: coderZoomOffset }; fs.writeFileSync(stateFile(), JSON.stringify(coderSaved)); } catch { /* not saved */ }
}

/** A message box over Coder's window, or on its own while Coder is hidden or off. */
const msgBox = (o) => (win && !win.isDestroyed() && win.isVisible() ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o));
function openOutside(url) { if (isSafeOutside(url)) Promise.resolve(shell.openExternal(url)).catch(() => { /* the system wouldn't (an address too long for Windows, say) */ }); }
/** The window filled the screen when it was last put away: again, now that it shows. (Not before: on Windows maximizing a hidden
 *  window shows it, so an app started hidden at login came up over everything. 2026-12-22.) */
function winMax(w) { if (w && w.oneMax) { w.oneMax = false; w.maximize(); } }

// CODER ZOOMED OUT IN ITS SMALL WINDOW (owner-approved, 2026-12-20; coder-window.js pageZoom): the page is zoomed by the
// window's width (0.5 at the default size, 1.0 from 1100 wide and maximized), so the small window shows the same desktop Coder,
// smaller, never the phone layout. The bar is never zoomed. The person's own Ctrl/Cmd + − 0 add to it, kept with the place.
let coderZoomOffset = 0;
/** The page's zoom now. */
function coderZoomNow(w) {
  if (!w || w.isDestroyed()) return 1;
  const [cw] = w.getContentSize();
  return CW.pageZoom(cw, coderZoomOffset, ONE || w.isMaximized() || w.isFullScreen()); // (the new layout: 1, and the person's own steps)
}
/** The page's zoom set for the window's size (only on web pages: the app's own offline page keeps its size). */
function coderZoom(w) {
  if (!w || w.isDestroyed() || !w.pageView) return;
  try {
    const wc = w.pageView.webContents;
    if (wc.isDestroyed() || !/^https?:/i.test(wc.getURL() || "")) return;
    const z = coderZoomNow(w);
    if (Math.abs(wc.getZoomFactor() - z) > 0.001) wc.setZoomFactor(z);
  } catch { /* gone */ }
}
/** Ctrl/Cmd +, − or 0 in Coder's window: one step bigger or smaller, or back to the automatic zoom. */
function coderZoomStep(action, onlyFocused) {
  if (!win || win.isDestroyed() || (onlyFocused && !win.isFocused())) return;
  const [cw] = win.getContentSize();
  coderZoomOffset = CW.zoomAfter(coderZoomOffset, action, cw, ONE || win.isMaximized() || win.isFullScreen());
  coderZoom(win);
  coderSave();
}
/** The zoom keys, from the page or the bar, while Coder's window has the keyboard. */
function coderZoomKeys(wc) {
  wc.on("before-input-event", (e, input) => {
    const a = CW.zoomKey(input, process.platform === "darwin");
    if (!a) return;
    e.preventDefault();
    coderZoomStep(a);
  });
}

/** Lays out the bar and the page in Coder's window. */
function coderLayout(w) {
  if (!w || w.isDestroyed()) return;
  const [cw, ch] = w.getContentSize();
  const top = ONE ? 0 : CW.BAR_H, h = Math.max(0, ch - top);
  if (w.coderBar) w.coderBar.setBounds({ x: 0, y: 0, width: cw, height: top });
  w.pageBox.setBounds({ x: 0, y: top, width: cw, height: h });
  w.pageView.setBounds({ x: 0, y: 0, width: cw, height: h });
  coderZoom(w);
  if (paneTools) paneTools.place();
}
function createWindow(at) {
  const st = coderSaved || readState();
  coderZoomOffset = CW.zoomOffsetOf(st.zoomOffset);
  const b = ONE ? windowBounds(st, workAreas()) : at || CW.coderBounds(st, workAreas());
  const mac = process.platform === "darwin";
  const dark = look().saved().theme === "dark"; // (what shows before the page does: no white flash in the dark look, 2026-12-22)
  if (ONE) nativeTheme.themeSource = dark ? "dark" : "light"; // (the title bar, until the page says: one:squares)
  // (THE NEW LAYOUT: a normal window, its own title bar and buttons, as before the voice view was the app.)
  const w = ONE ? new BaseWindow({ ...b, title: "Go Farther", backgroundColor: dark ? "#1b1b1b" : "#fbfbfb", show: false, autoHideMenuBar: !mac }) : new BaseWindow({ ...b, minWidth: CW.MIN_W, minHeight: CW.MIN_H, title: "Coder", backgroundColor: "#fbfbfb", show: false, frame: false, ...(mac ? { titleBarStyle: "hidden" } : {}) });
  if (mac && !ONE) { try { w.setWindowButtonVisibility(false); } catch { /* not here */ } }
  // The bar: the app's own file, only its three buttons (coder-bar-preload.js).
  const bar = ONE ? null : new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, "coder-bar-preload.js") } });
  if (bar) {
    bar.setBackgroundColor("#161616");
    bar.webContents.on("will-navigate", (e) => e.preventDefault());
    bar.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  }
  // backgroundThrottling off: a hidden window still watches the chats for Coder's notifications (owner item 8).
  // preload: only the route controls (preload.js), for gofarther.dev's own pages.
  const page = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, backgroundThrottling: false, preload: path.join(__dirname, "preload.js"), ...(ONE ? { additionalArguments: [OV.PAGE_ARG] } : {}) } });
  page.setBackgroundColor(dark ? "#1b1b1b" : "#fbfbfb");
  const box = new View();
  box.addChildView(page);
  if (bar) w.contentView.addChildView(bar);
  w.contentView.addChildView(box);
  // (The page's own window, to everything that used the old one: its webContents, loadURL and loadFile; the Browser pane's
  //  views go in `paneHost`, the box the page is in.)
  w.coderBar = bar; w.pageView = page; w.pageBox = box; w.webContents = page.webContents;
  w.loadURL = (u) => page.webContents.loadURL(u);
  w.loadFile = (f) => page.webContents.loadFile(f);
  w.paneHost = { contentView: box, getContentSize: () => { const r = box.getBounds(); return [r.width, r.height]; }, isDestroyed: () => w.isDestroyed() };
  win = w;
  w.oneMax = !!st.maximized && !at;
  pageTrouble(w); contextMenu(page.webContents, { Menu, window: () => (w.isDestroyed() ? null : w), text: (t) => clipboard.writeText(t) });
  // (The zoom again on each page: Chromium keeps it per site, so a new site, GitHub's sign-in say, starts at its own.)
  page.webContents.on("did-navigate", () => coderZoom(w));
  page.webContents.on("did-navigate", () => termsOfPageGone());
  if (ONE) signinCheck(w);
  coderZoomKeys(page.webContents); if (bar) coderZoomKeys(bar.webContents);
  coderLayout(w);
  w.on("resize", () => { coderLayout(w); coderMoved(); });
  w.on("move", () => coderMoved());
  if (ONE) for (const ev of ["enter-full-screen", "leave-full-screen"]) w.on(ev, () => oneTell());
  // (The voice view keeps its transcript clear of this window, so it hears of every show, hide, minimize and restore too, the
  //  system's own included: owner-approved fix, 2026-12-20.)
  for (const ev of ["show", "hide", "minimize", "restore"]) w.on(ev, () => coderMoved());
  const barState = () => { if (bar) try { bar.webContents.send("coderbar:state", { maximized: w.isMaximized() }); } catch { /* gone */ } };
  w.on("maximize", () => { coderLayout(w); barState(); });
  w.on("unmaximize", () => { coderLayout(w); barState(); });
  w.on("enter-full-screen", () => coderLayout(w));
  w.on("leave-full-screen", () => coderLayout(w));
  if (ONE) {
    // (Shown once the page is there, or its "no internet" page; never over Screen control or when started hidden.)
    let shown = false;
    const first = () => { if (shown || w.isDestroyed()) return; shown = true; if (!runHidden && place !== "screen") { w.show(); winMax(w); try { page.webContents.focus(); } catch { /* gone */ } } };
    // (The page loaded again: its message box is new, so Coder's voice ends.)
    page.webContents.on("did-navigate", () => coderVoiceStop());
    page.webContents.once("dom-ready", first); page.webContents.once("did-fail-load", first); setTimeout(first, 4000);
  } else bar.webContents.once("did-finish-load", () => {
    barState();
    // (The page has the keyboard when the window opens, not the bar: the bar's – showed a focus ring right after sign-in. 2026-12-20.)
    if (coderState === "open" && !runHidden) { w.show(); winMax(w); try { page.webContents.focus(); } catch { /* gone */ } coderMoved(); }
  });
  if (bar) bar.webContents.loadFile(path.join(__dirname, "coder-bar.html"));
  // (No ring on – when the window comes back: the bar lets go of a focus no Tab gave it, coder-bar.js; a Tab in the page just
  //  before still may reach it. And a window that comes to the front gives the page the keyboard, not the bar. 2026-12-20.)
  page.webContents.on("before-input-event", (_e, i) => { if (i.type === "keyDown" && i.key === "Tab") w.lastTab = Date.now(); });
  if (bar) w.on("focus", () => setTimeout(() => { try { if (!w.isDestroyed() && bar.webContents.isFocused() && !(Date.now() - (w.lastTab || 0) < 1000)) page.webContents.focus(); } catch { /* gone */ } }, 0));
  // CLOSING: ✕ on the bar, the menu's Close, or the system: Coder stops (coderClose). Quitting: the window just closes.
  w.on("close", (e) => {
    coderSave();
    if (quitting) return;
    e.preventDefault();
    if (ONE) { oneClosed(); return; }
    coderCloseAsk();
  });
  // (A window's views don't end with it: the page and the bar are closed too, so the page is really gone.)
  w.on("closed", () => { if (win === w) win = null; for (const v of [page, bar]) { try { if (!v.webContents.isDestroyed()) v.webContents.close(); } catch { /* gone */ } } });

  // LINKS: the app's own pages (and GitHub's sign-in) stay; everything else opens in the browser.
  // (2026-12-13, the safety audit: links.js whereTo. gofarther.dev also serves pages the AI wrote, under /api/coder/...; those
  // are never loaded in this window, by window.open, a link or a redirect: they go to the computer's browser, which has no bridge.)
  w.webContents.setWindowOpenHandler(({ url }) => { if (whereTo(url, "open") === "inside") win.loadURL(url); else openOutside(url); return { action: "deny" }; });
  // (One that stayed in this window, GitHub's own connector say, comes back by the app's link too.)
  for (const ev of ["will-navigate", "will-redirect"]) w.webContents.on(ev, (e, url, _inPlace, isMain) => { if (isMain !== false && connectorBackOf(url)) { e.preventDefault(); signinBack(url); } });
  w.webContents.on("will-navigate", (e, url) => { if (whereTo(url, "navigate") !== "inside") { e.preventDefault(); openOutside(url); } });
  w.webContents.on("will-redirect", (e, url, _inPlace, isMainFrame) => { if (whereTo(url, "redirect", isMainFrame === false || e.isMainFrame === false ? false : true) !== "inside") { e.preventDefault(); openOutside(url); } });

  // NO INTERNET: a small page with "Try again" instead of a blank window.
  w.webContents.on("did-fail-load", (_e, code, _desc, url, isMain) => {
    if (isMain && code !== -3 /* cancelled */ && isInsideApp(url)) sorry(w, "");
  });
  w.loadURL(pendingSignin ? HOME + "#gf_oauth=" + pendingSignin : HOME);
  pendingSignin = "";
  return w;
}
/** The app's own small page instead of Coder: "" no internet, "server" Go Farther fails, "crash" its page stops again and again. */
function sorry(w, why) { if (!w.isDestroyed()) w.webContents.loadFile(path.join(__dirname, "offline.html"), { query: { ...(why ? { why } : {}), ...(look().saved().theme === "dark" ? { dark: "1" } : {}) } }); }
/** CODER'S PAGE IN TROUBLE (2026-12-22, the app tested at its limits; before, each left a dead window until the app was quit): a
 *  server that fails, a page that crashes (it loads again; three times in a minute, it says so and waits), and one that doesn't
 *  answer (the person is asked). The chats run outside the page, so their work goes on. */
function pageTrouble(w) {
  const wc = w.webContents;
  let crashes = [], asked = null, byUs = false;
  wc.on("did-navigate", () => { placeLeft = false; });
  wc.on("did-navigate", (_e, url, code) => { if (code >= 500 && isAppRoute(url)) sorry(w, "server"); });
  wc.on("render-process-gone", (_e, d) => {
    if (quitting || w.isDestroyed() || (d && d.reason === "clean-exit")) return;
    if (asked) asked.abort();
    coderVoiceStop(); // (its message box is gone; in the new layout)
    const now = Date.now();
    crashes = byUs ? crashes : [...crashes.filter((t) => now - t < 60_000), now]; byUs = false;
    // (After this event, not in it: the page can't be loaded again while its end is being told.)
    setTimeout(() => { if (quitting || w.isDestroyed()) return; if (crashes.length < 3) w.loadURL(HOME); else { crashes = []; sorry(w, "crash"); } }, 100);
  });
  wc.on("responsive", () => { if (asked) asked.abort(); });
  wc.on("unresponsive", async () => {
    if (asked || quitting || w.isDestroyed() || quitAsk().isOpen()) return;
    const mine = asked = pageAsk = new AbortController();
    const r = await msgBox({ type: "warning", message: "Coder isn't answering.", detail: "You can wait, or load its window again. Your chats keep working either way.", buttons: ["Wait", "Load again"], defaultId: 0, cancelId: 0, signal: mine.signal }).catch(() => null);
    asked = null;
    if (!r || r.response !== 1 || mine.signal.aborted || w.isDestroyed()) return;
    byUs = true; wc.forcefullyCrashRenderer();
  });
}
// QUITTING WHILE CODER WORKS (2026-12-22; quit-ask.js): the person is asked first, before anything is stopped, whatever way they quit.
// Every way to quit ends in "before-quit" but those that do something before it (the update's restart, "Quit and stop the helper",
// Coder's own ✕ in today's look), which ask themselves.
/** `quitOk`: they said Quit, or nobody is to be asked (the system ends the app, the data is being deleted). `quitHeld`: this
 *  "before-quit" was stopped for the question, so nothing is cleaned up for it (onQuitting). */
let quitOk = false, quitHeld = false, shutAt = 0, pageAsk = null, quitAsker = null;
/** The computer is shutting down, restarting or logging out: nothing here may hold that up. (For five minutes: another app can stop it.) */
const shutting = () => !!shutAt && Date.now() - shutAt < 5 * 60_000;
const quitAsk = () => quitAsker || (quitAsker = makeQuitAsk({
  may: () => !!(localRun && localRun.running().length) || schedStarting() > 0,
  working: async () => (localRun ? (await localRun.working()).length : 0) + schedStarting(),
  show: quitShow, front: () => { if (quitOn && !quitOn.isDestroyed()) quitOn.focus(); },
}));
/** Scheduled runs whose chat isn't there yet (once it is, it counts as any chat). Not one the page never started. */
const schedStarting = () => (sched ? sched.runningNow().filter((r) => Date.now() - r.at < 2 * 60_000 && !(r.chat && localRun && localRun.running().includes(r.chat))).length : 0);
/** The question over Coder's window, over the voice view while only that shows, or on its own. A Mac can take a question away only
 *  when a window holds it, so there a window that was put away comes up for it, and goes back if the person keeps working. */
let quitOn = null;
async function quitShow(o) {
  if (pageAsk) pageAsk.abort(); // (one question at a time: "Coder isn't answering")
  const up = (w) => !!w && !w.isDestroyed() && w.isVisible() && !w.isMinimized();
  let back = null;
  if (process.platform === "darwin") {
    const w = win;
    if (!up(w) && !up(voiceWin) && w && !w.isDestroyed()) { const min = w.isMinimized(); back = () => { if (!w.isDestroyed()) { if (min) w.minimize(); else w.hide(); } }; if (min) w.restore(); w.show(); }
    app.focus({ steal: true });
  }
  quitOn = up(win) ? win : up(voiceWin) ? voiceWin : null;
  try {
    const r = await (quitOn ? dialog.showMessageBox(quitOn, o) : dialog.showMessageBox(o));
    if (back && r.response === 0 && !o.signal.aborted) back();
    return r;
  } finally { quitOn = null; }
}
function quitNow() { quitOk = true; quitting = true; app.quit(); }
app.on("before-quit", (e) => {
  quitHeld = false;
  if (quitOk || shutting() || !quitAsk().may()) return;
  e.preventDefault(); quitHeld = true; quitting = false;
  quitAsk().ask().then((go) => { if (go) quitNow(); });
});
/** What quitting stops or saves: not while the question is open. */
const onQuitting = (fn) => app.on("before-quit", (e) => { if (!quitHeld) fn(e); });
// (Ended by the system, or from a terminal: at once. A second time ends it without a word, as before.)
// (Once the app is ready: its own handling of these, which would ask, is set up just before that.)
app.whenReady().then(() => { if (process.platform !== "win32") for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.once(s, () => { quitNow(); quitAsk().end(); }); });
/** Coder's window moved or resized: the voice view leaves its shading off it. */
let coderMoveTimer = null;
function coderMoved() {
  clearTimeout(coderMoveTimer);
  coderMoveTimer = setTimeout(() => toVoice("voice:coder", coderView()), 60);
}
/** What the voice view shows of Coder: the window's place (for the shading) or the logo, where, and its glow. */
function coderView() {
  const o = voiceWin && !voiceWin.isDestroyed() ? voiceWin.getBounds() : { x: 0, y: 0 };
  const lv = CW.logoView(coderState);
  const open = coderState === "open" && win && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  const rect = open ? win.getBounds() : null;
  const base = coderSaved || readState();
  const logo = coderLogo || CW.logoAt(win && !win.isDestroyed() ? win.getNormalBounds() : CW.coderBounds(base, workAreas()));
  return { state: coderState, glow: lv.glow, logo: lv.show ? { x: logo.x - o.x, y: logo.y - o.y } : null, rect: rect ? { x: rect.x - o.x, y: rect.y - o.y, width: rect.width, height: rect.height } : null };
}
/** – : Coder's window hides; Coder keeps working; its logo shows (green glow) at the window's corner. */
function coderMinimize() {
  if (!win || win.isDestroyed() || coderState !== "open") return;
  coderSave();
  coderLogo = CW.logoAt(win.getNormalBounds());
  coderState = CW.next(coderState, "minimize"); runHidden = true;
  win.hide();
  toVoice("voice:coder", coderView()); trayUpdate();
}
/** The voice view's eye: hidden, Coder's window hides too (as –); shown, it opens again only if the eye hid it. */
let coderByEye = false;
function coderEye(hide) {
  if (ONE) return; // (no Coder window over the voice view in the new layout)
  const d = CW.eyeToggle(hide, coderState, coderByEye);
  if (d.action === "minimize") coderMinimize();
  else if (d.action === "open") coderOpen();
  coderByEye = d.byEye && coderState === "min";
}
/** ✕ in today's look: Coder stops, so the person is asked while it works. */
function coderCloseAsk() {
  if (!quitAsk().may()) { coderClose(); return; }
  quitAsk().ask().then((go) => { if (go && !quitting) coderClose(); });
}
/** ✕ : Coder stops. Its window is gone, the chats' runners and Coder's terminals and servers stop (as quitting does); the voice
 *  view and the app stay, with the logo (red glow) where the window was. */
function coderClose() {
  if (win && !win.isDestroyed()) {
    coderSave();
    if (coderState === "open") coderLogo = CW.logoAt(win.getNormalBounds());
  }
  coderState = CW.next(coderState, "close"); runHidden = true; coderByEye = false;
  coderStop();
  toVoice("voice:coder", coderView()); trayUpdate();
}
/** Coder's work stops (the chats' runners, its terminals and servers, the Browser pane) and its window goes, or stays (`keep`). */
function coderStop({ keep = false } = {}) {
  try { if (localRun) localRun.stopAll(); } catch { /* stopped */ }
  try { if (deskTools) deskTools.stopAll(); } catch { /* stopped */ }
  // (A popped-out terminal's window goes too: its shell has just been stopped. 2026-12-22.)
  for (const t of [...termWins.values()]) { try { if (!t.isDestroyed()) t.destroy(); } catch { /* gone */ } }
  try { if (paneTools) paneTools.closeAll(); } catch { /* closed */ }
  if (keep) return;
  const w = win; win = null;
  if (w && !w.isDestroyed()) { try { w.destroy(); } catch { /* gone */ } }
}
/** SIGNED OUT (stage 2, 2026-12-19): Coder's window and its work go, as with ✕, but it isn't "off": it opens again, as it was,
 *  after the next sign-in. Its logo is hidden while the card shows. */
function coderSignedOut() {
  if (win && !win.isDestroyed()) coderSave();
  coderStop({ keep: ONE });
  if (localRun) localRun.signedOut();
  coderLogo = null; coderState = "open";
  // (THE NEW LAYOUT, 2026-12-23: the window stays, and its page shows the sign-in card. Left from Screen control, it comes back.)
  if (ONE) { const was = place; place = OV.FIRST; voiceEnd(); if (was === "screen") { oneWindow(); oneFill(); } }
  toVoice("voice:coder", coderView()); trayUpdate();
}
/** Coder's window again: where the logo is (`at`, screen points) or where it was; made again when Coder was off. */
function coderOpen(at) {
  // (Signed out: no Coder; the voice view and its sign-in card come up instead. Stage 2, 2026-12-19.)
  if (!account().signedIn()) { signinShow(); return; }
  if (ONE) { oneGo("coder"); return; }
  const base = coderSaved || readState();
  const size = win && !win.isDestroyed() ? win.getNormalBounds() : { width: base.width, height: base.height };
  const logo = at || coderLogo;
  const b = logo ? CW.windowAtLogo(logo, size, workAreas()) : null;
  coderState = CW.next(coderState, "open"); runHidden = false; coderLogo = null; coderByEye = false;
  if (!win || win.isDestroyed()) createWindow(b || undefined);
  else {
    if (b && !win.isMaximized()) win.setBounds(b);
    if (win.isMinimized()) win.restore();
    win.show(); winMax(win); win.focus();
    try { win.webContents.focus(); } catch { /* not yet */ }
  }
  toVoice("voice:coder", coderView()); trayUpdate();
}

// ── THE NEW LAYOUT'S PLACES (one-view.js) ── "coder" and "assistant" are the window (its page shows one or the other), "screen"
// is the voice view. Going to Screen control hides the window, whose chats go on working and notifying; leaving it ends the
// voice and its screen task, whatever way it is left (another icon, the ✕, a chat's notification, the Dock).
let place = OV.FIRST;
/** Where the page has the three icons (its points), told by the page. */
let oneRect = null;
/** A Mac's menu bar, which the voice view can't cover: in a window filling the screen, the page keeps this much free at its top, so
 *  the icons are at the same place in the voice view (and the bar, sliding in there, doesn't cover them). 0 anywhere else. */
let oneBar = 0;
function oneTop() {
  if (process.platform !== "darwin") return 0;
  for (const d of screen.getAllDisplays()) oneBar = Math.max(oneBar, d.workArea.y - d.bounds.y); // (a full screen may say 0: the last one seen)
  if (!win || win.isDestroyed() || !win.isFullScreen()) return 0;
  const c = win.getContentBounds();
  return Math.max(0, Math.round((oneBar - (c.y - screen.getDisplayMatching(c).bounds.y)) / coderZoomNow(win)));
}
/** Where the window was when Screen control was picked, { content, rect, zoom, bounds }: the icons go there. And whether it filled the screen. */
let oneSpot = null, oneFull = false;
function oneFill() { if (oneFull && place !== "screen" && win && !win.isDestroyed() && !win.isFullScreen()) { oneFull = false; win.setFullScreen(true); } }
/** The window at the front, made again if it was closed. */
function oneWindow() {
  if (!win || win.isDestroyed()) { runHidden = false; createWindow(); return; }
  runHidden = false;
  if (win.isMinimized()) win.restore();
  win.show(); winMax(win);
  // (A Mac can bring a hidden window back at another place: it goes where it was, while that screen is still there.)
  const b = oneSpot && oneSpot.bounds, n = win.getBounds();
  if (b && (b.x !== n.x || b.y !== n.y) && screen.getAllDisplays().some((d) => b.x < d.bounds.x + d.bounds.width && b.x + b.width > d.bounds.x && b.y >= d.bounds.y && b.y < d.bounds.y + d.bounds.height)) win.setBounds(b);
  if (place !== "screen") oneSpot = null;
  win.focus();
  try { win.webContents.focus(); } catch { /* not yet */ }
}
/** WHERE SIGNING IN IS: in the new layout the window, whose page has the sign-in card (public/app.js); before it, the voice view's card. */
function signinShow() { if (ONE) { place = OV.FIRST; oneWindow(); trayUpdate(); } else voiceShow(); }
/** The place the person is in, at the front: the Dock, the taskbar, the tray, opening the app again. */
function oneFront() {
  if (account().signedIn() && place === "screen") { voiceShow(); return; }
  oneWindow(); trayUpdate();
}
function oneTell() { try { if (pageReady()) win.webContents.send("one:place", place, oneTop()); } catch { /* told when it asks */ } }
function oneGo(to) {
  if (!ONE || !OV.isPlace(to)) return;
  if (!account().signedIn()) { signinShow(); return; }
  const was = place;
  place = to;
  if (to === "screen") {
    if (was !== "screen") voiceEnd();
    if (was !== "screen") oneSpot = win && !win.isDestroyed() ? { content: win.getContentBounds(), rect: oneRect, zoom: coderZoomNow(win), bounds: win.isFullScreen() || win.isMaximized() ? null : win.getBounds() } : null; // (as the person sees it, before it leaves full screen)
    voiceShow();
    if (win && !win.isDestroyed()) {
      // (A window filling a Mac's whole screen leaves that first; hidden in it, an empty black screen would stay. Coming back
      //  fills the screen again, so the icons are where they were.)
      if (win.isFullScreen()) { const w = win; oneFull = true; w.once("leave-full-screen", () => { if (w.isDestroyed()) return; if (place === "screen") w.hide(); else oneFill(); }); w.setFullScreen(false); } else win.hide();
    }
  } else {
    oneWindow(); oneFill();
    if (to !== "coder" || voicePlace() !== "coder") voiceEnd(); // (Screen control's, or the sign-in card)
  }
  oneTell(); trayUpdate();
}
/** The window's own close button (or its menu, Alt+F4). As before the voice view was the app: with Remote Control kept running
 *  it goes to the tray or menu bar, and so it does with a Mate or a schedule on this computer (background.js); otherwise Windows
 *  quits, and a Mac keeps the app in the Dock, its chats still working. */
async function oneClosed() {
  const w = win; if (!w || w.isDestroyed()) return;
  const stay = await bgStays();
  if (win !== w || w.isDestroyed() || quitting) return;
  const keep = stay || hideOnClose({ keepRunning: rc().settings().keepRunning, connected: rc().connectedCount(), quitting });
  if (stay && Notification.isSupported() && bg().firstTime()) try { const n = new Notification(STILL_ON); n.on("click", () => oneFront()); n.show(); } catch { /* the icon is there */ }
  if (!keep && process.platform !== "darwin") { quitting = true; app.quit(); return; }
  coderVoiceStop(); // (no microphone left on with nothing showing: Coder's voice, or a dictation)
  oneQuiet();
  if (keep) runHidden = true;
  if (w.isFullScreen()) { w.once("leave-full-screen", () => { if (!w.isDestroyed()) w.hide(); }); w.setFullScreen(false); } else w.hide();
  trayUpdate();
}
/** A dictation going on in the page ends, its words kept in the box (one-view.js quietDictation). */
function oneQuiet() { try { if (pageReady()) win.webContents.send("one:quiet"); } catch { /* gone */ } }
/** The computer goes to sleep or is locked: Screen control is left as by its ✕, and no microphone stays on. */
function oneAsleep() {
  if (!ONE || !account().signedIn()) return;
  oneQuiet();
  if (place === "screen") oneGo("coder"); else coderVoiceStop();
}
/** The voice view's screen: the window's. */
function oneDisplay() { const d = oneSpot ? screen.getDisplayMatching(oneSpot.content) : win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay(); return d.bounds; }
/** What the voice view needs of the new layout: which places, and where the icons go. */
const oneView = () => ({ places: OV.PLACES, now: "screen", at: OV.squaresAt({ content: oneSpot ? oneSpot.content : win && !win.isDestroyed() ? win.getContentBounds() : null, rect: oneSpot ? oneSpot.rect : oneRect, zoom: oneSpot ? oneSpot.zoom : coderZoomNow(win), display: voiceWin && !voiceWin.isDestroyed() ? voiceWin.getBounds() : oneDisplay() }) /* (its real place: a Mac keeps it under the menu bar) */, perms: screenPermsMissing() });
/** A Mac hasn't allowed Screen Recording or Accessibility yet, with App access on: the voice view opens on its Permissions. */
const screenPermsMissing = () => process.platform === "darwin" && compSet().get().mode !== "none" && (!macAccess() || macScreen() !== "granted");
const fromBar = (e) => !!win && !win.isDestroyed() && !!win.coderBar && e.sender === win.coderBar.webContents;
ipcMain.on("coderbar:min", (e) => { if (fromBar(e)) coderMinimize(); });
ipcMain.on("coderbar:max", (e) => { if (!fromBar(e)) return; if (win.isMaximized()) win.unmaximize(); else win.maximize(); });
ipcMain.on("coderbar:close", (e) => { if (fromBar(e)) coderCloseAsk(); });
ipcMain.on("coderbar:tabbed", (e) => { e.returnValue = fromBar(e) && Date.now() - (win.lastTab || 0) < 1000; });
ipcMain.on("coderbar:away", (e) => { if (fromBar(e) && coderState === "open") { try { win.webContents.focus(); } catch { /* gone */ } } });

/** The menu's New chat: Coder comes up on the new chat's screen, by its own button. (2026-12-22: it loaded the page again, which
 *  ended the terminals, lost what was typed and opened the last chat instead.) */
async function newChat() {
  if (!account().signedIn()) { signinShow(); return; }
  if (ONE || !win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) coderOpen();
  const w = win; if (!w || w.isDestroyed()) return;
  const press = () => w.webContents.executeJavaScript("(() => { const b = document.getElementById('cdSideNew'); if (!b || b.disabled) return false; b.click(); return true; })()").catch(() => false);
  // (A page still loading: its button isn't there yet.)
  for (let i = 0; i < 40 && !w.isDestroyed(); i++) { if (pageReady() && !w.webContents.isLoading() && (await press())) return; await new Promise((ok) => setTimeout(ok, 250)); }
}

function buildMenu() {
  const mac = process.platform === "darwin";
  const checkItem = { label: "Check for Updates…", click: () => checkFromMenu() };
  const template = [
    // "Check for Updates…": in the app menu on a Mac, under Help on Windows (like Claude's desktop app).
    ...(mac ? [{ label: app.name, submenu: [{ role: "about" }, checkItem, { type: "separator" }, { role: "services" }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, ...quitItems()] }] : []),
    // (CMD+W CLOSES THE CHAT, not the window, 2026-12-15: the reference desktop app's "Cmd W Close session". The page takes the
    // key; closing the window moves to Cmd+Shift+W, Ctrl+Shift+W on Windows, as a browser's Close Window.)
    { label: "File", submenu: [{ label: "New chat", accelerator: "CmdOrCtrl+N", click: () => newChat() }, { type: "separator" }, ...(mac ? [ONE ? { label: "Close Window", accelerator: "Cmd+Shift+W", click: () => { if (win && win.isVisible()) win.close(); } } : { label: "Close Coder", accelerator: "Cmd+Shift+W", click: () => coderCloseAsk() }] : quitItems())] },
    // Copy, paste and the rest only work on a Mac when the menu has them.
    { role: "editMenu" },
    // (Coder's page is a view in its window since 2026-12-19, so these act on it by name.)
    { label: "View", submenu: [{ label: "Reload", accelerator: "CmdOrCtrl+R", click: () => { if (win) { if (/^file:/i.test(win.webContents.getURL())) win.loadURL(HOME); else win.webContents.reload(); } } }, { type: "separator" }, { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: () => coderZoomStep("reset", true) }, { label: "Zoom In", accelerator: "CmdOrCtrl+Plus", click: () => coderZoomStep("in", true) }, { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => coderZoomStep("out", true) }, { type: "separator" }, { label: "Toggle Full Screen", accelerator: mac ? "Ctrl+Cmd+F" : "F11", click: () => { if (win && win.isVisible()) win.setFullScreen(!win.isFullScreen()); } }] },
    { label: "History", submenu: [{ label: "Back", accelerator: mac ? "Cmd+[" : "Alt+Left", click: () => win && win.webContents.navigationHistory.canGoBack() && win.webContents.navigationHistory.goBack() }, { label: "Forward", accelerator: mac ? "Cmd+]" : "Alt+Right", click: () => win && win.webContents.navigationHistory.canGoForward() && win.webContents.navigationHistory.goForward() }] },
    mac ? { role: "windowMenu" } : ONE ? { label: "Window", submenu: [{ label: "Minimize", click: () => { if (win && win.isVisible()) win.minimize(); } }, { label: "Close Window", accelerator: "Ctrl+Shift+W", click: () => { if (win && win.isVisible()) win.close(); } }] } : { label: "Window", submenu: [{ label: "Minimize Coder", click: () => coderMinimize() }, { label: "Close Coder", accelerator: "Ctrl+Shift+W", click: () => coderCloseAsk() }] },
    { role: "help", submenu: [{ label: "Go Farther on the web", click: () => shell.openExternal(HOME) }, ...(mac ? [] : [checkItem])] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// THE PAGE KNOWS IT IS IN THE APP (it hides "Download for Mac / Windows").
app.userAgentFallback = app.userAgentFallback + " GoFartherDesktop/" + app.getVersion();

// GLOOPY'S BROWSER, THROUGH THIS COMPUTER (2026-11-11; route.js): while the switch in Gloopy's Settings is on and the
// app is open, a link to Gloopy's computer carries its browser's new connections, opened from here (never to a private
// or VPN address). Only gofarther.dev's own pages may start, stop or read it.
const route = makeRoute();
// (Only the window's own top frame, on gofarther.dev: never a frame inside it, nor any other window. 2026-11-30.)
// (Between a switch of place and the page loading again, the old page is refused: what it still holds is the other place's. 2026-12-25.)
let placeLeft = false;
const fromApp = (e) => !placeLeft && fromAppFrame(e, win);
// (Every argument the page sent reaches the handler: links.js guardIpc, 2026-12-18.)
const allowed = (f) => guardIpc(fromApp, f);
ipcMain.handle("route:start", allowed((o) => route.start(o)));
ipcMain.handle("route:stop", allowed(() => route.stop()));
ipcMain.handle("route:kick", allowed(() => route.kick()));
ipcMain.handle("route:status", allowed(() => route.status()));
// YOUR SECURITY KEY FOR GLOOPY'S BROWSER (2026-11-11; key.js): a page there asked to sign in with a security key and you
// chose "Use my security key": your key, plugged into this computer, signs that very request for that page's site only.
const keys = makeKeys({ BrowserWindow, session, parent: () => win });
ipcMain.handle("key:get", allowed((o) => keys.get(o)));
// WHAT'S NEW AFTER AN UPDATE (2026-12-15; whats-new.js): after the app's own version went up (app.getVersion(), never the
// agent's over-the-air version). Since 2026-12-20 (owner: "the release notes gotta go in the control center not coder") it is
// shown in the voice view only (voice:news* below), and so are All updates (every bundled version's notes, 2026-12-20).
const { makeWhatsNew, NOTES_DIR } = require("./whats-new");
let whatsNewCtl = null;
const whatsNew = () => whatsNewCtl || (whatsNewCtl = makeWhatsNew({ file: path.join(app.getPath("userData"), "whats-new.json"), version: app.getVersion(), dir: NOTES_DIR }));
// (DELETE ALL GO FARTHER DATA ON THIS COMPUTER: asked for in the voice view's Profile panel since 2026-12-20, voice:wipe below.
//  What the start deleted is said once the app is ready.)
app.whenReady().then(() => {
  const w = W.resultWords(wipeDone);
  if (w) dialog.showMessageBox({ type: w.failed ? "warning" : "info", message: w.message, detail: w.detail, buttons: ["OK"] }).catch(() => null);
});
// LOCAL MODE, PHASE 1 (2026-11-30; folders.js, docs/local-mode-plan.md): the page learns it is in the app and on which
// computer, lists the folders you chose here, opens the system's folder dialog, and marks a chosen folder trusted. Nothing
// runs in a folder yet (phase 2).
let folders = null;
const fold = () => folders || (folders = makeFolders({ file: path.join(app.getPath("userData"), "local-folders.json"), home: os.homedir() }));
// (`envNet`: this app keeps an environment's Description and Network access and sends Network access to the runner. 2026-12-14.)
ipcMain.handle("local:info", allowed(() => ({ computer: os.hostname().replace(/\.local$/, ""), home: os.homedir(), computerId: loc().install, platform: process.platform, version: app.getVersion(), signedIn: loc().hasCredential(), envNet: true })));
ipcMain.handle("local:recent", allowed(() => fold().recent()));
ipcMain.handle("local:choose", allowed(async () => {
  const r = await dialog.showOpenDialog(win, { title: "Choose a folder to work in", properties: ["openDirectory", "createDirectory"] });
  return r.canceled || !r.filePaths[0] ? null : fold().add(r.filePaths[0]);
}));
ipcMain.handle("local:scratch", allowed(() => fold().scratch()));
ipcMain.handle("local:trust", allowed((p) => fold().trust(String(p || ""))));
// (READ ONLY, 2026-12-19: the third answer to "Trust this folder?"; folders.js readOnly.)
ipcMain.handle("local:readOnly", allowed((p) => fold().readOnly(String(p || ""))));
ipcMain.handle("local:forget", allowed((p) => fold().forget(String(p || ""))));
// A FOLDER'S MEMORIES, FOR THE MEMORY PAGE (2026-12-04; memory.js): what Coder remembers about a trusted folder, read and
// saved on this computer (~/.coder/projects/<project>/memory/), with no chat open.
let mem = null;
const memo = () => mem || (mem = makeMemory({ home: os.homedir(), isTrusted: (f) => fold().isTrusted(f), env: process.env }));
ipcMain.handle("local:memory", allowed((o) => memo().list(String((o && o.folder) || ""))));
ipcMain.handle("local:instructions", allowed((o) => memo().instructions(String((o && o.folder) || ""))));
ipcMain.handle("local:memorySave", allowed((o) => memo().save(String((o && o.folder) || ""), String((o && o.name) || ""), o && typeof o.text === "string" ? o.text : null)));
// (THE MEMORY PAGE EDITS, 2026-12-16, owner: "SURE LET IT EDIT TOO": one instruction file, rule or memory written or a rule or a
// memory deleted, only the files memory.js write / remove name: ~/.coder's and a trusted folder's.)
const memArgs = (o) => ({ folder: String((o && o.folder) || ""), where: String((o && o.where) || ""), name: String((o && o.name) || ""), text: o && typeof o.text === "string" ? o.text : null, base: o && typeof o.base === "string" ? o.base : null, check: !(o && o.check === false) });
ipcMain.handle("local:memwrite", allowed((o) => memo().write(memArgs(o))));
ipcMain.handle("local:memdelete", allowed((o) => memo().remove(memArgs(o))));
// (Before the trust dialog, 2026-12-03: why the folder can't be used, and what its .claude settings would grant.)
ipcMain.handle("local:inspect", allowed((p) => { const f = String(p || ""); const g = fold().grants(f); return g ? { problem: fold().problem(f), grants: g } : null; }));
// LOCAL MODE, PHASE 2 (2026-11-30; local.js): a Local chat's runner, Coder's agent in the trusted folder, reached only over
// its child process's IPC channel (no port). The desktop credential stays in this process; the page gets only "ok".
let localRun = null;
const packedScript = () => (app.isPackaged ? path.join(process.resourcesPath, "coder-agent", "coder-local.mjs") : path.join(__dirname, "..", "container", "coder-local.mjs"));
// THE AGENT'S CODE OVER THE AIR (2026-12-03; agent-ota.js): the newest version from the site the app opens, checked on launch
// and every hour; each new chat's runner starts the newest one here, or the packed copy.
let agentOta = null;
const ota = () => agentOta || (agentOta = makeAgentOta({ dir: path.join(app.getPath("userData"), "agent"), bundled: packedScript(), server: HOME }));
const otaOn = () => app.isPackaged || process.env.GOFARTHER_AGENT_OTA === "1";
const runnerScript = () => (otaOn() ? ota().script().script : packedScript());
// REMOTE CONTROL (2026-12-10; remote.js): outbound only, signed with the desktop credential held in loc().
let quitting = false;
// GOING ON WITH THE WINDOW CLOSED, and starting when the person logs in (2026-12-25; background.js).
let bgCtl = null;
const bg = () => bgCtl || (bgCtl = makeBackground({ file: path.join(app.getPath("userData"), "background.json") }));
/** Whether there is something to stay for: a Mate on this computer, or a scheduled task that is on. */
async function bgStays() {
  if (process.platform === "darwin" || quitting || !bg().settings().keep || !account().signedIn()) return false;
  const soon = (p) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((ok) => setTimeout(ok, 1500, null))]);
  const [r, l] = await Promise.all([GLOOPY_LOCAL ? soon(chatStore().run({ op: "list" })) : null, soon(Promise.resolve().then(() => sc().list()))]);
  return bg().stays({ mates: ((r && r.chats) || []).filter((x) => x && x.gloopy && !x.archived).length, tasks: (Array.isArray(l) ? l : []).filter((t) => t && t.enabled && t.nextRunAt).length, quitting });
}
ipcMain.handle("local:background", allowed(() => bg().settings()));
ipcMain.handle("local:setBackground", allowed((o) => {
  const was = bg().settings(), s = bg().set(o || {});
  if (s.login !== was.login) { try { app.setLoginItemSettings(loginItem(s.login)); } catch { /* not on this system */ } }
  return s;
}));
// (A newer Mac no longer says "opened hidden" of an app it starts at log in, only that it started it: no window then either.)
let runHidden = startedHidden(process.argv, (() => { try { const s = app.getLoginItemSettings(); return s && s.wasOpenedAtLogin && bg().settings().login ? { wasOpenedAsHidden: true } : s; } catch { return null; } })());
let remoteCtl = null, tray = null;
const rc = () => remoteCtl || (remoteCtl = makeRemote({ server: HOME.replace(/\/+$/, ""), file: path.join(app.getPath("userData"), "remote.json"), local: loc(), computer: os.hostname().replace(/\.local$/, ""), version: app.getVersion(), hidden: () => runHidden }));
/** Coder's window to the front (made again if it was off). The voice view is always up. */
function showWin() { if (ONE) { coderOpen(); return; } voiceShow(); coderOpen(); }
/** The tray or menu bar icon (always there: the voice view is the app, 2026-12-19): Open Go Farther (the voice view), Open
 *  Coder, Quit Go Farther. */
function trayUpdate() {
  const n = remoteCtl ? remoteCtl.connectedCount() : 0;
  const rcOn = !!n && rc().settings().keepRunning;
  if (!app.isReady()) return;
  if (!tray) { tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "build", "icon.png")).resize({ width: 16, height: 16 })); tray.on("click", () => (ONE ? oneFront() : voiceShow())); }
  tray.setToolTip(rcOn ? "Go Farther · Remote Control is on (" + n + (n === 1 ? " chat" : " chats") + ")" : "Go Farther");
  tray.setContextMenu(Menu.buildFromTemplate([...(rcOn ? [{ label: "Remote Control is on", enabled: false }] : []), { label: "Open Go Farther", click: () => (ONE ? oneFront() : voiceShow()) }, { label: "Open Coder", click: () => showWin() }, { type: "separator" }, ...quitItems("Quit Go Farther")]));
}
// LET MY PHONE OPEN THE APP (2026-12-10; launcher-setup.js, launcher/launcher.js): the open-the-app helper, off by default.
let launcherCtl = null;
const launcher = () => launcherCtl || (launcherCtl = makeLauncherSetup({ server: HOME.replace(/\/+$/, ""), userData: app.getPath("userData"), exe: process.execPath,
  script: app.isPackaged ? path.join(process.resourcesPath, "launcher", "launcher.js") : path.join(__dirname, "launcher", "launcher.js"),
  appArgs: app.isPackaged ? ["--hidden"] : [app.getAppPath(), "--hidden"], computer: os.hostname().replace(/\.local$/, ""), local: loc() }));
/** "Quit", and with the helper on, "Quit and stop the helper" (it is removed; the phone can't open the app until it is turned on again). */
function quitItems(label = "") {
  const quit = { label: "Quit", accelerator: "CmdOrCtrl+Q", click: () => { quitting = true; app.quit(); } };
  if (label) quit.label = label; // ("Quit Go Farther" in the tray, 2026-12-19)
  if (!launcher().isOn()) return [quit];
  return [quit, { label: "Quit and stop the helper", click: () => { quitAsk().ask().then((go) => { if (!go) return; launcher().removeLocal(); rc().setSettings({ launcherRevoke: true }); quitNow(); }); } }];
}
function menusUpdate() { buildMenu(); trayUpdate(); }
ipcMain.handle("remote:list", allowed(() => rc().list()));
ipcMain.handle("remote:connect", allowed((o) => { const r = rc().connect(o || {}); trayUpdate(); return r; }));
ipcMain.handle("remote:disconnect", allowed((o) => { const r = rc().disconnect(o || {}); trayUpdate(); return r; }));
ipcMain.handle("remote:settings", allowed(() => ({ ...rc().settings(), hidden: runHidden, launcher: launcher().isOn() })));
ipcMain.handle("remote:launcher", allowed(async (o) => {
  const a = { token: String((o && o.token) || ""), proof: String((o && o.proof) || "") };
  const r = o && o.on === true ? await launcher().enable(a) : await launcher().disable(a);
  // (A "Quit and stop the helper" left the secret on the server: turning off while signed in clears that.)
  if (!(o && o.on === true) && r.serverOff) rc().setSettings({ launcherRevoke: false });
  if (o && o.on === true && r.ok) rc().setSettings({ launcherRevoke: false });
  menusUpdate();
  return { ...r, launcher: launcher().isOn() };
}));
ipcMain.handle("remote:setSettings", allowed((o) => { const r = rc().setSettings(o || {}); if (o && typeof o.openAtLogin === "boolean") { try { app.setLoginItemSettings(loginItem(o.openAtLogin)); } catch { /* not on this system */ } } trayUpdate(); return { ...r, hidden: runHidden }; }));
ipcMain.handle("remote:sync", allowed((o) => rc().sync(o || {})));
// QUITTING: the Worker is told "closed" at once (remote.js bye), so the phone shows "App closed" and can open it again.
let byeSent = false;
onQuitting((e) => {
  quitting = true;
  // (On Windows the chats' runners are given the time to end what they started, 2.5 seconds at most: local.js killTree, stopAll.)
  const runs = process.platform === "win32" && !byeSent && localRun && localRun.running().length ? localRun.stopAll() : null;
  if (byeSent || (!remoteCtl && !runs)) return;
  // (A Mac that shuts down asks each app to quit, and one that says "not yet" stops the shutdown: told on the way out. 2026-12-22.)
  if (shutting()) { byeSent = true; remoteCtl && remoteCtl.bye().catch(() => null); return; }
  byeSent = true;
  e.preventDefault();
  Promise.all([remoteCtl ? remoteCtl.bye().catch(() => null) : null, runs]).catch(() => null).finally(() => app.quit());
});

app.whenReady().then(() => { if (!otaOn()) return; ota().check(); setInterval(() => ota().check(), 60 * 60 * 1000).unref(); });
ipcMain.handle("local:agentVersion", allowed(() => { const s = ota().script(); return { version: s.version, from: s.from }; }));
// GLOOPY ON THIS COMPUTER (2026-12-24; gloopy-home.js): the switch (off since 2026-12-28), its folder, the folders always allowed.
const GH = require("./gloopy-home.js");
const GLOOPY_LOCAL = GH.isOn({ env: process.env, file: path.join(app.getPath("userData"), "gloopy-local.json") });
let gloopyCtl = null;
const gloopyGuard = () => [app.getPath("userData")];
const gloopyHome = () => gloopyCtl || (gloopyCtl = GH.makeGloopyHome({ on: GLOOPY_LOCAL, file: path.join(app.getPath("userData"), "gloopy-folders.json"), home: os.homedir(), owner: () => { const s = account().pageSession(), uid = s && s.user && s.user.id; return uid ? { id: require("./account-data.js").nameOf(uid), place: !!s.place } : null; }, documents: () => { try { return app.getPath("documents"); } catch { return ""; } },
  // (Not a folder that is, or holds, one of the places Gloopy never opens: container/gloopy-local.mjs, asked here too.)
  check: async (d) => { const m = await import(require("url").pathToFileURL(path.join(path.dirname(packedScript()), "gloopy-local.mjs")).href); return m.folderToAllow(d, { home: os.homedir(), places: m.neverPlaces({ home: os.homedir(), guard: gloopyGuard() }) }) !== ""; } }));
const gloopyForLocal = { on: () => GLOOPY_LOCAL, is: (f) => gloopyHome().is(f), ready: () => { const f = gloopyHome().ensure(); if (f) fold().gloopy(f); return f; }, allowed: () => gloopyHome().allowed(), allow: async (d) => { const ok = await gloopyHome().allow(d); if (ok && win && !win.isDestroyed()) win.webContents.send("local:gloopyFolders"); return ok; }, guard: gloopyGuard };
/** Its browser's profile: this account's own, so another account signed in on this computer never finds its sign-ins. */
const gloopyProfile = () => { const s = account().pageSession(), uid = s && s.user && s.user.id; return "persist:gloopy" + (uid ? "-" + require("./account-data.js").nameOf(uid) : ""); };
/** Where that browser is signed in, for Settings, and signing it out of one: gloopy-signins.js. */
let gloopySignCtl = null;
const gloopySigns = () => gloopySignCtl || (gloopySignCtl = require("./gloopy-signins.js").makeSignins({ file: path.join(app.getPath("userData"), "gloopy-signins.json"), session: (p) => session.fromPartition(p) }));
ipcMain.handle("local:gloopySignins", allowed(() => ({ ok: true, sites: gloopySigns().list(gloopyProfile()) })));
ipcMain.handle("local:gloopySignOut", allowed(async (site) => { const p = gloopyProfile(); try { return { ...(await gloopySigns().signOut(p, site)), sites: gloopySigns().list(p) }; } catch { return { ok: false, error: "It could not be signed out. Try again." }; } }));
const gloopyView = (make = true) => { const h = gloopyHome(), v = h.view(make); if (v.folder) fold().gloopy(v.folder); return v; };
ipcMain.handle("local:gloopy", allowed((o) => (GLOOPY_LOCAL ? { ...gloopyView(!(o && o.make === false)), offered: true } : { ...gloopyHome().view(false), on: false, turnedOff: true })));
ipcMain.handle("local:gloopyRemove", allowed((d) => { if (!GLOOPY_LOCAL) return { ...gloopyHome().view(false), on: false, turnedOff: true }; gloopyHome().remove(String(d || "")); return gloopyView(false); }));
ipcMain.handle("local:gloopyOpen", allowed(async () => { const f = GLOOPY_LOCAL ? gloopyHome().ensure() : gloopyHome().folder(); return f ? { ok: !(await shell.openPath(f)) } : { ok: false }; }));
ipcMain.handle("local:gloopyFiles", allowed(() => gloopyHome().files()));
// THE COMPUTER'S OWN CHECK (2026-12-28), before the page shows a password: Touch ID where the Mac has it. Elsewhere there is none to ask for (has: false).
ipcMain.handle("person:check", allowed(async () => {
  let has = false; try { has = process.platform === "darwin" && systemPreferences.canPromptTouchID() === true; } catch { has = false; }
  if (!has) return { has: false, ok: false };
  try { await systemPreferences.promptTouchID("show a password"); return { has: true, ok: true }; } catch { return { has: true, ok: false }; }
}));
ipcMain.handle("local:gloopyFile", allowed(async (o) => {
  const f = gloopyHome().fileAt(String((o && o.file) || "")); if (!f) return { ok: false, error: "That file is not there now." };
  if ((o && o.show) || GH.RUNS.test(f)) { shell.showItemInFolder(f); return { ok: true }; }
  return (await shell.openPath(f)) ? { ok: false, error: "No app on this computer opens that file. Use Show in folder." } : { ok: true };
}));
const loc = () => localRun || (localRun = makeLocal({ server: HOME.replace(/\/+$/, ""), script: runnerScript, holdScript: (f) => (otaOn() ? ota().hold(f) : null), folders: fold(), envs: envList(), gloopy: gloopyForLocal, onBrowser: (o) => pane().forAgent(o), onComputer: (o) => computerForChat(o), onSched: (o) => sc().fromChat({ ...o, only: gloopyHome().is(o.folder), gloopy: (f) => gloopyHome().is(f) }), onSent: (o) => sentFiles().add(o.chat, o.paths), installFile: path.join(app.getPath("userData"), "desktop-install.json"), rgPath: bundledRipgrep({ packaged: app.isPackaged }), tools: () => bundledTools({ packaged: app.isPackaged }), computer: os.hostname().replace(/\.local$/, ""), onWake: ({ chat }) => { if (win && !win.isDestroyed()) win.webContents.send("local:wake", { chat: String(chat || "") }); } }));
// SAVED LOCAL ENVIRONMENTS (2026-12-02; envs.js): listed (the first time, up to eight made from the folders used most in the
// last month), created or edited, deleted. On this computer only.
let envStore = null;
// (Their variables are kept encrypted with the system's keychain, Electron's safeStorage, and opened only in this process. 2026-12-05.)
const envList = () => envStore || (envStore = makeEnvs({ file: path.join(app.getPath("userData"), "local-envs.json"), folders: fold(), safe: require("electron").safeStorage }));
ipcMain.handle("local:envs", allowed(() => envList().list()));
ipcMain.handle("local:envSave", allowed((o) => envList().save(o || {})));
ipcMain.handle("local:envDelete", allowed((id) => envList().remove(String(id || ""))));
ipcMain.handle("local:envVars", allowed((id) => envList().vars(String(id || ""))));
// (Settings: Worktree location and Branch prefix. A chat archived or unarchived: its worktree kept or removed. 2026-12-02.)
ipcMain.handle("local:settings", allowed(() => envList().settings()));
ipcMain.handle("local:setSettings", allowed((o) => envList().setSettings(o || {})));
// (Settings: the account's plugins in local chats on this computer, all or one at a time; ~/.coder/settings.json. 2026-12-09.)
const plugSync = () => require("./plugin-sync.js").makePluginSync({ home: os.homedir() });
ipcMain.handle("local:pluginSync", allowed(() => plugSync().get()));
ipcMain.handle("local:setPluginSync", allowed((o) => plugSync().set(o || {})));
// (Connectors page: "Hide my secret keys from connectors" for connectors on this computer; ~/.coder/settings.json. 2026-12-19.)
const connSecrets = () => require("./connector-secrets.js").makeConnectorSecrets({ home: os.homedir() });
ipcMain.handle("local:connectorSecrets", allowed(() => connSecrets().get()));
ipcMain.handle("local:setConnectorSecrets", allowed((o) => connSecrets().set(o || {})));
// (Plugins installed on this computer, as the reference app does: marketplaces added and plugins installed, updated and removed
// with git and downloads from here, not through the Worker; container/local-plugin-install.mjs. 2026-12-09.)
let plugStore = null;
const plugLocal = async () => plugStore || (plugStore = (await import(require("url").pathToFileURL(path.join(path.dirname(packedScript()), "local-plugin-install.mjs")).href)).makeLocalPlugins({ home: os.homedir(), coderVersion: app.getVersion() }));
const plugCall = (fn) => allowed(async (o) => { try { return await fn(await plugLocal(), o && typeof o === "object" ? o : {}); } catch (e) { return { error: String((e && e.message) || e).slice(0, 500) }; } });
ipcMain.handle("local:plugins", plugCall((p) => ({ marketplaces: p.listMarketplaces(), installed: p.listInstalled() })));
ipcMain.handle("local:pluginMarketAdd", plugCall((p, o) => p.addMarketplace(String(o.source || ""))));
ipcMain.handle("local:pluginMarketRefresh", plugCall((p, o) => p.refreshMarketplace(String(o.name || ""))));
ipcMain.handle("local:pluginMarketRemove", plugCall((p, o) => p.removeMarketplace(String(o.name || ""))));
ipcMain.handle("local:pluginProjectMarkets", plugCall((p, o) => (!fold().isTrusted(String(o.folder || "")) ?{ error: "Trust this folder first." } : p.projectMarketplaces(String(o.folder || "")))));
ipcMain.handle("local:pluginInstall", plugCall((p, o) => p.installPlugin(String(o.id || ""))));
ipcMain.handle("local:pluginUpdate", plugCall((p, o) => p.updatePlugin(String(o.id || ""))));
ipcMain.handle("local:pluginRemove", plugCall((p, o) => p.removePlugin(String(o.id || ""))));
ipcMain.handle("local:pluginEnable", plugCall((p, o) => p.setPluginEnabled(String(o.id || ""), !!o.on)));
ipcMain.handle("local:pluginPrune", plugCall((p) => p.prune()));
ipcMain.handle("local:pluginValidate", plugCall(async (p, o) => (await import(require("url").pathToFileURL(path.join(path.dirname(packedScript()), "local-plugin-install.mjs")).href)).validateFolder(String(o.folder || ""))));
// SETTINGS, ACTIVITY (2026-12-19; container/coder-activity.mjs): what Coder did in local chats on this computer and who decided,
// read from ~/.coder/activity.jsonl, newest first. Read only; lines older than the "Keep chats for" time (cleanupPeriodDays in
// ~/.coder/settings.json, or the page's `days`; 30 days when neither is set) are dropped as it is read.
const actMod = () => import(require("url").pathToFileURL(path.join(path.dirname(packedScript()), "coder-activity.mjs")).href);
const actDays = (o, m) => { const n = Number(o && o.days); return Number.isInteger(n) && n >= 1 && n <= 3650 ? n : m.activityDays(os.homedir()); };
ipcMain.handle("local:activity", allowed(async (o) => { try { const m = await actMod(); return m.readActivity(m.activityPath(os.homedir()), { days: actDays(o, m), limit: 2000 }); } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 200) }; } }));
// (A local chat's cron_create jobs, kept across a restart of the app as Claude Code restores them on --resume: the owner's
// call O1, 2026-12-21; session-crons.js.)
let sessionCronStore = null;
const sessionCrons = () => sessionCronStore || (sessionCronStore = makeSessionCrons({ file: path.join(app.getPath("userData"), "session-crons.json") }));
ipcMain.handle("local:cronsLoad", allowed(() => sessionCrons().load()));
ipcMain.handle("local:cronsSave", allowed((o) => sessionCrons().save(String((o && o.chat) || ""), o && Array.isArray(o.jobs) ? o.jobs : [])));
// (And the other chats' tools stop reaching it, or reach it again: local.js archived, OC2 of 2026-12-21.)
ipcMain.handle("local:archived", allowed((o) => { const chat = String((o && o.chat) || ""), yes = !!(o && o.archived); try { loc().archived(chat, yes); } catch { /* the worktree's part still runs */ } return envList().archived(chat, yes); }));
// (The worktree a chat is in, if any: the page's remove window says it stays on disk. Read only. 2026-12-05.)
ipcMain.handle("local:chatWorktree", allowed((chat) => envList().worktreeOf(String(chat || ""))));
// (Archived chats' worktrees past their 30 days, removed as the app starts.)
app.whenReady().then(() => { try { envList().sweep(); } catch { /* next start */ } fold().sweepLoose(envList().paths()).catch(() => 0); });
// (Private chats' temporary folders left by a quit or a crash: deleted at the start. local.js sweepPrivate.)
app.whenReady().then(() => { try { sweepPrivate(); } catch { /* next start */ } });
// (EACH GITHUB CHAT ITS OWN WORKTREE, 2026-12-11, folders.js: a worktree picked
// and then left, removed when nothing is in it; what a chat's worktree would lose, for the remove window; the chat removed.)
ipcMain.handle("local:dropWorktree", allowed((p) => fold().drop(String(p || ""))));
ipcMain.handle("local:claimWorktree", allowed((p, chat) => fold().claim(String(p || ""), String(chat || ""))));
ipcMain.handle("local:worktreeState", allowed((chat) => { const w = envList().worktreeOf(String(chat || "")); return w ? fold().worktreeState(w.path) : null; }));
ipcMain.handle("local:removeWorktree", allowed((chat) => envList().removeFor(String(chat || ""))));
ipcMain.handle("local:signin", allowed((o) => loc().signin({ token: String((o && o.token) || ""), proof: String((o && o.proof) || "") })));
ipcMain.handle("local:start", allowed((o) => loc().start(o || {})));
// WHAT WAITS IS ON THE DISK AT ONCE (2026-12-23): the messages that wait while Coder works, in a file of the app's own beside the
// page's own storage, which Chromium writes out later (on Windows not even when told to): an app that was killed or crashed lost
// them. Read once in a run of the app, by its first page: after that the page's own storage is the newer one.
const waitingFile = () => path.join(app.getPath("userData"), "waiting-messages.json");
let waitingRead = false;
ipcMain.handle("local:waitingGet", allowed(() => { if (waitingRead) return null; waitingRead = true; const v = readKept(waitingFile(), Array.isArray); return v ? JSON.stringify(v) : null; }));
ipcMain.handle("local:waitingSet", allowed((t) => { try { if (typeof t !== "string" || t.length > 60_000_000 || !Array.isArray(JSON.parse(t))) return false; writeWhole(waitingFile(), t, { mode: 0o600 }); return true; } catch { return false; } }));
// A CHANGE OF MODE IS ON THE DISK AT ONCE TOO (2026-12-24): a chat put in Plan shortly before the app was killed or crashed came back in
// Auto, and its next message changed files unasked. Each change with its number: the page makes again those its own storage lost
// (coder.js modesFromFile). Read once in a run, as what waits is.
const modesFile = () => path.join(app.getPath("userData"), "kept-modes.json"), MODE_KEY = /^coder\.(?:chatMode\.|chatBefore\.|localMode3:)./, isModes = (v) => !!v && typeof v === "object" && !Array.isArray(v);
let modesRead = false;
ipcMain.handle("local:modesGet", allowed(() => { if (modesRead) return null; modesRead = true; return readKept(modesFile(), isModes); }));
ipcMain.handle("local:modesSet", allowed((k, v, n) => { try { if (typeof k !== "string" || k.length > 5000 || !MODE_KEY.test(k) || !["", "plan", "default", "auto"].includes(v) || !Number.isSafeInteger(n)) return false; const { [k]: was, ...rest } = readKept(modesFile(), isModes) || {}; writeWhole(modesFile(), JSON.stringify(Object.fromEntries([...Object.entries(rest), [k, [v, n]]].slice(-500))), { mode: 0o600 }); return true; } catch { return false; } }));
ipcMain.handle("local:call", allowed((o) => loc().call(o || {})));
ipcMain.handle("local:stop", allowed((o) => loc().stopAndWait(o || {})));
// (PRIVATE CHATS, 2026-12-19: the page keeps them in memory only, so a page that loads again has none; it asks for every
// private chat's runner to be ended and its temporary folders deleted. local.js dropAllPrivate.)
ipcMain.handle("local:dropPrivate", allowed(() => loc().dropAllPrivate()));
// KEEP CHATS FOR, ON THIS COMPUTER (2026-12-19; chat-retention.js): the page gives the account's setting and its list of chats
// after each list it reads; old chats' own files in ~/.coder/projects go, never one with a runner open. Swept again at each start.
let retainCtl = null;
let ownDataCtl = null;
const ownData = () => ownDataCtl || (ownDataCtl = require("./account-data.js").makeAccountData({ dir: app.getPath("userData") }));
/** THE ACCOUNT SIGNED IN NOW HAS ITS OWN THINGS (2026-12-22; account-data.js): another account's voice talk, tasks and lists are put
 *  aside and its own are here; what was read of the other's is let go, and the voice view starts afresh. */
let ownSwapping = false;
function ownDataFor() {
  const s = account().pageSession(), uid = s && s.user && s.user.id;
  if (!uid) return;
  if (voiceOpen && voiceTxStore) { try { const since = voiceOpenedAt; if (ownData().isOther(uid)) voicePast().add(VB.pastSummary(voiceTx().get().filter((x) => !(x.at < since)))); } catch { /* not kept */ } }
  let other = false;
  try { other = ownData().use(uid); } catch (e) { console.log("account data: " + String((e && e.code) || e)); }
  if (!other) return;
  if (sched) sched.stop();
  sched = null; voiceTxStore = null; voicePastStore = null; voicePicksStore = null; voiceTermStore = null; sentStore = null; sessionCronStore = null; retainCtl = null;
  voiceHeld = null; voiceSent.clear(); voiceReports = V.makeReports(); voiceChats = []; voicePick = null; voiceOpenChat = ""; voiceAlertNow = ""; voiceNote = "";
  voiceTarget = { chat: "", title: "", folder: "", status: "" };
  if (voiceWin && !voiceWin.isDestroyed()) { ownSwapping = true; setTimeout(() => { if (!voiceWin || voiceWin.isDestroyed()) { ownSwapping = false; return; } const show = !ONE || (account().signedIn() && place === "screen"); if (!show) voiceEnd(); voiceOpen = false; voiceWin.webContents.once("did-finish-load", () => { ownSwapping = false; }); voiceWin.webContents.reload(); if (show) voiceShow(); }, 100); }
}
const retain = () => retainCtl || (retainCtl = require("./chat-retention.js").makeChatRetention({ file: path.join(app.getPath("userData"), "chat-retention.json"), home: os.homedir(), running: () => (localRun ? localRun.running() : []), shared: () => ownData().shared() }));
// THIS COMPUTER'S CHATS, KEPT ON IT (2026-12-24; chat-store.js): the page reads and saves each local chat's history through this,
// never on Coder's server. The account is the one signed in here, asked of the app itself, never of the page.
let chatStoreCtl = null;
const chatStore = () => chatStoreCtl || (chatStoreCtl = require("./chat-store.js").makeChatStore({ home: os.homedir(), owner: () => { const s = account().pageSession(), uid = s && s.user && s.user.id; return uid ? require("./account-data.js").nameOf(uid) : ""; } }));
ipcMain.handle("local:chats", allowed(async (o) => { const r = await chatStore().run(o); /* A Gloopy deleted: the rest of its chat's files on this computer go now, not at the next sweep. */ if (r && r.ok && r.gloopy === true && o.op === "remove") retain().forgetOne(String(o.id)); return r; }));
// (`store`: the page keeps its chats here, so the old ones here go by the same setting and the same first-time question.)
ipcMain.handle("local:retention", allowed(async (o) => {
  const v = o && typeof o === "object" ? o : {}, r = retain().apply(v);
  if (v.store !== true) return r;
  const k = await chatStore().sweep({ keep: v.keep, asked: v.asked === true, pinned: Array.isArray(v.pinned) ? v.pinned : [], inUse: Array.isArray(v.inUse) ? v.inUse : [], running: localRun ? localRun.running() : [] });
  for (const id of k.forgot) retain().forgetOne(id);
  return { ...r, store: true, pending: k.pending, forgot: [...new Set([...r.forgot, ...k.forgot])], kept: k.forgot };
}));
app.whenReady().then(() => { try { retain().sweep(); } catch { /* next start */ } });
// THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02, 2026-12-03; desk.js, browser-pane.js): "Open in" (Terminal,
// Finder / Explorer, an editor found here), the terminal pane (node-pty, a tab per terminal, each can pop out into its own
// window and dock back), and the Browser pane (a web view inside this window, where the page draws it: .claude/launch.json's
// dev servers, files Coder mentions, and Coder's own browser tools). Only for a trusted folder, only from gofarther.dev's page.
let deskTools = null, paneTools = null;
const termWins = new Map(); // a popped-out terminal's id → its window
/** THE PAGE LOADED AGAIN (Reload, a new version of it): its terminal tabs are gone with it, so their shells end too; before, they
 *  ran on until the app quit, with nothing to show or stop them. One in its own window stays, until that window closes. 2026-12-22. */
const termAlone = new Set();
function termsOfPageGone() {
  if (!deskTools) return;
  for (const id of deskTools.running().terms) { if (termWins.has(id)) termAlone.add(id); else deskTools.termStop({ id }); }
}
const sendPage = (ch, m) => {
  if (ch === "desk:term" && m && termWins.has(m.id)) { const w = termWins.get(m.id); if (!w.isDestroyed()) w.webContents.send("termwin:data", m); if (typeof m.exit !== "number") return; } // (its end is told to the page too: the tab docks back as ended)
  if (win && !win.isDestroyed() && isAppRoute(win.webContents.getURL())) win.webContents.send(ch, m);
};
const pane = () => paneTools || (paneTools = makePane({ View: WebContentsView, win: () => (win && !win.isDestroyed() ? win.paneHost : null), desk: desk(), send: sendPage, downloadsDir: () => app.getPath("downloads"), gloopy: { is: (f) => gloopyHome().is(f), partition: gloopyProfile, vault: (b) => loc().gloopyVault(b), signed: (site, how) => gloopySigns().note(gloopyProfile(), site, how), cleared: () => gloopySigns().clear(gloopyProfile()) }, askSite: (h) => askOpen(h) }));
const desk = () => deskTools || (deskTools = makeDesk({ folders: fold(), openPath: (f) => shell.openPath(f), send: sendPage,
  openWindow: async (url, folder) => { await pane().load(folder, url); },
  confirmSite: async (host) => (await msgBox({ type: "question", message: "Open " + host + " in the Browser?", buttons: ["Allow", "Cancel"], defaultId: 1, cancelId: 1 })).response === 0 }));
ipcMain.handle("desk:apps", allowed(() => desk().apps()));
// THE CHANGES AND FILES PANES (2026-12-11; desk-files.js): the folder's files, one file's text, its git changes. Writes only through fileWrite.
let deskFiles = null;
const dfiles = () => deskFiles || (deskFiles = makeDeskFiles({ trusted: (f) => { f = String(f || ""); if (!fold().isTrusted(f)) throw new Error("Only a trusted folder can be used."); return f; } }));
ipcMain.handle("desk:filesList", allowed((o) => dfiles().filesList(o || {})));
ipcMain.handle("desk:fileRead", allowed((o) => dfiles().fileRead(o || {})));
ipcMain.handle("desk:changes", allowed((o) => dfiles().changes(o || {})));
// CONTINUE IN CLOUD (2026-12-25; cloud-handoff.js): what of a trusted folder would be sent, and that, packed, once the person said yes.
let handoffs = null;
const agentMod = (n) => import(require("url").pathToFileURL(path.join(path.dirname(packedScript()), n)).href);
const handoff = () => handoffs || (handoffs = require("./cloud-handoff").makeHandoff({ trusted: (f) => { f = String(f || ""); if (!fold().isTrusted(f)) throw new Error("Only a trusted folder can be used."); return f; }, tools: async () => ({ ...(await agentMod("coder-keyfiles.mjs")), ...(await agentMod("coder-secretscan.mjs")) }) }));
for (const k of ["look", "pack", "part", "done"]) ipcMain.handle("desk:handoff" + k[0].toUpperCase() + k.slice(1), allowed((o) => handoff()[k](o || {})));
// (Saving a file edited in Files, and Show in Finder, 2026-12-12: inside the trusted folder only.)
ipcMain.handle("desk:fileWrite", allowed((o) => dfiles().fileWrite(o || {})));
ipcMain.handle("desk:reveal", allowed((o) => { shell.showItemInFolder(dfiles().revealPath(o || {})); return { ok: true }; }));
ipcMain.handle("desk:open", allowed((o) => desk().openIn(o || {})));
// FILES CODER SENT YOU (2026-12-17; sent-files.js): a picture read for the chat, Open, Show in Finder / Explorer, and which are
// still there, for the paths this chat's send_user_file sent only.
let sentStore = null;
const sentFiles = () => sentStore || (sentStore = makeSentFiles({ file: path.join(app.getPath("userData"), "sent-files.json"), openPath: (f) => shell.openPath(f), showItem: (f) => shell.showItemInFolder(f) }));
const sentArgs = (o) => ({ chat: String((o && o.chat) || ""), path: String((o && o.path) || "") });
ipcMain.handle("sent:read", allowed((o) => sentFiles().read(sentArgs(o))));
ipcMain.handle("sent:open", allowed((o) => sentFiles().open(sentArgs(o))));
ipcMain.handle("sent:show", allowed((o) => sentFiles().show(sentArgs(o))));
ipcMain.handle("sent:check", allowed((o) => sentFiles().check({ chat: String((o && o.chat) || ""), paths: Array.isArray(o && o.paths) ? o.paths.map((x) => String(x)) : [] })));
ipcMain.handle("desk:termStart", allowed((o) => desk().termStart(o || {})));
ipcMain.handle("desk:termInput", allowed((o) => desk().termInput(o || {})));
ipcMain.handle("desk:termResize", allowed((o) => desk().termResize(o || {})));
ipcMain.handle("desk:termBuffer", allowed((o) => desk().termBuffer(o || {})));
ipcMain.handle("desk:termStop", allowed((o) => { const w = termWins.get(String((o && o.id) || "")); if (w && !w.isDestroyed()) w.close(); return desk().termStop(o || {}); }));
// POP OUT, DOCK BACK (the docs: "pop a pane such as the diff or terminal out into its own window, and dock it back").
ipcMain.handle("desk:termPop", allowed((o) => {
  const id = String((o && o.id) || "");
  if (!desk().termBuffer({ id }).ok) return { ok: false };
  if (termWins.has(id)) { termWins.get(id).focus(); return { ok: true }; }
  const w = new BrowserWindow({ width: 820, height: 520, title: "Terminal", backgroundColor: "#1a1a1a", webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, "term-preload.js") } });
  termWins.set(id, w);
  w.on("closed", () => { termWins.delete(id); if (termAlone.delete(id)) { if (deskTools) deskTools.termStop({ id }); return; } sendPage("desk:termDock", { id }); });
  // (A link Cmd/Ctrl-clicked in the terminal opens in your own browser, when it is a plain web link.)
  w.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: "deny" }; });
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  w.loadFile(path.join(__dirname, "term.html"), { query: { id } });
  return { ok: true };
}));
ipcMain.handle("desk:termDock", allowed((o) => { const w = termWins.get(String((o && o.id) || "")); if (w && !w.isDestroyed()) w.close(); return { ok: true }; }));
// (Only the popped-out window itself, for its own terminal.)
const fromTermWin = (e, id) => termWins.get(id) && termWins.get(id).webContents === e.sender;
ipcMain.handle("termwin:buffer", (e, id) => (fromTermWin(e, String(id)) ? desk().termBuffer({ id: String(id) }) : { ok: false }));
ipcMain.handle("termwin:input", (e, o) => (o && fromTermWin(e, String(o.id)) ? desk().termInput(o) : { ok: false }));
ipcMain.handle("termwin:resize", (e, o) => (o && fromTermWin(e, String(o.id)) ? desk().termResize(o) : { ok: false }));
ipcMain.handle("desk:previewList", allowed((o) => desk().previewList(o || {})));
ipcMain.handle("desk:previewStart", allowed((o) => desk().previewStart(o || {})));
ipcMain.handle("desk:previewStop", allowed((o) => desk().previewStop(o || {})));
ipcMain.handle("desk:previewLog", allowed((o) => desk().previewLog(o || {})));
// THE BROWSER PANE: where the page draws it (or hidden), its address bar and buttons, a file Coder mentions, clearing its data.
ipcMain.handle("desk:paneBounds", allowed((o) => { const f = String((o && o.folder) || ""); if (f && !fold().isTrusted(f)) throw new Error("Only a trusted folder can be used."); const z = win && !win.isDestroyed() ? win.pageView.webContents.getZoomFactor() : 1; const sc = (v) => (Number(v) || 0) * z; return pane().setBounds({ ...(o || {}), x: sc(o && o.x), y: sc(o && o.y), width: sc(o && o.width), height: sc(o && o.height), folder: f }); }));
const askOpen = async (host) => (await dialog.showMessageBox(win, { type: "question", message: "Open " + host + " in the Browser?", buttons: ["Allow", "Cancel"], defaultId: 1, cancelId: 1 })).response === 0;
ipcMain.handle("desk:paneNav", allowed(async (o) => {
  const f = String((o && o.folder) || ""); if (!fold().isTrusted(f)) throw new Error("Only a trusted folder can be used.");
  const a = String((o && o.action) || ""), chat = String((o && o.chat) || "");
  if (a !== "go") return pane().nav({ folder: f, chat, action: a });
  let url = String((o && o.url) || "").trim(); if (!/^[a-z]+:/i.test(url)) url = (/^(localhost|127\.0\.0\.1)(:|$)/.test(url) ? "http://" : "https://") + url;
  if (!/^https?:/i.test(url)) throw new Error("Only http and https addresses open here.");
  const u = new URL(url);
  if (!require("./desk").LOCALHOST(u.hostname) && !(await askOpen(u.host))) return { ok: false };
  return pane().load(f, u.href, chat);
}));
ipcMain.handle("desk:paneFile", allowed((o) => { const f = String((o && o.folder) || ""); return pane().load(f, desk().fileUrl({ folder: f, file: String((o && o.file) || "") }), String((o && o.chat) || "")); }));
// (The pane's tabs, 2026-12-17: a new empty tab, closing one, picking one. Each chat has its own.)
ipcMain.handle("desk:paneTab", allowed((o) => { const f = String((o && o.folder) || ""); if (!fold().isTrusted(f)) throw new Error("Only a trusted folder can be used."); return pane().tab({ folder: f, chat: String((o && o.chat) || ""), action: String((o && o.action) || ""), id: Number((o && o.id) || 0) }); }));
ipcMain.handle("desk:paneClear", allowed(() => pane().clearData()));
// (Select an element in the Browser, Cmd/Ctrl+Shift+S: the page waits for the person's click in the pane, or Esc.)
ipcMain.handle("desk:panePick", allowed((o) => { const f = String((o && o.folder) || ""); if (!fold().isTrusted(f)) throw new Error("Only a trusted folder can be used."); const chat = String((o && o.chat) || ""); return o && o.cancel === true ? pane().pickCancel({ folder: f, chat }) : pane().pick({ folder: f, chat }); }));
// A NOTIFICATION CLICKED: the window comes to the front (the page opens the chat).
ipcMain.handle("desk:focus", allowed(() => { coderOpen(); return true; }));
onQuitting(() => { if (localRun) localRun.stopAll(); if (sched) sched.stop(); if (awakeCtl) awakeCtl.stop(); if (deskTools) deskTools.stopAll(); if (paneTools) paneTools.closeAll(); });
// LOCAL SCHEDULED TASKS (2026-12-02; scheduled.js): checked every minute while the app is open, from when the page is ready
// to start runs; again when the computer wakes (missed runs). A due run goes to gofarther.dev's own page, which starts it as
// a new local chat.
let sched = null;
const schedPage = () => win && !win.isDestroyed() && isAppRoute(win.webContents.getURL());
const sc = () => sched || (sched = makeScheduled({
  dataFile: path.join(app.getPath("userData"), "scheduled-tasks.json"), home: os.homedir(),
  // (A Mate's job runs in its folder where that is now, made again when it was deleted.)
  isTrusted: (f) => (GLOOPY_LOCAL && gloopyHome().is(f) ? !!gloopyForLocal.ready() : fold().isTrusted(f)),
  // (One of a Mate's on this computer starts nothing while Mates don't work here: it is kept as it is, and says why.)
  held: (t) => (!GLOOPY_LOCAL && (t.gloopy || gloopyHome().is(t.folder)) ? GH.ENDED : ""),
  deliver: (run) => { if (!schedPage()) return false; win.webContents.send("sched:due", run); return true; },
  notify: (title, body) => { if (Notification.isSupported()) new Notification({ title, body }).show(); },
  // (A task made, changed or removed, from the page or a chat: the open Schedule page reads them again. 2026-12-15.)
  changed: () => { if (schedPage()) win.webContents.send("sched:changed", {}); },
}));
ipcMain.handle("sched:list", allowed(() => sc().list()));
ipcMain.handle("sched:create", allowed((o) => sc().create(o || {})));
ipcMain.handle("sched:edit", allowed((o) => sc().edit(String((o && o.name) || ""), o || {})));
ipcMain.handle("sched:enabled", allowed((o) => sc().setEnabled(String((o && o.name) || ""), !!(o && o.on))));
ipcMain.handle("sched:remove", allowed((n) => sc().remove(String(n || ""))));
ipcMain.handle("sched:run", allowed((n) => sc().runNow(String(n || ""))));
ipcMain.handle("sched:started", allowed((o) => sc().started(String((o && o.id) || ""), String((o && o.chat) || ""))));
ipcMain.handle("sched:failed", allowed((o) => sc().failed(String((o && o.id) || ""), String((o && o.why) || ""))));
ipcMain.handle("sched:needs", allowed((o) => sc().needs(String((o && o.id) || ""), String((o && o.why) || ""))));
ipcMain.handle("sched:ended", allowed((o) => sc().ended(String((o && o.chat) || ""), Array.isArray(o && o.skipped) ? o.skipped : [])));
ipcMain.handle("sched:ready", allowed(() => { sc().start(); return true; }));
// (A task's Worktree switch, its "Always allowed" list: 2026-12-15, scheduled.js.)
ipcMain.handle("sched:git", allowed((f) => sc().isGit(String(f || ""))));
// (THIS COMPUTER'S CONNECTORS IN A FOLDER, 2026-12-27, for a task's list: read as a chat there would
// (container/local-connectors.mjs), without starting any. Only their names go to the page, and only for a folder that is trusted.)
ipcMain.handle("sched:connectors", allowed(async (o) => { const f = String((o && o.folder) || ""); if (!f || !fold().isTrusted(f)) return []; const M = require("./memory"); const { connectorNames } = await agentMod("local-connectors.mjs"); return connectorNames({ home: os.homedir(), folder: f, env: process.env, trusted: !!(o && o.trusted === true), choicesFile: path.join(M.projectBase(os.homedir(), M.mainCheckout(fs.realpathSync(f))).base, "mcp-choices.json") }); }));
ipcMain.handle("sched:allow", allowed((o) => sc().allow(String((o && o.name) || ""), String((o && o.rule) || ""))));
ipcMain.handle("sched:revoke", allowed((o) => sc().revoke(String((o && o.name) || ""), String((o && o.rule) || ""))));
// KEEP COMPUTER AWAKE (2026-12-15; awake.js): Settings, General, Desktop app. Held from the start when it is on.
let awakeCtl = null;
const awake = () => awakeCtl || (awakeCtl = makeAwake({ file: path.join(app.getPath("userData"), "keep-awake.json"), blocker: powerSaveBlocker }));
ipcMain.handle("awake:get", allowed(() => awake().get()));
ipcMain.handle("awake:set", allowed((on) => awake().set(on === true)));
// AUTOMATIC UPDATES (2026-12-03; updater.js): checked on launch, every four hours and from "Check for Updates…". The page
// reads the state and starts the download; on an unsigned Mac the item opens the download page instead (Squirrel.Mac
// needs a signed app). Only in the packaged app. Changes go only to gofarther.dev's own page.
let updater = null;
// (UPDATES BELONG TO GO FARTHER, owner 2026-12-19: shown in the voice view's menu, no longer on Coder's page.)
const sendStatus = (s) => { toVoice("voice:update", s); if (ONE && pageReady()) win.webContents.send("one:update", s); }; // (the new layout: in the sidebar too)
function upd() {
  if (updater || !app.isPackaged) return updater;
  const { autoUpdater } = require("electron-updater");
  return (updater = makeUpdater({ autoUpdater, platform: process.platform, signed: require("./package.json").gofartherSigned === true, openExternal: (u) => shell.openExternal(u), onChange: sendStatus, onQuit: () => { quitting = true; }, onStay: () => { quitting = false; quitOk = false; }, mayRestart: () => quitAsk().ask().then((go) => { quitOk = quitOk || go; return go; }), log: (m) => console.log(m) }));
}
async function checkFromMenu() {
  const u = upd();
  const s = u ? await u.check() : { state: "none" };
  const w = menuWords(s, { failed: !!u && u.failed(), current: app.getVersion() });
  msgBox({ type: "info", message: w.message, buttons: w.buttons }).then((r) => { if (w.go && u && r.response === 0) u.install(); });
}
const updateStatus = () => (upd() ? upd().status() : updateFake || { state: "none" });
// (GOFARTHER_FAKE_UPDATE=available|downloading|ready: the update panel shown with a made-up status, for pictures of it in an
//  unpackaged app; nothing is downloaded.)
const updateFake = !app.isPackaged && /^(available|downloading|ready)$/.test(process.env.GOFARTHER_FAKE_UPDATE || "") ? { state: process.env.GOFARTHER_FAKE_UPDATE, version: "0.1.99", percent: 45, manual: false } : null;

app.whenReady().then(() => {
  // ONLY WHAT THE SITE NEEDS: notifications, copying, and the microphone for voice dictation on gofarther.dev's own page
  // (links.js mayAllow, 2026-12-01); nothing else (camera, screen, location…).
  session.defaultSession.setPermissionRequestHandler((wc, permission, done, details) => done(mayAllow(permission, details, wc, details && details.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) => permission !== "media" || mayCheckMedia(details, wc, origin));
  buildMenu();
  // (THE VOICE VIEW IS THE APP, owner 2026-12-19: it opens at the start and stays; Coder's window opens in it, bottom right.
  //  Started hidden at login: Coder runs hidden, its logo showing.)
  if (runHidden && !ONE) { coderState = "min"; }
  // (SIGNED OUT, stage 2 2026-12-19: no Coder until the voice view's card has signed the person in.)
  ownDataFor();
  // (THE NEW LAYOUT opens on the window: Coder, or its sign-in card, 2026-12-23. The voice view only once Screen control is picked.)
  if (ONE || account().signedIn()) createWindow();
  if (!ONE) voiceShow();
  trayUpdate();
  if (upd()) upd().start();
  awake();
  // (The computer woke: each task's missed runs are looked for, scheduled.js.)
  powerMonitor.on("resume", () => { if (sched) sched.woke(); });
  powerMonitor.on("shutdown", () => { shutAt = Date.now(); quitAsk().end(); if (process.platform !== "darwin") quitNow(); });
  for (const ev of ["suspend", "lock-screen"]) powerMonitor.on(ev, () => oneAsleep());
  // (The Dock or taskbar: the voice view, as it was; Coder stays as the person left it.)
  // (2026-12-21: the Dock icon is kept (float.js keepDock), and a minimized Coder comes back too.)
  app.on("activate", () => { keepDock(app); if (ONE) { oneFront(); return; } voiceShow(); if (coderState === "open" && win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); if (!win.isVisible()) win.show(); } });
});
// THE SIGN-IN COMES BACK (2026-12-11): gofarther://signin?id=… from the computer's browser. Only that exact form is read; the
// page then takes the sign-in with the secret it kept (coder-oauth.mjs), so a link from anywhere else signs nobody in.
if (process.defaultApp) app.setAsDefaultProtocolClient("gofarther", process.execPath, [path.resolve(process.argv[1] || ".")]);
else app.setAsDefaultProtocolClient("gofarther");
let pendingSignin = "";
function signinBack(raw) {
  // (A connector's sign-in: the page that began it hears of it, and finishes it. 2026-12-26.)
  const con = connectorBackOf(raw);
  if (con) {
    if (!win || win.isDestroyed()) return; showWin();
    // (A page that is not the app's own just now, a sign-in kept in this window say: the app's page again, with what came back in its address.)
    if (isAppRoute(win.webContents.getURL())) sendPage("connector:back", con); else win.webContents.loadURL(HOME + "?" + new URLSearchParams(con));
    return;
  }
  const id = signinIdOf(raw);
  if (!id) return;
  // (THE VOICE VIEW'S CARD started it, stage 2 2026-12-19: this process takes the sign-in with the secret it kept, account.js.)
  if (account().oauthWaiting()) { if (!account().signedIn()) signinShow(); else if (!ONE) voiceShow(); accountClaim(id); return; }
  if (!account().signedIn()) return;
  // (Coder closed with ✕ meanwhile: it opens again, with the sign-in. 2026-12-19.)
  if (!win) { pendingSignin = id; if (app.isReady()) showWin(); return; }
  win.loadURL(HOME + "#gf_oauth=" + id);
  showWin();
}
app.on("open-url", (e, url) => { e.preventDefault(); signinBack(url); });
const firstLink = process.argv.find((a) => String(a).startsWith("gofarther://"));
if (firstLink) pendingSignin = signinIdOf(firstLink);
app.on("second-instance", (_e, argv) => { const link = (argv || []).find((a) => String(a).startsWith("gofarther://")); if (link) signinBack(link); if (ONE) { oneFront(); return; } voiceShow(); if (coderState === "open" && win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
// (Only while quitting. In the new layout signing out takes the one window away before the sign-in card is there, and that quit the
//  whole app on Windows. 2026-12-22.)
app.on("window-all-closed", () => { if (quitting && process.platform !== "darwin") app.quit(); });
// No other window or frame may load anything but the app and GitHub's sign-in.
app.on("web-contents-created", (_e, wc) => {
  wc.on("will-attach-webview", (e) => e.preventDefault());
});

// ── VOICE MODE (owner, 2026-12-17; voice.js, voice-tools.js, voice-board.js) ──
// THE VOICE VIEW IS THE APP (owner, 2026-12-19): it opens when Go Farther starts and stays up (no voice key any more; Esc
// doesn't close it); its ✕ at the top right quits Go Farther. A black sound wave above the Dock; the person talks. ONE CHAT AT A TIME (owner, 2026-12-17, like Grok
// Bot's voice chat): the voice talks in the chat picked above the wave ("Talking in <chat>"): the chat open in the window when
// the bubble opens, or New chat. Everything said goes to that chat and its answers and approvals are read back; another chat
// is only announced when it needs the person ("<chat> needs you · Switch ⌘N"). The bubble stays up until the person closes it.
// The talk itself never goes into a chat (owner, 2026-12-17: "keep the transcript but that doesn't go into the actual chat"):
// only the person's requests sent with send_to_chat, and Coder's own answers, are in it; the Transcript stays the voice's own.
let voiceStore = null, voiceTxStore = null, voiceWin = null, voiceOpen = false, voiceOpenedAt = 0, voiceNote = "", voicePick = null, voiceOpenChat = "";
let voiceTarget = { chat: "", title: "", folder: "", status: "" }, voiceChats = [], voiceReady = Promise.resolve(), voiceAlertNow = "";
const voiceSet = () => voiceStore || (voiceStore = V.makeSettings(path.join(app.getPath("userData"), "voice.json")));
// (THE NEW LAYOUT's two voices keep their own talk, so neither reads the other's: voice-transcript-screen.json and -coder.json.)
const voiceFile = (n, p) => path.join(app.getPath("userData"), n + (p ? "-" + p : "") + ".json");
const voiceTx = (p = voicePlace()) => { voiceTxStore = voiceTxStore || {}; return voiceTxStore[p] || (voiceTxStore[p] = V.makeTranscriptStore(voiceFile("voice-transcript", p))); };
let voicePastStore = null, voicePicksStore = null;
const voicePast = (p = voicePlace()) => { voicePastStore = voicePastStore || {}; return voicePastStore[p] || (voicePastStore[p] = V.makePastTalks(voiceFile("voice-past", p))); };
const voicePicks = () => voicePicksStore || (voicePicksStore = V.makePicks(path.join(app.getPath("userData"), "voice-picks.json")));
let voiceReports = V.makeReports();
/** The voice's messages to each chat (send_to_chat, start_chat), oldest first, each until its turn's answer is reported.
 *  (Every one, live test 2026-12-18: "apples" then "bananas" kept only bananas, and apples' result was never told.) */
const voiceSent = new Map();
const VOICE_SENT_MAX = 5;
/** The open voice is one that works with Coder's chats: today's one voice; in the new layout never Screen control's. */
const voiceWithChats = () => voiceOpen && voicePlace() !== "screen";
/** Which tools and instructions the voice has: "" today's; in the new layout Screen control's own ("screen") or Coder's ("coder"). */
let voiceFor = "screen";
const voicePlace = () => (ONE ? voiceFor : "");
const voiceSentAdd = (chat, text) => { const l = (voiceSent.get(chat) || []).concat(String(text || "")).slice(-VOICE_SENT_MAX); voiceSent.set(chat, l); };
const voicePage = V.makePageBridge({ post: (m) => { if (!pageReady()) return false; win.webContents.send("voice:cmd", m); return true; } });
/** Coder's page is up (its window open or minimized, on the app's own page). */
function pageReady() { return !!win && !win.isDestroyed() && isAppRoute(win.webContents.getURL()); }
// (CODER'S WINDOW FOLLOWS THE VOICE'S CHAT, owner-approved 2026-12-20; coder-window.js makeChatFollow: the page goes to the chat
//  the voice starts or talks in; a minimized Coder stays minimized; while Coder is off, it opens on that chat next time.)
const voiceFollow = CW.makeChatFollow({ live: pageReady, show: (chat, at) => voicePage.ask("show", { chat, at }) });
const trustedFolders = () => { try { return fold().trusted(); } catch { return []; } };
const lastFolder = () => trustedFolders()[0] || "";
/** The person's chats, newest first, as the page lists them (the picker's Recent, the keyterms, the alert's ⌘ number). */
async function voiceRecent() {
  const r = await voicePage.ask("list", {});
  if (r && Array.isArray(r.chats)) { voiceChats = r.chats.filter((c) => c && c.chat).map((c) => ({ chat: c.chat, title: VL.cleanTitle(c.title || ""), status: c.status || "", folder: c.folder || "" })); if (typeof r.open === "string") voiceOpenChat = r.open; }
  return voiceChats;
}
// (THE WORDS THE VOICE HEARS RIGHT, 2026-12-19; voice-terms.js: the base list, then what this person uses, learned and kept on
//  this computer only (voice-terms.json): chat titles, folder names, the open chat's folder's file names, computer control's
//  apps, words that come back in what they say, and their corrections. Sent on each connection and chat switch.)
let voiceTermStore = null;
const voiceTermsKept = () => voiceTermStore || (voiceTermStore = VTR.makeTermStore(path.join(app.getPath("userData"), "voice-terms.json")));
/** An app computer control opened (by the voice or a chat), learned as a term. */
function voiceTerms() {
  const st = voiceTermsKept(), here = voiceTarget.folder || lastFolder();
  try {
    st.seen(voiceChats.map((c) => c.title), "chat");
    st.seen([...trustedFolders().map((f) => path.basename(f)), ...voiceChats.map((c) => (c.folder ? path.basename(c.folder) : ""))], "folder");
    st.seen(compSet().get().apps, "app");
    st.seen(VTR.folderFiles(here), "file");
    st.scan(voiceTx().get());
  } catch { /* the base list and what was kept still go */ }
  // (The chat talked in and its folder first, after the base list; then the rest by score.)
  const now = [voiceTarget.chat && voiceTarget.title !== "Untitled chat" ? voiceTarget.title : "", here ? path.basename(here) : ""];
  return VL.keyterms(st.pick(now));
}
/** The models the page offers (from the message box's list), for the right-side pills. */
const voiceModels = () => (voicePick && Array.isArray(voicePick.models) && voicePick.models.length ? voicePick.models : [{ id: "grok-4.7", name: "Grok", efforts: ["low", "medium", "high", "xhigh"], effort: "medium" }]);
/** THE PILLS ARE THE PICKED CHAT'S OWN (decision 4): its saved settings, or, the first time, the chat's as the page has them. */
async function voicePickFor(chat) {
  const had = voicePicks().get(chat);
  if (had) return had;
  const base = chat ? await voicePage.ask("pickOf", { chat }) : voicePick;
  const m0 = voiceModels()[0];
  return voicePicks().set(chat, { model: (base && base.model) || m0.id, effort: (base && base.effort) || m0.effort || "medium", mode: (base && base.mode) || "manual" }) || { model: m0.id, effort: m0.effort || "medium", mode: "manual" };
}
const voicePickView = (p) => { const m = voiceModels().find((x) => x.id === p.model) || voiceModels()[0]; return { models: voiceModels(), model: p.model, modelName: m.name, effort: p.effort, mode: p.mode, autoOff: !!(voicePick && voicePick.autoOff) }; };
/** The line above the bubble: the newest other chat that needs the person (not muted), with its ⌘ number in the picker. */
function voiceAlert() { const a = voiceReports.alerts()[0]; return a ? { chat: a.chat, title: a.title, key: VL.recentKey(voiceChats, a.chat) } : null; }
function voiceAlertPush() { const a = voiceAlert(), k = a ? a.chat : ""; if (k === voiceAlertNow) return; voiceAlertNow = k; if (voiceWithChats()) toVoice("voice:alert", a); }
/**
 * TALK IN A CHAT (or New chat, ""): the sidebar marks it, its own settings come up on the right, and the voice gets new
 * instructions (session.update) and the chat's recent messages (conversation.item.create) when `seed`.
 */
// (`fromPage`: the person opened that chat themself, so the page isn't asked to; `quiet`: nothing waiting is told. The new layout.)
async function voiceSetTarget(chat, { seed = true, started = false, fromPage = false, quiet = false, at = Date.now() } = {}) {
  const id = String(chat || "");
  if (!voiceChats.some((c) => c.chat === id)) await voiceRecent();
  const row = voiceChats.find((c) => c.chat === id) || null;
  if (id && !row) return { error: "That chat isn't on this computer." };
  const was = voiceTarget.chat;
  voiceTarget = row ? { chat: row.chat, title: VL.cleanTitle(row.title) || "Untitled chat", folder: row.folder || "", status: row.status || "" } : { chat: "", title: "", folder: lastFolder(), status: "" };
  voiceReports.setTarget(voiceTarget.chat);
  if (was !== voiceTarget.chat || started) voicePage.ask("target", { chat: voiceOpen ? voiceTarget.chat : "" }).catch(() => null);
  // (Coder's window goes to the chat the voice now works in: started, or switched to. voiceFollow.)
  if (!fromPage && voiceTarget.chat && (was !== voiceTarget.chat || started)) voiceFollow.follow(voiceTarget.chat, at).catch(() => null);
  const pick = voicePickView(await voicePickFor(voiceTarget.chat));
  const msgs = seed && voiceTarget.chat ? await voicePage.ask("history", { chat: voiceTarget.chat }) : null;
  const items = VL.historyItems(msgs && Array.isArray(msgs.messages) ? msgs.messages : []);
  const out = { target: voiceTarget, pick, chats: voiceChats.slice(0, VL.RECENT_MAX), alert: voiceAlert(), started, update: VL.switchUpdate({ target: voiceTarget, pick, context: voiceContext(null, { resume: true }), terms: voiceTerms(), place: voicePlace() }), items };
  voiceAlertNow = out.alert ? out.alert.chat : "";
  toVoice("voice:target", out);
  // (A chat that waits for the person, switched to: its approval is asked out loud. voiceReports.setTarget queued it.)
  if (quiet) { voiceReports.take(); return out; }
  if (voiceWithChats() && voiceReports.size()) voiceTake().then((xs) => xs.forEach((r) => toVoice("voice:report", r))).catch(() => {});
  return out;
}
/** The page's tools, with the picked chat's own settings sent along, the list in the board's order, and a started chat picked. */
async function voicePageTool(op, a) {
  // (START_CHAT IN A MODE, live test 2026-12-20: its mode, model and effort become New chat's own settings first, as
  //  change_settings on New chat would, so the chat starts with them and the pills show them.)
  if (op === "start" && V.asksPick(a)) { const set = await voiceChangePick("", a); if (set.error) return set; }
  if (op === "start" || op === "send" || op === "answer" || op === "plan") a = { ...a, pick: await voicePickFor(op === "start" ? "" : voiceTarget.chat) };
  if (op === "start") voiceStarting++;
  try { return await voicePageDo(op, a); } finally { if (op === "start") voiceStarting--; }
}
/** The voice is making a chat: what the page has open meanwhile isn't the person's pick. */
let voiceStarting = 0;
async function voicePageDo(op, a) {
  const at = Date.now(); // (when it was asked: a chat the person opens meanwhile stays. voiceFollow)
  const r = await voicePage.ask(op, a);
  // (A TURN THE VOICE STOPPED, live test 2026-12-20: its report said "STATUS: done". Remembered until that turn's report, VL.withStop.)
  if (op === "stop" && r && r.ok && a && a.chat && r.wasRunning !== false) voiceStopped.set(String(a.chat), { did: r.did || null });
  // (THE VOICE'S OWN MESSAGE, remembered per chat, so the report of its turn is that turn's answer: voiceOwn.)
  if (op === "send" && r && r.ok && a && a.chat) voiceSentAdd(String(a.chat), a.text);
  if (op === "start" && r && r.ok && r.chat) voiceSentAdd(String(r.chat), a && a.request);
  if (op === "read" && a && a.chat) voiceReports.seen(a.chat);
  if (op === "start" && r && r.ok && r.chat) { voicePicks().adopt(r.chat); await voiceRecent(); await voiceSetTarget(r.chat, { seed: false, started: true, at }); }
  if (op === "list" && r && Array.isArray(r.chats)) {
    const unseen = new Map(voiceReports.board().map((x) => [x.chat, x.unseen]));
    const f = String((a && a.filter) || "all");
    const rows = VB.statusBoard(r.chats.map((c) => ({ ...c, unseen: unseen.get(c.chat) === true, open: c.chat === voiceTarget.chat })), { withDone: true });
    const keep = f === "running" ? rows.filter((x) => x.group === "working") : f === "waiting" ? rows.filter((x) => x.group === "needs") : f === "failed" ? rows.filter((x) => x.failed) : f === "done" ? rows.filter((x) => x.group === "done" || x.group === "fresh") : rows;
    return { chats: keep, talkingIn: voiceTarget.chat ? voiceTarget.title : "New chat" };
  }
  return r;
}
/** A chat's own settings changed (`chat` "" is New chat's, kept for the next start_chat): saved and shown on the pills. */
async function voiceChangePick(chat, a) {
  const m = V.mergePick(await voicePickFor(chat), a, voiceModels(), { autoOff: !!(voicePick && voicePick.autoOff) });
  if (m.error) return m;
  const saved = voicePicks().set(chat, m.pick);
  if (chat === voiceTarget.chat) toVoice("voice:pick", voicePickView(saved || m.pick));
  return m;
}
/** The turns the voice stopped (stop_chat2), by chat: { did } until that turn's report. */
const voiceStopped = new Map();
/** The app's own voice tools: switch_chat, mute_chat (stop_updates with a chat), open_coder, change_settings (the picked chat's own). */
async function voiceAppTool(name, a) {
  if (name === "switch_chat") {
    const q = String(a.chat || "").trim();
    if (/^(a )?new( chat)?$/i.test(q)) { await voiceSetTarget(""); return { ok: true, talkingIn: "New chat" }; }
    await voiceRecent();
    const m = VB.matchChat(voiceChats, q, voiceOpenChat);
    if (m.ambiguous) return { ask: "Which one? These match: " + m.ambiguous.join("; ") };
    if (!m.chat) return { error: "No chat matches \"" + q.slice(0, 60) + "\". Use list_chats to see them." };
    const r = await voiceSetTarget(m.chat);
    return r.error ? r : { ok: true, talkingIn: voiceTarget.title };
  }
  if (name === "mute_chat") {
    if (a.chat === voiceTarget.chat) return { error: "That is the chat you are talking in." };
    voiceReports.mute(a.chat); voiceAlertPush();
    return { ok: true, muted: (voiceChats.find((c) => c.chat === a.chat) || {}).title || a.chat, until: "the voice is closed" };
  }
  // (Coder's window again, after the person said yes: 2026-12-19, voice-tools.js open_coder. Since 2026-12-20 open_coder is
  //  also the old open_chat: with Coder open and a chat picked, voice-tools.js asks the page to show that chat instead.)
  if (name === "open_coder") { const was = coderState; coderOpen(); return { ok: true, was: was === "open" ? "Coder was already open." : "Coder is open again." }; }
  if (name === "change_settings") {
    const r = await voiceChangePick(voiceTarget.chat, a);
    if (r.error) return r;
    // (WHICH CHAT CHANGED, said plainly: live test 2026-12-20, Plan was set on the old chat before "start a new chat".)
    return { ok: true, changed: voiceTarget.chat ? "the chat \"" + voiceTarget.title + "\" only" : "New chat: the next start_chat uses these", chat: voiceTarget.chat ? voiceTarget.title : "New chat", model: r.modelName, effort: r.pick.effort, mode: r.pick.mode, ...(r.note ? { note: r.note } : {}) };
  }
  return null;
}
let voiceHeardAt = 0;
/** Why the voice can't use the screen now ("" when it can): App access None, or not a Mac or Windows. */
const screenWhy = () => VT.screenRefusal({ mode: compSet().get().mode, supported: screenSupported() });
const voiceTools = VT.makeVoiceTools({
  page: voicePageTool,
  match: async (q) => { await voiceRecent(); return VB.matchChat(voiceChats, q, voiceTarget.chat || voiceOpenChat); },
  target: () => voiceTarget.chat,
  app: voiceAppTool,
  // (Coder off, 2026-12-19: what needs it answers "Coder is off. Ask the person if they want it opened.")
  coderOff: () => coderState === "off",
  // (The screen helper, 2026-12-19: screen-agent.js.)
  screen: (name, args) => screenAgent().tool(name, args, { personSpokeAt: voiceHeardAt }),
  // (Refused at once with App access None, or on a computer screen control doesn't run on, 2026-12-20: VT.screenRefusal.)
  screenGate: () => screenWhy(),
  place: voicePlace,
});
/**
 * What the voice is told on each connection: the status board, Coder's memory notes, past talks, and the talk so far kept
 * short. With `resume` (xAI kept the talk, within 30 minutes) the talk itself is left out.
 */
let memSwitchStore = null;
const memSwitch = () => memSwitchStore || (memSwitchStore = VT.makeMemorySwitch(path.join(app.getPath("userData"), "voice-memory.json")));
const voiceFolder = () => voiceTarget.folder || lastFolder();
function voiceContext(history, { resume = false } = {}) {
  // (Screen control's voice in the new layout: only its own talk; nothing of Coder's chats, memory or board.)
  if (voicePlace() === "screen") { const p = resume ? "" : VB.pastText(voicePast().get()), t = resume || !history ? { summary: "", recent: "" } : VB.compactHistory(history); return [p ? "Earlier voice talks (newest first):\n" + p : "", t.summary, t.recent ? "The talk so far (latest last):\n" + t.recent : ""].filter(Boolean).join("\n\n"); }
  const board = VB.boardText(voiceReports.board().map((c) => ({ ...c, open: c.chat === voiceTarget.chat })));
  const mem = VT.memoryText(memo(), voiceFolder(), memSwitch().on(voiceFolder()));
  const past = resume ? "" : VB.pastText(voicePast().get());
  const talk = resume || !history ? { summary: "", recent: "" } : VB.compactHistory(history);
  return ["Status board of the chats (needs you first; you only act in the one you are talking in):\n" + board, mem, past ? "Earlier voice talks (newest first):\n" + past : "", talk.summary, talk.recent ? "The talk so far (latest last):\n" + talk.recent : ""].filter(Boolean).join("\n\n");
}
function voiceWindow() {
  if (voiceWin && !voiceWin.isDestroyed()) return voiceWin;
  voiceWin = new BrowserWindow(V.overlayOptions(V.overlayBounds(screen), path.join(__dirname, "voice-preload.js")));
  // (Every Space and over full-screen apps, and the Dock icon kept: float.js, 2026-12-21. Before, visibleOnFullScreen without
  //  skipTransformProcessType made the whole app a UIElement app on a Mac, with no Dock icon and no app menu.)
  floatEverywhere(voiceWin, { app });
  voiceWin.setIgnoreMouseEvents(true, { forward: true });
  // (Its own session: the microphone for this window only, nothing else; it loads only its own file.)
  const wc = voiceWin.webContents;
  wc.session.setPermissionRequestHandler((w, permission, done) => done(permission === "media" && w === wc));
  wc.session.setPermissionCheckHandler((w, permission) => permission === "media" && w === wc);
  wc.on("will-navigate", (e) => e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  voiceWin.loadFile(path.join(__dirname, "voice.html"));
  // (The voice view is the app: only quitting closes it, 2026-12-19.)
  voiceWin.on("close", (e) => { if (!quitting) e.preventDefault(); });
  const made = voiceWin; voiceWin.on("closed", () => { if (voiceWin && voiceWin !== made) return; voiceWin = null; voiceOpen = false; }); // (never a newer one's)
  // IT CRASHED (2026-12-22): a dead window over the whole screen took every click, or showed nothing, until the app was quit. What it
  // was doing stops, as when it is left; then it is made again. In the new layout the person is back in Coder.
  wc.on("render-process-gone", (_e, d) => { if (quitting || (d && d.reason === "clean-exit") || !voiceWin || voiceWin.isDestroyed() || voiceWin.webContents !== wc) return; setTimeout(voiceCrashed, 100); });
  return voiceWin;
}
function voiceShow() {
  const w = voiceWindow();
  if (ONE && voiceFor !== "screen") { voiceEnd(); voiceFor = "screen"; } // (Coder's voice ends)
  if (voiceOpen) { if (!w.isVisible()) w.showInactive(); if (ONE) w.focus(); return; }
  voiceOpen = true; voiceOpenedAt = Date.now();
  // (WHICH CHAT: the one open in the window, or New chat; the page is never sent to it: what was open may be old news. Ready before the overlay asks for its state.)
  voiceReady = ONE ? Promise.resolve() : voiceRecent().then(() => voiceSetTarget(voiceOpenChat && voiceChats.some((c) => c.chat === voiceOpenChat) ? voiceOpenChat : "", { fromPage: true })).catch(() => null);
  try { w.setBounds(ONE ? { ...oneDisplay() } : V.overlayBounds(screen)); } catch { /* same screen */ }
  w.setIgnoreMouseEvents(true, { forward: true });
  const go = () => { if (!voiceOpen) return; w.showInactive(); w.webContents.send("voice:opened", {}); };
  if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go); else go();
}
/** THE VOICE CLOSES (the new layout, leaving Screen control): it hangs up and stops the microphone, its screen task stops, and the
 *  computer is let go, as when App access is set to None. The talk is kept as on quitting, once the voice view has saved it. */
let voiceHeld = null;
function voiceEnd() {
  if (!voiceOpen) return;
  voiceOpen = false; voiceHeld = { since: voiceOpenedAt, place: voicePlace() };
  if (voicePlace() === "coder") { voiceToPage({ on: false }); voicePage.ask("target", { chat: "" }).catch(() => null); }
  toVoice("voice:closing", {});
  if (screenAgentCtl) screenAgentCtl.stop();
  try { if (compCtl) { compCtl.letGo("voice"); const h = compCtl.holder(); if (h) compCtl.letGo(h.who); } } catch { /* let go */ }
  if (voiceWin && !voiceWin.isDestroyed()) { voiceWin.setIgnoreMouseEvents(true, { forward: true }); voiceWin.hide(); }
}
let voiceCrashes = [];
function voiceCrashed() {
  if (quitting || !voiceWin || voiceWin.isDestroyed()) return;
  const was = voiceOpen, now = Date.now(); voiceCrashes = [...voiceCrashes.filter((t) => now - t < 60_000), now];
  voiceEnd(); voiceHeld = null; ownSwapping = false;
  voiceWin.destroy(); // ("closed" lets go of it; voiceShow makes a new one)
  if (ONE) { if (place === "screen") oneGo("coder"); return; }
  // (Again and again: a little later each time, never a loop that eats the computer.)
  if (was) setTimeout(() => { if (!quitting && !voiceOpen) voiceShow(); }, voiceCrashes.length < 3 ? 0 : 20_000);
}
// ── CODER'S VOICE (the new layout; the message box's Voice mode button) ── the same engine (voice.html, voice-overlay.js), its window
// never shown: what it hears and says, its wave and its state go to the page, which draws them in the message box. It talks in the
// chat open on screen and follows the person to another. One voice at a time: Screen control's ends when Coder shows, this one when
// Coder doesn't. It never speaks first: what was waiting before it started isn't told.
const voiceToPage = (v) => { if (pageReady()) win.webContents.send("one:voice", v); };
function coderVoiceStart() {
  if (!account().signedIn()) return { error: VOICE_SIGNED_OUT };
  if (place !== "coder") return { error: "Open Coder first." };
  if (voiceOpen && voicePlace() === "coder") return { on: true };
  voiceEnd();
  voiceFor = "coder";
  const w = voiceWindow();
  voiceOpen = true; voiceOpenedAt = Date.now();
  voiceReady = voiceRecent().then(() => coderVoiceTarget({ quiet: true })).catch(() => null);
  const go = () => { if (voiceOpen && voicePlace() === "coder") w.webContents.send("voice:opened", {}); };
  if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go); else go();
  return { on: true };
}
/** The chat on screen is the one it talks in; a private chat (or one it can't work in) is New chat to it. */
async function coderVoiceTarget(o = {}) { const r = await voiceSetTarget(voiceOpenChat, { fromPage: true, ...o }); return r && r.error ? voiceSetTarget("", { fromPage: true, ...o }) : r; }
const coderVoiceStop = () => { if (ONE && voicePlace() === "coder") voiceEnd(); };
// (QUITTING: the talk's short summary is kept at once; there is no wait for the bubble to close.)
onQuitting(() => { if (!voiceOpen) return; voiceOpen = false; try { const since = voiceOpenedAt; voicePast().add(VB.pastSummary(voiceTx().get().filter((x) => !(x.at < since)))); } catch { /* not kept */ } });
const fromVoice = (e) => !!voiceWin && !voiceWin.isDestroyed() && e.sender === voiceWin.webContents;
const voiceOnly = (f) => (e, arg) => { if (!fromVoice(e)) throw new Error("not allowed"); return f(arg || {}); };
const toVoice = (ch, v) => { if (voiceWin && !voiceWin.isDestroyed()) voiceWin.webContents.send(ch, v); };

// ── ONE SIGN-IN FOR THE WHOLE APP (owner, 2026-12-19: "the sign in will be through the voice, not through Coder"; stage 2;
// account.js, voice-signin.js, voice-card.js) ── The voice view's card signs in; this process keeps the session (encrypted with
// the system's keychain), the voice gets its token with it, and Coder's page is handed it (preload.js `account`). Signing out,
// wherever it happens, signs out everywhere: Coder's window goes and the card comes back.
let accountCtl = null;
const account = () => accountCtl || (accountCtl = makeAccount({ server: HOME, file: path.join(app.getPath("userData"), "account.bin"), fs, safeStorage: require("electron").safeStorage, fetchFn: (u, o) => fetch(u, o), onChange: accountChanged }));
/** The page is told of every change (a renewed token, signed in, signed out); signed out, Coder goes and the card shows. */
function accountChanged(kind) {
  if (kind === "in" || kind === "mfa") { ownDataFor(); signinNote = ""; }
  // (PERSONAL AND A TEAM, KEPT APART, 2026-12-25: another place is another account to everything kept on this computer. The page loads
  //  itself again. The chats' runners on this computer end: one going on would reach the other place's open chats, tasks and Mate's
  //  logins, and nobody would keep its history or see its questions. The person was asked: account:pagePlace.)
  if (kind === "place") { placeLeft = true; voiceEnd(); if (localRun) { localRun.stopAll(); localRun.signedOut(); } ownDataFor(); if (!ONE) toVoice("voice:account", account().view()); return; }
  try { if (win && !win.isDestroyed() && isAppRoute(win.webContents.getURL())) win.webContents.send("account:changed", account().pageSession()); } catch { /* gone */ }
  if (kind === "out") { coderSignedOut(); toVoice("voice:account", account().view()); }
  // (THE ACCOUNT WAS DELETED, 2026-12-19: signed out everywhere, Coder's window goes, and the card says so. Files and chat
  //  folders on this computer are left alone.)
  if (kind === "deleted") { signinNote = "deleted"; coderSignedOut(); toVoice("voice:account", { ...account().view(), deleted: true }); }
  // (TWO-FACTOR, 2026-12-19: the session waits for its code. Coder's window goes, as when signed out, and the card asks for the
  //  code; Coder doesn't open until it is right.)
  if (kind === "mfa") { coderSignedOut(); toVoice("voice:account", account().view()); }
}
/** Signed in by the card: the voice view is told and Coder opens. No greeting (owner, 2026-12-20: "i dont want it"): the voice
 *  says and shows nothing at sign-in. */
async function accountIn() {
  await account().loadName().catch(() => "");
  if (ONE) voiceEnd(); else toVoice("voice:account", account().view()); // (the new layout: the card goes, and no voice starts)
  runHidden = false; coderState = "open";
  coderOpen();
}
async function accountClaim(id) {
  const r = await account().oauthClaim(id);
  if (r.ok && !r.mfa) await accountIn();
  else { const v = { ...account().view(), ...(r.ok ? {} : { error: r.error }) }; if (ONE) signinTell(v); toVoice("voice:account", v); }
}
const signedBy = (f) => async (o) => { const r = await f(o); if (r && r.ok && account().signedIn() && f.signsIn) await accountIn(); return r; };
const accountOnly = (f) => voiceOnly(signedBy(f));
const signsIn = (f) => Object.assign(f, { signsIn: true });
// SIGNING IN FROM THE WINDOW'S PAGE (the new layout, 2026-12-23): the page's own sign-in card (public/app.js, auth.js), each step done
// here by account.js as for the voice view's card: this process keeps the session, the page is handed it by `account:changed`.
/** What the card says once when it shows: "deleted" (the account was), "unconfirmed" (the server didn't confirm the sign-out). */
let signinNote = "";
/** AN OLDER PAGE (gofarther.dev not updated yet, or put back) has no such card and would leave a signed-out person with nowhere to sign in:
 *  a page that didn't ask for `state` soon after it loaded gets the voice view's card, as before. Only the page that loaded signed
 *  out is asked about: signing out 3 seconds after a load showed the voice view over the card for a moment (2026-12-24). */
let signinCard = false, signinLoads = 0;
function signinCheck(w) {
  w.webContents.on("did-start-navigation", (d) => { if (d.isMainFrame && !d.isSameDocument) { signinCard = false; signinLoads++; } });
  w.webContents.on("did-finish-load", () => { if (account().signedIn()) return; const n = signinLoads; setTimeout(() => { if (win === w && !quitting && n === signinLoads && !signinCard && pageReady() && !account().signedIn()) voiceShow(); }, 3000); });
}
const signinTell = (v) => { if (pageReady()) win.webContents.send("one:signin", v); };
const SIGNIN = {
  state: () => { signinCard = true; const n = signinNote; signinNote = ""; return { ...account().view(), ...(n ? { note: n } : {}) }; },
  sendCode: (o) => account().sendCode(String(o.email || "").slice(0, 300), o.company === true),
  // (Their company's own page, in the computer's browser: any https address, so only as a link out is. It comes back as Google's does.)
  sso: async (o) => { const r = await account().ssoStart(String(o.email || "").slice(0, 300)); if (!r.url) return r; if (!isSafeOutside(r.url)) return { error: "Your company's sign-in could not be opened." }; openOutside(r.url); return { ok: true }; },
  verify: signsIn((o) => account().verify(String(o.code || "").slice(0, 20))),
  oauth: (o) => { const r = account().oauthStart(String(o.provider || "")); if (!r.url) return r; shell.openExternal(r.url); return { ok: true }; },
  mfaVerify: signsIn((o) => account().mfaVerify(String(o.code || "").slice(0, 20), o.trust === true)),
};
ipcMain.handle("account:sendCode", accountOnly((o) => account().sendCode(String(o.email || "").slice(0, 300))));
ipcMain.handle("account:resend", accountOnly(() => account().resend()));
ipcMain.handle("account:back", accountOnly(() => account().back()));
ipcMain.handle("account:verify", accountOnly(signsIn((o) => account().verify(String(o.code || "").slice(0, 20)))));
// (Google or GitHub: the provider's page in the computer's browser, which comes back through gofarther://; the card waits.)
ipcMain.handle("account:oauth", accountOnly((o) => { const r = account().oauthStart(String(o.provider || "")); if (r.url) { shell.openExternal(r.url); return { ok: true, waiting: true, provider: r.provider }; } return r; }));
ipcMain.handle("account:cancel", accountOnly(() => account().oauthCancel()));
// (TWO-FACTOR's step on the card, 2026-12-19: the authenticator app's code, and "Trust this computer for 30 days"; "Cancel and
//  sign out". Right, Coder opens (no greeting).)
ipcMain.handle("account:mfaVerify", accountOnly(signsIn((o) => account().mfaVerify(String(o.code || "").slice(0, 20), o.trust === true))));
ipcMain.handle("account:mfaCancel", accountOnly(() => account().signOut()));
ipcMain.handle("account:signOut", accountOnly(() => account().signOut()));
// (Profile → Delete account, with DELETE typed: account.js deleteAccount, then the same as signing out. 2026-12-19.)
ipcMain.handle("account:delete", accountOnly((o) => account().deleteAccount(String(o.confirm || "").slice(0, 20))));
// (Profile → Delete data on this computer, owner 2026-12-20; wipe.js, moved here from Coder's Settings, General): only from the
//  voice view (voiceOnly), only with DELETE typed (checked here too). It leaves the note and restarts the app; the next start
//  deletes, before anything else runs. The answer goes back before the app quits. The account and project files are kept.
const wipeAsk = (o) => {
  if (!W.confirmed(o)) return { ok: false, error: "Type DELETE to confirm." };
  try { W.markPending(app.getPath("userData")); } catch { return { ok: false, error: "It couldn't be started. Try again." }; }
  quitOk = true; // (they typed DELETE: not asked again)
  setTimeout(() => { quitting = true; app.relaunch(); app.quit(); }, 300);
  return { ok: true };
};
ipcMain.handle("voice:wipe", voiceOnly(wipeAsk));
// (The card's small print: the Terms and the Privacy Policy, in the computer's browser.)
ipcMain.on("account:legal", (e, which) => { if (fromVoice(e) && (which === "terms" || which === "privacy")) shell.openExternal(HOME + which); else if (fromVoice(e) && which === "contact") shell.openExternal(HOME + SI.CONTACT_PATH); });
// (Typing in the card: the voice view takes the keyboard. It is shown without taking it, so the person's other apps keep it.)
ipcMain.on("account:focus", (e) => { if (fromVoice(e)) { try { voiceWin.focus(); } catch { /* gone */ } } });
// (Coder's page: the session, a renewal, signing out. Only gofarther.dev's own pages in Coder's window: links.js fromAppFrame.)
ipcMain.handle("account:page", allowed(() => account().pageSession()));
// (Jobs still working here, Coder's or a local Mate's, end with a switch, so the page asks first; `stop`: the person said Switch.)
const placeJobs = async () => (localRun ? (await localRun.working(1000, { waiting: true })).length : 0) + schedStarting();
ipcMain.handle("account:pagePlace", allowed((id, stop) => account().setPlace(String(id || "").slice(0, 40), stop === true ? null : placeJobs)));
ipcMain.handle("account:pageRefresh", allowed(async (refused) => { await account().refresh(String(refused || "")); return account().pageSession(); }));
ipcMain.handle("account:pageSignOut", allowed(async () => { const ok = await account().signOut(); if (ONE && ok === false && !account().signedIn()) signinTell({ signedIn: false, note: "unconfirmed" }); return ok; }));
// (Coder's page was refused for two-factor: this process checks, and asks for the code on the card when it is needed.)
ipcMain.handle("account:pageMfa", allowed(() => account().checkCode()));
// (PROFILE → TWO-FACTOR, 2026-12-19: on or off, a new authenticator's QR code and key, its first code, or a current code to turn
//  it off. Only the voice overlay may ask; account.js twoFactor.)
ipcMain.handle("voice:twoFactor", voiceOnly(() => account().twoFactor.status()));
ipcMain.handle("voice:twoFactorEnroll", voiceOnly(() => account().twoFactor.enroll()));
ipcMain.handle("voice:twoFactorEnable", voiceOnly((o) => account().twoFactor.enable(String(o.factorId || "").slice(0, 100), String(o.code || "").slice(0, 20))));
ipcMain.handle("voice:twoFactorDisable", voiceOnly((o) => account().twoFactor.disable(String(o.code || "").slice(0, 20))));
/** The picked chat's waiting news (its approval, its answer, its failure), each said as it comes. */
async function voiceOwn(line) {
  if (!line) return null;
  if (line.kind !== "answer") return line;
  // (ITS ANSWER, RETOLD, owner 2026-12-17: "talking naturally like summarizing": what it was asked and its answer go to the
  // voice as Coder's report to retell in a few words, VL.retell, never as text to read out.)
  // (THE TURN THE VOICE'S MESSAGE STARTED, live paid test 2026-12-17: the report had no answer and the voice guessed. The page
  // finds that turn by the voice's words and waits a moment for its final answer, VL.ownReport.)
  const read = (voiceText) => voicePage.ask("read", { chat: line.chat, whole: true, wait: true, ...(voiceText ? { voiceText } : {}) }).catch(() => null);
  const pend = voiceSent.get(line.chat) || [];
  let out = null, many = false;
  if (!pend.length) out = VL.ownReport(line, await read(""), "");
  else {
    // (Each message the voice sent, oldest first: the ones whose turn has ended are told together; one still waiting in the
    //  queue stays for its own turn's end. When none is found, the last is matched once, as before.)
    const found = [], left = [];
    for (const t of pend) { const o = VL.ownReport(line, await read(t), t); if (o) found.push(o); else left.push(t); }
    if (!found.length && left.length === pend.length) left.pop();
    if (left.length) voiceSent.set(line.chat, left); else voiceSent.delete(line.chat);
    out = VL.mergeReports(found);
    many = found.length > 1;
  }
  if (!out) return null;
  // (SAID ONCE AFTER A STOP, owner 2026-12-20: stop_chat2's answer already told what was done before the stop, so the stopped
  //  turn's own report is marked seen and not retold, unless it saw more done, or other turns' reports came with it.)
  if (voiceStopped.has(line.chat)) {
    const st = voiceStopped.get(line.chat); voiceStopped.delete(line.chat);
    if (!many && VL.stopAlreadyTold(out, st)) { voiceReports.seen(line.chat); return null; }
    out = VL.withStop(out, st);
  }
  voiceReports.seen(line.chat);
  return out;
}
async function voiceTake() { const out = []; for (const l of voiceReports.take()) if (l.kind !== "alert") out.push(await voiceOwn(l)); return out.filter(Boolean); }
// (The overlay's asks.)
ipcMain.handle("voice:state", voiceOnly(async () => {
  await voiceReady;
  // (Coder's voice: today's, with its own tools; what already waited when it started isn't told.)
  if (voicePlace() === "coder") { const a = voiceAlert(); voiceAlertNow = a ? a.chat : ""; return { settings: voiceSet().get(), place: "coder", tools: VT.placeToolDefs("coder", ""), pick: voicePickView(await voicePickFor(voiceTarget.chat)), target: voiceTarget, chats: voiceChats.slice(0, VL.RECENT_MAX), terms: voiceTerms(), mac: process.platform === "darwin", account: account().view() }; }
  if (ONE) return { settings: voiceSet().get(), place: voicePlace(), one: oneView(), tools: VT.placeToolDefs(voicePlace(), screenWhy()), chats: [], terms: voiceTerms(), note: voiceNote, mac: process.platform === "darwin", update: updateStatus(), news: whatsNew().pending(), account: account().view() };
  return { settings: voiceSet().get(), tools: VT.voiceToolDefs(screenWhy()), pick: voicePickView(await voicePickFor(voiceTarget.chat)), target: voiceTarget, chats: voiceChats.slice(0, VL.RECENT_MAX), alert: voiceAlert(), terms: voiceTerms(), note: voiceNote, mac: process.platform === "darwin", coder: coderView(), update: updateStatus(), news: whatsNew().pending(), account: account().view() };
}));
ipcMain.handle("voice:set", voiceOnly((o) => voiceSet().set(o)));
// (A paid line only while the bubble is open: a token asked after it closed, or that arrives after, is refused. Audit 2026-12-18.)
const VOICE_CLOSED = { error: "Voice mode is closed." };
const VOICE_SIGNED_OUT = "Sign in to start talking.";
// (STAGE 2, 2026-12-19: the voice asks Coder's Worker for its own token with the app's sign-in (account.js), no longer through
//  Coder's page, so it talks while Coder is closed too.)
ipcMain.handle("voice:token", voiceOnly(async (o) => {
  if (!voiceOpen) return VOICE_CLOSED;
  if (!account().signedIn()) return { error: VOICE_SIGNED_OUT, signin: true };
  const t = await account().call("/api/coder/voice/session", { model: voiceSet().get().voiceModel, line: true });
  if (!voiceOpen) return VOICE_CLOSED;
  // (No internet, 2026-12-18: said as such, not as a sign-in problem.)
  if (!t || !t.token) { let online = true; try { online = require("electron").net.isOnline(); } catch { /* unknown */ } return online && !(t && t.offline) ? { error: (t && t.error) || "Voice couldn't connect. Try again." } : { error: VL.NET_LOST }; }
  return { token: t.token, expiresAt: t.expiresAt, url: t.url, model: t.model, ...(t.maxSeconds ? { maxSeconds: t.maxSeconds } : {}), context: voiceContext(Array.isArray(o.history) ? o.history : voiceTx().get(), { resume: o.resume === true }), terms: voiceTerms() };
}));
// (heardAt: when the overlay last heard the person finish speaking, for answer_screen_task (computer control's allow and resume):
// computer-tools.js makeVoiceComputer. 2026-12-19.)
ipcMain.handle("voice:tool", voiceOnly((o) => { voiceHeardAt = Number(o && o.heardAt) || 0; return voiceOpen ? voiceTools.run(String(o.name || ""), String(o.args || "{}"), { words: String((o && o.words) || "").slice(0, VL.WORDS_MAX + 10) }) : JSON.stringify(VOICE_CLOSED); }));
// (A voice's ▶ sample: from Coder's Worker with the app's sign-in too, stage 2. The spoken line went with the greeting, 2026-12-20.)
ipcMain.handle("voice:sample", voiceOnly((o) => account().call("/api/coder/voice/sample", { voice: String(o.voice || "") })));
// (A right-side pill changed: the picked chat's own setting, nobody else's.)
ipcMain.handle("voice:setPick", voiceOnly(async (o) => { const r = await voiceAppTool("change_settings", { model: o.model, effort: o.effort, mode: o.mode }); return r && r.ok ? voicePickView(await voicePickFor(voiceTarget.chat)) : r; }));
// (The picker: the Recent list now, and a switch picked by click or ⌘N / ⌘1–⌘5.)
ipcMain.handle("voice:chats", voiceOnly(async () => ({ chats: (await voiceRecent()).slice(0, VL.RECENT_MAX), target: voiceTarget.chat })));
ipcMain.handle("voice:switch", voiceOnly((o) => voiceSetTarget(String(o.chat || ""))));
ipcMain.handle("voice:reports", voiceOnly(() => voiceTake()));
ipcMain.handle("voice:history", voiceOnly(() => voiceTx().get()));
// (`p`: whose talk it is, in the new layout; the place may have changed since.)
ipcMain.handle("voice:saveHistory", (e, h, p) => { if (!fromVoice(e)) throw new Error("not allowed"); if (ownSwapping) return false; const at = ONE && (p === "coder" || p === "screen") ? p : voicePlace(); const r = voiceTx(at).save(h); if (voiceHeld && voiceHeld.place === at) { const { since } = voiceHeld; voiceHeld = null; try { voicePast(at).add(VB.pastSummary(voiceTx(at).get().filter((x) => !(x.at < since)))); } catch { /* not kept */ } } return r; });
ipcMain.on("voice:interactive", (e, yes) => { if (fromVoice(e)) voiceWin.setIgnoreMouseEvents(!yes, { forward: true }); });
// (THE VOICE VIEW'S ✕, owner 2026-12-19: quits Go Farther, the voice and Coder: asked first only while Coder works (2026-12-22, quit-ask.js). The usual clean-up runs
//  in before-quit; `quitting` first, so nothing hides itself instead of closing.)
// (In the new layout the ✕ goes back to Coder; signed out there is nowhere to go, so it quits as before.)
ipcMain.on("voice:go", (e, to) => { if (fromVoice(e) && ONE) oneGo(String(to || "")); });
ipcMain.on("voice:quit", (e) => { if (fromVoice(e) && ONE && account().signedIn()) { oneGo("coder"); return; } if (fromVoice(e)) { quitting = true; app.quit(); } });
// (Coder's logo in the voice view: a click opens Coder where the logo is; a drag moves it. Overlay points → screen points.)
const voicePoint = (o) => { const b = voiceWin && !voiceWin.isDestroyed() ? voiceWin.getBounds() : { x: 0, y: 0 }; const x = Number(o && o.x), y = Number(o && o.y); return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(b.x + x), y: Math.round(b.y + y) } : null; };
ipcMain.on("voice:coderOpen", (e, o) => { if (fromVoice(e)) coderOpen(voicePoint(o) || undefined); });
ipcMain.on("voice:coderLogo", (e, o) => { if (fromVoice(e)) { const p = voicePoint(o); if (p) coderLogo = p; } });
// (THE EYE HIDES CODER TOO, owner-approved fix 2026-12-20: "Hide the controls" hides Coder's window as – does, Coder keeps
//  working; showing them again opens it only if the eye hid it. coder-window.js eyeToggle.)
ipcMain.on("voice:coderEye", (e, hide) => { if (fromVoice(e)) coderEye(hide === true); });
// (Updates in the voice view's menu: Download, Download from the website, or Restart to update; updater.js does the rest.)
ipcMain.handle("voice:updateInstall", voiceOnly(() => (upd() ? upd().install() : updateStatus())));
// (WHAT'S NEW IN GO FARTHER in the voice view, 2026-12-20: the box opened by itself once; Got it; See all updates turns the
//  box into All updates, every bundled version's notes newest first (nothing opens in the browser).)
ipcMain.handle("voice:newsOpened", voiceOnly(() => whatsNew().opened()));
ipcMain.handle("voice:newsSeen", voiceOnly(() => whatsNew().shown()));
ipcMain.handle("voice:newsAll", voiceOnly(() => whatsNew().all()));
// (The page's side: its Settings, its answers, and the chats' states.)
const voiceView = () => ({ ...voiceSet().get(), platform: process.platform, ...(ONE ? { voices: VL.VOICES.map((v) => ({ id: VL.voiceId(v), name: v })), speeds: [VL.SPEED_MIN, VL.SPEED_MAX], voiceModels: VL.VOICE_MODELS.map((m) => ({ id: m.id, name: m.name })) } : {}) });
ipcMain.handle("voice:settings", allowed(() => voiceView()));
ipcMain.handle("voice:setSettings", allowed((o) => { const r = voiceSet().set(o || {}); if (r.error) return { ...voiceView(), error: r.error }; toVoice("voice:settings", voiceSet().get()); return voiceView(); }));
ipcMain.handle("voice:showWin", allowed(() => { showWin(); return true; }));
ipcMain.handle("voice:reply", allowed((o) => voicePage.reply(o && o.id, o && o.value)));
ipcMain.handle("voice:event", allowed((o) => {
  if (!o || typeof o !== "object") return false;
  // (Coder's page is up: a chat the voice moved to while it was off or loading is shown now. voiceFollow.)
  voiceFollow.ready().catch(() => null);
  if (o.kind === "pick" && o.pick) { voicePick = o.pick; return true; }
  // (The folders' memory switches, FC31: turned off or on during a talk, the voice's instructions are sent again at once.)
  if (o.kind === "memory") { const was = memSwitch().on(voiceFolder()), ok = memSwitch().set(o); if (ok && voiceWithChats() && was !== memSwitch().on(voiceFolder())) voiceSetTarget(voiceTarget.chat, { seed: false }).catch(() => null); return ok; }
  if (o.kind === "open") {
    voiceOpenChat = String(o.chat || "");
    // (Coder's voice follows the person to the chat they open.)
    if (ONE && voiceOpen && voicePlace() === "coder" && !voiceStarting && voiceOpenChat !== voiceTarget.chat) coderVoiceTarget().catch(() => null);
    return true;
  }
  if (o.kind === "chat") {
    const line = voiceReports.note(o);
    const i = voiceChats.findIndex((c) => c.chat === o.chat);
    if (i >= 0) voiceChats[i] = { ...voiceChats[i], status: String(o.status || ""), title: VL.cleanTitle(String(o.title || voiceChats[i].title)) };
    const before = voiceTarget.title;
    if (o.chat === voiceTarget.chat) voiceTarget = { ...voiceTarget, status: String(o.status || ""), title: VL.cleanTitle(String(o.title || voiceTarget.title)) };
    // (A chat renamed (live, 2026-12-20: "Talking in" kept the old title after Coder renamed the chat): the pill and the
    //  menu get the new title at once, nothing said.)
    if (o.chat === voiceTarget.chat && voiceTarget.title !== before && voiceWithChats()) toVoice("voice:retitle", { chat: voiceTarget.chat, title: voiceTarget.title, chats: voiceChats.slice(0, VL.RECENT_MAX) });
    // (Another chat that needs the person: the line above the bubble, said once. The picked chat's own news: read back now.)
    voiceAlertPush();
    if (line && line.kind !== "alert" && voiceWithChats()) voiceTake().then((xs) => xs.forEach((r) => toVoice("voice:report", r))).catch(() => {});
    return !!line;
  }
  return false;
}));

// ── COMPUTER CONTROL (owner, 2026-12-17; computer.js, computer-run.js, computer-native.js, computer-shot.js, computer-tools.js) ──
// The voice can see the screen and use the mouse and keyboard in the person's apps, as the setting allows (App access: None,
// Limited or Full, kept with the account; the page hands it here). Only the voice since 2026-12-19 (the owner: "Computer use
// (the screen) belongs to the voice only"): a chat's step is refused, computerForChat. One at a time;
// while it works a glowing border and a tag show over everything (computer-overlay.html); the person clicking pauses it (a move alone doesn't, 2026-12-21);
// Esc twice or the tag's Stop stops it.
const hookHub = makeHookHub(() => require("uiohook-napi"));
let compStore = null, compCtl = null, compWin = null, compHelper = null, compNative = null, compWatching = false, compCount = 0, voiceComp = null;
const compCounts = new Map();
const compSet = () => compStore || (compStore = CS.makeSettingsStore(path.join(app.getPath("userData"), "computer.json")));
const isGoFarther = (a) => !!a && (Number(a.pid) === process.pid || /^(go ?farther)$/i.test(String(a.name || "")) || (!app.isPackaged && /^electron$/i.test(String(a.name || ""))));
function compOverlayWin() {
  if (compWin && !compWin.isDestroyed()) return compWin;
  const b = screen.getPrimaryDisplay().bounds;
  compWin = new BrowserWindow(compOverlayOptions(b, path.join(__dirname, "computer-preload.js")));
  floatEverywhere(compWin, { app });
  // (enableLargerThanScreen, 2026-12-18: without it a Mac moves the window down below the menu bar, so the border's bottom
  // edge went off the screen and its top sat under the menu bar; GitHub's real Mac showed it.)
  // (Left out of screenshots, its own and screen sharing's; clicks go through it except on the tag.)
  try { compWin.setContentProtection(true); } catch { /* not on this system */ }
  compWin.setIgnoreMouseEvents(true, { forward: true });
  const wc = compWin.webContents;
  wc.on("will-navigate", (e) => e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  compWin.loadFile(path.join(__dirname, "computer-overlay.html"));
  compWin.on("closed", () => { compWin = null; });
  return compWin;
}
const toComp = (ch, v) => { const w = compOverlayWin(); const go = () => { if (!w.isDestroyed()) w.webContents.send(ch, v); }; if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go); else go(); };
const compOverlay = {
  show(v) { const w = compOverlayWin(); try { w.setBounds(screen.getPrimaryDisplay().bounds); } catch { /* same */ } toComp("computer:show", v); w.showInactive(); compWatch(true); try { if (win && !win.isDestroyed()) win.setContentProtection(true); } catch { /* not here */ } },
  hide() { if (compWin && !compWin.isDestroyed()) { toComp("computer:hide", {}); compWin.hide(); } compWatch(false); try { if (win && !win.isDestroyed()) win.setContentProtection(false); } catch { /* not here */ } },
  countdown(ms, what) { const id = "c" + (++compCount); return new Promise((ok) => { compCounts.set(id, ok); toComp("computer:countdown", { id, ms, what }); setTimeout(() => { if (compCounts.has(id)) { compCounts.delete(id); ok(true); } }, ms + 1500); }); },
  cancelCountdown() { toComp("computer:cancel", {}); for (const [id, ok] of compCounts) { compCounts.delete(id); ok(false); } },
  draw(v) { const b = screen.getPrimaryDisplay().bounds; toComp("computer:draw", { ...v, x: v.x - b.x, y: v.y - b.y }); },
};
/** The hidden window that covers and grids screenshots (computer-shot.js COMPOSE_JS). */
function compCompose(js) {
  if (!compHelper || compHelper.isDestroyed()) { compHelper = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition: "gofarther-computer-compose", offscreen: true } }); compHelper.loadURL("about:blank"); }
  const w = compHelper, run = () => w.webContents.executeJavaScript(js, true);
  return w.webContents.isLoading() ? new Promise((ok, no) => w.webContents.once("did-finish-load", () => run().then(ok, no))) : run();
}
function comp() {
  if (compCtl) return compCtl;
  compNative = makeNative({ platform: process.platform, dir: __dirname, toPhys: (p) => (typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(p) : p), fromPhysRect: (r) => (typeof screen.screenToDipRect === "function" ? screen.screenToDipRect(null, r) : r) });
  compCtl = makeComputer({
    settings: () => compSet().get(),
    native: fakeNative || compNative,
    capture: SF ? SF.makeFakeCapture() : makeCapture({ sources: (o) => desktopCapturer.getSources(o), display: () => { const d = screen.getPrimaryDisplay(); return { id: d.id, bounds: d.bounds }; }, compose: compCompose }),
    // (THE SCREEN FEED's look a few times a second, computer-feed.js: a tiny picture of the screen to tell a change.)
    probe: SF ? null : makeProbe({ sources: (o) => desktopCapturer.getSources(o), display: () => { const d = screen.getPrimaryDisplay(); return { id: d.id }; } }),
    overlay: compOverlay,
    isSelf: isGoFarther,
    // (Every window of Go Farther a person sees, covered in each frame: the main one, a popped-out terminal, a security-key
    // window. Not the overlay or the voice's dark layer: they cover the whole screen and are left out by content protection.)
    selfRects: () => BaseWindow.getAllWindows().filter((w) => !w.isDestroyed() && w !== compWin && w !== voiceWin && w !== compHelper && w.isVisible() && !w.isMinimized()).map((w) => w.getBounds()),
  });
  return compCtl;
}
const screenRunning = () => { const st = screenAgentCtl ? screenAgentCtl.status() : null; return !!st && st.state === "running"; };
const voiceComputer = () => voiceComp || (voiceComp = makeVoiceComputer(comp()));
/** The voice lets go of the computer (the "using your computer" tag and edge go), unless the screen helper's task runs. */
function voiceLetGo() { if (compCtl && !screenRunning()) { try { compCtl.letGo("voice"); } catch { /* let go */ } } }
// ── THE SCREEN HELPER (owner, 2026-12-19; screen-agent.js) ──
// The voice's do_on_screen hands a task on the screen to a helper on Grok 4.7 that sees the screen. Its steps go through the
// same computer control as the voice's own (caller "voice"); its model calls through Coder's Worker with the app's sign-in
// and the desktop credential; its progress and result reach the voice as reports of kind "screen".
// (ITS SIGN-IN IS THE APP'S, stage 2 2026-12-19: account.js, no longer through Coder's page, so it works while Coder is closed.)
const accountAuth = async () => { const token = await account().accessToken(); const ps = account().pageSession(); return token && ps ? { token, proof: ps.proof } : null; };
let screenAgentCtl = null, screenSetStore = null;
const screenSet = () => screenSetStore || (screenSetStore = SA.makeScreenSettings(path.join(app.getPath("userData"), "screen-helper.json")));
const screenAgent = () => screenAgentCtl || (screenAgentCtl = SA.makeScreenAgent({
  comp: comp(),
  voice: voiceComputer(),
  settings: () => screenSet().get(),
  callModel: SF ? SF.makeFakeModel({ log: (m) => console.log("[fake screen] " + m) }) : SA.makeWorkerCall({ server: HOME.replace(/\/+$/, ""), auth: accountAuth, credential: () => loc().credential(), signin: (a) => loc().signin(a) }),
  report: (r) => { if (voiceOpen) toVoice("voice:report", r); },
}));
// (Its model and effort, for the Model tab of Screen control's panel: read and saved by the voice view only.)
ipcMain.handle("voice:screenHelper", voiceOnly(() => SA.screenSettingsView(screenSet().get())));
ipcMain.handle("voice:setScreenHelper", voiceOnly((o) => { const r = screenSet().set({ ...(o.model !== undefined ? { model: String(o.model) } : {}), ...(o.effort !== undefined ? { effort: String(o.effort) } : {}) }); voiceScreenChanged(); return { ...SA.screenSettingsView(r), ...(r.error ? { error: r.error } : {}) }; }));
// (Quitting stops its task: a model call under way is cut off.)
onQuitting(() => {
  if (screenAgentCtl) screenAgentCtl.stop();
  // (Quitting: the computer is let go and the tag and the edge go at once. 2026-12-20.)
  try { if (compCtl) { compCtl.letGo("voice"); const h = compCtl.holder(); if (h) compCtl.letGo(h.who); } compOverlay.hide(); } catch { /* gone */ }
});
// (THE VOICE'S LINE CLOSED, 2026-12-20: hung up, dropped or lost. Nothing is on the computer for it any more.)
ipcMain.on("voice:lineClosed", (e) => { if (fromVoice(e)) voiceLetGo(); });
// (The person's clicks and Esc, watched only while computer control works. A click (any button) takes over; since 2026-12-21
//  a move alone doesn't (owner: "the mouse is too sensitive"), so moves aren't listened to at all.)
const compClick = () => { if (compCtl) compCtl.mouse(NaN, NaN, Date.now(), true); };
const compKey = (e) => { if (compCtl && e && e.keycode === 1) compCtl.escape(Date.now()); };
function compWatch(on) {
  if (on === compWatching) return;
  try {
    const h = hookHub.uIOhook;
    if (on) { h.on("mousedown", compClick); h.on("keydown", compKey); h.start(); }
    else { h.removeListener("mousedown", compClick); h.removeListener("keydown", compKey); h.stop(); }
    compWatching = on;
  } catch { compWatching = false; /* no watcher: the tag's Stop still stops it */ }
}
/**
 * A LOCAL CHAT'S COMPUTER STEP, from its runner (local.js "computer"): REFUSED since 2026-12-19 (the owner: "a Coder chat can't
 * use the screen at all"). A chat's agent has no screen tools any more (container/coder-agent.mjs); an older agent that still
 * asks is told computer control isn't here ("state": not supported, so it offers no tools), and any step, answer or watch is
 * refused. Ending a turn or forgetting a chat still lets go of anything it held.
 */
const CHAT_SCREEN_REFUSED = "Screen control is only for the voice.";
function computerForChat({ chat, op }) {
  if (op === "state") return { mode: "none", apps: [], platform: process.platform, supported: false, chats: false };
  if (op === "forget") { if (compCtl) compCtl.forget(chat); return true; }
  if (op === "endTurn") { if (compCtl) compCtl.endTurn(chat); return true; }
  if (op === "unwatch") return true;
  throw new Error(CHAT_SCREEN_REFUSED);
}
const fromCompWin = (e) => !!compWin && !compWin.isDestroyed() && e.sender === compWin.webContents;
ipcMain.on("computer:stop", (e) => { if (fromCompWin(e) && compCtl) compCtl.stop(); });
ipcMain.on("computer:resume", (e) => { if (fromCompWin(e) && compCtl) compCtl.resume(); });
ipcMain.on("computer:interactive", (e, yes) => { if (fromCompWin(e)) compWin.setIgnoreMouseEvents(!yes, { forward: true }); });
ipcMain.on("computer:countdownDone", (e, o) => { if (!fromCompWin(e) || !o) return; const ok = compCounts.get(String(o.id || "")); if (ok) { compCounts.delete(String(o.id)); ok(o.go === true); } });
// (The page's side: Settings, General, Computer control.)
const macAccess = () => { try { return systemPreferences.isTrustedAccessibilityClient(false); } catch { return false; } };
const macScreen = () => { try { return systemPreferences.getMediaAccessStatus("screen"); } catch { return "unknown"; } };
const compView = () => ({ ...compSet().get(), platform: process.platform, supported: screenSupported(), ...(process.platform === "darwin" ? { access: macAccess(), screen: macScreen() } : {}) });
ipcMain.handle("computer:settings", allowed(() => compView()));
// (SCREEN SETTINGS CHANGED DURING A CALL, 2026-12-20: the voice is told, so an open line gets the fresh tools and instructions at
//  once, without speaking; voice-overlay.js screenChanged. App access, the lists, the screen helper, the permissions.)
const voiceScreenChanged = () => { if (voiceOpen) toVoice("voice:screenChanged", {}); };
const compSave = (o) => { const s = compSet().set(o || {}); if (s.mode === "none" && screenAgentCtl) screenAgentCtl.stop(); if (s.mode === "none" && compCtl) { const h = compCtl.holder(); if (h) compCtl.stop(); } voiceScreenChanged(); return compView(); };
ipcMain.handle("computer:save", allowed((o) => compSave(o)));
// (The stand-in screen's test hooks, 127.0.0.1:9401: tests only, screen-fake.js.)
if (SF) app.whenReady().then(() => SF.startFakeHooks({ comp: () => compCtl, agent: () => screenAgentCtl, native: fakeNative, save: (o) => compSave(o) }));
// THE VOICE VIEW'S SCREEN CONTROL PANEL (2026-12-19; voice-preload.js): App access (None, Limited, Full; the apps; the blocked
// apps), the computer's apps and their real icons (computer-apps.js). Only the voice overlay may ask (voiceOnly). A change made
// there is a patch on what is set (a field left out stays as it was), and the page is told, to keep it with the account.
const appList = makeAppList({ getFileIcon: (p, o) => app.getFileIcon(p, o), running: async () => (comp() && compNative && compNative.supported ? ((await compNative.windows()) || []).map((w) => (w && (w.name || w.app)) || "") : []) });
const COMP_FIELDS = ["mode", "apps", "blocked"];
ipcMain.handle("voice:computerSettings", voiceOnly(() => compView()));
ipcMain.handle("voice:computerSave", voiceOnly((o) => {
  const patch = {};
  for (const k of COMP_FIELDS) if (k in o) patch[k] = o[k];
  const v = compSave({ ...compSet().get(), ...patch });
  try { if (win && !win.isDestroyed()) win.webContents.send("computer:changed", { mode: v.mode, apps: v.apps, blocked: v.blocked, v: v.v }); } catch { /* the page is told next time */ }
  return v;
}));
ipcMain.handle("voice:computerApps", voiceOnly(async () => ({ apps: await appList.list() })));
ipcMain.handle("voice:computerIcon", voiceOnly(async (o) => ({ name: String(o.name || "").slice(0, 80), icon: await appList.icon(String(o.name || "").slice(0, 80)) })));
ipcMain.handle("voice:computerAskAccess", voiceOnly(() => compAskAccess()));
// ("Choose from the Applications folder…" in the + list, 2026-12-19: the system's picker over the voice view; the app's name.)
ipcMain.handle("voice:computerPickApp", voiceOnly(async () => {
  const o = pickAppOptions({ platform: process.platform });
  const r = await (voiceWin && !voiceWin.isDestroyed() ? dialog.showOpenDialog(voiceWin, o) : dialog.showOpenDialog(o)).catch(() => null);
  const name = r && !r.canceled && Array.isArray(r.filePaths) && r.filePaths[0] ? appNameOfPath(r.filePaths[0], process.platform) : "";
  return name ? { name } : { canceled: true };
}));
// (Screen control's Permissions tab, 2026-12-19: where to allow each one. On a Mac Screen Recording and Accessibility are asked
//  first, as Settings' buttons did, so Go Farther is on the list it opens; the microphone too. On Windows the microphone only.)
const PERM_PANES = { screen: "Privacy_ScreenCapture", access: "Privacy_Accessibility", mic: "Privacy_Microphone" };
ipcMain.handle("voice:computerOpenSettings", voiceOnly(async (o) => {
  const which = String((o && o.which) || "");
  if (!PERM_PANES[which]) return false;
  if (process.platform === "darwin") {
    if (which === "screen" && macScreen() !== "granted") { try { await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } }); } catch { /* asked */ } }
    if (which === "access" && !macAccess()) { try { systemPreferences.isTrustedAccessibilityClient(true); } catch { /* asked */ } }
    if (which === "mic") { try { await systemPreferences.askForMediaAccess("microphone"); } catch { /* asked */ } }
    shell.openExternal("x-apple.systempreferences:com.apple.preference.security?" + PERM_PANES[which]);
    voiceScreenChanged();
    return true;
  }
  if (process.platform === "win32" && which === "mic") { shell.openExternal("ms-settings:privacy-microphone"); return true; }
  return false;
}));
// THE VOICE VIEW'S PROFILE (2026-12-19, stage 3; voice-profile.js): the picture, name and email, the plan, the name and the
// photo changed, with the app's own sign-in (account.js), so it works while Coder is closed. Only the voice overlay may ask.
// A change is told to Coder's page, when it is up, so its sidebar shows it. Signing out is the app's: account:signOut.
const VP = require("./voice-profile");
let profileCtl = null;
const profile = () => profileCtl || (profileCtl = VP.makeProfile({ account: account(), server: HOME.replace(/\/+$/, ""), fetchFn: (u, o) => fetch(u, o), nativeImage }));
const profileTold = (r) => { if (r && r.ok && pageReady()) voicePage.ask("profileReload", {}).catch(() => null); return r; };
ipcMain.handle("voice:profile", voiceOnly(() => profile().get()));
ipcMain.handle("voice:profileSetName", voiceOnly(async (o) => profileTold(await profile().setName(String(o.name == null ? "" : o.name).slice(0, 80)))));
ipcMain.handle("voice:profileSetPhoto", voiceOnly(async (o) => profileTold(await profile().setPhoto({ data: String(o.data || ""), type: String(o.type || "") }))));
ipcMain.handle("voice:profileRemovePhoto", voiceOnly(async () => profileTold(await profile().removePhoto())));
// THE VOICE VIEW'S SETTINGS (owner, 2026-12-20; look.js): Appearance (Light, Dark) and Language (the dictation language), moved
// out of Coder's Settings. Chosen in the voice view, kept here and sent to Coder's page at once (voice:look), so its window
// turns dark or light and Space dictation uses the language; a page opened later takes them (voice:pageLook).
const LK = require("./look");
let lookCtl = null;
const look = () => lookCtl || (lookCtl = LK.makeLook({
  file: path.join(app.getPath("userData"), "look.json"),
  ask: () => (pageReady() ? voicePage.ask("look", {}) : null),
  push: (v) => { if (!win || win.isDestroyed()) return false; win.webContents.send("voice:look", v); return true; },
}));
ipcMain.handle("voice:look", voiceOnly(() => look().get()));
ipcMain.handle("voice:setLook", voiceOnly((o) => look().set({ theme: o.theme, language: o.language })));
ipcMain.handle("voice:pageLook", allowed(() => look().saved()));
// THE NEW LAYOUT'S PAGE (one-view.js): the icons, and the one Settings place in Coder's window: Appearance and Language (look.js),
// the profile's two-factor and deletions, and updates. Refused while the layout is off. Only gofarther.dev's own pages (allowed).
const oneOnly = (f) => allowed((o) => { if (!ONE) throw new Error("not allowed"); return f(o === undefined || o === null ? {} : o); });
ipcMain.handle("one:signin", oneOnly((o) => (Object.hasOwn(SIGNIN, String(o.op)) ? signedBy(SIGNIN[o.op])(o) : { error: "Unknown request." })));
// (`start`: the place the page opens in, as the person left it: told, with no window brought to the front.)
ipcMain.handle("one:place", oneOnly((o) => { if (o.start === "assistant" && place === "coder") place = "assistant"; return { place, top: oneTop() }; }));
ipcMain.handle("one:go", oneOnly((to) => { oneGo(String(to || "")); return { place }; }));
// (`dark`: the page's colours now, so the window's own title bar goes with them.)
ipcMain.handle("one:squares", oneOnly((o) => { const x = Number(o.x), y = Number(o.y); if (Number.isFinite(x) && Number.isFinite(y)) oneRect = { x, y, w: Number(o.w) || 0 }; nativeTheme.themeSource = o.dark === true ? "dark" : "light"; return true; }));
ipcMain.handle("one:setLook", oneOnly((o) => look().set({ theme: o.theme, language: o.language })));
ipcMain.handle("one:voice", oneOnly((o) => {
  if (o.op === "start") return coderVoiceStart();
  if (o.op === "stop") coderVoiceStop();
  else if (o.op === "mute" && voiceOpen && voicePlace() === "coder") toVoice("voice:mute", { on: o.on === true });
  else if (o.op === "sample" && voiceOpen && voicePlace() === "coder") toVoice("voice:playSample", { voice: String(o.on || "").slice(0, 40) });
  return { on: voiceOpen && voicePlace() === "coder" };
}));
ipcMain.on("voice:live", (e, v) => { if (fromVoice(e) && voiceOpen && voicePlace() === "coder") voiceToPage({ ...(v && typeof v === "object" ? v : {}), on: true }); });
ipcMain.handle("one:update", oneOnly(() => updateStatus()));
ipcMain.handle("one:updateInstall", oneOnly(() => (upd() ? upd().install() : updateStatus())));
ipcMain.handle("one:twoFactor", oneOnly(() => account().twoFactor.status()));
ipcMain.handle("one:twoFactorEnroll", oneOnly(() => account().twoFactor.enroll()));
ipcMain.handle("one:twoFactorEnable", oneOnly((o) => account().twoFactor.enable(String(o.factorId || "").slice(0, 100), String(o.code || "").slice(0, 20))));
ipcMain.handle("one:twoFactorDisable", oneOnly((o) => account().twoFactor.disable(String(o.code || "").slice(0, 20))));
ipcMain.handle("one:deleteAccount", oneOnly((o) => account().deleteAccount(String(o.confirm || "").slice(0, 20))));
ipcMain.handle("one:wipe", oneOnly(wipeAsk));
// (The first time Limited or Full is chosen on a Mac: the two permissions asked, and their System Settings panes.)
ipcMain.handle("computer:askAccess", allowed(() => compAskAccess()));
async function compAskAccess() {
  if (process.platform === "darwin") {
    try { systemPreferences.isTrustedAccessibilityClient(true); } catch { /* not here */ }
    try { await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } }); } catch { /* asked */ }
  }
  voiceScreenChanged();
  return compView();
}
// (Asked first, 2026-12-18: the Mac lists an app under Screen Recording only once it has tried to record, so the button opened
//  a list without Go Farther on it on the owner's Mac; each unsigned update is a new app to the Mac too.)
ipcMain.handle("computer:openSettings", allowed(async (which) => {
  if (process.platform !== "darwin") return false;
  if (which === "screen") { if (macScreen() !== "granted") { try { await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } }); } catch { /* asked */ } } }
  else if (!macAccess()) { try { systemPreferences.isTrustedAccessibilityClient(true); } catch { /* asked */ } }
  shell.openExternal("x-apple.systempreferences:com.apple.preference.security?" + (which === "screen" ? "Privacy_ScreenCapture" : "Privacy_Accessibility"));
  voiceScreenChanged();
  return true;
}));
app.on("will-quit", () => { try { if (compNative) compNative.stop(); compWatch(false); } catch { /* gone */ } });
