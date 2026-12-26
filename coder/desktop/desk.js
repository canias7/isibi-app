// THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02; the reference app's desktop docs): for the chat's folder only,
// and only a folder you trusted (folders.js):
//  - OPEN IN: the folder in Terminal, in Finder / Explorer, or in an editor found on this computer (VS Code, Cursor, Zed…).
//  - THE TERMINAL PANE: a real terminal (node-pty) per tab in the folder, shown with xterm.js on the page.
//  - PREVIEW: the dev servers in the folder's .claude/launch.json, started and stopped from the page, each shown in
//    the Browser pane inside the window (browser-pane.js). The file's fields are the reference app's (version, autoVerify, configurations: name,
//    runtimeExecutable, runtimeArgs, port, cwd, env, autoPort, program, args, url).
// Nothing here listens on a port: a port is checked by connecting to it (owner rule, 2026-11-30).
"use strict";

const { spawn: nodeSpawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

// THE EDITORS LOOKED FOR (the docs name VS Code, Cursor and Zed): the Mac app's name, the command on PATH, and on Windows the
// program next to (or above) that command.
const EDITORS = [
  { id: "vscode", label: "VS Code", mac: "Visual Studio Code", cli: "code", exe: "Code.exe" },
  { id: "cursor", label: "Cursor", mac: "Cursor", cli: "cursor", exe: "Cursor.exe" },
  { id: "zed", label: "Zed", mac: "Zed", cli: "zed", exe: "Zed.exe" },
  { id: "windsurf", label: "Windsurf", mac: "Windsurf", cli: "windsurf", exe: "Windsurf.exe" },
  { id: "sublime", label: "Sublime Text", mac: "Sublime Text", cli: "subl", exe: "sublime_text.exe" },
];
const LINUX_TERMS = ["x-terminal-emulator", "gnome-terminal", "konsole", "xfce4-terminal", "kitty", "alacritty", "xterm"];
const NAME = /^[A-Za-z0-9 ._-]{1,60}$/;
const TERM_ID = /^[a-z0-9-]{3,60}$/;

/**
 * INSIDE THE FOLDER (2026-12-18): `p` is below `folder` (never the folder itself, its parent, or another drive on Windows,
 * where path.relative gives an absolute path). A folder named "..foo" is inside. `P`: path.win32 or path.posix, for tests.
 */
function isInside(folder, p, P = path) {
  const rel = P.relative(folder, p);
  return !!rel && rel !== ".." && !rel.startsWith(".." + P.sep) && !P.isAbsolute(rel);
}

/** JSON with comments (launch.json "supports JSON with comments"): // and block comments and trailing commas, outside strings. */
function parseJsonc(text) {
  let out = "", i = 0, s = String(text || "").replace(/^\uFEFF/, "");
  while (i < s.length) {
    const c = s[i];
    if (c === '"') { let j = i + 1; while (j < s.length && s[j] !== '"') j += s[j] === "\\" ? 2 : 1; out += s.slice(i, j + 1); i = j + 1; }
    else if (c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; }
    else if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); i = e < 0 ? s.length : e + 2; }
    else { if (c === "}" || c === "]") out = out.replace(/,\s*$/, ""); out += c; i++; } // (a trailing comma, never one inside a string)
  }
  return JSON.parse(out);
}

const LOCALHOST = (h) => h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "[::1]" || h === "::1";

/** One configuration checked as the docs say; { error } names what is wrong and the fix. */
function checkConfig(c) {
  if (!c || typeof c !== "object") return { error: "A configuration must be an object." };
  const name = String(c.name || "");
  if (!NAME.test(name)) return { error: "Each configuration needs a name (letters, numbers, spaces, . _ -)." };
  const strs = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");
  if (c.runtimeArgs !== undefined && !strs(c.runtimeArgs)) return { error: name + ": runtimeArgs must be a list of strings." };
  if (c.args !== undefined && !strs(c.args)) return { error: name + ": args must be a list of strings." };
  if (c.env !== undefined && (typeof c.env !== "object" || Array.isArray(c.env) || !Object.values(c.env || {}).every((v) => typeof v === "string"))) return { error: name + ": env must map names to strings." };
  const port = c.port === undefined ? 3000 : Number(c.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: name + ": port must be a number from 1 to 65535." };
  let url = null;
  if (c.url !== undefined) {
    try { url = new URL(String(c.url)); } catch { return { error: name + ": url " + JSON.stringify(String(c.url)) + " is not an address." }; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return { error: name + ": url must be http or https." };
    if (url.username || url.password) return { error: name + ": url must not contain a username or password." };
    if (LOCALHOST(url.hostname)) {
      const up = Number(url.port || (url.protocol === "https:" ? 443 : 80));
      if ((url.pathname !== "/" || url.search || url.hash) || up !== port) return { error: name + ": url " + String(c.url) + " must be the server's origin alone, with port " + port + ". Use " + url.protocol + "//" + url.hostname + ":" + port + " and ask Coder to go to the page once the preview opens." };
    }
  }
  const command = !!(c.runtimeExecutable || c.program);
  if (!command && !url) return { error: name + ": give runtimeExecutable or program, or a url to attach to a server you run yourself." };
  return { ok: true, config: { name, runtimeExecutable: c.runtimeExecutable ? String(c.runtimeExecutable) : "", runtimeArgs: c.runtimeArgs || [], program: c.program ? String(c.program) : "", args: c.args || [], port, cwd: c.cwd ? String(c.cwd) : "", env: c.env || {}, autoPort: c.autoPort === undefined ? null : !!c.autoPort, url: url ? url.href.replace(/\/$/, "") : "" } };
}

/** The folder's .claude/launch.json: { found, autoVerify, configurations, errors }. */
function readLaunch(folder, read = fs.readFileSync) {
  let text;
  try { text = read(path.join(folder, ".coder", "launch.json"), "utf8"); } catch { return { found: false, autoVerify: true, configurations: [], errors: [] }; }
  let j;
  try { j = parseJsonc(text); } catch (e) { return { found: true, autoVerify: true, configurations: [], errors: [".coder/launch.json is not valid JSON: " + String(e.message).slice(0, 160)] }; }
  const list = Array.isArray(j && j.configurations) ? j.configurations : [];
  const configurations = [], errors = [], seen = new Set();
  for (const c of list) { const r = checkConfig(c); if (r.error) errors.push(r.error); else if (seen.has(r.config.name)) errors.push(r.config.name + ": two configurations have this name."); else { seen.add(r.config.name); configurations.push(r.config); } }
  return { found: true, autoVerify: !(j && j.autoVerify === false), configurations, errors };
}

/** Moves a --port / -p value in runtimeArgs to the port the server was given (as the docs say). */
function rewritePort(args, port) {
  const a = args.slice();
  for (let i = 0; i < a.length; i++) {
    if ((a[i] === "--port" || a[i] === "-p") && i + 1 < a.length) a[i + 1] = String(port);
    else if (/^--port=/.test(a[i])) a[i] = "--port=" + port;
  }
  return a;
}

/** Whether something answers on the port (a connection, never a listen), at either of localhost's addresses: 127.0.0.1 and ::1
 *  (2026-12-22, BR32: many dev servers on a Mac or Windows listen on ::1 only, and were called "did not start" and stopped). */
function portBusy(port, host = ["127.0.0.1", "::1"], ms = 400, connect = net.connect) {
  const one = (h) => new Promise((ok) => {
    const s = connect({ port, host: h });
    const done = (v) => { s.destroy(); ok(v); };
    s.setTimeout(ms, () => done(false)); s.once("connect", () => done(true)); s.once("error", () => done(false));
  });
  const all = [].concat(host).map(one);
  return new Promise((ok) => { let left = all.length; for (const p of all) p.then((v) => { if (v) ok(true); else if (!--left) ok(false); }); });
}

/** node-pty, its spawn-helper made runnable first (fix-pty.js; in the packed app it is in app.asar.unpacked). */
let ptyFixed = false;
function loadPty() {
  if (!ptyFixed) { ptyFixed = true; try { require("./fix-pty").fixPty(path.dirname(require.resolve("node-pty/package.json")).replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep)); } catch { /* best effort */ } }
  return require("node-pty");
}
/** What a server said last, for the reason it did not start: its error line, else its last line. */
function lastWords(log) {
  const lines = String(log || "").replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (lines.findLast((l) => /\b(?:error|cannot|not found|failed|EADDRINUSE)\b/i.test(l) && !/^at /.test(l)) || lines[lines.length - 1] || "").slice(0, 300);
}
/**
 * A DEV SERVER'S COMMAND ON WINDOWS (2026-12-22): `{ cmd, args, shell }`. A program (.exe) is started as it is, with no shell. npm, yarn
 * and the rest are .cmd scripts, which only cmd.exe runs: each word is quoted for it, and escaped twice, as a script reads its words
 * (%*) again. Before, the words were handed to cmd.exe bare: an argument with a space came apart, an "&" in one ran the rest as another
 * command, and a program in "C:\\Program Files" was not found. A word with %NAME% is left to cmd.exe, which fills it in, as before.
 */
function winStart(cmd, args, find) {
  const f = find(cmd), named = (w) => /%\w+%/.test(w), marks = (w) => w.replace(/([()\][%!^"`<>&|;, *?])/g, "^$1");
  if (/\.exe$/i.test(f) && !args.some(named)) return { cmd: f, args, shell: false };
  const word = (w, times) => { if (named(w) || /^[\w.\/\\:=@+-]+$/.test(w)) return w; let q = '"' + w.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, "$1$1") + '"'; for (let i = 0; i < times; i++) q = marks(q); return q; };
  const script = !/\.exe$/i.test(f);
  return { cmd: f && !named(cmd) ? marks(cmd) : cmd, args: args.map((a) => word(String(a), script ? 2 : 1)), shell: true };
}
function makeDesk({ folders, platform = process.platform, env = process.env, spawn = nodeSpawn, exists = fs.existsSync, read = fs.readFileSync, openPath = async () => "", openWindow = () => null, confirmSite = async () => false, send = () => {}, busy = portBusy, home = env.HOME || env.USERPROFILE || "", pty = loadPty }) {
  const P = platform === "win32" ? path.win32 : path.posix;
  const trusted = (folder) => { folder = String(folder || ""); if (!folders.isTrusted(folder)) throw new Error("Only a trusted folder can be used."); return folder; };
  const onPath = (cmd) => {
    const exts = platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
    for (const d of String(env.PATH || env.Path || "").split(platform === "win32" ? ";" : ":")) { if (!d) continue; for (const x of exts) { const f = P.join(d, cmd + x); if (exists(f)) return f; } }
    return "";
  };
  const macApp = (name) => ["/Applications", "/System/Applications/Utilities", "/System/Applications", P.join(home, "Applications")].map((d) => P.join(d, name + ".app")).find((f) => exists(f)) || "";
  /** The editor's program on Windows: Code.exe sits above its bin\code.cmd. */
  const winExe = (e) => { const c = onPath(e.cli); if (!c) return ""; if (/\.exe$/i.test(c)) return c; for (const d of [P.dirname(c), P.dirname(P.dirname(c))]) { const f = P.join(d, e.exe); if (exists(f)) return f; } return ""; };
  const linuxTerm = () => LINUX_TERMS.find((t) => onPath(t)) || "";

  /** What the "Open in" menu lists on this computer. */
  function apps() {
    const list = [];
    if (platform === "darwin" || platform === "win32" || linuxTerm()) list.push({ id: "terminal", label: "Terminal" });
    list.push({ id: "files", label: platform === "darwin" ? "Finder" : platform === "win32" ? "Explorer" : "Files" });
    for (const e of EDITORS) if (platform === "darwin" ? macApp(e.mac) || onPath(e.cli) : platform === "win32" ? winExe(e) : onPath(e.cli)) list.push({ id: e.id, label: e.label });
    return list;
  }
  const detached = (cmd, args, o = {}) => { const c = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false, ...o }); c.on && c.on("error", () => {}); c.unref && c.unref(); return c; };

  /** Opens the folder in one of apps(). */
  async function openIn({ folder, app, file }) {
    folder = trusted(folder); app = String(app || "");
    // (A FILE OF THE FOLDER, from the Files pane, 2026-12-11: an editor opens that file; Finder or Explorer its folder.)
    let target = folder;
    if (file) { const full = path.resolve(folder, String(file)), rel = path.relative(folder, full); if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Only a file inside the chat's folder can be opened."); target = full; }
    if (!apps().some((a) => a.id === app)) throw new Error("That app is not on this computer.");
    if (app === "files") { const err = await openPath(target === folder ? folder : path.dirname(target)); if (err) throw new Error(err); return { ok: true }; }
    if (app === "terminal") {
      if (platform === "darwin") detached("open", ["-a", "Terminal", folder]);
      // (A new console window, started in the folder: cwd, never the path on a command line.)
      else if (platform === "win32") detached(env.ComSpec || "cmd.exe", ["/K"], { cwd: folder });
      else detached(linuxTerm(), [], { cwd: folder });
      return { ok: true };
    }
    const e = EDITORS.find((x) => x.id === app);
    if (platform === "darwin") { const a = macApp(e.mac); if (a) detached("open", ["-a", a, target]); else detached(onPath(e.cli), [target]); }
    else if (platform === "win32") detached(winExe(e), [target]);
    else detached(onPath(e.cli), [target]);
    return { ok: true };
  }

  // THE TERMINAL PANE (the reference app's integrated terminal): a real terminal (node-pty) per tab, in the folder, with this
  // app's environment. Its output goes to the page (or to the tab's own window when it is popped out), and the last part is
  // kept so a redrawn or docked pane shows what was there.
  // (A SHELL THAT ENDED keeps its last output until its tab closes, so a tab docked back still shows it: `ended`, the last 20.)
  const terms = new Map(), ended = new Map();
  const TERM_KEEP = 200_000, PASTE_MAX = 10_000_000;
  function termStart({ id, folder, cols, rows }) {
    folder = trusted(folder); id = String(id || "");
    if (!TERM_ID.test(id)) throw new Error("bad terminal");
    if (terms.has(id)) return { ok: true, again: true, buffer: terms.get(id).buf };
    const win = platform === "win32";
    // (Windows: PowerShell 7 when installed, else Windows PowerShell; as VS Code and Windows Terminal start.)
    const sh = win ? (onPath("pwsh.exe") || onPath("pwsh") ? "pwsh.exe" : "powershell.exe") : env.SHELL || "/bin/bash";
    const c = Math.max(20, Math.min(500, Number(cols) || 80)), r = Math.max(5, Math.min(200, Number(rows) || 24));
    // (node-pty missing, built for another Electron, or the shell refused to start: said plainly in the pane, never a blank
    // pane. 2026-12-12, from a live test.)
    let p;
    try { p = pty().spawn(sh, win ? [] : ["-l"], { name: "xterm-256color", cols: c, rows: r, cwd: folder, env: { ...env, TERM: "xterm-256color", COLORTERM: "truecolor" } }); }
    catch (e) { return { ok: false, error: "The terminal couldn't start: " + String((e && e.message) || e).split("\n")[0].slice(0, 300) }; }
    const t = { p, folder, buf: "" };
    terms.set(id, t);
    p.onData((d) => { t.buf = (t.buf + d).slice(-TERM_KEEP); send("desk:term", { id, data: String(d) }); });
    p.onExit(({ exitCode }) => { if (terms.get(id) === t) { terms.delete(id); ended.set(id, t.buf); if (ended.size > 20) ended.delete(ended.keys().next().value); } send("desk:term", { id, exit: exitCode == null ? -1 : exitCode }); });
    return { ok: true, shell: path.basename(sh) };
  }
  function termInput({ id, data }) {
    const t = terms.get(String(id || ""));
    if (!t) return { ok: false, error: "The terminal is closed." };
    // (A long paste goes whole: it was cut at 100,000 characters without a word. 2026-12-22.)
    const d = String(data || "");
    if (d.length > PASTE_MAX) return { ok: false, error: "That is too much to paste at once." };
    t.p.write(d);
    return { ok: true };
  }
  function termResize({ id, cols, rows }) {
    const t = terms.get(String(id || ""));
    if (!t) return { ok: false };
    try { t.p.resize(Math.max(20, Math.min(500, Number(cols) || 80)), Math.max(5, Math.min(200, Number(rows) || 24))); } catch { /* gone */ }
    return { ok: true };
  }
  function termBuffer({ id }) { id = String(id || ""); const t = terms.get(id); return ended.has(id) && !t ? { ok: true, buffer: ended.get(id), ended: true } : { ok: !!t, buffer: t ? t.buf : "" }; }
  function kill(child) { if (!child || !(Number(child.pid) > 1)) return; /* never -1 or -0: kill(-1) on a Mac or Linux ends every process the user owns (found 2026-12-04: a test's pid 1 ended the build machine) */ try { if (platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }); else process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } } }
  function termStop({ id }) { ended.delete(String(id || "")); const t = terms.get(String(id || "")); if (!t) return { ok: true, stopped: false }; terms.delete(String(id)); try { t.p.kill(); } catch { /* gone */ } return { ok: true, stopped: true }; }

  const LOG_LINES_MAX = 5000, LOG_LINE_MAX = 4000;
  // PREVIEW: the dev servers of .claude/launch.json, one per folder and name.
  const servers = new Map();
  const key = (folder, name) => folder + "\0" + name;
  const starting = new Map(); // (a server on its way up: a second start waits for it, never starts another beside it. 2026-12-26.)
  function previewList({ folder }) {
    folder = trusted(folder);
    const l = readLaunch(folder, read);
    return { ...l, configurations: l.configurations.map((c) => { const s = servers.get(key(folder, c.name)); return { name: c.name, port: s ? s.port : c.port, url: s ? s.url : c.url || "http://localhost:" + c.port, running: !!s, attach: !c.runtimeExecutable && !c.program }; }) };
  }
  /** Until something answers on the port; not longer than its command lives (`gone()`: it ended, 2026-12-22, BR26). */
  async function waitFor(port, ms = 30000, gone = () => false) { const end = Date.now() + ms; while (Date.now() < end) { const over = gone(); if (await busy(port)) return true; if (over) return false; await new Promise((r) => setTimeout(r, 300)); } return false; }

  /**
   * PORT CONFLICTS, as the docs say: autoPort true takes the next free port; false fails; unset takes the next free port too,
   * except when the server is started through an npm, yarn, pnpm or bun script, the preferred port is hard-coded in that script
   * (or the script can't be inspected), and runtimeArgs don't pass the port: then it stays stopped. "" when it may move.
   */
  function stuckPort(c, cwd) {
    if (c.autoPort !== null || !c.runtimeExecutable) return "";
    const pm = path.basename(c.runtimeExecutable).replace(/\.(cmd|exe)$/i, "");
    if (!["npm", "yarn", "pnpm", "bun"].includes(pm)) return "";
    const a = c.runtimeArgs;
    if (a.some((x) => x === "--port" || x === "-p" || /^--port=/.test(x))) return "";
    const script = a[0] === "run" || a[0] === "run-script" ? a[1] : a[0];
    let pkg = null;
    try { pkg = JSON.parse(read(path.join(cwd, "package.json"), "utf8")); } catch { pkg = null; }
    const text = pkg && pkg.scripts && typeof pkg.scripts[script] === "string" ? pkg.scripts[script] : null;
    if (text === null) return "unread";
    return new RegExp("(^|[^0-9])" + c.port + "([^0-9]|$)").test(text) ? "hard-coded" : "";
  }

  // (attach: Coder opened the server's own address. When something already answers there that this app did not start, the person
  // runs it themselves: it is opened, and none is started beside it.)
  async function previewStart({ folder, name, open = true, attach = false, by = "" }) {
    folder = trusted(folder); name = String(name || "");
    const c = readLaunch(folder, read).configurations.find((x) => x.name === name);
    if (!c) throw new Error("No configuration named " + JSON.stringify(name) + " in .coder/launch.json.");
    const k = key(folder, name);
    if (starting.has(k)) await starting.get(k);
    // (Already running: never started again; `already` says so, so the Browser pane says "Opened", not "Started". 2026-12-17.)
    if (servers.has(k)) { const s = servers.get(k); return open ? { ...(await show(s.url, folder)), port: s.port, already: true } : { ok: true, url: s.url, port: s.port, already: true }; }
    // ATTACH: a url and no command is a server you already run.
    if (!c.runtimeExecutable && !c.program) return open ? show(c.url, folder) : { ok: true, url: c.url };
    const cwd = c.cwd ? path.resolve(folder, c.cwd.replace(/\$\{workspaceFolder\}/g, folder)) : folder;
    if (path.relative(folder, cwd) && !isInside(folder, cwd)) throw new Error(name + ": cwd must be inside the folder.");
    const p = bringUp({ c, k, folder, name, cwd, attach, by });
    starting.set(k, p);
    let up; try { up = await p; } finally { if (starting.get(k) === p) starting.delete(k); }
    return up.already || !open ? up : { ...(await show(up.url, folder)), port: up.port };
  }
  async function bringUp({ c, k, folder, name, cwd, attach, by }) {
    let port = c.port;
    if (await busy(port)) {
      if (attach) return { ok: true, url: c.url || "http://localhost:" + port, port, already: true };
      if (c.autoPort === false) throw new Error("Port " + port + " is in use, and " + name + " needs that exact port (autoPort is false). Free the port and start it again.");
      const why = stuckPort(c, cwd);
      if (why) throw new Error("Port " + port + " is in use, and " + name + "'s script " + (why === "hard-coded" ? "has that port hard-coded" : "could not be read") + ", so it stays stopped. Free the port, remove the hard-coded value, or change port to match the script. (\"autoPort\": true works only for a script that reads PORT.)");
      do { port++; } while (port < 65536 && (await busy(port)));
      if (port > 65535) throw new Error("Port " + c.port + " is in use, and no port after it is free. Free the port, or give " + name + " a lower one.");
    }
    const win = platform === "win32";
    let cmd, args;
    if (c.program) { cmd = env.CODER_NODE || "node"; args = [c.program, ...c.args]; }
    else { cmd = c.runtimeExecutable; args = rewritePort(c.runtimeArgs, port); }
    const go = win ? winStart(cmd, args, (x) => (P.isAbsolute(x) ? (exists(x) ? x : "") : /[\\/]/.test(x) ? "" : onPath(x))) : { cmd, args, shell: false };
    const child = spawn(go.cmd, go.args, { cwd, env: { ...env, ...c.env, PORT: String(port) }, detached: !win, windowsHide: true, shell: go.shell, stdio: ["ignore", "pipe", "pipe"] });
    // (This computer's own address goes with the port, one that leaves out :80 or :443 too.)
    const at = (u) => { const x = new URL(u); if (!LOCALHOST(x.hostname)) return u.replace(":" + c.port, ":" + port); x.port = String(port); return x.origin; };
    const url = c.url ? at(c.url) : "http://localhost:" + port;
    // (`by`: whose it is, Coder's in one chat (or a helper of it), else the person's; `lines`: what it printed, line by line, for Coder.)
    const s = { child, port, url, log: "", ended: null, endedAt: 0, by, startedAt: Date.now(), lines: [], cut: false, open: { out: "", err: "" } };
    servers.set(k, s);
    const log = (from) => (d) => {
      s.log = (s.log + d).slice(-8000);
      const parts = (s.open[from] + d).split(/\r?\n/);
      s.open[from] = parts.pop().slice(-LOG_LINE_MAX);
      for (const t of parts) s.lines.push({ err: from === "err", text: t.slice(0, LOG_LINE_MAX) });
      if (s.lines.length > LOG_LINES_MAX) { s.lines.splice(0, s.lines.length - LOG_LINES_MAX); s.cut = true; }
    };
    for (const [k, p] of [["out", child.stdout], ["err", child.stderr]]) if (p) { try { p.setEncoding("utf8"); } catch { /* a test's pipe */ } p.on("data", log(k)); }
    child.on("exit", (code, signal) => { s.ended = signal || code || 0; s.endedAt = Date.now(); if (servers.get(k) === s) servers.delete(k); send("desk:preview", { folder, name, running: false }); });
    child.on("error", (e) => { s.log += String(e.message || e); s.ended = "error"; s.endedAt = Date.now(); if (servers.get(k) === s) servers.delete(k); });
    send("desk:preview", { folder, name, running: true, port, url });
    // (A command that ends well may have left its server running by itself: it gets a few seconds more.)
    const gone = () => s.ended !== null && (s.ended !== 0 || Date.now() - s.endedAt > 5000);
    if (!(await waitFor(port, 30000, gone))) {
      await new Promise((r) => setTimeout(r, 50)); // (its last words may come after its end)
      const why = lastWords(s.log);
      if (s.ended !== null) { if (servers.get(k) === s) servers.delete(k); throw new Error(name + " stopped before it answered on port " + port + (s.ended === "error" || s.ended === 0 ? "" : typeof s.ended === "number" ? " (exit code " + s.ended + ")" : " (" + s.ended + ")") + (why ? ": " + why : ".")); }
      if (servers.get(k) === s) { servers.delete(k); kill(child); } throw new Error(name + " did not start on port " + port + (why ? ": " + why : ".")); }
    return { ok: true, url, port, moved: port !== c.port };
  }
  /** The configuration a localhost address belongs to (its port, or its url's origin), for a navigate that starts it. */
  function configFor(folder, url) {
    let u; try { u = new URL(url); } catch { return null; }
    if (!LOCALHOST(u.hostname)) return null;
    const port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
    return readLaunch(folder, read).configurations.find((c) => (c.runtimeExecutable || c.program) && (c.url ? new URL(c.url).origin === u.origin : c.port === port)) || null;
  }
  /** Opens the Browser pane: a localhost address at once, any other after you allow that site. */
  async function show(url, folder) {
    const u = new URL(url);
    if (!LOCALHOST(u.hostname) && !(await confirmSite(u.host))) return { ok: false, error: "Not opened." };
    await openWindow(u.href, folder);
    return { ok: true, url: u.href };
  }
  function previewStop({ folder, name }) {
    folder = String(folder || "");
    const ks = [...servers.keys()].filter((k) => k.startsWith(folder + "\0") && (!name || k === key(folder, String(name))));
    for (const k of ks) { const s = servers.get(k); servers.delete(k); kill(s.child); }
    return { ok: true, stopped: ks.length };
  }
  function previewLog({ folder, name }) { const s = servers.get(key(String(folder || ""), String(name || ""))); return { log: s ? s.log : "" }; }
  // FOR CODER'S PREVIEW TOOLS (2026-12-22, tool-by-tool O-BR4): the servers running in this folder, what one printed, and the end of one
  // that Coder started in this same chat. One the person started, or another chat did, is theirs to stop.
  const mine = (s, by) => !!by && (s.by === by || String(s.by).startsWith(by + "\0"));
  function serverRows({ folder, by }) {
    folder = String(folder || "");
    return [...servers.entries()].filter(([k]) => k.startsWith(folder + "\0")).map(([k, s]) => ({ serverId: k.slice(folder.length + 1), name: k.slice(folder.length + 1), port: s.port, url: s.url, startedAt: s.startedAt, startedBy: mine(s, by) ? "coder" : s.by ? "another chat or helper" : "owner" }));
  }
  function serverStop({ folder, name, by }) {
    const s = servers.get(key(String(folder || ""), String(name || "")));
    if (!s) return { found: false };
    if (!mine(s, by)) return { found: true, stopped: false, startedBy: s.by ? "another chat or helper" : "owner" };
    previewStop({ folder, name: String(name) });
    return { found: true, stopped: true };
  }
  function serverLines({ folder, name }) {
    const s = servers.get(key(String(folder || ""), String(name || "")));
    return s ? { found: true, cut: s.cut, lines: [...s.lines, ...["out", "err"].filter((k) => s.open[k]).map((k) => ({ err: k === "err", text: s.open[k] }))] } : { found: false };
  }
  /** A file Coder mentions (HTML, PDF, video), inside the folder, for the Browser pane. */
  const FILE_KINDS = /\.(html?|pdf|mp4|webm|mov|m4v|ogv|ogg)$/i;
  function fileUrl({ folder, file }) {
    folder = trusted(folder);
    const full = path.resolve(folder, String(file || ""));
    const rel = path.relative(folder, full);
    if (!isInside(folder, full)) throw new Error("Only a file inside the chat's folder can be opened.");
    if (!FILE_KINDS.test(full)) throw new Error("Only HTML, PDF and video files open in the Browser pane.");
    if (!exists(full)) throw new Error("There is no file " + rel + ".");
    // (WHERE IT REALLY IS, 2026-12-18: a link inside the folder that points outside it is refused, as desk-files.js does.)
    let real;
    try { real = fs.realpathSync(full); if (!isInside(fs.realpathSync(folder), real)) real = null; } catch { throw new Error("There is no file " + rel + "."); }
    if (!real) throw new Error("Only a file inside the chat's folder can be opened.");
    return require("node:url").pathToFileURL(real).href;
  }
  function stopAll() { for (const id of [...terms.keys()]) termStop({ id }); for (const s of servers.values()) kill(s.child); servers.clear(); }
  return { apps, openIn, termStart, termInput, termResize, termBuffer, termStop, previewList, previewStart, previewStop, previewLog, serverRows, serverStop, serverLines, configFor, fileUrl, stopAll, running: () => ({ terms: [...terms.keys()], servers: [...servers.keys()].map((k) => k.split("\0")[1]) }) };
}

module.exports = { makeDesk, winStart, isInside, readLaunch, parseJsonc, checkConfig, rewritePort, portBusy, EDITORS, LOCALHOST };
