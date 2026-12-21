// THE DOCK ICON ON A REAL MAC (2026-12-21). Run by the Mac test button (.github/workflows/test-mac.yml, suite "dock"). Not part
// of `npm test`. The owner (Mac app 0.1.84): when the app is open, the Go Farther icon doesn't show in the Dock. Electron's
// setVisibleOnAllWorkspaces with visibleOnFullScreen, without skipTransformProcessType, makes the app a UIElement app (no Dock
// icon, no app menu); main.js did that to the voice view at every start. The fix is float.js (panels on a Mac, the transform
// skipped, the Dock icon kept).
//
// Each part is its own Electron process, with the voice view and computer control's border made from the app's own options
// (voice.js overlayOptions, float.js compOverlayOptions), a magenta box in the voice view and an orange border in the other:
//   old        the 0.1.84 way: visibleOnFullScreen, the transform not skipped, not panels (evidence: expected UIElement)
//   skip-only  the transform skipped but not panels (evidence: does an ordinary app's window still show over full screen?)
//   new        the fix: float.js floatEverywhere on panels
//   app        the real app: `electron .` in coder/desktop (main.js), signed out, its voice view opens at the start
// Each part runs twice: on the desktop, then while another app (a second Electron, green) is in full screen on its own Space.
// What is read, from outside the process: `lsappinfo info -only applicationtype` (Foreground or UIElement), the
// NSRunningApplication's activationPolicy (0 regular, 1 accessory), and which of its windows are on the screen
// (CGWindowListCopyWindowInfo). Screenshots of each moment are kept.
// Only "new" and "app" decide the result: Foreground both times, the windows on all Spaces, and over the full-screen app.
//   node test/dock-icon-live.mjs     (from coder/desktop, after npm ci)
// Out: DOCK_OUT (default ./dock-out): log-<part>.txt, <round>-<part>.png, results.json.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync, createWriteStream } from "node:fs";
import { spawn, execFile } from "node:child_process";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const DESK = resolve(HERE, "..");
const OUT = resolve(process.env.DOCK_OUT || join(process.cwd(), "dock-out"));
const PARTS = ["old", "skip-only", "new", "app"];

if (!process.versions.electron) await runOutside();
else runInElectron();

async function runOutside() {
  mkdirSync(OUT, { recursive: true });
  const electron = require("electron");
  const LOG = join(OUT, "log.txt");
  const say = (s) => { console.log(s); appendFileSync(LOG, s + "\n"); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { timeout: 20_000 }, (err, out, errOut) => ok({ err: err ? String(err.message || err) : "", out: String(out || "").trim(), errOut: String(errOut || "").trim() })));
  const jxa = async (code) => { const r = await run("osascript", ["-l", "JavaScript", "-e", code]); try { return JSON.parse(r.out); } catch { return { error: r.err || r.errOut || r.out }; } };
  async function appType(pid) {
    const asn = (await run("lsappinfo", ["find", "pid=" + pid])).out.split(/\s+/)[0] || "";
    const info = asn ? (await run("lsappinfo", ["info", "-only", "applicationtype", asn])).out : "";
    const type = (info.match(/"?ApplicationType"?\s*=\s*"?([A-Za-z]+)/i) || [])[1] || "";
    const pol = await jxa('ObjC.import("AppKit"); var a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(' + Number(pid) + '); JSON.stringify(a.isNil() ? { policy: null } : { policy: Number(a.activationPolicy), active: !!a.active, name: ObjC.unwrap(a.localizedName) })');
    return { asn, info, type, ...pol };
  }
  async function windowsOf(pids) {
    const l = await jxa('ObjC.import("CoreGraphics"); var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || []; JSON.stringify(l.map(function (w) { return { pid: w.kCGWindowOwnerPID, owner: w.kCGWindowOwnerName, name: w.kCGWindowName || "", layer: w.kCGWindowLayer, alpha: w.kCGWindowAlpha, b: w.kCGWindowBounds }; }))');
    if (!Array.isArray(l)) return { error: l && l.error, all: [] };
    return { all: l, mine: l.filter((w) => pids.includes(Number(w.pid))) };
  }
  const shot = async (name) => { const r = await run("screencapture", ["-x", join(OUT, name + ".png")]); return r.err ? "screencapture failed: " + r.err : "saved " + name + ".png"; };

  /** Starts an Electron process; resolves its handle once `ready` is seen on its output (or after `waitMs`). */
  function start(part, args, ready, waitMs = 30_000) {
    const env = { ...process.env, DOCK_OUT: OUT, DOCK_PART: part };
    delete env.ELECTRON_RUN_AS_NODE;
    const c = spawn(electron, args, { cwd: DESK, env, stdio: ["ignore", "pipe", "pipe"] });
    const file = createWriteStream(join(OUT, "log-" + part + ".txt"), { flags: "a" });
    let text = "";
    const got = (d) => { text += d; file.write(d); };
    c.stdout.on("data", got); c.stderr.on("data", got);
    const exited = new Promise((r) => c.on("exit", (code, signal) => r({ code, signal })));
    return new Promise((ok) => {
      const t0 = Date.now();
      const tick = setInterval(() => {
        const line = ready ? (text.match(new RegExp("^" + ready + " (.*)$", "m")) || [])[1] : null;
        if (line != null || Date.now() - t0 > waitMs) { clearInterval(tick); let info = null; try { info = line ? JSON.parse(line) : null; } catch { info = { raw: line }; } ok({ c, pid: c.pid, info, text: () => text, exited, timedOut: line == null && !!ready }); }
      }, 200);
    });
  }
  async function stop(h) {
    try { h.c.kill("SIGTERM"); } catch { /* gone */ }
    const r = await Promise.race([h.exited, sleep(10_000).then(() => null)]);
    if (!r) { try { h.c.kill("SIGKILL"); } catch { /* gone */ } await h.exited; }
  }
  async function onePart(part, round, fixture) {
    const h = part === "app" ? await start("app", ["."], null, 0) : await start(part, [fileURLToPath(import.meta.url)], "LATE");
    // (The real app: waited for until one of its windows is on the screen, the voice view; then a moment for the transform.)
    if (part === "app") { for (let i = 0; i < 60; i++) { const w = await windowsOf([h.pid]); if (w.mine && w.mine.length) break; await sleep(500); } }
    await sleep(2500);
    const type = await appType(h.pid);
    const w = await windowsOf(fixture ? [h.pid, fixture.pid] : [h.pid]);
    const mine = (w.mine || []).filter((x) => Number(x.pid) === h.pid);
    const fixtureOn = fixture ? (w.mine || []).some((x) => Number(x.pid) === fixture.pid) : null;
    const pic = await shot(round + "-" + part);
    await stop(h);
    const r = { part, round, pid: h.pid, type: type.type, policy: type.policy, lsappinfo: type.info, child: h.info, windowsOnScreen: mine.map((x) => ({ name: x.name, layer: x.layer, b: x.b })), fixtureOnScreen: fixtureOn, shot: pic, timedOut: h.timedOut, windowListError: w.error || "" };
    say("──── " + round + " / " + part + ": " + JSON.stringify(r));
    if (part === "app") say(h.text().split("\n").slice(-25).join("\n"));
    return r;
  }

  const results = [];
  say("macOS: " + (await run("sw_vers", ["-productVersion"])).out + ", Electron " + (await run(electron, ["--version"])).out);
  // ROUND 1, over a full-screen app (its own Space).
  const fx = await start("fixture", [fileURLToPath(import.meta.url)], "FULL", 25_000);
  say("full-screen fixture pid " + fx.pid + (fx.timedOut ? " (never said FULL: the full-screen round can't be trusted)" : " is in full screen"));
  await sleep(2500);
  say(await shot("fullscreen-fixture-alone"));
  for (const part of PARTS) results.push({ ...(await onePart(part, "fullscreen", fx)), fixtureFull: !fx.timedOut });
  await stop(fx);
  await sleep(2000);
  // ROUND 2, on the desktop.
  for (const part of PARTS) results.push(await onePart(part, "desktop", null));
  writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2));

  // THE VERDICT: "new" and "app" decide; "old" and "skip-only" are evidence.
  const verdicts = [];
  for (const r of results) {
    const fg = r.type === "Foreground" && r.policy === 0;
    const nWin = r.windowsOnScreen.length;
    let ok = fg && nWin >= 1;
    if (r.part !== "app") ok = ok && nWin >= 2 && !!(r.child && r.child.voiceAll && r.child.compAll && r.child.dockLate);
    if (r.round === "fullscreen") ok = ok && r.fixtureFull && r.fixtureOnScreen === true;
    const decides = r.part === "new" || r.part === "app";
    verdicts.push({ ...r, ok, decides });
    say("RESULT " + r.round + " " + r.part + " " + (ok ? "PASS" : "FAIL") + (decides ? "" : " (evidence only)") + " type=" + (r.type || "?") + " policy=" + r.policy + " windowsOnScreen=" + nWin + (r.round === "fullscreen" ? " fixtureOnScreen=" + r.fixtureOnScreen : "") + (r.child ? " dock=" + r.child.dockLate + " voiceAllSpaces=" + r.child.voiceAll + " compAllSpaces=" + r.child.compAll : ""));
  }
  const bad = verdicts.filter((v) => v.decides && !v.ok);
  say(bad.length ? "FAILED: " + bad.map((b) => b.round + "/" + b.part).join(", ") : "ALL DECIDING CHECKS PASSED");
  process.exit(bad.length ? 1 : 0);
}

function runInElectron() {
  const { app, BrowserWindow, screen } = require("electron");
  const part = process.env.DOCK_PART;
  app.on("window-all-closed", () => {});
  app.whenReady().then(async () => {
    if (part === "fixture") {
      const w = new BrowserWindow({ width: 900, height: 600, show: false, backgroundColor: "#00aa00", title: "Dock test: an app in full screen" });
      w.once("enter-full-screen", () => console.log("FULL {}"));
      await w.loadURL("data:text/html,<body style='margin:0;background:%2300aa00;color:%23fff;font:48px sans-serif;display:flex;align-items:center;justify-content:center;height:100vh'>AN APP IN FULL SCREEN</body>");
      w.show(); w.focus();
      setTimeout(() => w.setFullScreen(true), 500);
      return;
    }
    const V = require("../voice.js");
    const F = require("../float.js");
    const plat = part === "new" ? "darwin" : "linux"; // (old and skip-only: not panels, as 0.1.84)
    const voice = new BrowserWindow(V.overlayOptions(V.overlayBounds(screen), undefined, plat));
    const comp = new BrowserWindow(F.compOverlayOptions(screen.getPrimaryDisplay().bounds, undefined, plat));
    for (const w of [voice, comp]) {
      if (part === "old") { w.setAlwaysOnTop(true, "screen-saver"); w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); }
      else if (part === "skip-only") { w.setAlwaysOnTop(true, "screen-saver"); w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); }
      else F.floatEverywhere(w, { app });
      w.setIgnoreMouseEvents(true, { forward: true });
    }
    await voice.loadURL("data:text/html,<body style='margin:0;background:transparent'><div style='position:fixed;right:40px;bottom:40px;width:260px;height:160px;background:%23ff00ff;color:%23fff;font:22px sans-serif;display:flex;align-items:center;justify-content:center'>VOICE VIEW (" + part + ")</div></body>");
    await comp.loadURL("data:text/html,<body style='margin:0;background:transparent'><div style='position:fixed;inset:0;border:10px solid %23ff8800'></div></body>");
    voice.showInactive(); comp.showInactive();
    const state = () => ({ dock: app.dock ? app.dock.isVisible() : null, voiceAll: voice.isVisibleOnAllWorkspaces(), compAll: comp.isVisibleOnAllWorkspaces(), voiceTop: voice.isAlwaysOnTop(), compTop: comp.isAlwaysOnTop(), voiceVisible: voice.isVisible(), compVisible: comp.isVisible() });
    setTimeout(() => console.log("READY " + JSON.stringify(state())), 300);
    // (The transform is asynchronous: the Dock is read again a moment later.)
    setTimeout(() => { const s = state(); console.log("LATE " + JSON.stringify({ ...s, dockLate: s.dock })); }, 1800);
  });
}
