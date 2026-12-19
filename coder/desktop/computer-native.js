// COMPUTER CONTROL ON EACH SYSTEM (owner, 2026-12-17): the mouse, the keyboard, which app is where, opening an app, and the
// screen's list of buttons and fields (its accessibility list), done by the system's own tools, with nothing to build:
//   - Mac: a small JavaScript for Automation script (computer-mac.jxa) run by the Mac's own `osascript` for each step: Core
//     Graphics events for the mouse and scrolling, System Events for keys and the buttons list, the clipboard and cmd+v for
//     typing (2026-12-18: keystrokes were changed by the Mac's auto-capitalization, "hello" became "Hello"), NSWorkspace and the
//     window list for which app is where. It needs the Accessibility permission (and Screen Recording for the window names and
//     the screenshots), asked when Limited or Full is first chosen.
//   - Windows: one PowerShell kept running while computer control is used (computer-win.ps1), with .NET's SendInput for the
//     mouse and keys, the clipboard and ctrl+v for typing, and UI Automation for the buttons list and reading a field back. Windows asks for no permission.
// Why not a native add-on: one would need building for each Electron and each system; these ship as text files, run on every
// supported version, and a failure is only a step that says it couldn't be done. A faster helper can replace this file later
// with the same functions.
// Coordinates here are the screen's points (Electron's DIP). On Windows the helper works in physical pixels, so they are
// converted with the functions main.js gives (screen.dipToScreenPoint / screenToDipRect).
"use strict";

const path = require("node:path");
const { spawn: nodeSpawn, execFile: nodeExecFile } = require("node:child_process");

const MAC_SCRIPT = "computer-mac.jxa";
const WIN_SCRIPT = "computer-win.ps1";
const STEP_MS = 15_000;

/** The app's own copy of a script (unpacked from the app's archive, so the system can read it). */
const scriptPath = (dir, f) => path.join(String(dir).replace(/app\.asar(?=[\\/]|$)/, "app.asar.unpacked"), f);

/** Mac: each step is one `osascript -l JavaScript <script> <json>`; the script answers one line of JSON. */
function macRunner({ dir, execFile = nodeExecFile, ms = STEP_MS }) {
  const file = scriptPath(dir, MAC_SCRIPT);
  return (op, args = {}) => new Promise((ok, no) => {
    execFile("/usr/bin/osascript", ["-l", "JavaScript", file, JSON.stringify({ op, ...args })], { timeout: ms, maxBuffer: 4_000_000, windowsHide: true }, (err, stdout) => {
      if (err && !stdout) return no(new Error(/not allowed|assistive|1002|-25211|-1719/i.test(String(err.message || "")) ? "the Mac's Accessibility permission isn't on for Go Farther (System Settings, Privacy & Security, Accessibility)" : String(err.message || err).split("\n")[0].slice(0, 200)));
      let r; try { r = JSON.parse(String(stdout || "").trim().split("\n").pop()); } catch { return no(new Error("the Mac's helper gave no answer")); }
      if (!r || r.ok !== true) return no(new Error(String((r && r.error) || "the Mac's helper couldn't do it").slice(0, 300)));
      ok(r.value);
    });
  });
}

/** JSON with every character past ASCII written as \uXXXX (surrogate pairs as two), which any code page carries unchanged. */
const asciiJson = (v) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

/** Windows: one PowerShell kept running; each step is a line of JSON in, a line of JSON out, by id. */
function winRunner({ dir, spawn = nodeSpawn, ms = STEP_MS }) {
  let child = null, buf = "", n = 0;
  const waiting = new Map();
  function start() {
    if (child) return child;
    const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    child = spawn(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath(dir, WIN_SCRIPT)], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        let r; try { r = JSON.parse(line); } catch { continue; }
        const w = waiting.get(r && r.id); if (!w) continue;
        waiting.delete(r.id); w(r);
      }
    });
    const gone = () => { child = null; buf = ""; for (const w of waiting.values()) w({ ok: false, error: "the Windows helper stopped" }); waiting.clear(); };
    child.on("exit", gone); child.on("error", gone);
    return child;
  }
  const run = (op, args = {}) => new Promise((ok, no) => {
    let c; try { c = start(); } catch (e) { return no(e); }
    const id = ++n;
    const t = setTimeout(() => { waiting.delete(id); no(new Error("the Windows helper didn't answer")); }, ms);
    waiting.set(id, (r) => { clearTimeout(t); if (r && r.ok === true) ok(r.value); else no(new Error(String((r && r.error) || "the Windows helper couldn't do it").slice(0, 300))); });
    // (Every character past ASCII sent as \uXXXX, 2026-12-18: Windows PowerShell reads its input in the console's old code page,
    // so "こんにちは" arrived as "πüôπéô…" on GitHub's real Windows, and the field read back the same, so nothing said so.)
    try { c.stdin.write(asciiJson({ id, op, ...args }) + "\n"); } catch (e) { clearTimeout(t); waiting.delete(id); no(e); }
  });
  run.stop = () => { if (child) { try { child.stdin.end(); child.kill(); } catch { /* gone */ } child = null; } };
  return run;
}

/**
 * The helper for this system. `toPhys({x,y})` and `fromPhysRect({x,y,width,height})` convert for Windows (identity elsewhere).
 * Every function takes and gives screen points.
 */
function makeNative({ platform = process.platform, dir = __dirname, run = null, toPhys = (p) => p, fromPhysRect = (r) => r, selfPid = process.pid } = {}) {
  const r = run || (platform === "darwin" ? macRunner({ dir }) : platform === "win32" ? winRunner({ dir }) : null);
  const none = () => Promise.reject(new Error("computer control works on Mac and Windows only"));
  if (!r) return { supported: false, frontApp: none, appAt: none, windows: none, click: none, type: none, key: none, scroll: none, drag: none, openApp: none, activate: none, hideApp: none, elements: none, stop() {} };
  const win = platform === "win32";
  const P = (x, y) => (win ? toPhys({ x, y }) : { x, y });
  const R = (o) => (win && o ? { ...o, ...fromPhysRect({ x: o.x, y: o.y, width: o.width, height: o.height }) } : o);
  return {
    supported: true,
    frontApp: () => r("frontApp"),
    // (Mac, 2026-12-19: the topmost window at the point on any layer, the menu bar and the Dock included; this app's own
    // windows above the apps (the overlay, the voice's layer) are passed over by its pid.)
    appAt: (x, y) => r("appAt", { ...P(x, y), skip: Number(selfPid) || 0 }),
    windows: async () => ((await r("windows")) || []).map(R),
    click: (x, y, button = "left", count = 1, mods = []) => r("click", { ...P(x, y), button, count, mods }),
    // TYPING BY PASTE (2026-12-18): the helper puts the text on the clipboard, presses cmd+v / ctrl+v and puts the person's
    // clipboard back; keystrokes only when a field takes no paste. A newline at the very end is a real Return key after it (so
    // "query\n" still submits a search box); newlines inside are pasted with the text. → { method: "paste" | "keys" | "none",
    // field: the focused field's text read back after (null when it can't be read) }.
    type: async (text, o = {}) => {
      const t = String(text == null ? "" : text).replace(/\r\n?/g, "\n");
      const body = t.replace(/\n+$/, ""), returns = t.length - body.length;
      let v = { method: "none", field: null };
      if (body || o.clear === true) v = (await r("type", { text: body, clear: o.clear === true })) || v;
      if (returns) await r("key", { mods: [], key: "return", repeat: Math.min(20, returns) });
      return { method: String(v.method || "paste"), field: typeof v.field === "string" ? v.field : null };
    },
    key: (mods, key, repeat = 1) => r("key", { mods, key, repeat }),
    scroll: (x, y, dx, dy) => r("scroll", { ...P(x, y), dx, dy }),
    drag: (x1, y1, x2, y2) => { const a = P(x1, y1), b = P(x2, y2); return r("drag", { x: a.x, y: a.y, x2: b.x, y2: b.y }); },
    openApp: (name) => r("openApp", { name }),
    // (A RUNNING APP BROUGHT TO THE FRONT by its pid, 2026-12-19: never opened again by a name. Mac: the running application is
    // activated; Windows: its window is made the foreground window.)
    activate: (pid, bundle = "") => r("activate", { pid: Number(pid) || 0, bundle: String(bundle || "") }),
    hideApp: (pid) => r("hideApp", { pid: Number(pid) || 0 }),
    elements: async () => { const v = (await r("elements")) || {}; return { ...v, elements: (Array.isArray(v.elements) ? v.elements : []).map(R) }; },
    stop() { if (typeof r.stop === "function") r.stop(); },
  };
}

module.exports = { makeNative, macRunner, winRunner, scriptPath, asciiJson, MAC_SCRIPT, WIN_SCRIPT, STEP_MS };
