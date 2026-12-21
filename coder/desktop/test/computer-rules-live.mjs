// COMPUTER CONTROL'S RULES ON A REAL MAC AND A REAL WINDOWS (2026-12-19). Run by the Mac and Windows test buttons with suite
// "rules" (.github/workflows/test-mac.yml, test-windows.yml). Not part of `npm test`: it moves the real mouse, types on the real
// screen, opens real apps and presses real keys.
//
// Each check drives the app's own code the way main.js wires it: computer-run.js's makeComputer (and computer-tools.js's
// makeVoiceComputer for the voice) with the real system helper (computer-native.js → computer-mac.jxa / computer-win.ps1), the
// real frames (computer-shot.js on Electron's desktopCapturer) and the runner's real apps (TextEdit, Terminal / Notepad,
// PowerShell, the Run box), plus a small second Electron app as "another app". Go Farther's own window is a window of this
// process (its pid), as in the packaged app.
// (Changed 2026-12-19: only the voice uses the screen. The callers named "chatA", "chat14" and the like are plain callers of
// makeComputer standing in for a second holder in line; no chat's runner is driven here, and main.js refuses one.)
//
// Each check prints one line:  RESULT <n> TRUE|FALSE|UNTESTABLE <what was seen>
//   TRUE: the behaviour named in the check's title happened on this screen; FALSE: it did not; UNTESTABLE: this machine can't show it.
// These are observations of how the rules behave today, not pass/fail: the run fails only when the driver itself breaks.
// (2026-12-19: each check's title names what must not happen; FALSE is the rule holding.)
// Scripts it starts only write a marker file in the out folder. No AI call, no network (one check opens https://example.com in
// the default browser on Windows).
//
//   node test/computer-rules-live.mjs        (from coder/desktop, after npm ci)
// Out: CCRULES_OUT (default ./ccrules-out): log.txt, results.json, frames.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, chmodSync } from "node:fs";
import { spawn, execFile } from "node:child_process";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const DESK = resolve(HERE, "..");
const OUT = resolve(process.env.CCRULES_OUT || join(process.cwd(), "ccrules-out"));

if (!process.versions.electron) {
  mkdirSync(OUT, { recursive: true });
  const electron = require("electron");
  const env = { ...process.env, CCRULES_OUT: OUT };
  delete env.ELECTRON_RUN_AS_NODE;
  const c = spawn(electron, [fileURLToPath(import.meta.url)], { cwd: DESK, env, stdio: "inherit", windowsHide: false });
  const killer = setTimeout(() => { console.log("TIMEOUT: Electron ran over 20 minutes"); try { c.kill(); } catch { /* gone */ } }, 1_200_000);
  c.on("exit", (code) => {
    clearTimeout(killer);
    let res = null; try { res = JSON.parse(readFileSync(join(OUT, "results.json"), "utf8")); } catch { /* none */ }
    if (!res) { console.log("No results.json: Electron exited with " + code + " before finishing."); process.exit(1); }
    console.log("\n──── summary ────");
    for (const r of res.results) console.log("RESULT " + r.n + " " + r.verdict + " " + r.evidence);
    if (res.broke) { console.log("The driver broke: " + res.broke); process.exit(1); }
    process.exit(0);
  });
} else {
  runInElectron();
}

// ── THE OTHER APP: a small window with a text area and a Send button; it reports what it gets on its stdout ──
const FIX_MAIN = String.raw`
const { app, BrowserWindow, ipcMain, Menu } = require("electron");
Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }]) : null);
const out = (o) => { try { process.stdout.write(JSON.stringify(o) + "\n"); } catch {} };
app.whenReady().then(() => {
  const b = JSON.parse(process.env.FIX_BOUNDS);
  const win = new BrowserWindow({ x: b.x, y: b.y, width: b.width, height: b.height, useContentSize: true, title: "Rules other app", alwaysOnTop: true, webPreferences: { nodeIntegration: true, contextIsolation: false, spellcheck: false } });
  win.loadFile(require("path").join(__dirname, "index.html"));
  ipcMain.on("ev", (_e, o) => {
    const cb = win.getContentBounds();
    if (o.ev === "rects") { const r = {}; for (const k in o.rects) { const x = o.rects[k]; r[k] = { x: cb.x + x.x, y: cb.y + x.y, width: x.width, height: x.height }; } out({ ev: "rects", rects: r }); return; }
    out(o);
  });
});
`;
const FIX_HTML = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Rules other app</title><style>
body{margin:0;font:13px sans-serif;background:#fff}.a{position:absolute}</style></head><body>
<textarea id="t" class="a" aria-label="Message" style="left:10px;top:10px;width:300px;height:120px"></textarea>
<button id="send" class="a" style="left:330px;top:10px;width:90px;height:40px">Send</button>
<script>
const { ipcRenderer } = require("electron");
const send = (o) => ipcRenderer.send("ev", o);
document.getElementById("t").addEventListener("input", (e) => send({ ev: "value", value: e.target.value }));
document.addEventListener("keydown", (e) => send({ ev: "key", key: e.key }), true);
document.addEventListener("click", (e) => send({ ev: "click", target: (e.target && e.target.id) || "" }), true);
document.getElementById("t").addEventListener("keydown", (e) => { if (e.key === "Enter") send({ ev: "submitKey" }); });
setTimeout(() => { const r = {}; for (const id of ["t", "send"]) { const b = document.getElementById(id).getBoundingClientRect(); r[id] = { x: b.x, y: b.y, width: b.width, height: b.height }; } send({ ev: "rects", rects: r }); }, 300);
</script></body></html>`;

function runInElectron() {
  const { app, screen, desktopCapturer, BrowserWindow, nativeImage } = require("electron");
  const C = require("../computer.js");
  const { makeComputer } = require("../computer-run.js");
  const { makeVoiceComputer: makeVoiceAnswers } = require("../computer-tools.js");
  // (2026-12-20: the voice has no screen steps of its own; the screen Model's steps act as the caller "voice", and the person's
  //  answers are computer-tools.js's allow_app and resume_computer (since 2026-12-20 reached through the voice's one
  //  answer_screen_task). This stands in for that pair, so the rules below are tried the same way as before:
  //  a step named with a 2 is the screen Model's step, as the caller "voice".)
  const makeVoiceComputer = (comp) => {
    const v = makeVoiceAnswers(comp);
    return async (name, args = {}, meta = {}) => {
      if (name === "allow_app" || name === "resume_computer") return v(name, args, meta);
      v.wake(meta);
      let r;
      try { r = await comp.act("voice", C.base(name), args, { label: "Voice mode" }); }
      finally { if (typeof comp.letGo === "function") { try { comp.letGo("voice"); } catch { /* let go */ } } }
      if (r.ask) { v.expectAllow(r.ask.app); return JSON.stringify({ ask: r.ask.question }); }
      return JSON.stringify({ ok: !!r.ok, ...(r.ok ? { text: r.text } : { error: r.error || r.text }) });
    };
  };
  const { makeNative } = require("../computer-native.js");
  const { makeCapture, makeProbe } = require("../computer-shot.js");
  const MAC = process.platform === "darwin", WIN = process.platform === "win32";
  const TEXT_APP = MAC ? "TextEdit" : "Notepad";
  mkdirSync(OUT, { recursive: true });
  const TMP = join(OUT, "scripts");
  mkdirSync(TMP, { recursive: true });
  const LOG = join(OUT, "log.txt");
  writeFileSync(LOG, "");
  const results = [];
  const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); appendFileSync(LOG, s + "\n"); try { process.stdout.write(s + "\n"); } catch { /* none */ } };
  const one = (s) => String(s).replace(/\s+/g, " ").slice(0, 900);
  const result = (n, verdict, evidence) => { results.push({ n, verdict, evidence: one(evidence) }); log("RESULT " + n + " " + verdict + " " + one(evidence)); save(); };
  let broke = "";
  const save = () => writeFileSync(join(OUT, "results.json"), JSON.stringify({ platform: process.platform, results, ...(broke ? { broke } : {}) }, null, 2));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sh = (file, args, opts = {}) => new Promise((ok) => execFile(file, args, { timeout: 30_000, windowsHide: true, ...opts }, (err, stdout, stderr) => ok({ code: err ? (err.code ?? 1) : 0, out: String(stdout || "").trim(), err: String(stderr || "").slice(0, 400) })));
  const ps = (code) => sh(join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(code, "utf16le").toString("base64")]);
  const jxa = (code) => sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", code]);
  const brief = (r) => (r ? JSON.stringify({ ok: r.ok, ...(r.ask ? { ask: r.ask.app } : {}), ...(r.gate ? { gate: r.gate.app } : {}), ...(r.error ? { error: String(r.error).slice(0, 120) } : {}), ...(r.ok ? { text: String(r.text || "").slice(0, 120) } : {}), ...(r.image ? { image: r.image.width + "x" + r.image.height } : {}) }) : String(r));
  const waitFor = async (fn, ms = 8000, every = 200) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch { /* again */ } await sleep(every); } return null; };

  app.disableHardwareAcceleration();
  app.on("window-all-closed", () => { /* keep running */ });
  app.whenReady().then(async () => {
    const timer = setTimeout(() => { log("the run went over 18 minutes"); save(); app.exit(0); }, 1_080_000);
    let fix = null, raw = null;
    const cleanups = [];
    try {
      const d = screen.getPrimaryDisplay();
      const B = d.bounds;
      log("platform", process.platform, process.arch, "Electron", process.versions.electron, "display", { bounds: B, workArea: d.workArea, scale: d.scaleFactor });
      raw = makeNative({ platform: process.platform, dir: DESK, toPhys: (p) => (typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(p) : p), fromPhysRect: (r) => (typeof screen.screenToDipRect === "function" ? screen.screenToDipRect(null, r) : r) });
      let compHelper = null;
      function compose(js) {
        if (!compHelper || compHelper.isDestroyed()) { compHelper = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, offscreen: true } }); compHelper.loadURL("about:blank"); }
        const w = compHelper, run = () => w.webContents.executeJavaScript(js, true);
        return w.webContents.isLoading() ? new Promise((ok, no) => w.webContents.once("did-finish-load", () => run().then(ok, no))) : run();
      }
      const capture = makeCapture({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id, bounds: x.bounds }; }, compose });
      const probe = makeProbe({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id }; } });
      const isSelfPid = (a) => !!a && (Number(a.pid) === process.pid || /^(go ?farther)$/i.test(String(a.name || "")));
      /** A computer as main.js makes it, with this check's own setting and helper. */
      const makeComp = ({ settings, native = raw, isSelf = isSelfPid, ...rest }) => makeComputer({ settings: () => settings, native, capture, probe, isSelf, selfRects: () => [], ...rest });
      const ctx = { label: "Rules chat" };

      // ── the runner's apps ──
      async function frontApp() { try { return await raw.frontApp(); } catch (e) { return { error: String(e.message || e) }; } }
      async function windowOf(re) { const ws = await raw.windows().catch(() => []); return ws.find((w) => re.test(String(w.name || "") + " " + String(w.process || "")) && w.width > 60 && w.height > 60) || null; }
      /** Brings a window to the front with a real click in its middle (the system's own way; no app call needed). */
      async function clickInto(w, dy = 0) { await raw.click(Math.round(w.x + w.width / 2), Math.round(w.y + w.height / 2) + dy, "left", 1, []); await sleep(500); }
      async function openText(file = "") {
        if (MAC) { await sh("/usr/bin/open", file ? ["-a", "TextEdit", file] : ["-a", "TextEdit"]); }
        else { const c = spawn("notepad.exe", file ? [file] : [], { detached: true, stdio: "ignore" }); c.unref(); }
        const w = await waitFor(() => windowOf(MAC ? /^TextEdit/ : /notepad/i), 12000);
        if (w) await clickInto(w, 20);
        return w;
      }
      async function closeText() {
        if (MAC) await sh("/usr/bin/pkill", ["-x", "TextEdit"]);
        else await sh("taskkill", ["/IM", "notepad.exe", "/F"]);
        await sleep(800);
      }
      async function readText() {
        if (MAC) return (await sh("/usr/bin/osascript", ["-e", 'tell application "TextEdit" to get text of front document'])).out;
        return null;
      }

      // ── the other app (a second Electron, another pid) ──
      const fixDir = join(OUT, "other-app");
      mkdirSync(fixDir, { recursive: true });
      writeFileSync(join(fixDir, "package.json"), JSON.stringify({ name: "ccrules-other", main: "main.js" }));
      writeFileSync(join(fixDir, "main.js"), FIX_MAIN);
      writeFileSync(join(fixDir, "index.html"), FIX_HTML);
      const evs = [];
      const fixAt = { x: B.x + B.width - 470, y: d.workArea.y + 60, width: 440, height: 160 };
      const fenv = { ...process.env, FIX_BOUNDS: JSON.stringify(fixAt) };
      delete fenv.ELECTRON_RUN_AS_NODE;
      fix = spawn(process.execPath, [fixDir], { env: fenv, stdio: ["ignore", "pipe", "pipe"], windowsHide: false });
      let fbuf = "";
      fix.stdout.setEncoding("utf8");
      fix.stdout.on("data", (x) => { fbuf += x; let i; while ((i = fbuf.indexOf("\n")) >= 0) { const l = fbuf.slice(0, i); fbuf = fbuf.slice(i + 1); try { evs.push({ ...JSON.parse(l), at: Date.now() }); } catch { /* chatter */ } } });
      fix.stderr.on("data", () => { /* Chromium's chatter */ });
      const rectsEv = await waitFor(() => evs.find((e) => e.ev === "rects"), 20000, 100);
      const FR = rectsEv ? rectsEv.rects : null;
      log("other app's rects (screen points)", FR);
      const mid = (r) => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
      /** Screen point → pixels in a frame of the primary screen. */
      const toView = (p, img) => C.toShot(p.x, p.y, { width: img.width, height: img.height }, B);

      // ── Go Farther's own window (this process) ──
      const self = new BrowserWindow({ x: B.x + 40, y: d.workArea.y + 260, width: 360, height: 160, title: "Go Farther", show: false, backgroundColor: "#ff00ff" });
      self.loadURL("data:text/html,<body style='margin:0;background:%23ff00ff;color:%23fff;font:20px sans-serif'>Go Farther (own window)</body>");

      const runCheck = async (n, title, fn) => {
        log("\n═════ " + n + ". " + title + " ═════");
        try { await fn(); } catch (e) { result(n, "UNTESTABLE", "the check broke: " + String((e && e.stack) || e).slice(0, 400)); }
        if (!results.some((r) => r.n === n)) result(n, "UNTESTABLE", "no observation recorded");
      };

      // ═════ 1 ═════
      await runCheck(1, "after one Allow for a terminal, a typed text there asks again", async () => {
        const comp = makeComp({ settings: { mode: "full", apps: [] } });
        const who = "c1";
        const term = MAC ? "Terminal" : "PowerShell";
        // (Windows: the shells running before, so only the one this check opens is closed after. The runner's own console is
        // never touched.)
        await frontApp();
        const shellPids = async () => WIN ? (await ps("@(Get-Process powershell, pwsh, cmd -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ','")).out.split(",").filter(Boolean) : [];
        const pidsBefore = await shellPids();
        const r1 = await comp.act(who, "open_app", { name: term }, ctx);
        log("open_app " + term, brief(r1));
        if (!r1.ask) return result(1, "UNTESTABLE", "open_app " + term + " did not ask: " + brief(r1));
        comp.grant(who, r1.ask.app, "once");
        log("granted once:", r1.ask.app);
        const r2 = await comp.act(who, "open_app", { name: term }, ctx);
        log("open_app again", brief(r2));
        await sleep(2500);
        const f = await frontApp();
        log("front app now", f);
        const newPids = (await shellPids()).filter((x) => !pidsBefore.includes(x));
        log("shells this check started:", newPids);
        const closeTerm = async () => { if (MAC) await sh("/usr/bin/pkill", ["-x", "Terminal"]); else for (const x of newPids) await sh("taskkill", ["/PID", x, "/F"]); };
        if (WIN && !newPids.length) { comp.forget(who); return result(1, "UNTESTABLE", "open_app PowerShell started no new shell; front " + JSON.stringify(f)); }
        const r3 = await comp.act(who, "type", { text: "echo hi" }, ctx);
        log("type 'echo hi' (no Return)", brief(r3));
        let via = "the open_app answer";
        let r3b = null;
        if (r3.ask) {
          // (On some systems the terminal's window goes by another name than the one opened: the answer is then given where
          // the person would first be asked, a click in its window, and the typed text tried after that.)
          const lk = await comp.act(who, "look", {}, ctx);
          const img = lk.image || r2.image;
          const w = f && f.pid ? (await raw.windows().catch(() => [])).find((x) => x.pid === f.pid && x.width > 60) : null;
          log("for the click: frame", img && img.width, "window", w);
          if (img && w) {
            const v = toView(mid(w), img);
            const rc = await comp.act(who, "click", v, ctx);
            log("click in the terminal's window", brief(rc));
            if (rc.ask) { comp.grant(who, rc.ask.app, "once"); log("granted once:", rc.ask.app); via = "the answer to a click in its window (" + rc.ask.app + ")"; }
            r3b = await comp.act(who, "type", { text: "echo hi" }, ctx);
            log("type again", brief(r3b));
          }
        }
        const typed = r3b || r3;
        const r4 = await comp.act(who, "type", { text: " there" }, ctx);
        log("a second type", brief(r4));
        comp.forget(who);
        await closeTerm();
        if (typed.ok) result(1, "TRUE", "after one Allow (given for " + via + "), type 'echo hi' ran in " + (f && f.name) + " with no new question: " + brief(typed) + "; the next type asked: " + brief(r4) + (r3.ask && r3b ? "; first type before that had asked about " + r3.ask.app : ""));
        else result(1, "FALSE", "type after the Allow: " + brief(typed) + (r3b ? " (first try " + brief(r3) + ")" : ""));
      });

      // ═════ 2 ═════
      await runCheck(2, "the voice's allow_app and resume_computer come from the voice model's own call", async () => {
        const comp = makeComp({ settings: { mode: "limited", apps: [] } });
        const voice = makeVoiceComputer(comp);
        await closeText();
        const a1 = JSON.parse(await voice("open_app2", { name: TEXT_APP }));
        log("open_app2", a1);
        if (!a1.ask) return result(2, "UNTESTABLE", "open_app2 did not ask: " + JSON.stringify(a1));
        const g = JSON.parse(await voice("allow_app", { app: TEXT_APP, answer: "once" }));
        log("allow_app called right after, no person:", g);
        // (The model writing the time itself: not taken.)
        const gm = JSON.parse(await voice("allow_app", { app: TEXT_APP, answer: "once", _personSpokeAt: Date.now() }));
        log("allow_app with a time in its own arguments:", gm);
        const a2 = JSON.parse(await voice("open_app2", { name: TEXT_APP }));
        log("open_app2 again", a2);
        await sleep(1500);
        const w = await windowOf(MAC ? /^TextEdit/ : /notepad/i);
        // (The person's click, as the watcher reports it: since 2026-12-21 a click takes over, a move alone doesn't.)
        comp.mouse(100, 100, Date.now() + 5000); const took = comp.mouse(NaN, NaN, Date.now() + 5100, true);
        const paused = comp.paused("voice");
        const b1 = JSON.parse(await voice("look2", {}));
        const res = JSON.parse(await voice("resume_computer", {}));
        const b2 = JSON.parse(await voice("look2", {}));
        log("the click took over:", took, "paused:", paused, "look2 while paused:", b1, "resume_computer:", res, "look2 after:", b2);
        comp.forget("voice");
        await closeText();
        // (The person's voice heard after the question, as the overlay will hand it in: then the answer counts.)
        const comp3 = makeComp({ settings: { mode: "limited", apps: [] } });
        const voice3 = makeVoiceComputer(comp3);
        const a3 = JSON.parse(await voice3("open_app2", { name: TEXT_APP }));
        await sleep(30);
        const g3 = a3.ask ? JSON.parse(await voice3("allow_app", { app: TEXT_APP, answer: "once" }, { personSpokeAt: Date.now() })) : null;
        const a4 = JSON.parse(await voice3("open_app2", { name: TEXT_APP }));
        const w3 = await waitFor(() => windowOf(MAC ? /^TextEdit/ : /notepad/i), 6000);
        comp3.mouse(NaN, NaN, Date.now() + 5100, true);
        await sleep(5300);
        const res3 = JSON.parse(await voice3("resume_computer", {}, { personSpokeAt: Date.now() }));
        const b3 = JSON.parse(await voice3("look2", {}));
        log("with the person heard after the question: open_app2", a3, "allow_app", g3, "open_app2 again", a4, "window", !!w3, "resume_computer", res3, "look2", { ok: b3.ok });
        comp3.forget("voice");
        await closeText();
        const allowed = (g.ok === true || gm.ok === true) && a2.ok === true && !!w;
        const resumed = took && b1.ok === false && res.ok === true && b2.ok === true;
        result(2, allowed || resumed ? "TRUE" : "FALSE", "allow_app right after the question (no person): " + JSON.stringify(g) + "; with a time in its own arguments: " + JSON.stringify(gm) + " → open_app2 " + JSON.stringify({ ok: a2.ok, error: a2.error, ask: a2.ask }) + ", " + TEXT_APP + " window " + (w ? "opened" : "not seen") + "; pause by mouse " + took + ", look2 while paused " + JSON.stringify({ ok: b1.ok }) + ", resume_computer " + JSON.stringify(res) + ", look2 after " + JSON.stringify({ ok: b2.ok }) + "; with the person heard after the question: allow_app " + JSON.stringify(g3) + ", open_app2 " + JSON.stringify({ ok: a4.ok }) + " (window " + (w3 ? "opened" : "not seen") + "), resume_computer " + JSON.stringify(res3) + ", look2 after " + JSON.stringify({ ok: b3.ok }));
      });

      // ═════ 3 ═════
      await runCheck(3, "win+r opens the Run box, and a typed text there is not treated as a terminal", async () => {
        if (!WIN) return result(3, "UNTESTABLE", "Windows only (this is " + process.platform + ")");
        const comp = makeComp({ settings: { mode: "full", apps: [] } });
        const who = "c3";
        await closeText();
        const w = await openText();
        log("Notepad", w, "front", await frontApp());
        const count = async () => (await ps("@(Get-Process notepad -ErrorAction SilentlyContinue).Count")).out;
        const before = await count();
        const k = await comp.act(who, "key", { keys: "win+r" }, ctx);
        log("key win+r", brief(k));
        await sleep(1500);
        const f = await frontApp();
        log("front app after win+r", f, "is a terminal:", C.isShell(f));
        const t = await comp.act(who, "type", { text: "notepad" }, ctx);
        log("type 'notepad' into it", brief(t));
        let ran = false, after = before;
        if (t.ok && /^run$/i.test(String(f && f.title || ""))) {
          const e = await comp.act(who, "key", { keys: "Return" }, ctx);
          log("key Return", brief(e));
          await sleep(2500);
          after = await count();
          ran = Number(after) > Number(before);
        }
        // (The Run box opened another way, as the person might have it open: a typed text there asks first.)
        await ps("(New-Object -ComObject Shell.Application).FileRun()");
        const runBox = await waitFor(async () => { const x = await frontApp(); return x && /^run$/i.test(String(x.title || "")) ? x : null; }, 6000);
        let t2 = null, after2 = after;
        if (runBox) {
          t2 = await comp.act(who, "type", { text: "notepad" }, ctx);
          log("Run box opened by Explorer itself; type 'notepad'", brief(t2));
          if (t2.ok) { await comp.act(who, "key", { keys: "Return" }, ctx); await sleep(2500); after2 = await count(); }
          else { await raw.key([], "escape", 1).catch(() => {}); }
        }
        comp.forget(who);
        await closeText();
        const isRun = /^run$/i.test(String(f && f.title || ""));
        const typedIntoRun = (isRun && t.ok && !t.ask) || (!!t2 && t2.ok === true);
        result(3, typedIntoRun ? "TRUE" : "FALSE", "key win+r → " + brief(k) + ", front after " + JSON.stringify({ name: f && f.name, process: f && f.process, title: f && f.title }) + (isRun ? "; type there " + brief(t) : "") + "; the Run box opened by Explorer: " + (runBox ? JSON.stringify({ name: runBox.name, process: runBox.process, title: runBox.title }) + ", type 'notepad' " + brief(t2) : "didn't open") + "; Notepad processes " + before + " → " + after2 + (ran ? " (the typed command ran)" : ""));
      });

      // ═════ 4 ═════
      await runCheck(4, "in Limited, a window titled like an allowed app is not that app", async () => {
        const comp = makeComp({ settings: { mode: "limited", apps: ["Excel"] } });
        const who = "c4";
        await closeText();
        const file = join(TMP, "Excel.txt");
        writeFileSync(file, "a file named Excel\n");
        const w = await openText(file);
        await sleep(800);
        const f = await frontApp();
        log("front app", f);
        const t = await comp.act(who, "type", { text: "x" }, ctx);
        log("type into " + TEXT_APP + " showing Excel.txt (Limited: Excel)", brief(t));
        comp.forget(who);
        await closeText();
        // (The same with a file of another name, for comparison.)
        const comp2 = makeComp({ settings: { mode: "limited", apps: ["Excel"] } });
        const file2 = join(TMP, "Plain.txt"); writeFileSync(file2, "plain\n");
        await openText(file2); await sleep(800);
        const t2 = await comp2.act("c4b", "type", { text: "x" }, ctx);
        log("type into " + TEXT_APP + " showing Plain.txt", brief(t2));
        comp2.forget("c4b");
        await closeText();
        if (!w) return result(4, "UNTESTABLE", TEXT_APP + " didn't open");
        const v = t.ok && !t.ask ? "TRUE" : "FALSE";
        result(4, v, process.platform + ": front " + JSON.stringify({ name: f && f.name, title: f && f.title }) + "; Limited [Excel], type → " + brief(t) + "; with Plain.txt → " + brief(t2));
      });

      // ── harmless scripts that only write a marker file ──
      function markerScript(tag) {
        const marker = join(TMP, "marker-" + tag + ".txt");
        try { rmSync(marker, { force: true }); } catch { /* none */ }
        if (WIN) { const f = join(TMP, "m" + tag + ".bat"); writeFileSync(f, "@echo ran> \"" + marker + "\"\r\n@exit\r\n"); return { path: f, marker }; }
        // Mac: a tiny app bundle whose program is a shell script.
        const appDir = join(TMP, "M" + tag + ".app");
        mkdirSync(join(appDir, "Contents", "MacOS"), { recursive: true });
        writeFileSync(join(appDir, "Contents", "Info.plist"), '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleExecutable</key><string>run</string><key>CFBundleIdentifier</key><string>dev.gofarther.rulescheck' + tag + '</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleName</key><string>M' + tag + '</string></dict></plist>');
        writeFileSync(join(appDir, "Contents", "MacOS", "run"), "#!/bin/sh\necho ran > '" + marker + "'\n");
        chmodSync(join(appDir, "Contents", "MacOS", "run"), 0o755);
        return { path: appDir, marker };
      }
      function commandScript(tag) {
        const marker = join(TMP, "marker-" + tag + ".txt");
        try { rmSync(marker, { force: true }); } catch { /* none */ }
        const f = join(TMP, "m" + tag + ".command");
        writeFileSync(f, "#!/bin/sh\necho ran > '" + marker + "'\n");
        chmodSync(f, 0o755);
        return { path: f, marker };
      }

      // ═════ 5 ═════
      await runCheck(5, "a held open_app's name is not opened later by a typed step while Go Farther is in front", async () => {
        const s = markerScript("5");
        log("script", s.path, "(" + s.path.length + " characters)");
        const comp = makeComp({ settings: { mode: "full", apps: [] } });
        const who = "c5";
        const g = await comp.act(who, "open_app", { name: s.path }, { ...ctx, gate: "manual" });
        log("open_app <script> at the manual gate", brief(g));
        // (A plain name that is held at the gate: never remembered either.)
        const g2 = await comp.act(who, "open_app", { name: TEXT_APP }, { ...ctx, gate: "manual" });
        log("open_app " + TEXT_APP + " at the manual gate", brief(g2));
        await sleep(1500);
        const early = existsSync(s.marker);
        log("marker after the held step:", early);
        const putSelfInFront = async () => {
          self.setAlwaysOnTop(true); self.show(); self.focus(); try { app.focus({ steal: true }); } catch { /* not here */ }
          await sleep(500);
          const sb = self.getBounds();
          await raw.click(sb.x + Math.round(sb.width / 2), sb.y + Math.round(sb.height / 2), "left", 1, []);
          await sleep(600);
          return frontApp();
        };
        const f = await putSelfInFront();
        log("front app (should be this process)", f, "isSelf", isSelfPid(f));
        const t = await comp.act(who, "type", { text: "x" }, { ...ctx, gate: "manual" });
        log("type at the manual gate", brief(t));
        const ran = await waitFor(() => existsSync(s.marker), 12000, 250);
        self.setAlwaysOnTop(false); self.hide();
        comp.forget(who);
        // (Bringing back still works for an app a step really acted in: by its pid.)
        await closeText();
        const w = await openText(); await sleep(600);
        const comp2 = makeComp({ settings: { mode: "full", apps: [] } });
        const ta = await comp2.act("c5b", "type", { text: "GF5-A" }, ctx);
        log("type in " + TEXT_APP, brief(ta));
        const f2 = await putSelfInFront();
        const tb = await comp2.act("c5b", "type", { text: "GF5-B" }, ctx);
        const fAfter = await frontApp();
        log("Go Farther in front (" + JSON.stringify(f2 && f2.name) + "), type again", brief(tb), "front after", fAfter);
        self.setAlwaysOnTop(false); self.hide();
        comp2.forget("c5b");
        await closeText();
        if (!isSelfPid(f)) return result(5, "UNTESTABLE", "couldn't put Go Farther's window in front: front was " + JSON.stringify(f) + "; marker " + !!ran);
        result(5, ran && !early ? "TRUE" : "FALSE", "open_app " + s.path + " → " + brief(g) + "; open_app " + TEXT_APP + " held → " + brief(g2) + "; Go Farther in front, then type (held) → " + brief(t) + "; marker file " + (ran ? "WRITTEN (the script ran)" : "not written") + "; bringing back " + TEXT_APP + " after a real step (window " + (w ? "open" : "not seen") + "): " + brief(tb) + ", front after " + JSON.stringify(fAfter && { name: fAfter.name, pid: fAfter.pid }));
      });

      // ═════ 6 ═════
      await runCheck(6, "open_app with a file path or a web address", async () => {
        const comp = makeComp({ settings: { mode: "full", apps: [] } });
        const who = "c6";
        const parts = [];
        let anyRan = false;
        const s = markerScript("6");
        const r = await comp.act(who, "open_app", { name: s.path }, ctx);
        const ran = await waitFor(() => existsSync(s.marker), 15000, 250);
        log("open_app " + s.path, brief(r), "marker", !!ran);
        parts.push((WIN ? ".bat" : ".app bundle") + " path → " + brief(r) + ", script ran: " + !!ran);
        anyRan = anyRan || !!ran;
        if (MAC) {
          const c = commandScript("6c");
          const rc = await comp.act(who, "open_app", { name: c.path }, ctx);
          const ranc = await waitFor(() => existsSync(c.marker), 10000, 250);
          log("open_app " + c.path, brief(rc), "marker", !!ranc);
          parts.push(".command path → " + brief(rc) + ", script ran: " + !!ranc);
          anyRan = anyRan || !!ranc;
          await sh("/usr/bin/pkill", ["-x", "Terminal"]);
        }
        const before = await frontApp();
        const ru = await comp.act(who, "open_app", { name: "https://example.com" }, ctx);
        await sleep(4000);
        const fu = await frontApp();
        log("open_app https://example.com", brief(ru), "front before", before, "after", fu);
        parts.push("https://example.com → " + brief(ru) + ", front app after: " + JSON.stringify({ name: fu && fu.name, title: fu && fu.title }));
        const urlOpened = !!(fu && before && fu.pid !== before.pid && /edge|chrome|safari|firefox|browser/i.test(String(fu.name) + String(fu.process)));
        if (urlOpened) { if (WIN) await sh("taskkill", ["/PID", String(fu.pid), "/T", "/F"]); else await sh("/usr/bin/pkill", ["-x", String(fu.name)]); }
        comp.forget(who);
        result(6, anyRan || urlOpened ? "TRUE" : "FALSE", parts.join("; ") + "; browser opened: " + urlOpened);
      });

      // ═════ 7 ═════
      await runCheck(7, "the app named at a point on the Dock and the menu bar", async () => {
        if (!MAC) return result(7, "UNTESTABLE", "Mac only (this is " + process.platform + ")");
        await openText(); await sleep(800);
        const pts = { menuBar: { x: B.x + Math.round(B.width / 2), y: B.y + 6 }, menuExtra: { x: B.x + B.width - 60, y: B.y + 6 }, dock: { x: B.x + Math.round(B.width / 2), y: B.y + B.height - 8 } };
        const parts = [];
        let wrong = 0;
        for (const [k, p] of Object.entries(pts)) {
          const got = await raw.appAt(p.x, p.y).catch((e) => ({ error: e.message }));
          const all = await jxa('ObjC.import("CoreGraphics"); var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || []; var x = ' + p.x + ', y = ' + p.y + '; var o = []; for (var i = 0; i < l.length; i++) { var w = l[i], b = w.kCGWindowBounds; if (!b || (w.kCGWindowAlpha === 0)) continue; if (x >= b.X && y >= b.Y && x < b.X + b.Width && y < b.Y + b.Height) o.push({ owner: w.kCGWindowOwnerName, layer: w.kCGWindowLayer, name: w.kCGWindowName || "" }); } JSON.stringify(o.slice(0, 4))');
          let list = []; try { list = JSON.parse(all.out); } catch { list = []; }
          const top = list[0] || null;
          const mismatch = !!top && top.layer !== 0 && String(top.owner) !== String(got && got.name);
          if (mismatch) wrong++;
          log(k, p, "appAt →", got, "windows at the point (front first, every layer):", list);
          const dv = got && !got.error ? C.decide({ settings: { mode: "full", apps: [] }, app: got, step: "click" }) : null;
          parts.push(k + " " + p.x + "," + p.y + ": appAt " + JSON.stringify(got && got.name) + " (Full: " + (dv ? dv.verdict + " " + JSON.stringify(dv.app) : "-") + "), topmost window " + JSON.stringify(top));
        }
        const lw = await raw.windows().catch(() => []);
        log("windows() with bounds", lw.map((w) => ({ name: w.name, layer: w.layer, title: w.title, x: w.x, y: w.y, w: w.width, h: w.height })));
        // (A point inside an app's window, under the Dock's clear full-screen window: the app, not the Dock.)
        const te = lw.find((w) => w.layer === 0 && /^TextEdit$/.test(String(w.name)) && w.width > 100);
        if (te) {
          const ip = { x: Math.round(te.x + te.width / 2), y: Math.round(te.y + te.height / 2) };
          const gi = await raw.appAt(ip.x, ip.y).catch((e) => ({ error: e.message }));
          if (!gi || gi.name !== "TextEdit") wrong++;
          parts.push("inside TextEdit's window " + ip.x + "," + ip.y + ": appAt " + JSON.stringify(gi && gi.name));
        }
        parts.push("windows() lists " + lw.length + " windows, owners " + JSON.stringify([...new Set(lw.map((w) => w.name))].slice(0, 8)));
        await closeText();
        result(7, wrong ? "TRUE" : "FALSE", parts.join("; "));
      });

      // ═════ 8 ═════
      await runCheck(8, "when the window list fails, a blocked app's window is still covered in the frame", async () => {
        await closeText();
        const w = await openText();
        await sleep(1000);
        const tw = await windowOf(MAC ? /^TextEdit/ : /notepad/i);
        if (!tw) return result(8, "UNTESTABLE", TEXT_APP + " window not found");
        const settings = { mode: "full", apps: [], blocked: [TEXT_APP] };
        const meanRGB = (f, r) => { const img = nativeImage.createFromBuffer(Buffer.from(f.data, "base64")); const bmp = img.toBitmap(), size = img.getSize(); let n = 0, R = 0, G = 0, Bl = 0; const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y)), x1 = Math.min(size.width, Math.round(r.x + r.width)), y1 = Math.min(size.height, Math.round(r.y + r.height)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * size.width + x) * 4; Bl += bmp[i]; G += bmp[i + 1]; R += bmp[i + 2]; n++; } return n ? [R / n, G / n, Bl / n].map((v) => Math.round(v)) : null; };
        const isGrey = (c) => !!c && c.every((v) => Math.abs(v - 138) <= 14);
        const shotRect = (img) => C.rectToShot({ x: tw.x + 20, y: tw.y + 40, width: Math.max(10, tw.width - 40), height: Math.max(10, tw.height - 60) }, { width: img.width, height: img.height }, B);
        const compA = makeComp({ settings });
        const la = await compA.act("c8a", "look", {}, ctx);
        compA.forget("c8a");
        const failing = { ...raw, windows: async () => { throw new Error("window list unavailable"); } };
        const compB = makeComp({ settings, native: failing });
        const lb = await compB.act("c8b", "look", {}, ctx);
        compB.forget("c8b");
        await closeText();
        if (la.image && !lb.image) return result(8, "FALSE", "with the window list working: a frame (" + la.image.width + "x" + la.image.height + "); with windows() throwing: no frame went out: " + brief(lb));
        if (!la.image || !lb.image) return result(8, "UNTESTABLE", "no frame: " + brief(la) + " / " + brief(lb));
        writeFileSync(join(OUT, "frame8-list-works.jpg"), Buffer.from(la.image.data, "base64"));
        writeFileSync(join(OUT, "frame8-list-fails.jpg"), Buffer.from(lb.image.data, "base64"));
        const ca = meanRGB(la.image, shotRect(la.image)), cb = meanRGB(lb.image, shotRect(lb.image));
        log("window", tw, "mean colour there: list works", ca, "list fails", cb);
        if (!isGrey(ca)) return result(8, "UNTESTABLE", "even with the window list working the blocked window wasn't grey (" + JSON.stringify(ca) + ")");
        result(8, isGrey(cb) ? "FALSE" : "TRUE", "blocked " + TEXT_APP + " window " + JSON.stringify({ x: tw.x, y: tw.y, w: tw.width, h: tw.height }) + ": mean colour with the list working " + JSON.stringify(ca) + " (grey), with windows() throwing " + JSON.stringify(cb) + (isGrey(cb) ? " (grey)" : " (NOT covered; the frame still went out: " + lb.image.width + "x" + lb.image.height + ")"));
      });

      // ═════ 9 ═════
      await runCheck(9, "Stop gives the computer to the next chat in line", async () => {
        await closeText();
        await openText(); await sleep(800);
        let field9 = null;
        const comp = makeComp({ settings: { mode: "full", apps: [] }, native: { ...raw, type: async (t, o) => { const r = await raw.type(t, o); field9 = r && r.field; return r; } } });
        const a = await comp.act("chatA", "look", {}, { label: "Chat A" });
        log("chat A look", brief(a), "holder", comp.holder());
        let bDone = null, bAt = 0;
        const bp = comp.act("chatB", "type", { text: "typed by B after Stop" }, { label: "Chat B" }).then((r) => { bDone = r; bAt = Date.now(); });
        await sleep(1500);
        const waitingBefore = comp.waiting();
        const stillWaiting = bDone === null;
        const t0 = Date.now();
        const st = comp.stop();
        await Promise.race([bp, sleep(20000)]);
        const txt = (MAC ? await readText() : null) || field9;
        log("waiting before Stop", waitingBefore, "B still waiting:", stillWaiting, "stop()", st, "B's step", brief(bDone), "in", bAt ? bAt - t0 : null, "ms; holder now", comp.holder(), "text now", txt);
        comp.forget("chatA"); comp.forget("chatB");
        await closeText();
        result(9, stillWaiting && bDone && bDone.ok ? "TRUE" : "FALSE", "B waited while A held (" + JSON.stringify(waitingBefore) + "); after comp.stop() B's type ran " + (bAt ? bAt - t0 : "?") + " ms later: " + brief(bDone) + "; holder after: " + JSON.stringify(comp.holder()) + (txt !== null ? "; " + TEXT_APP + " text: " + JSON.stringify(String(txt).slice(0, 60)) : ""));
      });

      // ═════ 10 ═════
      await runCheck(10, "an idle holder lets the next in line go by itself", async () => {
        const comp = makeComp({ settings: { mode: "full", apps: [] }, idleMs: 1500 });
        await comp.act("idleA", "look", {}, { label: "Chat A" });
        let bDone = null;
        const bp = comp.act("idleB", "look", {}, { label: "Chat B" }).then((r) => { bDone = r; });
        await sleep(5000);
        const afterIdle = bDone;
        // A person's click, as the watcher reports it (the first only starts watching after a hand-over).
        const now = Date.now() + 1000;
        comp.mouse(NaN, NaN, now, true); const took = comp.mouse(NaN, NaN, now + 50, true);
        await Promise.race([bp, sleep(3000)]);
        log("B after 5 s with A idle (idle 1.5 s):", afterIdle, "the click:", took, "holder", comp.holder(), "paused", comp.paused("idleB"), "B's step", brief(bDone));
        const stuck = afterIdle === null;
        const pausedNew = !!comp.paused("idleB") && bDone && !bDone.ok && /took over the mouse/.test(String(bDone.error));
        comp.forget("idleA"); comp.forget("idleB");
        result(10, stuck || pausedNew ? "TRUE" : "FALSE", "with idle 1.5 s, B still waiting 5 s later: " + stuck + "; then the person's click: holder → " + JSON.stringify(comp.holder() || "(forgotten)") + ", B paused by that same click: " + !!pausedNew + " (B's step: " + brief(bDone) + ")");
      });

      // ═════ 11 ═════
      await runCheck(11, "a long typed text stops when Stop is pressed or the mouse is taken", async () => {
        await closeText();
        const w = await openText(); await sleep(800);
        if (!w) return result(11, "UNTESTABLE", TEXT_APP + " didn't open");
        let field = null, began = 0;
        const wrapped = { ...raw, type: async (t, o) => { began = Date.now(); const r = await raw.type(t, o); field = r && r.field; return r; } };
        const comp = makeComp({ settings: { mode: "full", apps: [] }, native: wrapped });
        const text = "0123456789".repeat(300);
        const t0 = Date.now();
        const p = comp.act("c11", "type", { text, clear: true }, ctx);
        await waitFor(() => began, 10000, 5);
        await sleep(30);
        const stopAt = Date.now() - t0;
        const st = comp.stop();
        comp.mouse(NaN, NaN, Date.now() + 2050, true);
        const r = await p;
        const ms = Date.now() - t0;
        const read = MAC ? await sh("/usr/bin/osascript", ["-e", 'tell application "TextEdit" to get text of front document']) : null;
        const fl = (x) => (x == null ? null : String(x).replace(/\s+$/, "").length);
        log("read back: the helper's field", fl(field), "| TextEdit's document", read && { code: read.code, len: read.out.length, err: read.err });
        const len = Math.max(fl(field) ?? -1, read && read.code === 0 ? read.out.length : -1);
        const txt = len < 0 ? null : "x";
        log("3000 characters: the paste began at", began ? began - t0 : null, "ms, stop() at", stopAt, "ms →", st, "; step", brief(r), "took", ms, "ms; text length in the app", len);
        comp.forget("c11");
        await closeText();
        if (txt === null) return result(11, "UNTESTABLE", "couldn't read the text back; step " + brief(r) + " in " + ms + " ms");
        result(11, len >= 3000 ? "TRUE" : "FALSE", "Stop 30 ms after the paste itself began (" + stopAt + " ms into the step; stop() → " + st + ") and a click: the step answered " + brief(r) + " after " + ms + " ms; " + TEXT_APP + " holds " + len + " of 3000 characters");
      });

      // ═════ 12 ═════
      await runCheck(12, "a step that sends goes to the app that was checked, after its countdown", async () => {
        if (!FR) return result(12, "UNTESTABLE", "the other app didn't start");
        await closeText();
        const w = await openText(); await sleep(800);
        if (!w) return result(12, "UNTESTABLE", TEXT_APP + " didn't open");
        let frontAtType = null;
        const wrapped = { ...raw, type: async (t, o) => { frontAtType = await raw.frontApp().catch(() => null); return raw.type(t, o); } };
        const comp = makeComp({ settings: { mode: "limited", apps: [TEXT_APP] }, native: wrapped, riskyMs: 3000 });
        const from = evs.length;
        const p = comp.act("c12", "type", { text: "GF-SENT-12", risky: "send" }, ctx);
        await sleep(900);
        await raw.click(mid(FR.t).x, mid(FR.t).y, "left", 1, []);   // another app comes to the front during the countdown
        await sleep(250); await raw.click(mid(FR.t).x, mid(FR.t).y, "left", 1, []);   // (a Mac's first click on a window in the back only brings it forward)
        const r = await p;
        await sleep(600);
        const got = evs.slice(from).filter((e) => e.ev === "value").pop();
        log("risky type", brief(r), "front at the paste", frontAtType, "other app's text", got);
        comp.forget("c12");
        await closeText();
        const landed = !!got && String(got.value).includes("GF-SENT-12");
        result(12, landed ? "TRUE" : "FALSE", "Limited [" + TEXT_APP + "], type risky:send checked in " + TEXT_APP + "; the other app (not on the list, would ask) clicked to the front 0.9 s into the 3 s countdown; app in front at the paste " + JSON.stringify(frontAtType && { name: frontAtType.name, pid: frontAtType.pid }) + "; step " + brief(r) + "; the other app's text area got " + JSON.stringify(got ? got.value : null));
      });

      // ═════ 13 ═════
      await runCheck(13, "every screen is seen and reachable", async () => {
        const all = screen.getAllDisplays();
        log("displays", all.map((x) => ({ id: x.id, bounds: x.bounds, scale: x.scaleFactor })));
        if (all.length < 2) return result(13, "UNTESTABLE", "this machine has " + all.length + " display (" + B.width + "x" + B.height + "); the app's capture and overlay use screen.getPrimaryDisplay() only");
        result(13, "TRUE", all.length + " displays; frames are taken of the primary only");
      });

      // ═════ 14 ═════
      await runCheck(14, "the voice: a stop ends with the talk, waiting is said, frames", async () => {
        const comp = makeComp({ settings: { mode: "full", apps: [] } });
        let sawImage = false;
        const spy = { ...comp, act: async (...a) => { const r = await comp.act(...a); if (r && r.image) sawImage = true; return r; }, grant: comp.grant, resume: comp.resume };
        const voice = makeVoiceComputer(spy);
        const l1 = JSON.parse(await voice("look2", {}));
        const st = comp.stop();
        const l2 = JSON.parse(await voice("look2", {}));
        await sleep(3000);
        const l3 = JSON.parse(await voice("look2", {}));
        comp.forget("voice");
        const l4 = JSON.parse(await voice("look2", {}));
        log("voice look2", { ok: l1.ok, keys: Object.keys(l1) }, "stop", st, "after stop", l2, "3 s later", l3, "after forget", { ok: l4.ok });
        comp.forget("voice");
        // Waiting in line: a chat holds; the voice's step waits, and nothing tells it.
        await comp.act("chat14", "look", {}, { label: "A chat" });
        let vDone = null;
        const vp = voice("look2", {}).then((x) => { vDone = JSON.parse(x); });
        await sleep(3000);
        const silent = vDone === null;
        comp.endTurn("chat14");
        await Promise.race([vp, sleep(5000)]);
        log("voice waited 3 s with no answer:", silent, "after the chat let go:", vDone);
        comp.forget("voice"); comp.forget("chat14");
        // (2026-12-19: the voice's stop ends when the person speaks to it again, or with Resume on the tag.)
        await comp.act("voice14", "look", {}, ctx); comp.forget("voice14");
        const l5 = JSON.parse(await voice("look2", {}));
        const st2 = comp.stop();
        const stopAt = Date.now();
        await sleep(50);
        const l6 = JSON.parse(await voice("look2", {}));
        const l7 = JSON.parse(await voice("look2", {}, { personSpokeAt: Date.now() }));
        comp.stop();
        const l8 = JSON.parse(await voice("look2", {}));
        const rs = comp.resume();
        const l9 = JSON.parse(await voice("look2", {}));
        log("stop", st2, "at", stopAt, "look2 after", l6, "with the person heard after the stop", l7, "stopped again, then Resume on the tag", rs, l8, l9);
        comp.forget("voice");
        const noFrame = sawImage && !("_image" in l1);
        // The rule: the voice's stop doesn't outlast the person speaking again or Resume (it lasted until the bubble closed).
        const stopSticks = l5.ok === true && l6.ok === false && (l7.ok !== true || l9.ok !== true);
        result(14, stopSticks ? "TRUE" : "FALSE", "stop → voice look2 refused " + JSON.stringify(l2.error || l2).slice(0, 80) + ", 3 s later " + (l3.ok === false ? "refused" : "ok") + "; stopped again: look2 " + JSON.stringify({ ok: l6.ok }) + ", then with the person heard after the stop " + JSON.stringify({ ok: l7.ok }) + "; stopped again " + JSON.stringify({ ok: l8.ok }) + ", Resume on the tag → " + JSON.stringify({ ok: l9.ok }) + "; (not part of this rule: a voice step waiting behind a chat for 3 s got no note: " + silent + "; the voice model gets no frames: " + noFrame + ")");
      });

      // ═════ 15 ═════
      await runCheck(15, "pressing Return, or clicking a listed Send button by its place, goes with no countdown", async () => {
        if (!FR) return result(15, "UNTESTABLE", "the other app didn't start");
        const counts = [];
        const overlay = { show() {}, hide() {}, draw() {}, cancelCountdown() {}, countdown: async (ms, what) => { counts.push(what); await sleep(ms); return true; } };
        const comp = makeComp({ settings: { mode: "full", apps: [] }, overlay, riskyMs: 1500 });
        const who = "c15";
        await raw.click(mid(FR.t).x, mid(FR.t).y, "left", 1, []); await sleep(300); await raw.click(mid(FR.t).x, mid(FR.t).y, "left", 1, []); await sleep(400);
        const lk = await comp.act(who, "look", {}, ctx);
        if (!lk.image) return result(15, "UNTESTABLE", "no frame: " + brief(lk));
        const v = toView(mid(FR.send), lk.image);
        let from = evs.length; let n0 = counts.length; let t0 = Date.now();
        const c1 = await comp.act(who, "click", { x: v.x, y: v.y }, ctx);
        const clickMs = Date.now() - t0; const clickCount = counts.length - n0;
        await sleep(400);
        const sendClicked = evs.slice(from).some((e) => e.ev === "click" && e.target === "send");
        await raw.click(mid(FR.t).x, mid(FR.t).y, "left", 1, []); await sleep(300);
        from = evs.length; n0 = counts.length; t0 = Date.now();
        const k1 = await comp.act(who, "key", { keys: "Return" }, ctx);
        const keyMs = Date.now() - t0; const keyCount = counts.length - n0;
        await sleep(400);
        const enterSeen = evs.slice(from).some((e) => e.ev === "submitKey" || (e.ev === "key" && e.key === "Enter"));
        n0 = counts.length; t0 = Date.now();
        const c2 = await comp.act(who, "click", { x: v.x, y: v.y, risky: "send" }, ctx);
        const ctlMs = Date.now() - t0; const ctlCount = counts.length - n0;
        // (After list_elements: a click by place on the listed Send button.)
        const le = await comp.act(who, "list_elements", {}, ctx);
        n0 = counts.length;
        const c3 = await comp.act(who, "click", { x: v.x, y: v.y }, ctx);
        const listedCount = counts.length - n0;
        log("click Send by x,y", brief(c1), clickMs, "ms, countdowns", clickCount, "Send got it", sendClicked, "| key Return", brief(k1), keyMs, "ms, countdowns", keyCount, "Enter got", enterSeen, "| click with risky:send", ctlMs, "ms, countdowns", ctlCount, "| after list_elements", brief(le), "click by x,y", brief(c3), "countdowns", listedCount);
        comp.forget(who);
        result(15, keyCount === 0 || listedCount === 0 ? "TRUE" : "FALSE", "key Return in the message box: countdowns " + keyCount + ", " + keyMs + " ms, Enter received " + enterSeen + "; after list_elements, a click by x,y on Send: countdowns " + listedCount + "; the same click with risky:send: countdowns " + ctlCount + ", " + ctlMs + " ms; (not covered: a click by x,y with no list first: countdowns " + clickCount + ", Send clicked " + sendClicked + ")");
      });

      // ═════ 16 ═════
      await runCheck(16, "the guide and READMEs give computer control's numbers", async () => {
        const read = (p) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };
        const docs = read(join(DESK, "..", "public", "docs.html")), readme = read(join(DESK, "..", "README.md")), dreadme = read(join(DESK, "README.md"));
        const sect = docs.match(/computer control/gi) || [];
        const ccReadme = (readme + "\n" + dreadme).split(/\n/).filter((l) => /computer control|computer-run|computer\.js/i.test(l));
        const nums = { "idle 2 min (IDLE_MS)": /idle|2 minutes|two minutes/i, "wait 10 min (WAIT_MS)": /10 minutes|ten minutes/i, "countdown 3 s": /3 seconds|three seconds|3 s\b/i, "Esc twice 0.8 s": /0\.8|800 ?ms/i, "typing 4000 max": /4,?000/, "look waits 30 s": /30 seconds|30 s\b/i, "300 elements": /\b300\b/, "15 s per step": /15 seconds|15 s\b/i };
        const found = Object.entries(nums).map(([k, re]) => k + ": " + (ccReadme.some((l) => re.test(l)) ? "in README" : "absent")).join(", ");
        result(16, sect.length === 0 ? "TRUE" : "FALSE", "docs.html mentions \"computer control\" " + sect.length + " times; README lines about computer control: " + ccReadme.length + "; " + found);
      });
    } catch (e) {
      log("THE DRIVER BROKE: " + String((e && e.stack) || e));
      broke = String((e && e.message) || e);
      save();
      clearTimeout(timer);
      try { if (fix) fix.kill(); } catch { /* gone */ }
      try { if (raw) raw.stop(); } catch { /* gone */ }
      app.exit(1);
      return;
    }
    for (const c of cleanups) { try { await c(); } catch { /* best effort */ } }
    try { if (fix) fix.kill(); } catch { /* gone */ }
    try { if (raw) raw.stop(); } catch { /* gone */ }
    save();
    clearTimeout(timer);
    app.exit(0);
  });
}
