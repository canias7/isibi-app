// LOCAL MODE, PHASE 2 (2026-11-30): the runner's start and stop, folder trust, the bridge's origin check, no network port.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const { makeLocal, killTree } = require("../local.js");
const { makeFolders } = require("../folders.js");
const { fromAppFrame } = require("../links.js");

const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const waitFor = async (f, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };

function setup({ script, fetchFn } = {}) {
  const d = tmp("desk"), home = tmp("home"), folder = join(home, "proj");
  mkdirSync(folder);
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  const local = makeLocal({ server: "https://gofarther.dev", script: script || join(here, "fixtures", "runner.mjs"), execPath: process.execPath, folders, installFile: join(d, "desktop-install.json"), computer: "Test Mac", fetchFn: fetchFn || (async () => new Response(JSON.stringify({ ok: true, credential: "a".repeat(32) + ".secretpart-of-the-credential" }), { status: 200 })) });
  return { d, home, folder, folders, local };
}

test("LD1 folder trust is enforced: no runner for a folder not chosen, not trusted, or the home folder", async () => {
  const { home, folder, folders, local } = setup();
  await local.signin({ token: "t", proof: "p" });
  assert.throws(() => local.start({ chat: "loc-aaa1", folder }), /trusted folder/);
  folders.add(folder);
  assert.throws(() => local.start({ chat: "loc-aaa1", folder }), /trusted folder/, "chosen but not trusted");
  assert.equal(folders.trust(home), false);
  assert.throws(() => local.start({ chat: "loc-aaa1", folder: home }), /trusted folder/);
  assert.throws(() => local.start({ chat: "loc-aaa1", folder: "/etc" }), /trusted folder/, "a path the page made up");
  assert.throws(() => local.start({ chat: "../x", folder }), /bad chat/);
});

test("LD2 the desktop credential stays in the main process: sign-in tells the page only ok; nothing secret on disk", async () => {
  const seen = [];
  const { d, folder, folders, local } = setup({ fetchFn: async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify({ ok: true, credential: "b".repeat(32) + ".the-credential-value-xyz" }), { status: 200 }); } });
  assert.throws(() => (folders.add(folder), folders.trust(folder), local.start({ chat: "loc-aaa2", folder })), /Sign in/);
  const out = await local.signin({ token: "user-token", proof: "proof" });
  assert.deepEqual(Object.keys(out).sort(), ["computerId", "ok"]);
  assert.equal(JSON.stringify(out).includes("the-credential-value"), false);
  assert.equal(seen[0].url, "https://gofarther.dev/api/coder/desktop/register");
  assert.equal(seen[0].init.headers["x-coder-desktop-app"], "1");
  assert.equal("origin" in seen[0].init.headers, false);
  for (const f of ["desktop-install.json", "local-folders.json"]) if (existsSync(join(d, f))) { const s = readFileSync(join(d, f), "utf8"); assert.equal(/credential|user-token|the-credential-value/.test(s), false, f); }
});

test("LD3 spawn and kill: the runner starts in the folder over IPC (no port), and Stop ends it and the commands it started", async () => {
  const { folder, folders, local } = setup();
  folders.add(folder); folders.trust(folder);
  await local.signin({ token: "t", proof: "p" });
  const r = await local.start({ chat: "loc-aaa3", folder });
  try {
  assert.equal(r.ok, true);
  // Mac's temp folder is a link (/var → /private/var): compare the real paths.
  assert.equal(realpathSync(r.folder), realpathSync(folder));
  const st = await local.call({ chat: "loc-aaa3", method: "POST", path: "/turn", body: { sleep: true } });
  assert.equal(st.status, 200);
  const kid = st.body.child;
  assert.ok(alive(kid), "the runner's own command runs");
  assert.equal((await local.call({ chat: "loc-aaa3", method: "POST", path: "/claim", body: {} })).status, 403, "only the local paths");
  assert.deepEqual(local.stop({ chat: "loc-aaa3" }), { ok: true, stopped: true });
  if (process.platform !== "win32") assert.ok(await waitFor(() => !alive(kid)), "its command is gone too");
  assert.deepEqual(local.running(), []);
  } finally { try { local.stop({ chat: "loc-aaa3" }); } catch {} }   // a failed check must not leave the runner holding the test run open
});

test("LD3b before a message and the Skills page the runner is told which folders are trusted here, from the app's own list, whatever the page says (2026-12-22)", async () => {
  const { home, folder, folders, local } = setup(), other = join(home, "other"), seen = join(home, "seen");
  mkdirSync(other); mkdirSync(seen);
  for (const f of [folder, other, seen]) folders.add(f);
  folders.trust(folder); folders.trust(other);
  await local.signin({ token: "t", proof: "p" });
  await local.start({ chat: "loc-aaa4", folder });
  try {
    const ask = async (method, path) => (await local.call({ chat: "loc-aaa4", method, path, ...(method === "POST" ? { body: { trustedDirs: [seen] } } : {}) })).body.trusted;
    assert.equal(await ask("GET", "/state?since=0"), null, "an ordinary look says nothing");
    assert.deepEqual((await ask("GET", "/state?skills=1")).sort(), [folder, other].sort(), "the one only chosen is not in it");
    folders.trust(seen);
    assert.ok((await ask("POST", "/turn")).includes(seen), "a folder trusted since counts from the next message");
  } finally { try { local.stop({ chat: "loc-aaa4" }); } catch {} }
});

test("LD4 killTree: the process group on Mac and Linux, taskkill /T on Windows", () => {
  const calls = [];
  killTree({ pid: 4242 }, "win32", (cmd, args) => calls.push([cmd, ...args]));
  assert.deepEqual(calls, [["taskkill", "/pid", "4242", "/T", "/F"]]);
  if (process.platform !== "win32") {
    const c = spawn("sleep", ["30"], { detached: true, stdio: "ignore" });
    killTree(c, "linux");
    return waitFor(() => !alive(c.pid)).then((ok) => assert.ok(ok));
  }
});

test("LD5 the bridge answers only gofarther.dev's own top frame in the app's window", () => {
  const main = { url: "https://gofarther.dev/" };
  const win = { webContents: { mainFrame: main } };
  const ev = (frame, sender = win.webContents) => ({ senderFrame: frame, sender });
  assert.equal(fromAppFrame(ev(main), win), true);
  assert.equal(fromAppFrame(ev({ url: "https://gofarther.dev/" }), win), false, "an iframe, even on gofarther.dev");
  const other = { url: "https://evil.example/" };
  assert.equal(fromAppFrame(ev(other, { mainFrame: other }), { webContents: { mainFrame: other } }), false, "another site");
  assert.equal(fromAppFrame(ev(main, { mainFrame: main }), win), false, "another window");
  const page = { url: "https://gofarther.dev/page/AbCdEfGhIjKlMnOpQrStUv" };
  assert.equal(fromAppFrame(ev(page, { mainFrame: page }), { webContents: { mainFrame: page } }), false, "a person's own page");
  assert.equal(fromAppFrame(ev({ url: "http://gofarther.dev/" }), win), false);
  assert.equal(fromAppFrame({}, win), false);
});

test("LD7 the Changes card's paths are on the allow-list; pull request paths (cloud chats only since 2026-12-24) and others are refused", () => {
  const { PATHS } = require("../local.js");
  for (const p of ["/git/changes", "/git/diff"]) assert.ok(PATHS.has(p), p);
  for (const p of ["/git", "/claim", "/push", "/git/push", "/git/pull", "/git/pr", "/git/prstatus", "/git/merge"]) assert.equal(PATHS.has(p), false, p);
});

test("LD6 hard rules in the code: no port, preload on the main frame only, isolated window, the agent packaged", () => {
  const main = readFileSync(join(here, "..", "main.js"), "utf8"), pre = readFileSync(join(here, "..", "preload.js"), "utf8");
  const loc = readFileSync(join(here, "..", "local.js"), "utf8"), runner = readFileSync(join(here, "..", "..", "container", "coder-local.mjs"), "utf8");
  for (const [n, s] of [["local.js", loc], ["coder-local.mjs", runner]]) assert.equal(/\.listen\(|createServer|node:net|WebSocketServer/.test(s), false, n + " opens no port");
  assert.match(main, /contextIsolation: true, sandbox: true, nodeIntegration: false/);
  assert.equal(/nodeIntegrationInSubFrames/.test(main), false);
  // (And only at one of the app's own addresses by name, 2026-12-13: test/bridge-1213.test.mjs.)
  assert.match(pre, /if \(process\.isMainFrame !== false && appAddress\(typeof location === "undefined" \? null : location\)\) contextBridge\.exposeInMainWorld/);
  for (const ch of ["local:signin", "local:start", "local:call", "local:stop", "local:envs", "local:envSave", "local:envDelete", "local:settings", "local:setSettings", "local:archived"]) assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", allowed\\('));
  const pkg = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8"));
  assert.ok(pkg.build.files.includes("local.js"));
  assert.deepEqual(pkg.build.extraResources[0].from, "../container");
  assert.equal(pkg.build.extraResources[0].to, "coder-agent");
  assert.match(main, /process\.resourcesPath, "coder-agent", "coder-local\.mjs"/);
});

test.after(() => { for (const f of []) rmSync(f, { recursive: true, force: true }); });
