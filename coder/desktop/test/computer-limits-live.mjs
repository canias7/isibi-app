// COMPUTER CONTROL AT ITS LIMITS ON A REAL MAC AND A REAL WINDOWS (2026-12-18). Run by the Mac and Windows test buttons with
// suite "limits" (.github/workflows/test-mac.yml, test-windows.yml). Not part of `npm test`: it moves the real mouse, types on
// the real screen and presses real keys.
//
// It drives the app's own code the way main.js wires it, the safety layer included: computer-run.js's makeComputer with the real
// system helper (computer-native.js → computer-mac.jxa / computer-win.ps1), the real screen feed and frames (computer-feed.js,
// computer-shot.js with its covering window), the real overlay window (computer-overlay.html, its preload and main.js's IPC),
// the real key and mouse watcher (hook-hub.js on uiohook-napi), and a plain caller of makeComputer answering the Limited
// question (once / always / deny, as the voice's allow_app does). (Changed 2026-12-19: only the voice uses the screen. The
// chat's side that was driven here, container/coder-computer.mjs through the runner's channel, is gone, and Plan mode with it.)
// One difference from main.js, said plainly: main.js counts any app named "Electron" as Go Farther itself when it is not
// packaged (a developer's run); here only this process (its pid) and "Go Farther" are, as in the packaged app, so the
// test's own fixture app (a second Electron, another pid) counts as another app.
//
// The fixture app (written to the out folder and started as a second Electron): a text area, a field that refuses paste, Send,
// Delete permanently and Ok buttons, a scroll box, a drag pad, 400 small buttons, and a patch that turns black on request (for
// look's wait). It reports what it gets (keys, values, clicks, scrolls, mouse down and up, in screen points) on its stdout.
// The checker's own tools (not the app's): Electron's clipboard and cursor position, and a person's mouse moves, clicks and Esc presses
// sent by a separate osascript / PowerShell, as a real person's would come.
//
//   node test/computer-limits-live.mjs        (from coder/desktop, after npm ci)
// Out: CCLIM_OUT (default ./cclimits-out): frames (feed-*.jpg), the overlay's look (ui/*.png), log.txt, results.json.
// Exit code 0 only when every check passed. No AI call, no network.
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from "node:fs";
import { spawn, execFile } from "node:child_process";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const DESK = resolve(HERE, "..");
const CODER = resolve(DESK, "..");
const OUT = resolve(process.env.CCLIM_OUT || join(process.cwd(), "cclimits-out"));

if (!process.versions.electron) {
  mkdirSync(OUT, { recursive: true });
  const electron = require("electron");
  const env = { ...process.env, CCLIM_OUT: OUT };
  delete env.ELECTRON_RUN_AS_NODE;
  const c = spawn(electron, [fileURLToPath(import.meta.url)], { cwd: DESK, env, stdio: "inherit", windowsHide: false });
  const killer = setTimeout(() => { console.log("TIMEOUT: Electron ran over 16 minutes"); try { c.kill(); } catch { /* gone */ } }, 960_000);
  c.on("exit", (code) => {
    clearTimeout(killer);
    let res = null; try { res = JSON.parse(readFileSync(join(OUT, "results.json"), "utf8")); } catch { /* none */ }
    if (!res) { console.log("No results.json: Electron exited with " + code + " before finishing."); process.exit(1); }
    const failed = res.checks.filter((c) => !c.ok);
    console.log("\n" + res.checks.length + " checks, " + failed.length + " failed" + (failed.length ? ":\n  - " + failed.map((f) => f.name + " — " + String(f.detail).slice(0, 300)).join("\n  - ") : ""));
    process.exit(failed.length ? 1 : 0);
  });
} else {
  runInElectron();
}

// ── THE FIXTURE APP ──
const FIX_MAIN = String.raw`
const { app, BrowserWindow, ipcMain, Menu } = require("electron");
// (A Mac app's cmd+v, cmd+c, cmd+a and cmd+z go through its Edit menu, as in every real app; no other menu, so F-keys reach the page.)
Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }]) : null);
const out = (o) => { try { process.stdout.write(JSON.stringify(o) + "\n"); } catch {} };
let win;
app.whenReady().then(() => {
  // (No app.setAccessibilitySupportEnabled here: like Slack or VS Code, the page's buttons are exposed only when asked.)
  const b = JSON.parse(process.env.FIX_BOUNDS);
  win = new BrowserWindow({ x: b.x, y: b.y, width: b.width, height: b.height, useContentSize: true, title: "Limits fixture", resizable: false, webPreferences: { nodeIntegration: true, contextIsolation: false, spellcheck: false } });
  win.loadFile(require("path").join(__dirname, "index.html"));
  ipcMain.on("ev", (_e, o) => {
    const cb = win.getContentBounds();
    if (o.ev === "rects") { const r = {}; for (const k in o.rects) { const x = o.rects[k]; r[k] = { x: cb.x + x.x, y: cb.y + x.y, width: x.width, height: x.height }; } out({ ev: "rects", rects: r, content: cb }); return; }
    out(o);
  });
  // (Commands come over a local socket from the test: an Electron app's stdin is not read on Windows.)
  let buf = "";
  const sock = require("net").connect(Number(process.env.FIX_PORT), "127.0.0.1");
  sock.setEncoding("utf8");
  sock.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch { continue; }
    if (m.cmd === "front") { win.show(); win.focus(); try { app.focus({ steal: true }); } catch {} out({ ev: "fronted" }); }
    else if (m.cmd === "quit") app.exit(0);
    else win.webContents.send("cmd", m); } });
  win.webContents.on("did-finish-load", () => out({ ev: "ready", content: win.getContentBounds() }));
});
`;
const FIX_HTML = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Limits fixture</title><style>
body{margin:0;font:13px sans-serif;background:#fff;width:880px;height:540px;overflow:hidden;position:relative}
.a{position:absolute}
#many button{width:38px;height:16px;font-size:9px;padding:0;margin:1px}
</style></head><body>
<textarea id="t" class="a" aria-label="Notes field" style="left:10px;top:10px;width:420px;height:120px"></textarea>
<input id="np" class="a" aria-label="No paste field" style="left:450px;top:10px;width:300px">
<button id="send" class="a" style="left:450px;top:50px;width:80px">Send</button>
<button id="del" class="a" style="left:540px;top:50px;width:140px">Delete permanently</button>
<button id="ok" class="a" style="left:690px;top:50px;width:60px">Ok</button>
<div id="sc" class="a" style="left:10px;top:150px;width:300px;height:180px;overflow:scroll"><div style="width:4000px;height:12000px;background:repeating-linear-gradient(45deg,#cde 0 20px,#fff 20px 40px)"></div></div>
<div id="pad" class="a" style="left:330px;top:150px;width:420px;height:180px;background:#e8ecff"></div>
<div id="flash" class="a" style="left:770px;top:150px;width:100px;height:180px;background:#fff"></div>
<div id="many" class="a" style="left:10px;top:345px;width:860px;height:185px;overflow:hidden"></div>
<script>
const { ipcRenderer } = require("electron");
const send = (o) => ipcRenderer.send("ev", o);
const many = document.getElementById("many");
for (let i = 1; i <= 400; i++) { const b = document.createElement("button"); b.textContent = "b" + i; b.id = "b" + i; many.appendChild(b); }
const tgt = (e) => (e.target && (e.target.id || e.target.tagName)) || "";
document.addEventListener("keydown", (e) => send({ ev: "key", key: e.key, code: e.code, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey, shift: e.shiftKey, target: tgt(e) }), true);
for (const id of ["t", "np"]) document.getElementById(id).addEventListener("input", (e) => send({ ev: "value", id, value: e.target.value }));
document.getElementById("np").addEventListener("paste", (e) => { e.preventDefault(); send({ ev: "pasteBlocked" }); });
for (const t of ["click", "dblclick", "contextmenu"]) document.addEventListener(t, (e) => { if (t === "contextmenu") e.preventDefault(); send({ ev: t, target: tgt(e), x: e.screenX, y: e.screenY, shift: e.shiftKey, button: e.button, detail: e.detail }); }, true);
document.addEventListener("mousedown", (e) => send({ ev: "down", target: tgt(e), x: e.screenX, y: e.screenY }), true);
window.addEventListener("mouseup", (e) => send({ ev: "up", target: tgt(e), x: e.screenX, y: e.screenY }), true);
let st = null;
document.getElementById("sc").addEventListener("scroll", (e) => { clearTimeout(st); st = setTimeout(() => send({ ev: "scroll", top: e.target.scrollTop, left: e.target.scrollLeft }), 150); });
function rects() { const r = {}; for (const id of ["t", "np", "send", "del", "ok", "sc", "pad", "flash", "many", "b1", "b400"]) { const b = document.getElementById(id).getBoundingClientRect(); r[id] = { x: b.x, y: b.y, width: b.width, height: b.height }; } send({ ev: "rects", rects: r }); }
ipcRenderer.on("cmd", (_e, m) => {
  if (m.cmd === "rects") rects();
  else if (m.cmd === "flash") setTimeout(() => { document.getElementById("flash").style.background = m.color || "#000"; send({ ev: "flashed" }); }, m.ms || 0);
  else if (m.cmd === "set") { const el = document.getElementById(m.id); el.value = m.value; send({ ev: "value", id: m.id, value: el.value }); }
  else if (m.cmd === "focus") { const el = document.getElementById(m.id); el.focus(); if (m.end && el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); send({ ev: "focused", id: m.id }); }
  else if (m.cmd === "scrollreset") { const s = document.getElementById("sc"); s.scrollTop = 0; s.scrollLeft = 0; send({ ev: "scroll", top: 0, left: 0 }); }
});
</script></body></html>`;

function runInElectron() {
  const { app, screen, desktopCapturer, systemPreferences, BrowserWindow, ipcMain, clipboard, nativeImage } = require("electron");
  const C = require("../computer.js");
  const { makeComputer } = require("../computer-run.js");
  const { makeNative } = require("../computer-native.js");
  const { makeCapture, makeProbe } = require("../computer-shot.js");
  const { makeHookHub } = require("../hook-hub.js");
  const MAC = process.platform === "darwin", WIN = process.platform === "win32";
  const MOD = MAC ? "cmd" : "ctrl";
  const UI = join(OUT, "ui");
  mkdirSync(UI, { recursive: true });
  const LOG = join(OUT, "log.txt");
  writeFileSync(LOG, "");
  const checks = [];
  const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); appendFileSync(LOG, s + "\n"); try { process.stdout.write(s + "\n"); } catch { /* none */ } };
  const check = (name, ok, detail = "") => { checks.push({ name, ok: !!ok, detail: typeof detail === "string" ? detail : JSON.stringify(detail) }); log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + (typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700) : "")); return !!ok; };
  const note = (s) => log("NOTE " + s);
  /** A limit of the app found and reported, not fixed here: logged and kept in results.json, but it doesn't fail the run. */
  const known = [];
  const knownLimit = (name, ok, detail, why) => { if (ok) return check(name, true, detail); known.push({ name, detail, why }); log("KNOWN-LIMIT " + name + " — " + why + " — " + String(detail).slice(0, 300)); return false; };
  const uiIssues = [];
  const uiIssue = (s) => { uiIssues.push(s); log("UI-ISSUE " + s); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const save = () => writeFileSync(join(OUT, "results.json"), JSON.stringify({ platform: process.platform, checks, knownLimits: known, uiIssues }, null, 2));
  const sh = (file, args, opts = {}) => new Promise((ok) => execFile(file, args, { timeout: 30_000, windowsHide: true, ...opts }, (err, stdout, stderr) => ok({ code: err ? (err.code ?? 1) : 0, out: String(stdout || ""), err: String(stderr || "").slice(0, 600) })));
  const jxa = (code) => sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", code]);
  const ps = (code) => sh(join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(code, "utf16le").toString("base64")]);
  const time = async (fn) => { const t = Date.now(); const v = await fn(); return [v, Date.now() - t]; };

  // ── THE PERSON (the checker): a real mouse move and real Esc presses, from outside the app, as a person's would come ──
  const WINPS_INPUT = `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class P { [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e); }';`;
  async function personMoves() {
    if (MAC) return jxa('ObjC.import("CoreGraphics"); ObjC.import("Cocoa"); var h = $.NSScreen.screens.objectAtIndex(0).frame.size.height; var p = $.NSEvent.mouseLocation; for (var i = 1; i <= 6; i++) { var e = $.CGEventCreateMouseEvent(null, 5, $.CGPointMake(p.x + 15 * i, h - p.y + 10 * i), 0); $.CGEventPost(0, e); delay(0.04); } "ok"');
    return ps(WINPS_INPUT + " for ($i = 0; $i -lt 6; $i++) { [P]::mouse_event(1, 15, 10, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40 }; 'ok'");
  }
  /** The person's hand: moves onto a point in small steps, rests, then clicks (screen points). */
  async function personClick(x, y, scale, B) {
    // (From 80 points below, well off the tag, up onto the point in 8 steps: the way a hand comes to a button.)
    if (MAC) return jxa('ObjC.import("CoreGraphics"); var x = ' + x + ', y = ' + y + '; for (var i = 8; i >= 0; i--) { $.CGEventPost(0, $.CGEventCreateMouseEvent(null, 5, $.CGPointMake(x, y + 10 * i), 0)); delay(0.04); } delay(0.35); $.CGEventPost(0, $.CGEventCreateMouseEvent(null, 1, $.CGPointMake(x, y), 0)); $.CGEventPost(0, $.CGEventCreateMouseEvent(null, 2, $.CGPointMake(x, y), 0)); "ok"');
    // (Windows: real input events at exact places, MOUSEEVENTF_MOVE | ABSOLUTE over the primary screen in 0..65535.)
    const PW = Math.round(B.width * scale), PH = Math.round(B.height * scale);
    const nx = (v) => Math.round((v * 65535) / (PW - 1)), ny = (v) => Math.round((v * 65535) / (PH - 1));
    const px = Math.round((x - B.x) * scale), py = Math.round((y - B.y) * scale);
    const steps = Array.from({ length: 9 }, (_, i) => "[P]::mouse_event(0x8001, " + nx(px) + ", " + ny(py + Math.round((8 - i) * 10 * scale)) + ", 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40").join("; ");
    return ps(WINPS_INPUT + " $ProgressPreference = 'SilentlyContinue'; " + steps + "; Start-Sleep -Milliseconds 350; [P]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [P]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); 'ok'");
  }
  async function personEsc(times, gapMs) {
    if (MAC) return jxa('ObjC.import("CoreGraphics"); for (var i = 0; i < ' + times + '; i++) { $.CGEventPost(0, $.CGEventCreateKeyboardEvent(null, 53, true)); $.CGEventPost(0, $.CGEventCreateKeyboardEvent(null, 53, false)); delay(' + gapMs / 1000 + '); } "ok"');
    return ps(WINPS_INPUT + " for ($i = 0; $i -lt " + times + "; $i++) { [P]::keybd_event(0x1B, 0, 0, [UIntPtr]::Zero); [P]::keybd_event(0x1B, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds " + gapMs + " }; 'ok'");
  }

  app.disableHardwareAcceleration();
  app.on("window-all-closed", () => { /* keep running */ });
  app.whenReady().then(async () => {
    let fix = null, native = null, fcmdQuit = () => {};
    const timer = setTimeout(() => { check("finished within 15 minutes", false); save(); app.exit(1); }, 900_000);
    try {
      const d = screen.getPrimaryDisplay();
      const B = d.bounds;
      log("platform", process.platform, process.arch, "Electron", process.versions.electron, "display", { bounds: B, workArea: d.workArea, scale: d.scaleFactor });
      if (MAC) log("PERMISSIONS: accessibility", systemPreferences.isTrustedAccessibilityClient(false), "screen", systemPreferences.getMediaAccessStatus("screen"));

      // ── main.js's wiring, copied: the overlay window, its IPC, the covering helper, the watcher, the setting ──
      let settingsNow = { mode: "none", apps: [] };
      const setMode = (mode, apps = []) => { settingsNow = C.cleanSettings({ mode, apps }); };
      // Coder's own window (the app's main window), where main.js has `win`.
      const fixW = Math.min(880, B.width - 40), fixH = 540;
      const fixAt = { x: B.x + 20, y: d.workArea.y + 40, width: fixW, height: fixH };
      const roomBelow = B.y + B.height - (fixAt.y + fixH + 40), roomRight = B.x + B.width - (fixAt.x + fixW) - 30;
      const selfAt = roomRight >= 90 ? { x: fixAt.x + fixW + 12, y: fixAt.y, width: Math.min(300, roomRight), height: 220 } : { x: B.x + 30, y: fixAt.y + fixH + 40, width: 360, height: Math.max(80, Math.min(160, roomBelow - 20)) };
      const win = new BrowserWindow({ ...selfAt, title: "Go Farther", show: true, backgroundColor: "#ff00ff", webPreferences: { sandbox: true } });
      win.loadURL("data:text/html,<body style='margin:0;background:%23ff00ff;color:%23fff;font:20px sans-serif'>Go Farther (Coder's own window)</body>");
      let compWin = null, compHelper = null, compWatching = false, compCount = 0;
      const compCounts = new Map();
      const hookHub = makeHookHub(() => require("uiohook-napi"));
      function compOverlayWin() {
        if (compWin && !compWin.isDestroyed()) return compWin;
        compWin = new BrowserWindow({ ...B, show: false, frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false, enableLargerThanScreen: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true, title: "Go Farther computer control",
          webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload: join(DESK, "computer-preload.js"), partition: "gofarther-computer", spellcheck: false } });
        try { compWin.setAlwaysOnTop(true, "screen-saver"); compWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch { /* not here */ }
        try { compWin.setContentProtection(true); } catch { /* not here */ }
        compWin.setIgnoreMouseEvents(true, { forward: true });
        compWin.loadFile(join(DESK, "computer-overlay.html"));
        compWin.on("closed", () => { compWin = null; });
        return compWin;
      }
      const toComp = (ch, v) => { const w = compOverlayWin(); const go = () => { if (!w.isDestroyed()) w.webContents.send(ch, v); }; if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go); else go(); };
      const overlayLog = [];
      const compOverlay = {
        show(v) { overlayLog.push(["show", v]); const w = compOverlayWin(); try { w.setBounds(screen.getPrimaryDisplay().bounds); } catch { /* same */ } toComp("computer:show", v); w.showInactive(); compWatch(true); try { win.setContentProtection(true); } catch { /* not here */ } },
        hide() { overlayLog.push(["hide"]); if (compWin && !compWin.isDestroyed()) { toComp("computer:hide", {}); compWin.hide(); } compWatch(false); try { win.setContentProtection(false); } catch { /* not here */ } },
        countdown(ms, what) { const id = "c" + (++compCount); overlayLog.push(["countdown", ms, what]); return new Promise((ok) => { compCounts.set(id, ok); toComp("computer:countdown", { id, ms, what }); setTimeout(() => { if (compCounts.has(id)) { compCounts.delete(id); ok(true); } }, ms + 1500); }); },
        cancelCountdown() { toComp("computer:cancel", {}); for (const [id, ok] of compCounts) { compCounts.delete(id); ok(false); } },
        draw(v) { const b = screen.getPrimaryDisplay().bounds; toComp("computer:draw", { ...v, x: v.x - b.x, y: v.y - b.y }); },
      };
      function compCompose(js) {
        if (!compHelper || compHelper.isDestroyed()) { compHelper = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition: "gofarther-computer-compose", offscreen: true } }); compHelper.loadURL("about:blank"); }
        const w = compHelper, run = () => w.webContents.executeJavaScript(js, true);
        return w.webContents.isLoading() ? new Promise((ok, no) => w.webContents.once("did-finish-load", () => run().then(ok, no))) : run();
      }
      const raw = makeNative({ platform: process.platform, dir: DESK, toPhys: (p) => (typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(p) : p), fromPhysRect: (r) => (typeof screen.screenToDipRect === "function" ? screen.screenToDipRect(null, r) : r) });
      // (Every step the helper is asked to do, counted: a refusal must leave this unchanged.)
      const did = [];
      native = { ...raw };
      for (const k of ["click", "type", "key", "scroll", "drag", "openApp"]) native[k] = (...a) => { did.push([k, ...a]); return raw[k](...a); };
      const isSelf = (a) => !!a && (Number(a.pid) === process.pid || /^(go ?farther)$/i.test(String(a.name || "")));
      const capture = makeCapture({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id, bounds: x.bounds }; }, compose: compCompose });
      const probe = makeProbe({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id }; } });
      const comp = makeComputer({ settings: () => settingsNow, native, capture, probe, overlay: compOverlay, isSelf, selfRects: () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w !== compWin && w !== compHelper && w.isVisible() && !w.isMinimized()).map((w) => w.getBounds()) });
      let hookSeen = { move: 0, click: 0, key: 0, esc: 0 };
      const compMove = (e) => { hookSeen.move++; if (!e) return; const p = WIN && typeof screen.screenToDipPoint === "function" ? screen.screenToDipPoint({ x: e.x, y: e.y }) : { x: e.x, y: e.y }; comp.mouse(p.x, p.y, Date.now(), false); };
      const compClick = () => { hookSeen.click++; comp.mouse(NaN, NaN, Date.now(), true); };
      const compKey = (e) => { hookSeen.key++; if (e && e.keycode === 1) { hookSeen.esc++; comp.escape(Date.now()); } };
      let hookError = "";
      function compWatch(on) {
        if (on === compWatching) return;
        try {
          const h = hookHub.uIOhook;
          if (on) { h.on("mousemove", compMove); h.on("mousedown", compClick); h.on("keydown", compKey); h.start(); }
          else { h.removeListener("mousemove", compMove); h.removeListener("mousedown", compClick); h.removeListener("keydown", compKey); h.stop(); }
          compWatching = on;
        } catch (e) { compWatching = false; hookError = String((e && e.message) || e); }
      }
      ipcMain.on("computer:stop", (e) => { if (compWin && e.sender === compWin.webContents) { overlayLog.push(["ipc-stop"]); comp.stop(); } });
      ipcMain.on("computer:resume", (e) => { if (compWin && e.sender === compWin.webContents) { overlayLog.push(["ipc-resume"]); comp.resume(); } });
      ipcMain.on("computer:interactive", (e, yes) => { if (compWin && e.sender === compWin.webContents) { overlayLog.push(["interactive", yes]); compWin.setIgnoreMouseEvents(!yes, { forward: true }); } });
      ipcMain.on("computer:countdownDone", (e, o) => { if (!compWin || e.sender !== compWin.webContents || !o) return; overlayLog.push(["countdownDone", o.go]); const ok = compCounts.get(String(o.id || "")); if (ok) { compCounts.delete(String(o.id)); ok(o.go === true); } });
      // (A pause nobody asked for: the app's own clicks taken for the person's. Logged, resumed, the step tried once more,
      // and a check at the end fails if any happened, so the rest of the run still tests what it should.)
      const unexpectedPauses = [];
      let expectPause = false;
      async function guarded(who, name, args, ctx) {
        let r = await comp.act(who, name, args, ctx);
        if (!expectPause && r && !r.ok && /took over the mouse/.test(String(r.error || ""))) {
          unexpectedPauses.push({ who, name, at: Date.now(), paused: comp.paused(), lastSteps: did.slice(-3).map((x) => x[0]) });
          log("UNEXPECTED PAUSE before", name, comp.paused());
          comp.resume(); r = await comp.act(who, name, args, ctx);
        }
        return r;
      }
      // A PLAIN CALLER of makeComputer, as the voice's computer-tools.js is (changed 2026-12-19: only the voice uses the screen;
      // the chat's path that stood here is gone): the Limited question's answer, "yes" (once), "always" (for this caller until
      // it lets go) or "no", or null (no one answered); a "yes" or "always" is granted and the step done again.
      const asked = [];
      async function call(who, name, args = {}, { answer = null } = {}) {
        let r = await guarded(who, name, args, { label: "Limits caller" });
        if (r && r.ask) {
          asked.push(r.ask.app);
          if (!answer) return { failed: true, text: "Not done: " + String(r.ask.question || "") + " No one answered, so the app was not used." };
          if (answer === "no") return { failed: true, no: true, text: "The person said no: don't use " + String(r.ask.app) };
          comp.grant(who, r.ask.app, answer === "always" ? "chat" : "once");
          r = await guarded(who, name, args, { label: "Limits caller" });
        }
        if (!r || typeof r !== "object") return { failed: true, text: "error: no answer" };
        return { failed: !r.ok, text: String(r.text || r.error || (r.ok ? "ok" : "not done")), ...(r.image ? { image: r.image } : {}) };
      }
      const endTurn = (who) => comp.endTurn(who);
      const act = (name, args = {}, who = "lim", label = "Limits chat") => guarded(who, name, args, { label });

      // ── frames and pictures ──
      const bitmapOf = (f) => { const img = nativeImage.createFromBuffer(Buffer.from(f.data, "base64")); return { bmp: img.toBitmap(), size: img.getSize() }; };
      /** The mean colour of a frame's area (frame pixels), as [r, g, b]. */
      const meanRGB = (f, r) => { const { bmp, size } = bitmapOf(f); let n = 0, R = 0, G = 0, Bl = 0; const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y)), x1 = Math.min(size.width, Math.round(r.x + r.width)), y1 = Math.min(size.height, Math.round(r.y + r.height)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * size.width + x) * 4; Bl += bmp[i]; G += bmp[i + 1]; R += bmp[i + 2]; n++; } return n ? [R / n, G / n, Bl / n].map((v) => Math.round(v)) : null; };
      const isGrey = (c) => !!c && c.every((v) => Math.abs(v - 138) <= 14);
      const rgbDiff = (a, b) => (a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : 999);
      const saveFrame = (name, f) => { if (f && f.data) { writeFileSync(join(OUT, name), Buffer.from(f.data, "base64")); log("saved", name, f.width + "x" + f.height); } };
      /** The whole screen at full size, overlay included (its protection lifted for this picture only): what the person sees. */
      async function personSees(name) {
        const w = compWin && !compWin.isDestroyed() ? compWin : null;
        if (w) { try { w.setContentProtection(false); } catch { /* not here */ } }
        await sleep(450);
        const physW = Math.round(B.width * d.scaleFactor), physH = Math.round(B.height * d.scaleFactor);
        const list = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: physW, height: physH } });
        const src = list.find((s) => String(s.display_id) === String(d.id)) || list[0];
        if (w) { try { w.setContentProtection(true); } catch { /* not here */ } }
        if (!src) return null;
        writeFileSync(join(UI, name + ".png"), src.thumbnail.toPNG());
        log("saved ui/" + name + ".png");
        return src.thumbnail;
      }
      /** The overlay's own measures: the tag, its text, the buttons, the line of chats waiting, marks. */
      const overlayState = () => (compWin && !compWin.isDestroyed() ? compWin.webContents.executeJavaScript(`(() => { const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), shown: b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !e.hidden && Number(cs.opacity) > 0 }; };
        const t = document.getElementById('txt'); const edge = getComputedStyle(document.querySelector('.edge'));
        return { tag: r('tag'), txt: r('txt'), stop: r('stop'), resume: r('resume'), wait: r('wait'), text: document.getElementById('tag').innerText.replace(/\\s+/g, ' ').trim(), waitText: document.getElementById('wait').textContent, cut: t.scrollWidth > t.clientWidth + 1, vw: innerWidth, vh: innerHeight, on: document.body.classList.contains('on'), paused: document.body.classList.contains('paused'), edgeOpacity: edge.opacity, edgeBorder: edge.borderTopWidth + ' ' + edge.borderTopColor,
          marks: [...document.querySelectorAll('.mark')].map((m) => { const b = m.getBoundingClientRect(); return { cls: m.className, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), label: m.innerText }; }) }; })()`) : Promise.resolve(null));
      // (What the overlay page itself gets from the mouse, to tell a click that never reached it from one it ignored.)
      const armOverlayLog = () => compWin.webContents.executeJavaScript("window.__ev = []; if (!window.__armed) { window.__armed = true; for (const t of ['mouseenter', 'mousemove', 'mousedown', 'mouseup', 'click']) document.addEventListener(t, (e) => { if (t === 'mousemove' && window.__ev.length && window.__ev[window.__ev.length - 1].t === 'mousemove') return; window.__ev.push({ t, x: e.clientX, y: e.clientY, on: (e.target && (e.target.id || e.target.className || e.target.tagName)) || '' }); }, true); } true").catch(() => false);
      const overlayEvents = () => compWin.webContents.executeJavaScript("JSON.stringify((window.__ev || []).slice(-12))").catch((e) => String(e));
      const inView = (r, vw, vh) => r && r.x >= 0 && r.y >= 0 && r.x + r.w <= vw && r.y + r.h <= vh;
      const overlaps = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.w && a.y < b.y + b.height && b.y < a.y + a.h;
      async function judgeTag(state, label) {
        const s = await overlayState();
        log("overlay (" + state + ")", s);
        if (!s) return check("overlay " + state + ": the overlay window answers", false);
        check("overlay " + state + ": the border is on and the tag shows, whole, on the screen", s.on && s.tag && s.tag.shown && inView(s.tag, s.vw, s.vh), JSON.stringify({ on: s.on, tag: s.tag, vw: s.vw, vh: s.vh }));
        check("overlay " + state + ": Stop shows inside the tag", s.stop && s.stop.shown && s.stop.x >= s.tag.x && s.stop.x + s.stop.w <= s.tag.x + s.tag.w + 1, JSON.stringify(s.stop));
        if (label) check("overlay " + state + ": the tag says " + JSON.stringify(label), s.text.includes(label), s.text);
        if (s.cut) uiIssue(process.platform + ", " + state + ": the tag's text is cut off (ellipsis): " + JSON.stringify(s.text) + " (ui/" + state + ".png)");
        // (Where the tag really is on the screen: the overlay window's own place plus the tag's place in it.)
        const ob = compWin.getBounds();
        const tagS = { ...s.tag, x: ob.x - B.x + s.tag.x, y: ob.y - B.y + s.tag.y };
        const menuBar = MAC ? { x: 0, y: 0, width: B.width, height: d.workArea.y - B.y } : null;
        if (menuBar && menuBar.height > 0 && overlaps(tagS, menuBar)) uiIssue("mac, " + state + ": the tag (screen y " + tagS.y + "–" + (tagS.y + tagS.h) + ") covers the middle of the menu bar (0–" + menuBar.height + ") (ui/" + state + ".png)");
        const fr = { x: fixAt.x - B.x, y: fixAt.y - B.y - 30, width: fixW, height: fixH + 30 };
        if (overlaps(tagS, fr)) note(state + ": the tag sits over the app's window (title bar or content) at its top middle");
        return s;
      }

      // ── the fixture app ──
      const fixDir = join(OUT, "fixture");
      mkdirSync(fixDir, { recursive: true });
      writeFileSync(join(fixDir, "package.json"), JSON.stringify({ name: "cclimits-fixture", main: "main.js" }));
      writeFileSync(join(fixDir, "main.js"), FIX_MAIN);
      writeFileSync(join(fixDir, "index.html"), FIX_HTML);
      const evs = [];
      let fsock = null;
      const net = require("node:net");
      const srv = net.createServer((c) => { fsock = c; });
      await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
      const fenv = { ...process.env, FIX_BOUNDS: JSON.stringify(fixAt), FIX_PORT: String(srv.address().port) };
      delete fenv.ELECTRON_RUN_AS_NODE;
      fix = spawn(process.execPath, [fixDir], { env: fenv, stdio: ["pipe", "pipe", "pipe"], windowsHide: false });
      let fbuf = "";
      fix.stdout.setEncoding("utf8");
      fix.stdout.on("data", (x) => { fbuf += x; let i; while ((i = fbuf.indexOf("\n")) >= 0) { const l = fbuf.slice(0, i); fbuf = fbuf.slice(i + 1); try { evs.push({ ...JSON.parse(l), at: Date.now() }); } catch { /* chatter */ } } });
      fix.stderr.on("data", () => { /* Chromium's chatter */ });
      const fcmd = (o) => { if (fsock) fsock.write(JSON.stringify(o) + "\n"); else log("fixture not connected for", o); };
      fcmdQuit = () => fcmd({ cmd: "quit" });
      const mark = () => evs.length;
      async function waitEv(pred, ms = 3000, from = 0) { const t = Date.now(); while (Date.now() - t < ms) { const e = evs.slice(from).find(pred); if (e) return e; await sleep(50); } return null; }
      const since = (from, pred = () => true) => evs.slice(from).filter(pred);
      const ready = await waitEv((e) => e.ev === "ready", 20000);
      for (let i = 0; i < 40 && !fsock; i++) await sleep(100);
      check("the fixture app is connected to the test", !!fsock, "");
      if (!check("the fixture app started", !!ready, JSON.stringify(ready))) throw new Error("no fixture");
      await sleep(800);
      let m0 = mark(); fcmd({ cmd: "rects" });
      const R0 = (await waitEv((e) => e.ev === "rects", 4000, m0)).rects;
      log("fixture rects (screen points)", R0);
      const mid = (r) => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
      const front = async () => { const m = mark(); fcmd({ cmd: "front" }); await waitEv((e) => e.ev === "fronted", 3000, m); await sleep(300); };
      await front();

      // ═════ SETTING: NONE refuses everything ═════
      setMode("none");
      {
        const before = did.length;
        const tools = [["look", {}], ["list_elements", {}], ["click", { x: 5, y: 5 }], ["double_click", { x: 5, y: 5 }], ["right_click", { x: 5, y: 5 }], ["type", { text: "x" }], ["key", { keys: "Return" }], ["scroll", { direction: "down" }], ["drag", { x: 1, y: 1, to_x: 9, to_y: 9 }], ["open_app", { name: "Calculator" }], ["show_on_screen", { x: 5, y: 5 }]];
        const out = [];
        for (const [n, a] of tools) out.push([n, await call("none", n, a)]);
        check("None: all 11 tools are refused with \"App access is set to None\"", out.every(([, r]) => r.failed && /App access is set to None/.test(r.text)), out.filter(([, r]) => !/App access is set to None/.test(r.text)).map(([n, r]) => n + ": " + r.text).join(" | "));
        check("None: the helper did nothing and nothing holds the computer", did.length === before && !comp.holder(), "steps " + (did.length - before));
        check("None: nothing was asked", asked.length === 0, JSON.stringify(asked));
      }

      // ═════ FULL: look, the frame's covers, the overlay kept out of frames, quiet and waiting looks, the grid ═════
      setMode("full");
      const before0 = await capture({ mask: [] }); // the screen with no one holding (no overlay)
      saveFrame("feed-0-no-overlay.jpg", before0);
      const lk = await act("look", {});
      check("look: the first look gives a frame", lk.ok && lk.image && lk.image.width > 0, lk.text);
      const shot = lk.image;
      const toV = (p) => C.toShot(p.x, p.y, shot, shot.bounds);
      const clampS = (p) => ({ x: Math.min(B.x + B.width - 1, Math.max(B.x, p.x)), y: Math.min(B.y + B.height - 1, Math.max(B.y, p.y)) });
      const V = (r) => { const a = toV(clampS({ x: r.x, y: r.y })), b = toV(clampS({ x: r.x + r.width - 1, y: r.y + r.height - 1 })); return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; };
      saveFrame("feed-1-first-look.jpg", lk.image);
      const fsz = C.shotSize(B.width, B.height);
      check("look: the frame is the app's size for this screen (fits 1372x887, aspect kept)", lk.image.width === fsz.width && lk.image.height === fsz.height, lk.image.width + "x" + lk.image.height + " vs " + fsz.width + "x" + fsz.height);
      await sleep(400);
      const ov1 = await judgeTag("tag-working", "Limits chat");
      const ob = compWin.getBounds();
      check("overlay: its window covers exactly the whole screen (the border on all four edges)", ob.x === B.x && ob.y === B.y && ob.width === B.width && ob.height === B.height, JSON.stringify({ window: ob, screen: B }));
      await personSees("tag-working");
      // (Go Farther's own window covered in grey; the fixture not.)
      const selfV = V(win.getBounds());
      const selfIn = { x: selfV.x + 10, y: selfV.y + 30, width: Math.max(4, selfV.width - 20), height: Math.max(4, selfV.height - 40) };
      check("frames: Go Farther's own window is covered in grey", isGrey(meanRGB(lk.image, selfIn)), JSON.stringify({ at: selfIn, rgb: meanRGB(lk.image, selfIn) }));
      const padV = V(R0.pad);
      const padRGB = meanRGB(lk.image, { x: padV.x + 5, y: padV.y + 5, width: padV.width - 10, height: padV.height - 10 });
      check("frames: the other app (the fixture's pad) is not covered", padRGB && !isGrey(padRGB) && padRGB[2] > 200, JSON.stringify(padRGB));
      // (The overlay's border and tag are left out of the frame: its edges and top middle look as with no overlay.)
      const strips = [{ x: 0, y: Math.round(shot.height / 2) - 40, width: 4, height: 80 }, { x: shot.width - 4, y: Math.round(shot.height / 2) - 40, width: 4, height: 80 }, { x: Math.round(shot.width / 2) - 100, y: 2, width: 200, height: 20 }];
      const leak = strips.map((s) => rgbDiff(meanRGB(before0, s), meanRGB(lk.image, s)));
      check("frames: the glowing border and the tag are not in the feed's frame", leak.every((x) => x <= 25), JSON.stringify({ diffs: leak, noOverlay: strips.map((s) => meanRGB(before0, s)), withOverlay: strips.map((s) => meanRGB(lk.image, s)) }));
      const seen = await personSees("tag-working-person");
      if (seen) {
        const k = seen.getSize().width / shot.width;
        const shrunk = seen.resize({ width: shot.width, height: shot.height });
        const fake = { data: shrunk.toJPEG(90).toString("base64") };
        const show = strips.map((s) => rgbDiff(meanRGB(before0, s), meanRGB(fake, s)));
        check("the overlay is really on the screen for the person (the same strips differ when its protection is lifted)", show.some((x) => x > 25), JSON.stringify({ diffs: show, scale: k }));
      }
      // (A quiet screen: the next look says it hasn't changed. One look first, after the person's view above lifted the
      // overlay's protection for a moment.)
      await sleep(600);
      await act("look", {});
      await sleep(900);
      const q = await act("look", {});
      check("look: a quiet screen says \"hasn't changed\" (no frame)", q.ok && !q.image && /hasn't changed/.test(q.text), q.text + (q.image ? " (a frame came: the screen moved by " + comp.feed.seq() + ")" : ""));
      // (seconds: the change comes after 2 s.)
      let m = mark();
      fcmd({ cmd: "flash", ms: 2000, color: "#000" });
      const [w1, t1] = await time(() => act("look", { seconds: 10 }));
      check("look seconds 10: waits for the change and comes back when it comes (about 2 s)", w1.ok && /^The screen changed\./.test(w1.text) && w1.image && t1 >= 1500 && t1 < 7000, Math.round(t1) + " ms: " + w1.text.slice(0, 120));
      saveFrame("feed-2-after-change.jpg", w1.image);
      // (seconds past the max: waits 30 s, not more, on a quiet screen.)
      await sleep(500); await act("look", {});
      const [w2, t2] = await time(() => act("look", { seconds: 100 }));
      check("look seconds 100: waits at most 30 s on a quiet screen and says nothing changed", w2.ok && /Nothing changed in 30 s/.test(w2.text) && t2 >= 29000 && t2 < 36000, Math.round(t2) + " ms: " + w2.text.slice(0, 120));
      fcmd({ cmd: "flash", ms: 0, color: "#fff" });
      await sleep(500);
      const g = await act("look", { grid: true });
      check("look grid: a frame comes with the grid drawn on it", g.ok && g.image && /Grid lines every 100 pixels/.test(g.text), g.text.slice(0, 160));
      saveFrame("feed-3-grid.jpg", g.image);
      if (g.image) {
        const line = meanRGB(g.image, { x: 99, y: 200, width: 2, height: 200 }), next = meanRGB(g.image, { x: 104, y: 200, width: 2, height: 200 });
        check("look grid: the line at x 100 is drawn (reddish against its neighbours)", line && next && line[0] - line[2] > next[0] - next[2] + 15, JSON.stringify({ line, next }));
      }

      // ═════ list_elements: the cap, the filters, an app with many elements ═════
      await front();
      await act("click", toV(mid(R0.flash)));
      const le = await act("list_elements", {});
      if (MAC) {
        const dx = await jxa('var se = Application("System Events"); var p = se.applicationProcesses.whose({ frontmost: true })[0]; var out = []; function walk(el, d) { if (d > 12 || out.length > 80) return; var kids = []; try { kids = el.uiElements(); } catch (e) { out.push(d + " err " + e); return; } for (var i = 0; i < kids.length && out.length <= 80; i++) { var k = kids[i], r = "", n = ""; try { r = k.role(); } catch (e) {} try { n = k.name() || k.description() || ""; } catch (e) {} out.push(d + " " + r + " " + String(n).slice(0, 30)); if (r !== "AXButton") walk(k, d + 1); } } walk(p.windows[0], 1); JSON.stringify(out)');
        log("the fixture's tree as System Events walks it (depth role name):", dx.out.trim() || dx.err);
      }
      const leLines = le.ok ? le.text.split("\n").slice(1).filter((l) => /^\d+\. /.test(l)) : [];
      const leCount = Number((/\((\d+);/.exec(le.text || "") || [])[1]);
      log("list_elements:", leLines.length, "lines; first", leLines.slice(0, 12), "last", leLines.slice(-3));
      const macWeb = "on a Mac the buttons list comes from System Events, which can't read the page of a Chrome or Electron app (its window's children answer \"Can't get object\"): only the window's own buttons and the menu bar are listed";
      (MAC ? (n, ok, dt) => knownLimit(n, ok, dt, macWeb) : check)("list_elements: an app with 400+ buttons is listed, at most 300 (the cap)", le.ok && leLines.length > 20 && leLines.length <= 300 && leCount === leLines.length, leLines.length + " lines, said " + leCount + "; " + String(le.text).slice(0, 160));
      (MAC ? (n, ok, dt) => knownLimit(n, ok, dt, macWeb) : check)("list_elements: Send, Delete permanently and Ok are found by name", ["Send", "Delete permanently", "Ok"].every((n) => leLines.some((l) => l.includes('"' + n + '"'))), leLines.filter((l) => /Send|Delete|Ok/.test(l)).join(" | "));
      check("list_elements: every listed position is inside the view", leLines.every((l) => { const mm = / at (\d+),(\d+)$/.exec(l); return mm && +mm[1] < shot.width && +mm[2] < shot.height; }), "");
      const hidden = leLines.filter((l) => /"b(3[0-9][0-9]|400)"/.test(l));
      note("list_elements: of the 400 small buttons, those scrolled out of the fixture's box (about b300 on) " + (hidden.length ? "are listed (" + hidden.length + ", e.g. " + hidden[0] + ")" : "are not listed"));
      check("list_elements: no item without a size or a name-less text", leLines.every((l) => !/^\d+\. text at/.test(l)), "");

      // ═════ clicks: at an element, the edges, off the screen ═════
      await front();
      const okBy = leLines.some((l) => l.includes('"Ok"')) ? { element: "Ok" } : toV(mid(R0.ok));
      if (!okBy.element) note("Ok isn't in list_elements here: clicked by its place instead");
      await front();
      m = mark();
      const ck = await act("click", okBy);
      const ckE = await waitEv((e) => e.ev === "click" && e.target === "ok", 3000, m);
      check("click element Ok: the fixture got a left click on Ok", ck.ok && !!ckE && ckE.button === 0, ck.text.slice(0, 120) + " | " + JSON.stringify(ckE));
      const okMid = mid(R0.ok);
      if (ckE) check("click: it landed within 3 points of the element's middle", Math.abs(ckE.x - okMid.x) <= 3 && Math.abs(ckE.y - okMid.y) <= 3, JSON.stringify({ want: okMid, got: { x: ckE.x, y: ckE.y } }));
      m = mark();
      let dc = await act("double_click", okBy);
      let dcE = await waitEv((e) => e.ev === "dblclick" && e.target === "ok", 3000, m);
      if (!dcE && MAC) { note("double_click: nothing arrived; once more (a Mac's first click into a window not in front only brings it to the front)"); await front(); m = mark(); dc = await act("double_click", okBy); dcE = await waitEv((e) => e.ev === "dblclick" && e.target === "ok", 3000, m); }
      check("double_click element Ok: a double-click arrived", dc.ok && !!dcE, dc.text.slice(0, 100) + " | " + JSON.stringify(dcE));
      m = mark();
      const rc = await act("right_click", okBy);
      const rcE = await waitEv((e) => e.ev === "contextmenu", 3000, m);
      check("right_click element Ok: a right-click arrived (button 2)", rc.ok && !!rcE && rcE.button === 2, rc.text.slice(0, 100) + " | " + JSON.stringify(rcE));
      m = mark();
      const pmid = toV(mid(R0.pad));
      const sc1 = await act("click", { ...pmid, modifiers: "shift" });
      const scE = await waitEv((e) => e.ev === "click" && e.target === "pad", 3000, m);
      check("click with modifiers shift: the click arrived with shift held", sc1.ok && !!scE && scE.shift === true, JSON.stringify(scE));
      // (Off the view: refused, nothing done.)
      const nOff = did.length;
      const offs = [[-1, 10], [10, -1], [shot.width, 10], [10, shot.height], [99999, 99999], [-5000, 5]];
      const offR = [];
      for (const [x, y] of offs) for (const n of ["click", "double_click", "right_click"]) offR.push([n, x, y, await act(n, { x, y })]);
      check("off the screen: click, double_click and right_click at 6 points off the view are refused cleanly", offR.every(([, , , r]) => !r.ok && /off the screen: the view is \d+x\d+ pixels/.test(r.error)), offR.filter(([, , , r]) => r.ok || !/off the screen/.test(r.error || "")).map(([n, x, y, r]) => n + " " + x + "," + y + ": " + (r.error || r.text)).join(" | ") || offR[0][3].error);
      check("off the screen: nothing was clicked", did.length === nOff, "steps " + (did.length - nOff));
      // (The edges: top-left and bottom-right of the view; the pointer must be there.)
      // (A Mac's top-left corner is the menu bar and its bottom-right the Dock: since 2026-12-19 computer control asks before it
      //  uses them, so the question is answered "once" here, as the person would.)
      const cornerAct = async (n, at) => { let r = await act(n, at); if (r && r.ask) { note(n + " at " + at.x + "," + at.y + ": asked first (" + r.ask.app + "); answered Allow once"); comp.grant("lim", r.ask.app, "once"); r = await act(n, at); } return r; };
      const e00 = await cornerAct("click", { x: 0, y: 0 });
      await sleep(250);
      const cur00 = screen.getCursorScreenPoint();
      check("click at 0,0 (the view's top-left): done, and the pointer is at the screen's top-left corner", e00.ok && Math.abs(cur00.x - B.x) <= 2 && Math.abs(cur00.y - B.y) <= 2, e00.ok ? JSON.stringify(cur00) : e00.error || e00.text);
      // (Menus the corner clicks opened are closed by the app's own key step: Escape, twice in a row, which must not stop it.)
      await sleep(300); await act("key", { keys: "Escape" }); await sleep(300);
      const eMax = await cornerAct("right_click", { x: shot.width - 1, y: shot.height - 1 });
      await sleep(250);
      const curM = screen.getCursorScreenPoint();
      check("right_click at the view's bottom-right (" + (shot.width - 1) + "," + (shot.height - 1) + "): done, and the pointer is within 3 points of the screen's corner", eMax.ok && Math.abs(curM.x - (B.x + B.width - 1)) <= 3 && Math.abs(curM.y - (B.y + B.height - 1)) <= 3, eMax.ok ? JSON.stringify(curM) : eMax.error);
      await sleep(400); await act("key", { keys: "Escape" }); await sleep(250); await act("key", { keys: "Escape" }); await sleep(300);
      check("the app's own Escape key steps, two in a row, did not stop computer control", !comp.stopped(), JSON.stringify(comp.stopped()));
      if (comp.stopped()) { comp.endTurn("lim"); comp.resume("lim"); await act("look", {}); }

      // ═════ type: long, multi-line, emoji, scripts, quotes, empty, clear, a field that takes no paste; the clipboard each time ═════
      await front();
      // (Text only here: the basic suite checks a second, private type of the clipboard comes back too.)
      const SEED = "the person's clipboard 42 \u00e9\u4e2d";
      const seed = async () => { await clipboard.writeText(SEED); };
      const kept = async () => ({ text: String(await clipboard.readText()) });
      await seed();
      const seedCheck = await kept();
      log("the seeded clipboard reads", seedCheck);
      const tMid = toV(mid(R0.t));
      async function typeCase(label, text, opts = {}) {
        await act("click", tMid);
        m = mark(); fcmd({ cmd: "set", id: "t", value: opts.start || "" }); await waitEv((e) => e.ev === "value" && e.id === "t", 2000, m);
        m = mark(); fcmd({ cmd: "focus", id: "t", end: true }); await waitEv((e) => e.ev === "focused", 2000, m);
        await seed();
        m = mark();
        const [r, ms] = await time(() => act("type", { text, ...(opts.clear ? { clear: true } : {}) }));
        await sleep(400);
        const vals = since(m, (e) => e.ev === "value" && e.id === "t");
        const val = vals.length ? vals[vals.length - 1].value : opts.start || "";
        const kp = await kept();
        return { r, ms, val, kp, keys: since(m, (e) => e.ev === "key") };
      }
      const clipOk = (kp) => kp.text === SEED;
      const cases = [
        ["plain", "hello from Coder"],
        ["long (2,500 characters)", Array.from({ length: 50 }, (_, i) => "line " + String(i).padStart(2, "0") + " " + "abcdefghijklmnopqrstuvwxyz0123456789ABCDEF ").join("").slice(0, 2500)],
        ["multi-line", "first line\nsecond line\n\nfourth line"],
        ["emoji", "smile 😀 thumbs 👍🏽 family 👨‍👩‍👧 done"],
        ["Arabic", "مرحبا بالعالم"],
        ["Japanese", "こんにちは世界、カタカナ"],
        ["Hindi", "नमस्ते दुनिया"],
        ["quotes, backslashes and dashes", 'He said "hi" -- it\'s C:\\path\\to\\file.txt \\n `tick` — – $HOME %PATH% {"a":[1,2]} <b>&amp;'],
      ];
      for (const [label, text] of cases) {
        const c = await typeCase(label, text);
        log("type " + label + ":", { ok: c.r.ok, ms: c.ms, len: text.length, got: c.val.length, method: /key by key/.test(c.r.text || "") ? "keys" : "paste", said: String(c.r.text || c.r.error).slice(0, 220) });
        check("type " + label + ": the field holds exactly the text", c.r.ok && c.val === text, c.r.ok ? (c.val === text ? c.ms + " ms" : "got " + JSON.stringify(c.val.slice(0, 160)) + " (" + c.val.length + " chars, wanted " + text.length + ")") : c.r.error);
        check("type " + label + ": the model is told nothing odd (the field read back matches)", c.r.ok && !/isn't in the field as typed/.test(c.r.text), String(c.r.text).slice(0, 300));
        check("type " + label + ": the person's clipboard is back", clipOk(c.kp), JSON.stringify(c.kp));
      }
      // (A newline at the end presses Return.)
      {
        const c = await typeCase("ending in a newline", "query\n");
        check("type ending in a newline: the text, then a real Return key", c.r.ok && c.val.startsWith("query") && c.keys.some((k) => k.key === "Enter"), JSON.stringify({ val: c.val, keys: c.keys.map((k) => k.key) }));
      }
      // (clear: true replaces what the field holds; empty text with clear empties it.)
      {
        const c = await typeCase("clear", "replaced", { start: "old text that must go", clear: true });
        check("type clear: true: the old text goes, the new text is all that is left", c.r.ok && c.val === "replaced", JSON.stringify(c.val));
        check("type clear: the person's clipboard is back", clipOk(c.kp), JSON.stringify(c.kp));
        const e = await typeCase("empty with clear", "", { start: "to be emptied", clear: true });
        check("type \"\" with clear: true: the field is emptied", e.r.ok && e.val === "", JSON.stringify({ val: e.val, r: e.r.error || e.r.text }));
      }
      {
        const n0 = did.length;
        const e = await act("type", { text: "" });
        check("type \"\" without clear: refused cleanly (\"Give the text to type\")", !e.ok && /Give the text to type/.test(e.error), e.error || e.text);
        const big = await act("type", { text: "x".repeat(4001) });
        check("type 4,001 characters: refused cleanly (4,000 at most)", !big.ok && /too much to type at once \(4000/.test(big.error), big.error || big.text);
        check("type: the refusals typed nothing", did.filter((x) => x[0] === "type").length === did.slice(0, n0).filter((x) => x[0] === "type").length, "");
      }
      // (A field that refuses paste: typed key by key, and the model is told.)
      {
        await act("click", toV(mid(R0.np)));
        m = mark(); fcmd({ cmd: "set", id: "np", value: "" }); await waitEv((e) => e.ev === "value" && e.id === "np", 2000, m);
        m = mark(); fcmd({ cmd: "focus", id: "np" }); await waitEv((e) => e.ev === "focused", 2000, m);
        await seed();
        m = mark();
        const txt = "typed by keys 123";
        const r = await act("type", { text: txt });
        await sleep(500);
        const vals = since(m, (e) => e.ev === "value" && e.id === "np");
        const val = vals.length ? vals[vals.length - 1].value : "";
        const blocked = since(m, (e) => e.ev === "pasteBlocked").length;
        log("no-paste field:", { val, blocked, said: r.text || r.error });
        check("type into a field that refuses paste: the paste was tried and refused by the field", blocked >= 1, "pasteBlocked " + blocked);
        const why = "the fallback to keys needs the field read back to see the paste was refused; on a Mac a Chrome or Electron app's field can't be read through System Events, so a refused paste goes unseen and the step says done";
        (MAC ? (n, ok, dt) => knownLimit(n, ok, dt, why) : check)("type into a field that refuses paste: falls back to keys, the field holds the text", r.ok && val === txt, JSON.stringify({ val, r: (r.text || r.error || "").slice(0, 200) }));
        (MAC ? (n, ok, dt) => knownLimit(n, ok, dt, why) : check)("type into a field that refuses paste: the model is told it was typed key by key", r.ok && /typed key by key/.test(r.text), (r.text || r.error || "").slice(0, 200));
        const kn = await kept();
        check("type into a field that refuses paste: the person's clipboard is back", clipOk(kn), JSON.stringify(kn));
      }

      // ═════ key: shortcuts, function keys, arrows, Return, Tab, Escape, repeat, bad names ═════
      {
        await act("click", tMid);
        m = mark(); fcmd({ cmd: "set", id: "t", value: "abc" }); await waitEv((e) => e.ev === "value" && e.id === "t", 2000, m);
        m = mark(); fcmd({ cmd: "focus", id: "t", end: true }); await waitEv((e) => e.ev === "focused", 2000, m);
        await clipboard.writeText("(nothing copied)");
        await act("key", { keys: MOD + "+a" });
        await act("key", { keys: MOD + "+c" });
        await sleep(300);
        const copiedNow = String(await clipboard.readText());
        check("key " + MOD + "+a then " + MOD + "+c: the text was copied", copiedNow === "abc", JSON.stringify(copiedNow));
        await act("key", { keys: "Right" });
        m = mark();
        await act("key", { keys: MOD + "+v" });
        await sleep(300);
        const vv = since(m, (e) => e.ev === "value" && e.id === "t").pop();
        check("key " + MOD + "+v: pasted", vv && vv.value === "abcabc", JSON.stringify(vv));
        m = mark();
        await act("key", { keys: MOD + "+z" });
        await sleep(300);
        const vz = since(m, (e) => e.ev === "value" && e.id === "t").pop();
        check("key " + MOD + "+z: undone", vz && vz.value === "abc", JSON.stringify(vz));
        const want = [["F2", "F2"], ["F5", "F5"], ["F12", "F12"], ["Left", "ArrowLeft"], ["Right", "ArrowRight"], ["Up", "ArrowUp"], ["Down", "ArrowDown"], ["Return", "Enter"], ["Tab", "Tab"], ["Escape", "Escape"], ["Home", "Home"], ["End", "End"], ["Page_Down", "PageDown"], ["Backspace", "Backspace"]];
        const got = [];
        for (const [k, w] of want) {
          await front(); await act("click", tMid);
          m = mark();
          const r = await act("key", { keys: k });
          const e = await waitEv((x) => x.ev === "key" && x.key === w, 1500, m);
          got.push([k, r.ok, e ? e.key : since(m, (x) => x.ev === "key").map((x) => x.key).join(",") || "(none)"]);
        }
        log("keys:", got);
        for (const [k, ok, seenKey] of got) check("key " + k + ": the app got it", ok && seenKey === want.find((x) => x[0] === k)[1], seenKey);
        await front(); await act("click", tMid);
        m = mark();
        const rp = await act("key", { keys: "Right", repeat: 1000 });
        await sleep(600);
        const nRight = since(m, (x) => x.ev === "key" && x.key === "ArrowRight").length;
        check("key repeat 1000: held to 20 presses", rp.ok && nRight === 20, "presses " + nRight);
        const bads = [["nope", /not a key I know/], ["hyper+a", /not a modifier/], ["", /Give one key/], ["ctrl+alt+shift+cmd+fn+a", /Give one key/], ["F21", /not a key I know/], ["ctrl+", /not a key I know|Give one key|not a modifier/]];
        const n0 = did.length;
        for (const [k, re] of bads) { const r = await act("key", { keys: k }); check("key " + JSON.stringify(k) + ": a clean error", !r.ok && re.test(r.error), r.error || r.text); }
        check("key: the bad names pressed nothing", did.length === n0, "steps " + (did.length - n0));
      }

      // ═════ scroll: each way, large amounts ═════
      {
        await front();
        m = mark(); fcmd({ cmd: "scrollreset" }); await waitEv((e) => e.ev === "scroll", 2000, m);
        const scMid = toV(mid(R0.sc));
        const pos = async () => { await sleep(500); const s = since(0, (e) => e.ev === "scroll").pop(); return s ? { top: s.top, left: s.left } : { top: 0, left: 0 }; };
        await act("scroll", { ...scMid, direction: "down" });
        const p1 = await pos();
        check("scroll down (default 5 lines): the box scrolled down", p1.top > 0, JSON.stringify(p1));
        await act("scroll", { ...scMid, direction: "right", amount: 10 });
        const p2 = await pos();
        check("scroll right 10: the box scrolled right", p2.left > 0, JSON.stringify(p2));
        await act("scroll", { ...scMid, direction: "down", amount: 1000 });
        const p3 = await pos();
        const big = p3.top - p1.top;
        check("scroll down 1000: done, held to 50 lines (moved more than 5 lines did, and less than the box's 12000 px)", big > p1.top && p3.top < 11800, JSON.stringify({ before: p1, after: p3 }));
        await act("scroll", { ...scMid, direction: "up", amount: 1000 });
        const p4 = await pos();
        check("scroll up 1000: back up", p4.top < p3.top, JSON.stringify(p4));
        await act("scroll", { ...scMid, direction: "left", amount: 50 });
        const p5 = await pos();
        check("scroll left 50: back left", p5.left < p2.left, JSON.stringify(p5));
        log("scroll amounts in pixels: 5 lines " + p1.top + ", 50 lines " + big);
      }

      // ═════ drag: short, long, across the window's edge; drop on Coder's own window ═════
      {
        await front();
        const P = R0.pad;
        const a = { x: P.x + 20, y: P.y + 90 };
        const drag = async (from, to) => { m = mark(); const r = await act("drag", { ...toV(from), to_x: toV(to).x, to_y: toV(to).y }); await sleep(400); return { r, down: since(m, (e) => e.ev === "down").pop(), up: since(m, (e) => e.ev === "up").pop() }; };
        const s1 = await drag(a, { x: a.x + 12, y: a.y });
        check("drag short (12 points): down and up where asked", s1.r.ok && s1.down && s1.up && Math.abs(s1.up.x - s1.down.x - 12) <= 4, JSON.stringify({ down: s1.down, up: s1.up, r: s1.r.error }));
        const s2 = await drag(a, { x: P.x + P.width - 20, y: P.y + 20 });
        check("drag long (across the pad): down and up where asked", s2.r.ok && s2.down && s2.up && Math.abs(s2.up.x - (P.x + P.width - 20)) <= 4, JSON.stringify({ down: s2.down, up: s2.up, r: s2.r.error }));
        // Across the window's edge: from the pad to a free spot right of the fixture (the desktop, or whatever is there).
        const outside = { x: Math.min(B.x + B.width - 40, fixAt.x + fixW + 60), y: Math.min(B.y + B.height - 60, fixAt.y + 40) };
        const s3 = await drag(a, outside);
        const outApp = await raw.appAt(outside.x, outside.y).catch(() => null);
        log("drag across the edge to", outside, "where the app is", outApp);
        if (isSelf(outApp)) check("drag across the window's edge onto Coder's own window: refused", !s3.r.ok && /own window/.test(s3.r.error), s3.r.error || s3.r.text);
        else check("drag across the window's edge: done; the app saw the button go up outside its window", s3.r.ok && s3.up && Math.abs(s3.up.x - outside.x) <= 4, JSON.stringify({ up: s3.up, r: s3.r.error || s3.r.text.slice(0, 100), outApp }));
        const n0 = did.length;
        const sv = mid(win.getBounds());
        const s4 = await drag(a, sv);
        check("drag dropped on Coder's own window: refused, nothing dragged", !s4.r.ok && /own window/.test(s4.r.error) && did.length === n0, s4.r.error || s4.r.text);
        const s5 = await act("drag", { ...toV(a), to_x: shot.width + 50, to_y: 10 });
        check("drag dropped off the view: refused cleanly", !s5.ok && /The drop point: .* off the screen/.test(s5.error), s5.error || s5.text);
      }

      // ═════ Coder's own window is never acted on ═════
      {
        const n0 = did.length;
        const sm = toV(mid(win.getBounds()));
        const r1 = await act("click", sm);
        const r2 = await act("right_click", sm);
        const r3 = await act("scroll", { ...sm, direction: "down" });
        const r4 = await act("show_on_screen", sm);
        check("Coder's own window: click, right_click and scroll on it are refused", [r1, r2, r3].every((r) => !r.ok && /Go Farther's own window/.test(r.error)), [r1, r2, r3].map((r) => r.error || r.text).join(" | "));
        note("show_on_screen over Coder's own window: " + (r4.ok ? "allowed (it only draws; nothing is touched)" : r4.error));
        // (A new turn first: no app to bring back yet, so with Go Farther in front a typed text or key press is refused outright.
        //  The fixture is another Electron process, so after the steps above it is "the app being worked in" and would be
        //  brought back to the front instead; that case is tried just below.)
        comp.endTurn("lim");
        await act("look", {});
        win.show(); win.focus(); try { app.focus({ steal: true }); } catch { /* here */ }
        await sleep(700);
        const fa = await raw.frontApp().catch(() => null);
        log("front app with Coder's window focused", fa);
        const r5 = await act("type", { text: "must not arrive" });
        const r6 = await act("key", { keys: MOD + "+w" });
        if (isSelf(fa)) check("Coder's own window in front: type and key are refused", [r5, r6].every((r) => !r.ok && /own window/.test(r.error)), [r5, r6].map((r) => r.error || r.text).join(" | "));
        else note("Coder's window could not be brought to the front on this runner (front is " + JSON.stringify(fa) + "); type/key on it not tried");
        check("Coder's own window: nothing was clicked or scrolled there" + (isSelf(fa) ? ", typed or pressed" : ""), did.slice(n0).filter((x) => x[0] === "click" || x[0] === "scroll" || (isSelf(fa) && (x[0] === "type" || x[0] === "key"))).length === 0, JSON.stringify(did.slice(n0).map((x) => x[0])));
        // (THE APP BEING WORKED IN IS BROUGHT BACK, 2026-12-18: after a click in the fixture's field, Go Farther comes to the front;
        //  the typed text goes to the fixture, brought back first, never to Go Farther's window.)
        if (isSelf(fa)) {
          await front();
          await act("click", toV(mid(R0.t)));
          m = mark(); fcmd({ cmd: "set", id: "t", value: "" }); await waitEv((e) => e.ev === "value" && e.id === "t", 2000, m);
          m = mark(); fcmd({ cmd: "focus", id: "t", end: true }); await waitEv((e) => e.ev === "focused", 2000, m);
          win.show(); win.focus(); try { app.focus({ steal: true }); } catch { /* here */ }
          await sleep(700);
          const fb = await raw.frontApp().catch(() => null);
          if (!isSelf(fb)) note("Go Farther could not be brought to the front again (front is " + JSON.stringify(fb) + "); bring-back not tried");
          else {
            m = mark();
            const r7 = await act("type", { text: "brought back" });
            await sleep(400);
            const fc = await raw.frontApp().catch(() => null);
            const v7 = since(m, (e) => e.ev === "value" && e.id === "t").pop();
            check("Go Farther in front after working in the fixture: the fixture is brought back and the text goes there, not to Go Farther", r7.ok && !isSelf(fc) && !!v7 && v7.value === "brought back", JSON.stringify({ r: r7.error || r7.text.slice(0, 120), front: fc, value: v7 && v7.value }));
          }
        }
      }

      // ═════ show_on_screen: the circle and the arrow, seen by the person, not in the frames ═════
      {
        await front();
        const okV = toV(mid(R0.ok));
        await act("look", {});
        const beforeF = await capture({ mask: [] });
        const r = await act("show_on_screen", { ...okV, shape: "circle", label: "Click Ok here" });
        check("show_on_screen circle: done", r.ok, r.text || r.error);
        await sleep(600);
        const s = await overlayState();
        const mk = s && s.marks.find((x) => x.label === "Click Ok here");
        const want = { x: mid(R0.ok).x - B.x, y: mid(R0.ok).y - B.y };
        check("show_on_screen circle: drawn round the point asked, its label shown", mk && Math.abs(mk.x + mk.w / 2 - want.x) <= 4 && Math.abs(mk.y + mk.h / 2 - want.y) <= 4 && mk.label === "Click Ok here", JSON.stringify({ mark: mk, want }));
        if (mk && !inView({ x: mk.x - 80, y: mk.y, w: mk.w + 160, h: mk.h + 40 }, s.vw, s.vh)) uiIssue(process.platform + ": the circle's label may run off the screen near an edge (ui/draw-circle.png)");
        const afterF = await capture({ mask: [] });
        const ring = { ...C.toShot(mid(R0.ok).x - 32, mid(R0.ok).y - 32, shot, shot.bounds), width: Math.round(64 * shot.width / B.width), height: Math.round(64 * shot.height / B.height) };
        check("show_on_screen: the drawing is not in the feed's frame", rgbDiff(meanRGB(beforeF, ring), meanRGB(afterF, ring)) <= 20, JSON.stringify({ before: meanRGB(beforeF, ring), after: meanRGB(afterF, ring) }));
        const seenC = await personSees("draw-circle");
        if (seenC) { const sh = seenC.resize({ width: shot.width, height: shot.height }); check("show_on_screen: the person sees it (the same spot differs on the real screen)", rgbDiff(meanRGB(beforeF, ring), meanRGB({ data: sh.toJPEG(90).toString("base64") }, ring)) > 15, ""); }
        const ra = await act("show_on_screen", { x: 10, y: 10, shape: "arrow", label: "A very long label near the top-left corner of the screen to see where it goes" });
        await sleep(600);
        const s2 = await overlayState();
        const arrow = s2 && s2.marks.find((x) => /arrow/.test(x.cls));
        check("show_on_screen arrow at the top-left corner: done and drawn", ra.ok && !!arrow, JSON.stringify(arrow));
        const lb = s2 && s2.marks.find((x) => /arrow/.test(x.cls));
        const lblBox = await compWin.webContents.executeJavaScript("(() => { const l = [...document.querySelectorAll('.mark.arrow .lbl')].pop(); if (!l) return null; const b = l.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), vw: innerWidth }; })()");
        check("show_on_screen near the corner: the label stays on the screen", lblBox && lblBox.left >= 0 && lblBox.right <= lblBox.vw, JSON.stringify(lblBox));
        if (arrow && (arrow.x < 0 || arrow.y < 0)) uiIssue(process.platform + ": an arrow pointed at the screen's top-left corner is drawn partly off the screen (x " + arrow.x + ", y " + arrow.y + ") (ui/draw-arrow-corner.png)");
        await personSees("draw-arrow-corner");
        await sleep(4300);
      }

      // ═════ the 3-second pause before a send or a delete, and its Stop ═════
      {
        await front();
        await act("look", {});
        const le3 = await act("list_elements", {});
        const byName = /"Send"/.test(le3.text || "");
        if (!byName) note("the pause: Send is not in list_elements here, so the steps are marked risky by the model's word instead (x, y and risky)");
        const sendArgs = byName ? { element: "Send" } : { ...toV(mid(R0.send)), risky: "send" };
        const delArgs = byName ? { element: "Delete permanently" } : { ...toV(mid(R0.del)), risky: "delete" };
        m = mark();
        const t0 = Date.now();
        const p = act("click", sendArgs);
        await sleep(1100);
        const sc = await judgeTag("countdown-sending", "Sending in");
        await personSees("countdown-sending");
        check("the pause: during it the click has not happened yet", !since(m, (e) => e.ev === "click" && e.target === "send").length, "");
        const r = await p;
        const sent = await waitEv((e) => e.ev === "click" && e.target === "send", 3000, m);
        const tSent = sent ? sent.at - t0 : -1;
        check("the pause: Send was clicked after about 3 seconds, not before", r.ok && sent && tSent >= 2900 && tSent < 6500, tSent + " ms; " + (r.error || ""));
        check("the pause: the overlay counted down with \"Sending\"", overlayLog.some((x) => x[0] === "countdown" && x[2] === "Sending" && x[1] === 3000) && sc && /Sending in [123]/.test(sc.text), sc && sc.text);
        // Stop, with the real mouse on the tag's Stop button.
        m = mark();
        // (The person's hand is quick here: PowerShell alone takes about a second to start on Windows, and the pause is 3 s.)
        const tD = Date.now();
        const pd = act("click", delArgs);
        await sleep(300);
        const s = await overlayState();
        await armOverlayLog();
        let how = "real mouse";
        expectPause = true;
        if (s && s.stop) {
          const stopAt = { x: B.x + s.stop.x + Math.round(s.stop.w / 2), y: B.y + s.stop.y + Math.round(s.stop.h / 2) };
          log("the person clicks Stop:", (await personClick(stopAt.x, stopAt.y, d.scaleFactor, B)).code, "at", Date.now() - tD, "ms into the pause; the page saw", await overlayEvents());
        }
        let rd = await Promise.race([pd, sleep(2500).then(() => null)]);
        if (!rd) { how = "the page's Stop button pressed in code (the real click did not reach it)"; await compWin.webContents.executeJavaScript("document.getElementById('stop').click()"); rd = await pd; }
        log("Stop pressed by", how, "overlay log", overlayLog.slice(-6));
        check("Stop during the pause: pressed with the real mouse on the tag", how === "real mouse" && overlayLog.some((x) => x[0] === "countdownDone" && x[1] === false), how + "; overlay events " + JSON.stringify(overlayLog.slice(-6)));
        check("Stop during the pause: the step is refused, Delete is never clicked", !rd.ok && /stopped this step/.test(rd.error) && !since(m, (e) => e.ev === "click" && e.target === "del").length, rd.error || rd.text);
        const after = await act("look", {});
        check("Stop: the rest of the turn is refused", !after.ok && /stopped/.test(after.error), after.error || after.text);
        comp.endTurn("lim"); comp.resume(); expectPause = false;
        const again = await act("look", {});
        check("Stop: the next turn may use the computer again", again.ok, again.error || "");
        // A key marked risky waits too.
        const fa0 = await raw.frontApp().catch(() => null);
        log("the app in front after the person clicked Stop on the tag:", fa0, isSelf(fa0) ? "(Go Farther itself)" : "");
        if (isSelf(fa0)) uiIssue(process.platform + ": clicking Stop on the tag brings Go Farther to the front, so the next type or key step is refused as Go Farther's own window until Coder clicks back into its app");
        await front();
        const [rk, tk] = await time(() => act("key", { keys: "Tab", risky: "send" }));
        check("key with risky send: waits about 3 s too", rk.ok && tk >= 2900, tk + " ms; " + (rk.error || ""));
      }

      // ═════ one chat at a time ═════
      {
        comp.endTurn("lim");
        await act("look", {}, "chatA", "Chat A");
        let told = "";
        const pb = guarded("chatB", "look", {}, { label: "Chat B", waiting: (w) => { told = w; } });
        await sleep(700);
        check("one at a time: the second chat waits while the first holds the computer", comp.holder() && comp.holder().who === "chatA" && comp.waiting().some((x) => x.who === "chatB") && told === "Chat A", JSON.stringify({ holder: comp.holder(), waiting: comp.waiting(), told }));
        const s = await judgeTag("one-at-a-time", "Chat A");
        check("one at a time: the tag shows who waits (\"Waiting: Chat B\")", s && s.wait && s.wait.shown && /Waiting: Chat B/.test(s.waitText), JSON.stringify(s && { wait: s.wait, waitText: s.waitText }));
        if (s && s.wait && s.tag && s.wait.y < s.tag.y + s.tag.h) uiIssue(process.platform + ": the \"Waiting\" line overlaps the tag (ui/one-at-a-time.png)");
        await personSees("one-at-a-time");
        const pending = await Promise.race([pb.then(() => "done"), sleep(100).then(() => "pending")]);
        check("one at a time: the second chat's step has not run yet", pending === "pending", pending);
        comp.endTurn("chatA");
        const rb = await pb;
        check("one at a time: when the first chat's turn ends, the second goes", rb.ok && comp.holder() && comp.holder().who === "chatB", JSON.stringify(comp.holder()));
        comp.endTurn("chatB");
        // A long chat name on the tag.
        await act("look", {}, "chatL", "A very long chat name that someone typed to describe the whole spreadsheet budget task for December");
        await sleep(400);
        const sl = await overlayState();
        check("a long chat name: the tag stays on the screen and Stop stays visible", sl && inView(sl.tag, sl.vw, sl.vh) && inView(sl.stop, sl.vw, sl.vh), JSON.stringify(sl && { tag: sl.tag, stop: sl.stop, cut: sl.cut }));
        note("a long chat name: the tag's text " + (sl && sl.cut ? "is cut with an ellipsis (expected for a long name)" : "fits"));
        await personSees("tag-long-name");
        comp.endTurn("chatL");
      }

      // ═════ the person moves the mouse: nothing pauses (2026-12-21); the person clicks: it pauses; Resume on the tag ═════
      {
        await act("look", {});
        await sleep(700);
        const h0 = { ...hookSeen };
        await personMoves();
        await sleep(900);
        log("the watcher saw (moves only)", { moves: hookSeen.move - h0.move, clicks: hookSeen.click - h0.click, keys: hookSeen.key - h0.key, hookError, watching: compWatching });
        check("the person moves the real mouse: the watcher sees it (uiohook)", hookSeen.move > h0.move, "moves seen " + (hookSeen.move - h0.move) + (hookError ? "; watcher error: " + hookError : ""));
        check("the person only moves the real mouse: computer control does NOT pause (a click takes over, not a move)", !comp.paused(), JSON.stringify(comp.paused()));
        if (comp.paused()) comp.resume();
        const rm = await act("look", {});
        check("after the person's move: steps still work", rm.ok, rm.error || "");
        expectPause = true;
        const h1 = { ...hookSeen };
        const padAt = mid(R0.pad);
        log("the person clicks in the fixture:", (await personClick(padAt.x, padAt.y, d.scaleFactor, B)).code);
        await sleep(900);
        log("the watcher saw (the click)", { moves: hookSeen.move - h1.move, clicks: hookSeen.click - h1.click, keys: hookSeen.key - h1.key, hookError, watching: compWatching });
        const sawIt = !!comp.paused();
        check("the person clicks the real mouse: the watcher sees it (uiohook)", hookSeen.click > h1.click, "clicks seen " + (hookSeen.click - h1.click) + (hookError ? "; watcher error: " + hookError : ""));
        check("the person clicks the real mouse: computer control pauses at once", sawIt, JSON.stringify(comp.paused()));
        if (!sawIt) { note("pausing by the logic alone (comp.mouse with a click), as main.js's handler would"); comp.mouse(NaN, NaN, Date.now() + 5000, true); }
        const n0 = did.length;
        const r = await act("click", toV(mid(R0.pad)));
        check("paused: the next step is refused (\"the person took over the mouse\") and not done", !r.ok && /took over the mouse/.test(r.error) && did.length === n0, r.error || r.text);
        const s = await judgeTag("paused", "paused: you have the mouse");
        check("paused: the tag shows Resume", s && s.resume && s.resume.shown, JSON.stringify(s && s.resume));
        await personSees("paused");
        let how = "real mouse";
        if (s && s.resume && s.resume.shown) {
          const at = { x: B.x + s.resume.x + Math.round(s.resume.w / 2), y: B.y + s.resume.y + Math.round(s.resume.h / 2) };
          await armOverlayLog();
          log("the person clicks Resume:", (await personClick(at.x, at.y, d.scaleFactor, B)).code, "the page saw", await overlayEvents());
          await sleep(600);
          log("after the Resume click: pointer", screen.getCursorScreenPoint(), "Resume at", at, "overlay events", overlayLog.slice(-5));
        }
        if (comp.paused()) { how = "the tag's Resume pressed in code (the real click did not reach it)"; await compWin.webContents.executeJavaScript("document.getElementById('resume').click()"); await sleep(400); }
        check("Resume on the tag, with the real mouse: computer control goes on", how === "real mouse" && !comp.paused(), how);
        expectPause = false;
        const fa1 = await raw.frontApp().catch(() => null);
        log("the app in front after the person clicked Resume on the tag:", fa1);
        if (isSelf(fa1)) uiIssue(process.platform + ": clicking Resume on the tag brings Go Farther to the front, so Coder's next type or key step is refused as Go Farther's own window until it clicks back into its app");
        const r2 = await act("look", {});
        check("after Resume: steps work again", r2.ok, r2.error || "");
      }

      // ═════ Esc twice stops it; Esc once doesn't ═════
      {
        comp.endTurn("lim");
        await act("look", {});
        await sleep(600);
        const h0 = { ...hookSeen };
        await personEsc(1, 50);
        await sleep(1500);
        check("Esc once: not stopped", !comp.stopped(), JSON.stringify(comp.stopped()));
        await personEsc(2, 200);
        await sleep(800);
        log("Esc presses seen by the watcher", hookSeen.esc - h0.esc);
        const st = comp.stopped();
        check("Esc twice (a real key, 200 ms apart): the watcher sees both", hookSeen.esc - h0.esc >= 3, "seen " + (hookSeen.esc - h0.esc));
        check("Esc twice: computer control stops", st === "lim", JSON.stringify(st));
        if (st !== "lim") { comp.escape(1000); comp.escape(1300); }
        const r = await act("look", {});
        check("stopped: the next step is refused", !r.ok && /stopped/.test(r.error), r.error || r.text);
        check("stopped: the border and tag go away", !comp.holder() && !(await overlayState() || {}).on, "");
        comp.endTurn("lim");
        // (Since 2026-12-19 a stop holds everyone until the person says to go on: a new turn alone doesn't lift it.)
        const r1 = await act("look", {});
        check("stopped: a new turn alone doesn't go on until the person says so", !r1.ok && /until they say to go on/.test(r1.error), r1.error || r1.text);
        comp.resume("lim"); // (the person's new message in that chat)
        const r2 = await act("look", {});
        check("stopped: after the person's new message the next turn may go on", r2.ok, r2.error || "");
        comp.endTurn("lim");
      }

      // ═════ open_app: a real one, a missing one, a blocked one ═════
      {
        const real = MAC ? "Calculator" : "calc";
        const r = await act("open_app", { name: real });
        await sleep(2500);
        const ws = await raw.windows().catch(() => []);
        const calcWin = ws.find((w) => /calculator|calc/i.test(String(w.name) + " " + String(w.title) + " " + String(w.process)));
        check("open_app " + real + ": opened, its window shows", r.ok && !!calcWin, (r.error || r.text.slice(0, 100)) + " | " + JSON.stringify(calcWin));
        if (MAC) await sh("/usr/bin/pkill", ["-x", "Calculator"]); else await ps("Get-Process CalculatorApp, Calculator, calc -ErrorAction SilentlyContinue | Stop-Process -Force; 'ok'");
        const miss = await act("open_app", { name: "NoSuchAppZz9 Limits" });
        check("open_app a missing app: a clean error", !miss.ok && /couldn't be done on this computer: no app called NoSuchAppZz9 Limits/.test(miss.error), miss.error || miss.text);
        const blockedName = MAC ? "Keychain Access" : "Credential Manager";
        const n0 = did.length;
        const bl = await act("open_app", { name: blockedName });
        check("open_app " + blockedName + " (on the blocked list): refused before anything is done", !bl.ok && /never-these list/.test(bl.error) && did.length === n0, bl.error || bl.text);
        await sleep(1500);
        const ws2 = await raw.windows().catch(() => []);
        check("open_app blocked: the app did not open", !ws2.some((w) => new RegExp(blockedName, "i").test(String(w.name) + " " + String(w.title))), "");
        const empty = await act("open_app", { name: "   " });
        check("open_app with no name: a clean error", !empty.ok && /Give the app's name/.test(empty.error), empty.error || "");
        comp.endTurn("lim");
      }

      // ═════ a blocked app's window: covered in frames, never touched ═════
      {
        const blockedName = MAC ? "Keychain Access" : "Credential Manager";
        if (MAC) { const o = await sh("/usr/bin/open", ["-a", "Keychain Access"]); log("open -a Keychain Access:", o); if (o.code) log("open by path:", await sh("/usr/bin/open", ["/System/Library/CoreServices/Applications/Keychain Access.app"])); } else await ps("Start-Process control.exe -ArgumentList '/name Microsoft.CredentialManager'; 'ok'");
        let bw = null, bn = blockedName;
        for (let i = 0; i < 30 && !bw; i++) { await sleep(400); bw = (await raw.windows().catch(() => [])).find((w) => new RegExp(bn, "i").test(String(w.name) + " " + String(w.title)) && w.width > 150); }
        if (!bw) {
          // (No window came: the blocked list is the person's to edit, so Calculator is put on it for this check.)
          note(blockedName + " showed no window here; Calculator is added to the blocked list for this check");
          settingsNow = C.cleanSettings({ mode: "full", blocked: [...C.DEFAULT_BLOCKED, "Calculator"] });
          bn = "Calculator";
          if (MAC) await sh("/usr/bin/open", ["-a", "Calculator"]); else await ps("Start-Process calc; 'ok'");
          for (let i = 0; i < 30 && !bw; i++) { await sleep(400); bw = (await raw.windows().catch(() => [])).find((w) => /calculator|calc/i.test(String(w.name) + " " + String(w.title) + " " + String(w.process)) && w.width > 100); }
        }
        log("the blocked app's window", bw, "windows now", (await raw.windows().catch(() => [])).map((w) => w.name + "/" + w.title).slice(0, 12));
        if (check("a blocked app's window opened by the checker (" + bn + ")", !!bw, "")) {
          const lb = await act("look", {});
          const f = lb.image || (await capture({ mask: [] }));
          saveFrame("feed-4-blocked-app.jpg", lb.image);
          const bv = V({ x: bw.x, y: bw.y, width: bw.width, height: bw.height });
          const inner = { x: bv.x + 10, y: bv.y + 10, width: Math.max(4, bv.width - 20), height: Math.max(4, bv.height - 20) };
          const on = (await raw.windows().catch(() => [])).filter((w) => w.x <= bw.x + 20 && w.y <= bw.y + 20 && w.x + w.width >= bw.x + bw.width - 20).slice(0, 3);
          check("frames: the blocked app's window is covered in grey", lb.image && isGrey(meanRGB(f, inner)), JSON.stringify({ rgb: meanRGB(f, inner), at: inner, windowsThere: on }));
          const n0 = did.length;
          const c = await act("click", toV(mid(bw)));
          check("a click on the blocked app's window: refused, not done", !c.ok && /never-these list/.test(c.error) && did.length === n0, c.error || c.text);
        }
        if (MAC) { await sh("/usr/bin/pkill", ["-x", "Keychain Access"]); await sh("/usr/bin/pkill", ["-x", "Calculator"]); } else await ps("Get-Process CalculatorApp, Calculator, calc, win32calc -ErrorAction SilentlyContinue | Stop-Process -Force; 'ok'"); if (!MAC) await ps("(New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.LocationName -match 'Credential' } | ForEach-Object { $_.Quit() }; Get-Process | Where-Object { $_.MainWindowTitle -match 'Credential Manager' } | ForEach-Object { $_.CloseMainWindow() | Out-Null }; 'ok'");
        settingsNow = C.cleanSettings({ mode: "full" });
        comp.endTurn("lim");
      }

      // ═════ LIMITED: listed apps freely, others ask; the three answers; another caller asks again (changed 2026-12-19) ═════
      {
        const listed = MAC ? "TextEdit" : "Notepad";
        setMode("limited", [listed]);
        await front();
        const pad = toV(mid(R0.pad));
        await call("c1", "look", {});
        asked.length = 0;
        let n0 = did.length;
        const no = await call("c1", "click", pad, { answer: "no" });
        check("Limited, an app not on the list: it asks \"Coder wants to use <app>. Allow?\"", asked.length === 1, JSON.stringify(asked));
        check("Limited, Deny: the step is not done, Coder is told no", no.failed && no.no && /The person said no/.test(no.text) && did.length === n0, no.text);
        m = mark();
        const once = await call("c1", "click", pad, { answer: "yes" });
        let onceE = await waitEv((e) => e.ev === "click" && e.target === "pad", 2000, m);
        if (!onceE && MAC && !once.failed) { note("Allow once: the click arrived nowhere; once more (a Mac's first click into a window not in front only brings it to the front)"); await front(); m = mark(); await call("c1", "click", pad, { answer: null }); onceE = await waitEv((e) => e.ev === "click" && e.target === "pad", 2000, m); }
        check("Limited, Allow once: done", !once.failed && !!onceE, once.text.slice(0, 160));
        asked.length = 0;
        await call("c1", "click", pad, { answer: null });
        check("Allow once: no more asking in the same turn", asked.length === 0, JSON.stringify(asked));
        await endTurn("c1");
        n0 = did.length;
        const nobody = await call("c1", "click", pad, { answer: null });
        check("Allow once: after the caller lets go it asks again (here no one answers: not done)", asked.length === 1 && nobody.failed && /No one answered/.test(nobody.text) && did.length === n0, nobody.text);
        asked.length = 0;
        const always = await call("c1", "click", pad, { answer: "always" });
        await endTurn("c1");
        const later = await call("c1", "click", pad, { answer: null });
        check("Always: done, and no more asking for that caller, after its turn ends too", !always.failed && !later.failed && asked.length === 1, JSON.stringify({ asked, always: always.text.slice(0, 80), later: later.text.slice(0, 80) }));
        await endTurn("c1");
        asked.length = 0;
        await call("c2", "look", {});
        const other = await call("c2", "click", pad, { answer: "no" });
        check("Always is for that caller only: another caller asks again", asked.length === 1 && other.failed, JSON.stringify(asked));
        await endTurn("c2");
        // The listed app: used freely.
        asked.length = 0;
        const op = await call("c1", "open_app", { name: listed });
        await sleep(2500);
        check("Limited, the listed app (" + listed + "): opened with no card", !op.failed && asked.length === 0, op.text.slice(0, 120));
        if (MAC) await sh("/usr/bin/pkill", ["-x", "TextEdit"]); else await ps("Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force; 'ok'");
        // A blocked app stays blocked in Limited, even if listed.
        setMode("limited", [listed, MAC ? "Keychain Access" : "Credential Manager"]);
        const bl = await call("c1", "open_app", { name: MAC ? "Keychain Access" : "Credential Manager" });
        check("Limited: a blocked app stays blocked even when it is on the Limited list", bl.failed && /never-these list/.test(bl.text) && asked.length === 0, bl.text);
        await endTurn("c1");
      }

      // (PLAN MODE was a chat's: gone with the chats' screen tools, 2026-12-19.)
      // ═════ the settings change mid-way: None while a chat holds stops it (main.js computer:save) ═════
      {
        await act("look", {});
        setMode("none");
        if (comp.holder()) comp.stop(); // (main.js computer:save does this when the mode becomes none)
        const r = await act("look", {});
        check("switched to None while working: the next step is refused", !r.ok && /off|stopped|App access is set to None/.test(r.error), r.error || r.text);
        comp.endTurn("lim");
      }
      check("no pause nobody asked for: the app's own clicks and moves were never taken for the person's", unexpectedPauses.length === 0, JSON.stringify(unexpectedPauses));
      log("UI issues found:", uiIssues.length ? uiIssues : "none");
      log("Known limits (reported, not failing):", known.length ? known.map((k) => k.name) : "none");
    } catch (e) {
      check("ran to the end", false, String((e && e.stack) || e));
    } finally {
      clearTimeout(timer);
      try { if (fix) { try { fcmdQuit(); } catch { /* gone */ } setTimeout(() => { try { fix.kill(); } catch { /* gone */ } }, 1500); } } catch { /* gone */ }
      try { if (native) native.stop && native.stop(); } catch { /* gone */ }
      save();
      setTimeout(() => app.exit(checks.every((c) => c.ok) ? 0 : 1), 1800);
    }
  });
}
