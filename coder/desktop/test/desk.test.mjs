// THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02; desk.js): Open in, the terminal pane, Preview (.claude/launch.json).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeDesk, readLaunch, parseJsonc, checkConfig, rewritePort } = require("../desk.js");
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

test("DK3 the folder's .claude/launch.json read, errors named, autoVerify", () => {
  const d = tmp("launch");
  assert.deepEqual(readLaunch(d), { found: false, autoVerify: true, configurations: [], errors: [] });
  mkdirSync(join(d, ".claude"));
  writeFileSync(join(d, ".claude", "launch.json"), '{ "version": "0.0.1", "autoVerify": false, // off\n "configurations": [ { "name": "web", "program": "server.js", "port": 4000 }, { "name": "web", "program": "x.js" }, { "port": 1 } ] }');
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

test("DK5 the terminal pane: a shell in the folder, its output sent to the page", { skip: process.platform === "win32" }, async () => {
  const d = tmp("term");
  const got = [];
  const desk = makeDesk({ folders: folders(d), env: { ...process.env, SHELL: "/bin/sh" }, send: (ch, m) => got.push([ch, m]) });
  assert.throws(() => desk.termStart({ id: "term-1", folder: "/etc" }), /trusted folder/);
  desk.termStart({ id: "term-1", folder: d });
  desk.termInput({ id: "term-1", data: "pwd\n" });
  const end = Date.now() + 5000;
  while (!got.some(([, m]) => (m.data || "").includes(d)) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
  assert.ok(got.some(([ch, m]) => ch === "desk:term" && m.id === "term-1" && m.data.includes(d)), "pwd printed the folder");
  assert.equal(desk.termStop({ id: "term-1" }).stopped, true);
  assert.equal(desk.termInput({ id: "term-1", data: "x" }).ok, false);
});

test("DK6 Preview: a server started from launch.json on the next free port (PORT), opened, stopped", { skip: process.platform === "win32" }, async () => {
  const d = tmp("prev");
  mkdirSync(join(d, ".claude"));
  writeFileSync(join(d, "server.js"), "require('http').createServer((q, s) => s.end('hi')).listen(Number(process.env.PORT), '127.0.0.1');");
  writeFileSync(join(d, ".claude", "launch.json"), JSON.stringify({ version: "0.0.1", configurations: [{ name: "web", program: "server.js", port: 41730 }, { name: "strict", program: "server.js", port: 41730, autoPort: false }] }));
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
  mkdirSync(join(d, ".claude"));
  writeFileSync(join(d, ".claude", "launch.json"), JSON.stringify({ configurations: [{ name: "app", url: "https://example.com/start" }, { name: "mine", url: "https://app.localhost:3000" }] }));
  const opened = []; let asked = "";
  const desk = makeDesk({ folders: folders(d), openWindow: (u) => opened.push(u), confirmSite: async (h) => { asked = h; return false; } });
  assert.deepEqual(await desk.previewStart({ folder: d, name: "app" }), { ok: false, error: "Not opened." });
  assert.equal(asked, "example.com");
  await desk.previewStart({ folder: d, name: "mine" });
  assert.deepEqual(opened, ["https://app.localhost:3000/"]);
});

test("DK8 wiring: main.js handles each desk: call for the app's own page only, packaged, stopped on quit; no port opened", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  for (const c of ["apps", "open", "termStart", "termInput", "termStop", "previewList", "previewStart", "previewStop", "previewLog", "focus"]) assert.match(main, new RegExp('ipcMain\\.handle\\("desk:' + c + '", allowed\\('), c);
  assert.match(main, /if \(deskTools\) deskTools\.stopAll\(\);/);
  assert.match(main, /partition: "persist:preview"/, "the preview window: no bridge, its own cookies");
  assert.doesNotMatch(main.match(/function previewWindow[\s\S]*?\n\}/)[0], /preload/);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.build.files.includes("desk.js"));
  assert.equal(/\.listen\(|createServer/.test(readFileSync(new URL("../desk.js", import.meta.url), "utf8")), false);
});
