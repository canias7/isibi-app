// NPM AND UV IN BOTH DESKTOP APPS (owner, 2026-12-14): computer connectors started as `npx …` or `uvx …` work with nothing
// else installed; a person's own Node/npx or uv/uvx wins; anything missing is named with a link. The chooser and the PATH a
// connector gets are coder/container/local-tools.mjs; the pins, the launchers and where the app's copies are, tool-path.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, realpathSync, symlinkSync, existsSync, rmSync } from "node:fs";
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const T = require("../tool-path.js");
const F = require("../fetch-tools.js");
const L = await import("../../container/local-tools.mjs");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const tmp = (n) => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "coder-bt-" + n + "-")));
const W = path.win32;
const has = (...files) => { const s = new Set(files.map((f) => f.toLowerCase())); return (p) => s.has(String(p).toLowerCase()); };
const MAC_RES = "/Applications/Go Farther.app/Contents/Resources";
const MAC_NODE = MAC_RES + "/node/bin";
const MAC_UV = MAC_RES + "/uv/mac/arm64";
const WIN_RES = "C:\\Users\\ana\\AppData\\Local\\Programs\\Go Farther\\resources";
const WIN_NODE = W.join(WIN_RES, "node", "bin");
const WIN_UV = W.join(WIN_RES, "uv", "win", "x64");
const winEnv = (Path) => ({ Path, ProgramFiles: "C:\\Program Files", APPDATA: "C:\\Users\\ana\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\ana\\AppData\\Local", USERPROFILE: "C:\\Users\\ana" });

// ---- Which npx and uvx a connector gets ----
test("BT1 Mac: the person's own npx and uvx on PATH win; the connector's PATH is left exactly as it was", () => {
  const env = { PATH: "/usr/bin:/bin:/Users/ana/.nvm/versions/node/v22.1.0/bin:/Users/ana/.local/bin" };
  const c = L.chooseTools({ env, platform: "darwin", home: "/Users/ana", bundled: { node: MAC_NODE, uv: MAC_UV }, exists: has("/Users/ana/.nvm/versions/node/v22.1.0/bin/npx", "/Users/ana/.local/bin/uvx", MAC_NODE + "/npx", MAC_UV + "/uvx"), readdir: () => [] });
  assert.deepEqual(c.node, { kind: "user", path: "/Users/ana/.nvm/versions/node/v22.1.0/bin/npx", dir: "" });
  assert.deepEqual(c.uv, { kind: "user", path: "/Users/ana/.local/bin/uvx", dir: "" });
  assert.equal(L.connectorEnv(env, c, "darwin"), env, "the same object: nothing added");
});

test("BT2 Mac: Homebrew's or nvm's npx that PATH misses is used, its folder added at PATH's end", () => {
  const env = { PATH: "/usr/bin:/bin" };
  const brew = L.chooseTools({ env, platform: "darwin", home: "/Users/ana", bundled: { node: MAC_NODE, uv: "" }, exists: has("/opt/homebrew/bin/npx", MAC_NODE + "/npx"), readdir: () => [] });
  assert.deepEqual(brew.node, { kind: "user", path: "/opt/homebrew/bin/npx", dir: "/opt/homebrew/bin" });
  assert.deepEqual(brew.uv, { kind: "none", path: "", dir: "" });
  assert.equal(L.connectorEnv(env, brew, "darwin").PATH, "/usr/bin:/bin:/opt/homebrew/bin");
  // (nvm: its newest installed version, by number, not by name.)
  const nvm = L.chooseTools({ env, platform: "darwin", home: "/Users/ana", exists: has("/Users/ana/.nvm/versions/node/v22.10.0/bin/npx", "/Users/ana/.nvm/versions/node/v22.9.0/bin/npx"), readdir: (d) => (d === "/Users/ana/.nvm/versions/node" ? ["v22.9.0", "v22.10.0", "system"] : []) });
  assert.equal(nvm.node.path, "/Users/ana/.nvm/versions/node/v22.10.0/bin/npx");
  // (uv's own installer puts it in ~/.local/bin.)
  assert.equal(L.chooseTools({ env, platform: "darwin", home: "/Users/ana", exists: has("/Users/ana/.local/bin/uvx"), readdir: () => [] }).uv.dir, "/Users/ana/.local/bin");
});

test("BT3 none of their own: the app's copies, both folders at the END of PATH (theirs first if PATH missed one)", () => {
  const env = { PATH: "/usr/bin:/bin" };
  const c = L.chooseTools({ env, platform: "darwin", home: "/Users/ana", bundled: { node: MAC_NODE, uv: MAC_UV }, exists: has(MAC_NODE + "/npx", MAC_UV + "/uvx"), readdir: () => [] });
  assert.deepEqual(c.node, { kind: "bundled", path: MAC_NODE + "/npx", dir: MAC_NODE });
  assert.deepEqual(c.uv, { kind: "bundled", path: MAC_UV + "/uvx", dir: MAC_UV });
  assert.equal(L.connectorEnv(env, c, "darwin").PATH, "/usr/bin:/bin:" + MAC_NODE + ":" + MAC_UV);
  const mixed = L.chooseTools({ env, platform: "darwin", home: "/Users/ana", bundled: { node: MAC_NODE, uv: MAC_UV }, exists: has(MAC_NODE + "/npx", MAC_UV + "/uvx", "/Users/ana/.cargo/bin/uvx"), readdir: () => [] });
  assert.equal(mixed.uv.kind, "user");
  assert.equal(L.connectorEnv(env, mixed, "darwin").PATH, "/usr/bin:/bin:/Users/ana/.cargo/bin:" + MAC_NODE, "the person's own folder before the app's");
  // (The app's folder already on PATH does not count as the person's own; it is not added twice.)
  const again = L.chooseTools({ env: { PATH: "/usr/bin:" + MAC_NODE }, platform: "darwin", bundled: { node: MAC_NODE }, exists: has(MAC_NODE + "/npx"), readdir: () => [] });
  assert.equal(again.node.kind, "bundled");
  assert.equal(L.connectorEnv({ PATH: "/usr/bin:" + MAC_NODE }, again, "darwin").PATH, "/usr/bin:" + MAC_NODE);
  // (No copies in the app and none of their own: none, and PATH unchanged.)
  const none = L.chooseTools({ env, platform: "darwin", bundled: { node: "", uv: "" }, exists: () => false, readdir: () => [] });
  assert.equal(none.node.kind, "none"); assert.equal(none.uv.kind, "none");
  assert.equal(L.connectorEnv(env, none, "darwin"), env);
});

test("BT4 Windows: own npx.cmd / uvx.exe by PATHEXT; the usual install folders; else the app's .cmd launchers, under Path", () => {
  const own = L.chooseTools({ env: winEnv("C:\\Windows\\system32;D:\\node"), platform: "win32", bundled: { node: WIN_NODE, uv: WIN_UV }, exists: has("D:\\node\\npx.cmd", W.join(WIN_NODE, "npx.cmd"), W.join(WIN_UV, "uvx.exe")) });
  assert.deepEqual(own.node, { kind: "user", path: "D:\\node\\npx.cmd", dir: "" });
  assert.equal(own.uv.kind, "bundled");
  const pf = L.chooseTools({ env: winEnv("C:\\Windows"), platform: "win32", bundled: { node: WIN_NODE, uv: WIN_UV }, exists: has("C:\\Program Files\\nodejs\\npx.cmd", "C:\\Users\\ana\\.local\\bin\\uvx.exe", W.join(WIN_NODE, "npx.cmd")) });
  assert.deepEqual(pf.node, { kind: "user", path: "C:\\Program Files\\nodejs\\npx.cmd", dir: "C:\\Program Files\\nodejs" });
  assert.deepEqual(pf.uv, { kind: "user", path: "C:\\Users\\ana\\.local\\bin\\uvx.exe", dir: "C:\\Users\\ana\\.local\\bin" });
  const app = L.chooseTools({ env: winEnv("C:\\Windows"), platform: "win32", bundled: { node: WIN_NODE, uv: WIN_UV }, exists: has(W.join(WIN_NODE, "npx.cmd"), W.join(WIN_UV, "uvx.exe")) });
  assert.deepEqual(app.node, { kind: "bundled", path: W.join(WIN_NODE, "npx.cmd"), dir: WIN_NODE });
  const env = L.connectorEnv(winEnv("C:\\Windows;"), app, "win32");
  assert.equal(env.Path, "C:\\Windows;" + WIN_NODE + ";" + WIN_UV);
  assert.equal("PATH" in env, false, "the name Windows already uses, not a second PATH");
  // (A relative PATH folder is never looked in.)
  assert.equal(L.chooseTools({ env: winEnv(".;tools"), platform: "win32", exists: (p) => /^(\.|tools)\\npx/i.test(p) }).node.kind, "none");
});

test("BT5 chosen afresh each time: a Node installed while the app is open is used at the next connector start", () => {
  const files = new Set([MAC_NODE + "/npx"]);
  const o = { env: { PATH: "/usr/bin" }, platform: "darwin", bundled: { node: MAC_NODE }, exists: (p) => files.has(p), readdir: () => [] };
  assert.equal(L.chooseTools(o).node.kind, "bundled");
  files.add("/usr/local/bin/npx");
  assert.equal(L.chooseTools(o).node.kind, "user");
});

// ---- Where the app's copies are ----
test("BT6 the app's copies: resources/node/bin and the uv for this Mac's chip; Windows' .cmd and .exe; none from source", () => {
  const all = (p) => true;
  assert.deepEqual(T.bundledTools({ resourcesPath: MAC_RES, platform: "darwin", arch: "arm64", exists: all }), { node: MAC_NODE, uv: MAC_RES + "/uv/mac/arm64" });
  assert.deepEqual(T.bundledTools({ resourcesPath: MAC_RES, platform: "darwin", arch: "x64", exists: all }), { node: MAC_NODE, uv: MAC_RES + "/uv/mac/x64" });
  const win = T.bundledTools({ resourcesPath: WIN_RES, platform: "win32", arch: "x64", exists: has(W.join(WIN_NODE, "npx.cmd"), W.join(WIN_RES, "node", "lib", "node_modules", "npm", "bin", "npx-cli.js"), W.join(WIN_UV, "uv.exe"), W.join(WIN_UV, "uvx.exe")) });
  assert.deepEqual(win, { node: WIN_NODE, uv: WIN_UV });
  // (A launcher without npm, or uv without uvx, is not a copy.)
  assert.deepEqual(T.bundledTools({ resourcesPath: WIN_RES, platform: "win32", arch: "x64", exists: has(W.join(WIN_NODE, "npx.cmd"), W.join(WIN_UV, "uv.exe")) }), { node: "", uv: "" });
  assert.deepEqual(T.bundledTools({ resourcesPath: MAC_RES, platform: "darwin", arch: "arm64", packaged: false, exists: all }), { node: "", uv: "" });
  assert.deepEqual(T.bundledTools({ resourcesPath: WIN_RES, platform: "win32", arch: "arm64", exists: all }).uv, "", "no Windows-on-Arm copy is fetched");
  assert.deepEqual(T.toolsEnv({ node: MAC_NODE, uv: "" }), { CODER_BUNDLED_NODE_BIN: MAC_NODE });
});

test("BT7 the runner is told where they are (only those the app carries)", async () => {
  const { makeLocal } = require("../local.js");
  const d = tmp("loc");
  const seen = [];
  const spawn = (exe, args, opts) => { seen.push(opts.env); const c = new EventEmitter(); c.pid = 0; c.send = () => {}; c.kill = () => {}; return c; };
  const run = async (tools) => {
    const loc = makeLocal({ server: "https://gofarther.dev", script: "x.mjs", folders: { isTrusted: () => true }, installFile: path.join(d, "i.json"), platform: "darwin", env: { PATH: "/usr/bin" }, spawn, tools, gitChoice: () => ({ kind: "system", path: "git", dir: "" }), fetchFn: async () => Response.json({ credential: "c".repeat(40) }) });
    await loc.signin({ token: "t", proof: "p" });
    loc.start({ chat: "loc-tools-1", folder: "/proj", token: "t" }).catch(() => {});
    loc.stop({ chat: "loc-tools-1" });
    return seen[seen.length - 1];
  };
  const b = await run(() => ({ node: MAC_NODE, uv: MAC_UV }));
  assert.equal(b.CODER_BUNDLED_NODE_BIN, MAC_NODE);
  assert.equal(b.CODER_BUNDLED_UV_BIN, MAC_UV);
  assert.equal(b.PATH, "/usr/bin", "the runner's own PATH is unchanged: Coder's agent is unaffected");
  const n = await run(() => ({ node: "", uv: "" }));
  assert.equal("CODER_BUNDLED_NODE_BIN" in n, false);
  assert.equal("CODER_BUNDLED_UV_BIN" in n, false);
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /tools: \(\) => bundledTools\(\{ packaged: app\.isPackaged \}\)/);
});

// ---- The launchers ----
test("BT8 Mac launchers: run the app's own program as Node (ELECTRON_RUN_AS_NODE exported), every path quoted, spaces and all", () => {
  const f = T.launcherFiles({ platform: "darwin", exeName: "Go Farther" });
  assert.deepEqual(Object.keys(f).sort(), ["node", "npm", "npx"]);
  for (const [name, text] of Object.entries(f)) {
    assert.match(text, /^#!\/bin\/sh\n/);
    assert.match(text, /\nELECTRON_RUN_AS_NODE=1\nexport ELECTRON_RUN_AS_NODE\n/);
    assert.match(text, /\nexec "\$here\/\.\.\/\.\.\/\.\.\/MacOS\/"'Go Farther' /, name + ": Contents/MacOS/Go Farther, one word");
    assert.match(text, / "\$@"\n$/);
    assert.doesNotMatch(text, /Claude|Anthropic/);
  }
  assert.match(f.npx, /"\$here\/\.\.\/"'lib\/node_modules\/npm\/bin\/npx-cli\.js' "\$@"/);
  assert.match(f.npm, /npm-cli\.js/);
  assert.match(f.npx, /npm_config_prefix="\$HOME\/\.npm-global"/, "global installs go to the person's home, never the read-only app");
  assert.doesNotMatch(f.node, /npm_config_prefix/);
  // (A name with a ' in it stays one word.)
  assert.match(T.launcherFiles({ platform: "darwin", exeName: "Ana's App" }).node, /'Ana'\\''s App'/);
  assert.throws(() => T.launcherFiles({ platform: "win32", exeName: "a%b" }));
});

test("BT9 Windows launchers: .cmd files, ELECTRON_RUN_AS_NODE set, \"%~dp0..\\..\\..\\Go Farther.exe\" quoted, CRLF", () => {
  const f = T.launcherFiles({ platform: "win32", exeName: "Go Farther" });
  assert.deepEqual(Object.keys(f).sort(), ["node.cmd", "npm.cmd", "npx.cmd"]);
  for (const text of Object.values(f)) {
    assert.match(text, /^@echo off\r\nsetlocal\r\n/);
    assert.match(text, /\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n/);
    assert.match(text, /\r\n"%~dp0\.\.\\\.\.\\\.\.\\Go Farther\.exe"/);
    assert.match(text, / %\*\r\n$/);
    assert.doesNotMatch(text.replace(/\r\n/g, ""), /\n/, "no bare LF");
  }
  assert.match(f["npx.cmd"], /"%~dp0\.\.\\lib\\node_modules\\npm\\bin\\npx-cli\.js" %\*/);
  assert.match(f["npx.cmd"], /if not defined npm_config_prefix if defined APPDATA set "npm_config_prefix=%APPDATA%\\npm"/);
});

// ---- Pinned and checked ----
test("BT10 npm and uv are pinned with their checksums; the fetch refuses any other bytes", async () => {
  assert.match(T.NPM_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(T.NPM_URL, "https://registry.npmjs.org/npm/-/npm-" + T.NPM_VERSION + ".tgz");
  assert.match(T.NPM_SHA512, /^sha512-[A-Za-z0-9+/]{86}==$/);
  assert.match(T.UV_VERSION, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(T.UV_FILES).sort(), ["mac/arm64", "mac/x64", "win/x64"]);
  for (const e of Object.values(T.UV_FILES)) assert.match(e.sha256, /^[0-9a-f]{64}$/);
  assert.equal(T.UV_BASE, "https://github.com/astral-sh/uv/releases/download/" + T.UV_VERSION + "/");
  const out = tmp("fetch");
  const bad = async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode("not it").buffer });
  await assert.rejects(F.fetchNpm("mac", { outRoot: out, fetchFn: bad, untar: () => { throw new Error("never unpacked"); } }), /npm: checksum mismatch/);
  await assert.rejects(F.fetchUv("mac/arm64", { outRoot: out, fetchFn: bad, untar: () => { throw new Error("never unpacked"); } }), /uv mac\/arm64: checksum mismatch/);
  await assert.rejects(F.fetchUv("win/x64", { outRoot: out, fetchFn: async () => ({ ok: false, status: 404 }) }), /download failed \(404\)/);
  assert.equal(existsSync(path.join(out, "mac", "lib")), false, "nothing unchecked is kept");
  assert.equal(F.sri512(Buffer.from("x")), "sha512-" + (await import("node:crypto")).createHash("sha512").update("x").digest("base64"));
});

test("BT11 the workflow fetches both for each system before the build; the apps carry them as resources/node and resources/uv", () => {
  const wf = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const step = /- name: Fetch npm and uv, pinned and checksum-checked\n\s+run: node fetch-tools\.js \$\{\{ matrix\.name == 'windows' && 'win' \|\| 'mac' \}\}\n/.exec(wf);
  assert.ok(step, "one step, both systems");
  assert.ok(wf.indexOf(step[0]) < wf.indexOf("- name: Build the ${{ matrix.name }} app"), "before the build");
  assert.match(pkg.scripts["dist:mac"], /node fetch-tools\.js mac && electron-builder --mac/);
  assert.match(pkg.scripts["dist:win"], /node fetch-tools\.js win && electron-builder --win/);
  assert.deepEqual(pkg.build.extraResources.find((x) => x.from === "node-dist/${os}"), { from: "node-dist/${os}", to: "node", filter: ["**/*"] });
  assert.deepEqual(pkg.build.extraResources.find((x) => x.from === "uv/${os}"), { from: "uv/${os}", to: "uv/${os}", filter: ["**/*"] });
  assert.match(pkg.build.mac.x64ArchFiles, /\*\*\/uv\/\*\*/, "the Mac universal build keeps both uv copies as they are");
  assert.ok(pkg.build.files.includes("tool-path.js"));
  const ign = readFileSync(new URL("../.gitignore", import.meta.url), "utf8");
  assert.match(ign, /^node-dist\/$/m); assert.match(ign, /^uv\/$/m);
});

test("BT12 the notices name npm (with each package it carries) and uv, at the pinned versions", async () => {
  const notices = readFileSync(new URL("../THIRD-PARTY-NOTICES.txt", import.meta.url), "utf8");
  assert.match(notices, new RegExp("\\nnpm " + T.NPM_VERSION.replace(/\./g, "\\.") + " \\(Artistic-2\\.0\\)\\n"));
  assert.match(notices, /The Artistic License 2\.0/);
  assert.match(notices, new RegExp("\\nuv \\(with uvx\\) " + T.UV_VERSION.replace(/\./g, "\\.") + " \\(MIT OR Apache-2\\.0\\)\\n"));
  assert.match(notices, /Astral Software Inc\./);
  const list = JSON.parse(readFileSync(new URL("../licenses/npm-packages.json", import.meta.url), "utf8"));
  assert.equal(list.npm, T.NPM_VERSION, "made again from the pinned npm (node fetch-tools.js licenses)");
  assert.ok(list.packages.length > 50);
  for (const p of list.packages) assert.ok(notices.includes("  " + p.name + " " + p.version + " (" + p.license + ")"), p.name);
  const { BUNDLED } = await import("../../make-notices.mjs");
  assert.equal(BUNDLED.desktop.find((b) => b.name === "npm").version, T.NPM_VERSION);
  assert.equal(BUNDLED.desktop.find((b) => b.name === "uv (with uvx)").version, T.UV_VERSION);
});

// ---- The real thing, with this computer's Node standing in for the app's program ----
test("BT13 the npx launcher starts a local package's bin with no network: npm finds `node` (the launcher) on PATH, ELECTRON_RUN_AS_NODE reaches it", { skip: process.platform === "win32" ? "sh launchers (Mac); Windows' .cmd ones are checked by text" : false }, async (t) => {
  const npmDir = path.join(path.dirname(path.dirname(process.execPath)), "lib", "node_modules", "npm");
  if (!existsSync(path.join(npmDir, "bin", "npx-cli.js"))) { t.skip("no npm next to this Node"); return; }
  const d = tmp("int");
  const contents = path.join(d, "My Apps", "Go Farther.app", "Contents");
  mkdirSync(path.join(contents, "MacOS"), { recursive: true });
  symlinkSync(process.execPath, path.join(contents, "MacOS", "Go Farther"));
  const bin = F.writeLaunchers(path.join(contents, "Resources", "node", "bin"), { platform: "darwin", exeName: "Go Farther" });
  mkdirSync(path.join(contents, "Resources", "node", "lib", "node_modules"), { recursive: true });
  symlinkSync(npmDir, path.join(contents, "Resources", "node", "lib", "node_modules", "npm"));
  // (A tiny MCP-like package: its bin answers one line, as a stdio server would.)
  const p = path.join(d, "tiny-server");
  mkdirSync(path.join(p, "bin"), { recursive: true });
  writeFileSync(path.join(p, "package.json"), JSON.stringify({ name: "tiny-server", version: "1.0.0", bin: { "tiny-server": "bin/s.js" } }));
  writeFileSync(path.join(p, "bin", "s.js"), "#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({ ok: true, runAsNode: process.env.ELECTRON_RUN_AS_NODE || '', prefix: process.env.npm_config_prefix || '', args: process.argv.slice(2) }) + '\\n');\n", { mode: 0o755 });
  const home = path.join(d, "home");
  mkdirSync(home);
  // (The connector's PATH as Coder makes it when the person has no Node: the system's folders, the app's at the end.)
  const choice = { node: { kind: "bundled", path: path.join(bin, "npx"), dir: bin } };
  const env = L.connectorEnv({ PATH: "/usr/bin:/bin", HOME: home, npm_config_offline: "true", npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" }, choice, "darwin");
  assert.equal(env.PATH, "/usr/bin:/bin:" + bin);
  assert.equal("ELECTRON_RUN_AS_NODE" in env, false, "only the launchers set it");
  const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { cwd: d, env, timeout: 50_000 }, (err, stdout, stderr) => ok({ err, stdout: String(stdout), stderr: String(stderr) })));
  const where = await run("/bin/sh", ["-c", "command -v node"]);
  if (where.stdout.trim() !== path.join(bin, "node")) { t.skip("this computer has its own node in /usr/bin or /bin"); return; }
  const v = await run("npx", ["--version"]);
  assert.equal(v.err, null, v.stderr);
  assert.match(v.stdout.trim(), /^\d+\.\d+\.\d+$/);
  const r = await run("npx", ["-y", "--package=file:" + p, "--", "tiny-server", "hello world"]);
  assert.equal(r.err, null, r.stderr);
  const said = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.deepEqual(said, { ok: true, runAsNode: "1", prefix: path.join(home, ".npm-global"), args: ["hello world"] });
  assert.equal(existsSync(path.join(home, ".npm")), true, "npm's cache in the person's home");
  rmSync(d, { recursive: true, force: true });
});
