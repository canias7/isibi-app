// THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02; desk.js): Open in, the terminal pane, Preview (.claude/launch.json).
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);
const { makeDesk, readLaunch, parseJsonc, checkConfig, rewritePort } = require("../desk.js");
// (As a path, not a web address's: on Windows `.pathname` is "/D:/a/…", which joined to a drive gave "D:\\D:\\a\\…". 2026-12-05.)
const here = fileURLToPath(new URL(".", import.meta.url));
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const folders = (ok) => ({ isTrusted: (f) => f === ok });

test("DK1 launch.json: JSON with comments and trailing commas, strings kept whole", () => {
  assert.deepEqual(parseJsonc('{\n // a comment\n "a": "x // not a comment", /* b */ "b": [1, 2,],\n}'), { a: "x // not a comment", b: [1, 2] });
});

test("DK2 a configuration's fields, as the docs list them", () => {
  const r = checkConfig({ name: "web", runtimeExecutable: "npm", runtimeArgs: ["run", "dev"] });
  assert.equal(r.config.port, 3000, "port defaults to 3000");
  assert.equal(r.config.autoPort, null, "autoPort unset");
  assert.match(checkConfig({ name: "web", runtimeExecutable: "npm", port: 3000, url: "http://localhost:3000/login" }).error, /origin alone/);
  assert.match(checkConfig({ name: "web", runtimeExecutable: "npm", port: 3000, url: "http://localhost:4000" }).error, /origin alone/);
  assert.equal(checkConfig({ name: "web", runtimeExecutable: "npm", port: 8443, url: "https://localhost:8443" }).ok, true);
  assert.equal(checkConfig({ name: "web", url: "https://app.localhost:3000" }).ok, true, "a url and no command attaches");
  assert.match(checkConfig({ name: "web", url: "ftp://x" }).error, /http or https/);
  assert.match(checkConfig({ name: "web", url: "https://u:p@example.com/" }).error, /username or password/);
  assert.equal(checkConfig({ name: "ext", runtimeExecutable: "npm", url: "https://example.com/app/start" }).ok, true, "an external address may have a path");
  assert.match(checkConfig({ name: "web" }).error, /runtimeExecutable or program/);
  assert.deepEqual(rewritePort(["run", "dev", "--port", "3000", "-p", "1"], 3001), ["run", "dev", "--port", "3001", "-p", "3001"]);
});

test("DK3 the folder's .coder/launch.json read, errors named, autoVerify", () => {
  const d = tmp("launch");
  assert.deepEqual(readLaunch(d), { found: false, autoVerify: true, configurations: [], errors: [] });
  mkdirSync(join(d, ".coder"));
  writeFileSync(join(d, ".coder", "launch.json"), '{ "version": "0.0.1", "autoVerify": false, // off\n "configurations": [ { "name": "web", "program": "server.js", "port": 4000 }, { "name": "web", "program": "x.js" }, { "port": 1 } ] }');
  const l = readLaunch(d);
  assert.equal(l.autoVerify, false);
  assert.deepEqual(l.configurations.map((c) => c.name), ["web"]);
  assert.equal(l.errors.length, 2);
});

test("DK4 Open in: only the apps found here, only a trusted folder, the folder never on a shell line", async () => {
  const runs = [];
  const fake = (cmd, args, o) => { runs.push([cmd, args, o.cwd || ""]); return { on() {}, unref() {} }; };
  const mac = makeDesk({ folders: folders("/w"), platform: "darwin", env: { PATH: "/usr/bin" }, home: "/Users/me", spawn: fake, exists: (f) => f === "/Applications/Visual Studio Code.app" || f === "/usr/bin/zed" });
  assert.deepEqual(mac.apps(), [{ id: "terminal", label: "Terminal" }, { id: "files", label: "Finder" }, { id: "vscode", label: "VS Code" }, { id: "zed", label: "Zed" }]);
  await mac.openIn({ folder: "/w", app: "terminal" });
  await mac.openIn({ folder: "/w", app: "vscode" });
  await mac.openIn({ folder: "/w", app: "zed" });
  assert.deepEqual(runs, [["open", ["-a", "Terminal", "/w"], ""], ["open", ["-a", "/Applications/Visual Studio Code.app", "/w"], ""], ["/usr/bin/zed", ["/w"], ""]]);
  await assert.rejects(mac.openIn({ folder: "/etc", app: "terminal" }), /trusted folder/);
  await assert.rejects(mac.openIn({ folder: "/w", app: "cursor" }), /not on this computer/);
  runs.length = 0;
  const win = makeDesk({ folders: folders("C:\\w"), platform: "win32", env: { Path: "C:\\VS\\bin", ComSpec: "C:\\Windows\\cmd.exe" }, spawn: fake, exists: (f) => /VS[\\/]bin[\\/]code\.cmd$/.test(f) || /VS[\\/]Code\.exe$/.test(f) });
  assert.deepEqual(win.apps().map((a) => a.label), ["Terminal", "Explorer", "VS Code"]);
  await win.openIn({ folder: "C:\\w", app: "terminal" });
  await win.openIn({ folder: "C:\\w", app: "vscode" });
  assert.deepEqual(runs[0], ["C:\\Windows\\cmd.exe", ["/K"], "C:\\w"], "a new console, in the folder by cwd");
  assert.match(runs[1][0], /Code\.exe$/); assert.deepEqual(runs[1][1], ["C:\\w"]);
  let opened = "";
  const files = makeDesk({ folders: folders("/w"), platform: "linux", env: { PATH: "" }, spawn: fake, exists: () => false, openPath: async (f) => { opened = f; return ""; } });
  assert.deepEqual(files.apps(), [{ id: "files", label: "Files" }], "no terminal found on this Linux");
  await files.openIn({ folder: "/w", app: "files" });
  assert.equal(opened, "/w");
});

test("DK5b the terminal's shell on Windows: PowerShell 7 when installed, else Windows PowerShell (not cmd.exe)", () => {
  for (const [has, want] of [[true, "pwsh.exe"], [false, "powershell.exe"]]) {
    const spawned = [];
    const pty = () => ({ spawn: (sh, args, o) => { spawned.push([sh, args, o.cwd]); return { onData() {}, onExit() {}, kill() {} }; } });
    const desk = makeDesk({ folders: folders("C:\\w"), platform: "win32", env: { Path: "C:\\PS7", ComSpec: "C:\\Windows\\cmd.exe" }, exists: (f) => has && /PS7[\\/]pwsh\.exe$/.test(f), pty });
    assert.equal(desk.termStart({ id: "term-w", folder: "C:\\w" }).shell, want);
    assert.deepEqual(spawned[0], [want, [], "C:\\w"]);
  }
});

const termJs = readFileSync(new URL("../term.js", import.meta.url), "utf8"), termHtml = readFileSync(new URL("../term.html", import.meta.url), "utf8");
test("DK5c the popped-out terminal: links (opened in your browser), copy, paste, clear, select all", () => {
  assert.match(termHtml, /<script src="vendor\/xterm-addon-web-links\.js"><\/script>\s*<script src="term\.js">/);
  assert.ok(existsSync(new URL("../vendor/xterm-addon-web-links.js", import.meta.url)));
  assert.match(termJs, /WebLinksAddon\.WebLinksAddon\(\(e, url\) => \{ if \(e\.metaKey \|\| e\.ctrlKey\) window\.open/);
  assert.match(termJs, /\{ c: "copy", v: "paste", k: "clear", a: "all" \}/);
  assert.match(readFileSync(new URL("../main.js", import.meta.url), "utf8"), /w\.webContents\.setWindowOpenHandler\(\(\{ url \}\) => \{ openOutside\(url\); return \{ action: "deny" \}; \}\);/);
  assert.match(readFileSync(new URL("../package.json", import.meta.url), "utf8"), /"vendor\/\*\*"/);
});

test("DK5d a terminal that can't start says why (node-pty missing or the shell refused), never a blank pane (2026-12-12)", () => {
  const d = tmp("termfail");
  const missing = makeDesk({ folders: folders(d), platform: "darwin", env: { SHELL: "/bin/zsh" }, pty: () => { throw new Error("Cannot find module 'node-pty'\nRequire stack:\n- desk.js"); } });
  assert.deepEqual(missing.termStart({ id: "term-x1", folder: d }), { ok: false, error: "The terminal couldn't start: Cannot find module 'node-pty'" });
  const refused = makeDesk({ folders: folders(d), platform: "darwin", env: { SHELL: "/bin/zsh" }, pty: () => ({ spawn: () => { throw new Error("posix_spawnp failed."); } }) });
  assert.deepEqual(refused.termStart({ id: "term-x2", folder: d }), { ok: false, error: "The terminal couldn't start: posix_spawnp failed." });
  assert.equal(refused.termInput({ id: "term-x2", data: "x" }).ok, false, "nothing kept for it");
  // The shell starts in the chat's folder, as a login shell.
  const seen = [];
  const good = makeDesk({ folders: folders(d), platform: "darwin", env: { SHELL: "/bin/zsh" }, pty: () => ({ spawn: (sh, args, o) => { seen.push([sh, args, o.cwd]); return { onData() {}, onExit() {}, kill() {} }; } }) });
  assert.deepEqual(good.termStart({ id: "term-x3", folder: d }), { ok: true, shell: "zsh" });
  assert.deepEqual(seen, [["/bin/zsh", ["-l"], d]]);
});

test("DK5e the packed app carries node-pty outside the archive, built for Electron by the build workflow", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.dependencies["node-pty"], "1.1.0");
  assert.deepEqual(pkg.build.asarUnpack, ["node_modules/node-pty/**", "node_modules/uiohook-napi/**", "computer-mac.jxa", "computer-win.ps1"]); // (uiohook-napi, the voice key, 2026-12-17: voice-1217.test.mjs) // (computer control's system helpers, run by osascript and PowerShell, 2026-12-17: computer-1217.test.mjs)
  assert.equal(pkg.build.npmRebuild, true);
  assert.match(pkg.scripts["rebuild:pty"], /electron-builder install-app-deps && node fix-pty\.js/);
  const wf = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  assert.match(wf, /run: npm run rebuild:pty/);
});

// (node-pty is the app's one package with a native part. Where the app's packages are not installed, as on a machine that only runs the
// tests, the same shell runs through pipes in its place: everything of the pane's own is still tried on a real shell. With the package
// there, it is the one used. The failure of 2026-12-28: the pane's own answer, "couldn't start", was not looked at, so it read as `pwd`
// printing nothing.)
const REAL_PTY = (() => { try { return require("node-pty"); } catch { return null; } })();
const pipes = () => ({ spawn: (sh, args, o) => { const c = spawn(sh, args, { cwd: o.cwd, env: o.env }); return { onData: (f) => { c.stdout.on("data", f); c.stderr.on("data", f); }, onExit: (f) => c.on("exit", (exitCode) => f({ exitCode })), write: (d) => c.stdin.write(d), resize() {}, kill: () => c.kill() }; } });
test("DK5 the terminal pane: a shell in the folder, its output sent to the page", { skip: process.platform === "win32" }, async () => {
  const d = tmp("term");
  const got = [];
  const desk = makeDesk({ folders: folders(d), env: { ...process.env, SHELL: "/bin/sh" }, send: (ch, m) => got.push([ch, m]), ...(REAL_PTY ? {} : { pty: pipes }) });
  assert.throws(() => desk.termStart({ id: "term-1", folder: "/etc" }), /trusted folder/);
  const up = desk.termStart({ id: "term-1", folder: d }); assert.deepEqual([up.ok, up.error, up.shell], [true, undefined, "sh"]);
  desk.termInput({ id: "term-1", data: "pwd\n" });
  const end = Date.now() + 5000;
  while (!got.some(([, m]) => (m.data || "").includes(d)) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
  assert.ok(got.some(([ch, m]) => ch === "desk:term" && m.id === "term-1" && m.data.includes(d)), "pwd printed the folder");
  assert.equal(desk.termStop({ id: "term-1" }).stopped, true);
  assert.equal(desk.termInput({ id: "term-1", data: "x" }).ok, false);
});

test("DK6 Preview: a server started from launch.json on the next free port (PORT), opened, stopped", { skip: process.platform === "win32" }, async () => {
  const d = tmp("prev");
  mkdirSync(join(d, ".coder"));
  writeFileSync(join(d, "server.js"), "require('http').createServer((q, s) => s.end('hi')).listen(Number(process.env.PORT), '127.0.0.1');");
  writeFileSync(join(d, ".coder", "launch.json"), JSON.stringify({ version: "0.0.1", configurations: [{ name: "web", program: "server.js", port: 41730 }, { name: "strict", program: "server.js", port: 41730, autoPort: false }] }));
  const opened = [];
  let busyPorts = new Set([41730]);
  const { portBusy } = require("../desk.js");
  const desk = makeDesk({ folders: folders(d), env: { ...process.env, CODER_NODE: process.execPath }, openWindow: (u) => opened.push(u), busy: async (p) => busyPorts.has(p) || portBusy(p) });
  try {
    await assert.rejects(desk.previewStart({ folder: d, name: "strict" }), /needs that exact port/);
    const r = await desk.previewStart({ folder: d, name: "web" });
    assert.equal(r.port, 41731, "the next free port");
    assert.deepEqual(opened, ["http://localhost:41731/"]);
    const body = await (await fetch("http://127.0.0.1:41731/")).text();
    assert.equal(body, "hi");
    const l = desk.previewList({ folder: d });
    assert.equal(l.configurations.find((c) => c.name === "web").running, true);
    assert.equal(desk.previewStop({ folder: d, name: "" }).stopped, 1);
  } finally { desk.stopAll(); }
});

test("DK7 Preview: another site is opened only after you allow it", async () => {
  const d = tmp("ext");
  mkdirSync(join(d, ".coder"));
  writeFileSync(join(d, ".coder", "launch.json"), JSON.stringify({ configurations: [{ name: "app", url: "https://example.com/start" }, { name: "mine", url: "https://app.localhost:3000" }] }));
  const opened = []; let asked = "";
  const desk = makeDesk({ folders: folders(d), openWindow: (u) => opened.push(u), confirmSite: async (h) => { asked = h; return false; } });
  assert.deepEqual(await desk.previewStart({ folder: d, name: "app" }), { ok: false, error: "Not opened." });
  assert.equal(asked, "example.com");
  await desk.previewStart({ folder: d, name: "mine" });
  assert.deepEqual(opened, ["https://app.localhost:3000/"]);
});

test("DK8 wiring: main.js handles each desk: call for the app's own page only, packaged, stopped on quit; no port opened", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  for (const c of ["apps", "open", "termStart", "termInput", "termResize", "termBuffer", "termStop", "termPop", "termDock", "previewList", "previewStart", "previewStop", "previewLog", "paneBounds", "paneNav", "paneFile", "paneClear", "focus"]) assert.match(main, new RegExp('ipcMain\\.handle\\("desk:' + c + '", allowed\\('), c);
  // The popped-out terminal's window reaches only its own terminal.
  for (const c of ["buffer", "input", "resize"]) assert.match(main, new RegExp('ipcMain\\.handle\\("termwin:' + c + '", \\(e, [a-z]+\\) => \\(.*fromTermWin\\(e, '), c);
  assert.match(main, /if \(deskTools\) deskTools\.stopAll\(\); if \(paneTools\) paneTools\.closeAll\(\);/);
  assert.match(main, /onBrowser: \(o\) => pane\(\)\.forAgent\(o\)/, "Coder's browser steps go to the Browser pane");
  const pane = readFileSync(new URL("../browser-pane.js", import.meta.url), "utf8");
  assert.match(pane, /const PREFS = \{ contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false \};/, "the pane: no bridge");
  assert.match(pane, /const prefsOf = \(s\) => \(\{ \.\.\.PREFS, \.\.\.\(offersOn\(s\) \? \{ enableBlinkFeatures: "WebMCP" \} : \{\}\) \}\);/, "the same for every tab; a site's own tools in Mate's only");
  assert.match(pane, /new View\(adopt \|\| \{ webPreferences: \{ \.\.\.prefsOf\(s\), partition: partitionOf\(s\.folder\) \} \}\)/, "its own cookies");
  assert.match(pane, /\{ webContents: o\.webContents, webPreferences: prefsOf\(s\) \}/, "a pop-up the same (its cookies are its opener's)");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const f of ["desk.js", "browser-pane.js", "term.html", "term.js", "term-preload.js"]) assert.ok(pkg.build.files.includes(f), f);
  for (const d of ["node-pty", "@xterm/xterm", "@xterm/addon-fit"]) assert.match(pkg.dependencies[d], /^\d+\.\d+\.\d+$/, d + " pinned, packaged with the app");
  for (const f of ["../desk.js", "../browser-pane.js"]) assert.equal(/\.listen\(|createServer/.test(readFileSync(new URL(f, import.meta.url), "utf8")), false, f);
});

test("DK9 port conflicts as the docs say: unset autoPort with a port hard-coded in an npm script (or no script to read) stays stopped; a script that reads PORT moves", { skip: process.platform === "win32" }, async () => {
  const d = tmp("hard");
  mkdirSync(join(d, ".coder"));
  writeFileSync(join(d, "package.json"), JSON.stringify({ scripts: { dev: "vite --port 5173", start: "node server.js" } }));
  writeFileSync(join(d, ".coder", "launch.json"), JSON.stringify({ configurations: [{ name: "hard", runtimeExecutable: "npm", runtimeArgs: ["run", "dev"], port: 5173 }, { name: "nos", runtimeExecutable: "npm", runtimeArgs: ["run", "nothere"], port: 5173 }, { name: "args", runtimeExecutable: "npm", runtimeArgs: ["run", "dev", "--", "--port", "5173"], port: 5173 }, { name: "auto", runtimeExecutable: "npm", runtimeArgs: ["run", "dev"], port: 5173, autoPort: true }] }));
  const runs = [];
  const desk = makeDesk({ folders: folders(d), busy: async (p) => p === 5173 || (runs.length > 0 && p === 5174), spawn: (cmd, args) => { runs.push([cmd, args]); return { on() {}, stdout: null, stderr: null, pid: 0, kill() {} }; }, openWindow: () => {} });
  await assert.rejects(desk.previewStart({ folder: d, name: "hard" }), /has that port hard-coded, so it stays stopped\. Free the port, remove the hard-coded value, or change port/);
  await assert.rejects(desk.previewStart({ folder: d, name: "nos" }), /could not be read, so it stays stopped/);
  assert.deepEqual(runs, []);
  const r = await desk.previewStart({ folder: d, name: "args" });
  assert.equal(r.port, 5174);
  assert.deepEqual(runs[0], ["npm", ["run", "dev", "--", "--port", "5174"]], "the --port value moved with it");
  desk.stopAll();
});

test("DK10 a file Coder mentions opens in the Browser pane only inside the folder, and only HTML, PDF or video", () => {
  const d = tmp("files");
  writeFileSync(join(d, "report.html"), "<p>hi</p>"); writeFileSync(join(d, "notes.txt"), "x");
  const desk = makeDesk({ folders: folders(d) });
  assert.match(desk.fileUrl({ folder: d, file: "report.html" }), /^file:\/\/.*\/report\.html$/);
  assert.match(desk.fileUrl({ folder: d, file: join(d, "report.html") }), /report\.html$/);
  assert.throws(() => desk.fileUrl({ folder: d, file: "../etc/x.html" }), /inside the chat's folder/);
  assert.throws(() => desk.fileUrl({ folder: d, file: "notes.txt" }), /Only HTML, PDF and video/);
  assert.throws(() => desk.fileUrl({ folder: d, file: "gone.pdf" }), /There is no file gone\.pdf/);
  assert.throws(() => desk.fileUrl({ folder: "/etc", file: "x.html" }), /trusted folder/);
});

// A web view as Electron's, its page answered by the test.
function fakeView(page) {
  const sent = [], loads = [];
  class View {
    constructor(o) { this.opts = o; const wc = this.webContents = { id: 7, url: "", title: "", sent, loads, on() {}, setWindowOpenHandler() {}, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} }, clearStorageData: async () => {} },
      getURL: () => wc.url, getTitle: () => wc.title, isLoading: () => false, loadURL: async (u) => { loads.push(u); wc.url = u; wc.title = "My app"; },
      executeJavaScript: async (js) => page(js), sendInputEvent: (e) => sent.push(e), insertText: async (t) => sent.push({ type: "text", t }),
      capturePage: async () => ({ toJPEG: () => Buffer.from("jpg") }), navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; }
    setBounds(b) { this.bounds = b; } setVisible(v) { this.visible = v; }
  }
  return { View, sent, loads };
}

test("DK11 the Browser pane answers Coder's browser steps: a launch.json address starts its server first, the outline with refs, a click at the element, typing, a tab that isn't there", async () => {
  const { makePane } = require("../browser-pane.js");
  const page = (js) => (js.includes("data-cdref") && js.includes("getBoundingClientRect") ? { x: 40, y: 60 } : js.includes("el.focus()") ? { ok: true } : '- heading "Welcome" [level=1] [ref=e1]\n- button "Sign in" [ref=e2]');
  const { View, sent, loads } = fakeView(page);
  const started = [], told = [];
  const desk = { configFor: (f, u) => (u.startsWith("http://localhost:3000") ? { name: "web" } : null), previewStart: async (o) => { started.push(o); return { ok: true, port: 3001, moved: true }; } };
  const added = [];
  const w = { contentView: { addChildView: (v) => added.push(v) } }; // (one window, as the app's)
  const pane = makePane({ View, win: () => w, desk, send: (ch, m) => told.push([ch, m]), wait: async () => {} });
  const r = await pane.forAgent({ folder: "/w", op: "act", args: { action: "open", url: "http://localhost:3000/" } });
  assert.deepEqual(started, [{ folder: "/w", name: "web", open: false, attach: true, by: "chat:/w" }]);
  assert.deepEqual(loads, ["http://localhost:3001/"], "its port was taken, so the address follows the server");
  assert.match(r.text, /^Did: Started web on port 3001 \(its port was in use\) and opened http:\/\/localhost:3001\/\nPage: My app\nAddress: http:\/\/localhost:3001\/\n\n- heading "Welcome"/);
  assert.equal(r.shot, Buffer.from("jpg").toString("base64"));
  assert.ok(told.some(([ch, m]) => ch === "desk:browser" && m.open === true && m.folder === "/w"), "the page opens the pane to show it");
  await pane.forAgent({ folder: "/w", op: "act", args: { action: "click", ref: "e2" } });
  assert.deepEqual(sent.filter((e) => e.type !== "mouseMove").map((e) => [e.type, e.x, e.y]), [["mouseDown", 40, 60], ["mouseUp", 40, 60]]);
  await pane.forAgent({ folder: "/w", op: "act", args: { action: "type", ref: "e3", text: "ana" } });
  assert.deepEqual(sent.at(-1), { type: "text", t: "ana" });
  await assert.rejects(pane.forAgent({ folder: "/w", op: "act", args: { action: "look" }, lane: 1 }), /there is no tab 2 in the Browser pane \(tabs_context_mcp lists them\)/, "tabs since 2026-12-17: browser-tabs-1217");
  // The page places it: shown where the page says, in this window.
  pane.setBounds({ folder: "/w", x: 700, y: 90, width: 500, height: 600 });
  assert.equal(added.length, 1);
  assert.deepEqual(added[0].bounds, { x: 700, y: 90, width: 500, height: 600 });
  pane.setBounds({ folder: "" });
  assert.equal(added[0].visible, true, "closed, it is parked, still painting (browser-pane-1216)");
  assert.deepEqual(added[0].bounds, { x: -499, y: -599, width: 500, height: 600 }, "parked at the pane's size, one corner pixel in the window");
});

test("DK12 the outline the pane reads: roles, names and refs, never a password's value", { skip: !(() => { try { require.resolve("playwright", { paths: [join(here, "..", "..")] }); return true; } catch { return false; } })() && "playwright not installed" }, async () => {
  const { chromium } = require(require.resolve("playwright", { paths: [join(here, "..", "..")] }));
  const { OUTLINE_JS } = require("../browser-pane.js");
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    await p.setContent('<h1>Shop</h1><p>Hello there</p><a href="/cart">Cart</a><label>Email <input type="email" value="a@b.c"></label><input type="password" value="hunter2" placeholder="Password"><button>Pay</button><select><option>One</option></select>');
    const t = await p.evaluate(OUTLINE_JS);
    assert.match(t, /- heading "Shop" \[level=1\] \[ref=e1\]/);
    assert.match(t, /- text: Hello there/);
    assert.match(t, /- link "Cart" \[ref=e\d+\]\n  - \/url: \/cart/);
    // (A field is named by its label when it has one, 2026-12-17: the live test's checkbox read as "on", its value.)
    assert.match(t, /- textbox "Email" \[ref=e\d+\]: a@b\.c/);
    assert.match(t, /- textbox "Password" \[ref=e\d+\]$/m);
    assert.doesNotMatch(t, /hunter2/);
    assert.match(t, /- button "Pay" \[ref=e\d+\]/);
    assert.match(t, /- combobox ".*" \[ref=e\d+\]/);
    // A calendar whose days and arrows are plain words with a hand for a pointer (a real booking site's, 2026-12-28): each has its number.
    await p.setContent('<style>.h{cursor:pointer}</style><span class="h cal-next"><svg width="9" height="9"></svg></span><div><span class="h" aria-label="January 5, 2027">5</span><span style="cursor:not-allowed">6</span></div><div class="h"><b>Deluxe room</b><a href="/r">See it</a></div><button class="h"><i>Go</i></button><label class="h">Name <input></label><label class="h"><input type="radio" style="display:none"> Two people</label>');
    const c = await p.evaluate(OUTLINE_JS), { ABOUT_JS } = require("../gloopy-pane.js");
    assert.equal((await p.evaluate((js) => new Function("el", js)(document.querySelector(".cal-next")), ABOUT_JS)).name, "cal next");
    assert.match(c, /- generic "cal next" \[ref=e\d+\] \[cursor=pointer\]\n- generic "January 5, 2027" \[ref=e\d+\] \[cursor=pointer\]\n- text: 6\n- generic \[ref=e\d+\] \[cursor=pointer\]\n- text: Deluxe room\n- link "See it"/, c);
    assert.match(c, /- button "Go" \[ref=e\d+\]\n- text: Name\n- textbox "Name" \[ref=e\d+\]\n- generic "Two people" \[ref=e\d+\]/, c); assert.equal((c.match(/generic/g) || []).length, 4);
    // Words that open a menu when the mouse is on them have a number too, so they can be hovered; plain words stay plain.
    await p.setContent('<style>div{display:none}span:hover div,li:hover div{display:block}</style><span tabindex="0">Opening hours<div>Mon to Fri</div></span><ul><li>Shop<div><a href="/a">Shoes</a></div></li></ul><p>Plain words <b>here</b></p><button>Menu<div>Hidden</div></button>');
    const m = await p.evaluate(OUTLINE_JS); assert.match(m, /^- generic "Opening hours" \[ref=e\d+\]\n- generic "Shop" \[ref=e\d+\]\n- text: Plain words\n- text: here\n- button "Menu" \[ref=e\d+\]$/, m);
  } finally { await b.close(); }
});

test("DK11 stopping a server never sends a kill to pid 1 or lower (kill(-1) would end every process the user owns)", async () => {
  const src = readFileSync(new URL("../desk.js", import.meta.url), "utf8");
  assert.match(src, /function kill\(child\) \{ if \(!child \|\| !\(Number\(child\.pid\) > 1\)\) return;/);
  const { killTree } = (await import("node:module")).createRequire(import.meta.url)("../local.js");
  for (const pid of [1, 0, -5, undefined]) assert.equal(killTree({ pid, kill() { throw new Error("must not be called"); } }, "linux"), false, String(pid));
});

test("DK12 node-pty's spawn-helper is made runnable (a Mac's terminal fails with posix_spawnp without it); install, rebuild and the app all do it", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, statSync, chmodSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { fixPty } = (await import("node:module")).createRequire(import.meta.url)("../fix-pty.js");
  const root = mkdtempSync(join(tmpdir(), "pty-"));
  for (const d of ["prebuilds/darwin-arm64", "build/Release"]) { mkdirSync(join(root, d), { recursive: true }); writeFileSync(join(root, d, "spawn-helper"), "x"); chmodSync(join(root, d, "spawn-helper"), 0o644); }
  // (Run permission is a Mac and Linux thing: Windows has no such mode bits, and its terminal needs no spawn-helper.)
  if (process.platform !== "win32") {
    assert.equal(fixPty(root).length, 2);
    for (const d of ["prebuilds/darwin-arm64", "build/Release"]) assert.equal(statSync(join(root, d, "spawn-helper")).mode & 0o111, 0o111);
    assert.equal(fixPty(root).length, 0, "already runnable");
  }
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(pkg.scripts.postinstall, /fix-pty/); assert.match(pkg.scripts["rebuild:pty"], /fix-pty/); assert.ok(pkg.build.files.includes("fix-pty.js"));
  assert.match(readFileSync(new URL("../desk.js", import.meta.url), "utf8"), /pty = loadPty/);
});

test("DK13 every file the app's own code loads (require('./x')) is packed into the app (desktop-23 opened with \"Cannot find module './scheduled'\")", () => {
  const files = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).build.files;
  const dir = new URL("../", import.meta.url);
  const missing = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".js") && files.includes(n))) {
    for (const m of readFileSync(new URL(f, dir), "utf8").matchAll(/require\("\.\/([^"]+)"\)/g)) {
      const want = m[1].endsWith(".js") || m[1].endsWith(".json") ? m[1] : m[1] + ".js";
      // (screen-fake.js, the test-only stand-in screen (2026-12-21), is loaded only when the app isn't packaged: never packed.)
      if (!files.includes(want) && !(f === "main.js" && want === "screen-fake.js")) missing.push(f + " → " + want);
    }
  }
  assert.deepEqual(missing, []);
});
