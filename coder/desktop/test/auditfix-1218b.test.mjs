// AUDIT FIXES (2026-12-18): IPC arguments, the tray icon in the package, the inside-the-folder checks, one-time scheduled
// tasks, and a runner that ended after it was ready.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, realpathSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const MAIN = readFileSync(join(root, "main.js"), "utf8");
const PRELOAD = readFileSync(join(root, "preload.js"), "utf8");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));

// ---- M1: every argument reaches the handler ----
test("AD1 the IPC guard passes every argument on, and refuses a call from anywhere else", () => {
  const { guardIpc } = require("../links.js");
  const seen = [];
  const h = guardIpc((e) => e === "app", (...a) => { seen.push(a); return a.length; });
  assert.equal(h("app", "repo", "main", { token: "t", proof: "p" }), 3);
  assert.deepEqual(seen[0], ["repo", "main", { token: "t", proof: "p" }]);
  assert.equal(h("app", "/p", "chat-1"), 2);
  assert.deepEqual(seen[1], ["/p", "chat-1"]);
  assert.equal(h("app"), 0);
  assert.throws(() => h("other", "x"), /not allowed/);
  assert.equal(seen.length, 3);
});

test("AD2 main.js uses the guard, and the handlers that take several arguments get what preload.js sends", () => {
  assert.match(MAIN, /const allowed = \(f\) => guardIpc\(fromApp, f\);/);
  assert.doesNotMatch(MAIN, /\(e, arg\) => \{ if \(!fromApp\(e\)\)/);
  // (Each channel: the handler's parameters in main.js and the arguments preload.js sends after the channel's name.)
  const count = (src) => { let depth = 0, n = src.trim() ? 1 : 0; for (const ch of src) { if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth--; else if (ch === "," && depth === 0) n++; } return n; };
  const sentArgs = (ch) => {
    const at = PRELOAD.indexOf('ipcRenderer.invoke("' + ch + '"'); assert.ok(at > 0, ch);
    let i = at + 'ipcRenderer.invoke("'.length + ch.length + 1, depth = 0, s = "";
    for (; i < PRELOAD.length; i++) { const c = PRELOAD[i]; if (c === "(" || c === "{" || c === "[") depth++; if (c === ")" || c === "}" || c === "]") { if (depth === 0) break; depth--; } s += c; }
    return count(s.replace(/^\s*,/, ""));
  };
  for (const [ch, n] of [["local:clone", 3], ["local:branches", 2], ["local:claimWorktree", 2]]) {
    const m = MAIN.match(new RegExp('ipcMain\\.handle\\("' + ch + '", allowed\\(\\(([^)]*)\\)'));
    assert.ok(m, ch);
    assert.equal(m[1].split(",").length, n, ch + " in main.js");
    assert.equal(sentArgs(ch), n, ch + " in preload.js");
  }
});

// ---- M4: the tray icon is inside the packaged app ----
test("AD3 the tray icon main.js loads is a file the package includes", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.match(MAIN, /path\.join\(__dirname, "build", "icon\.png"\)/);
  assert.ok(existsSync(join(root, "build", "icon.png")));
  // (electron-builder leaves the buildResources folder out of the app unless files names it.)
  assert.equal(pkg.build.directories.buildResources, "build");
  assert.ok(pkg.build.files.includes("build/icon.png"), "files lists build/icon.png");
  assert.ok(!pkg.build.files.some((f) => /^!build/.test(f)), "and nothing takes it out again");
});

// ---- L3: inside-the-folder, on Windows and elsewhere ----
test("AD4 isInside: another drive and a parent are outside; a folder named ..foo is inside", () => {
  const { isInside } = require("../desk.js");
  const W = require("node:path").win32, X = require("node:path").posix;
  assert.equal(isInside("C:\\proj", "D:\\x", W), false);
  assert.equal(isInside("C:\\proj", "C:\\other", W), false);
  assert.equal(isInside("C:\\proj", "C:\\proj", W), false);
  assert.equal(isInside("C:\\proj", "C:\\proj\\src", W), true);
  assert.equal(isInside("C:\\proj", "C:\\proj\\..foo\\a", W), true);
  assert.equal(isInside("/proj", "/other", X), false);
  assert.equal(isInside("/proj", "/proj/..", X), false);
  assert.equal(isInside("/proj", "/proj/src", X), true);
  assert.equal(isInside("/proj", "/proj/..foo", X), true);
  assert.equal(isInside("/proj", "/proj/..foo/b", X), true);
});

function deskIn(folder) {
  const { makeDesk } = require("../desk.js");
  return makeDesk({ folders: { isTrusted: (f) => f === folder } });
}

test("AD5 a preview's cwd may be a folder named ..foo, never outside the folder", async () => {
  const d = tmp("af5"), folder = join(d, "p");
  mkdirSync(join(folder, ".coder"), { recursive: true });
  writeFileSync(join(folder, ".coder", "launch.json"), JSON.stringify({ version: "0.0.1", configurations: [
    { name: "out", runtimeExecutable: "node", runtimeArgs: ["x"], port: 4999, cwd: "../elsewhere" },
  ] }));
  try {
    await assert.rejects(deskIn(folder).previewStart({ folder, name: "out" }), /cwd must be inside the folder/);
    const src = readFileSync(join(root, "desk.js"), "utf8");
    assert.match(src, /if \(path\.relative\(folder, cwd\) && !isInside\(folder, cwd\)\) throw new Error\(name \+ ": cwd must be inside the folder\."\);/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- L4: a link inside the folder that points outside it ----
test("AD6 fileUrl follows links: one pointing outside the folder is refused, one inside opens; ..foo is inside", () => {
  const d = tmp("af6"), folder = join(d, "p"), outside = join(d, "secret");
  mkdirSync(folder); mkdirSync(outside); mkdirSync(join(folder, "..foo"));
  writeFileSync(join(outside, "s.html"), "<p>secret</p>");
  writeFileSync(join(folder, "real.html"), "<p>ok</p>");
  writeFileSync(join(folder, "..foo", "a.html"), "<p>a</p>");
  try {
    symlinkSync(join(outside, "s.html"), join(folder, "leak.html"));
    symlinkSync(outside, join(folder, "linkdir"), "dir");
    symlinkSync(join(folder, "real.html"), join(folder, "alias.html"));
  } catch (e) { rmSync(d, { recursive: true, force: true }); if (e.code === "EPERM") return; throw e; }
  try {
    const desk = deskIn(folder);
    assert.throws(() => desk.fileUrl({ folder, file: "leak.html" }), /inside the chat's folder/);
    assert.throws(() => desk.fileUrl({ folder, file: "linkdir/s.html" }), /inside the chat's folder/);
    assert.match(desk.fileUrl({ folder, file: "alias.html" }), /\/real\.html$/);
    assert.match(desk.fileUrl({ folder, file: "..foo/a.html" }), /\/\.\.foo\/a\.html$/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- L5: a one-time task the window could not take is kept ----
test("AD7 a one-time task is kept when the window can't take it, noted once, and runs once it can", () => {
  const { makeScheduled, jitterMs, SKIP_WHY } = require("../scheduled.js");
  const d = tmp("af7"), folder = join(d, "p");
  mkdirSync(folder);
  const clock = { t: new Date(2026, 11, 18, 8, 0).getTime() }, runs = [];
  let ready = false;
  try {
    const s = makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, deliver: (r) => { if (!ready) return false; runs.push(r); return true; } });
    const at = new Date(2026, 11, 18, 9, 0).getTime();
    assert.equal(s.create({ name: "Once", prompt: "Do it.", folder, schedule: { kind: "once", at } }).ok, true);
    clock.t = at + jitterMs("once") + 1000; s.tick();
    let t = s.get("once");
    assert.equal(runs.length, 0);
    assert.equal(t.enabled, true, "still on"); assert.equal(t.completed, false); assert.ok(t.nextRunAt);
    assert.equal(t.history.length, 1); assert.equal(t.history[0].why, SKIP_WHY.page);
    clock.t += 60_000; s.tick(); clock.t += 60_000; s.tick();
    t = s.get("once");
    assert.equal(t.history.length, 1, "noted once, not once a minute");
    ready = true; clock.t += 60_000; s.tick();
    assert.equal(runs.length, 1); assert.equal(runs[0].prompt, "Do it.");
    t = s.get("once");
    assert.equal(t.enabled, false); assert.equal(t.completed, true); assert.equal(t.ended, "ran once");
    clock.t += 60_000; s.tick();
    assert.equal(runs.length, 1, "and only once");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- L7: a runner that ended between ready and the call ----
function fakeLocal() {
  const { makeLocal } = require("../local.js");
  const { makeFolders } = require("../folders.js");
  const d = tmp("af8"), home = tmp("af8h"), folder = join(home, "proj");
  mkdirSync(folder);
  const folders = makeFolders({ file: join(d, "f.json"), home });
  folders.add(folder); folders.trust(folder);
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.connected = true; c.pid = 0; c.stdout = null; c.stderr = null; c.kill = () => {}; c.sent = [];
    c.send = (m) => {
      if (c.broken) throw new Error("Channel closed");
      if (!c.connected) { process.nextTick(() => c.emit("error", new Error("Channel closed"))); return false; }
      c.sent.push(m);
      if (m.type === "init") process.nextTick(() => c.emit("message", { type: "ready", folder }));
      return true;
    };
    kids.push(c); return c;
  };
  const local = makeLocal({ server: "https://gofarther.dev", script: join(d, "agent.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), spawn, fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  return { local, folder, kids };
}

test("AD8 a call to a runner whose channel closed after it was ready is answered 503 at once, not after the call limit", async () => {
  const { local, folder, kids } = fakeLocal();
  await local.signin({ token: "t", proof: "p" });
  await local.start({ chat: "loc-af8a", folder });
  kids[0].broken = true;
  let t0 = Date.now();
  let r = await local.call({ chat: "loc-af8a", method: "GET", path: "/state" });
  assert.equal(r.status, 503); assert.equal(r.body.notRunning, true); assert.ok(Date.now() - t0 < 2000);
  r = await local.call({ chat: "loc-af8a", method: "GET", path: "/state", token: "t", proof: "p" });
  assert.equal(r.status, 503);
  // (The channel closed without a throw: send returns false and says so later.)
  await local.start({ chat: "loc-af8b", folder });
  kids[1].connected = false;
  t0 = Date.now();
  r = await local.call({ chat: "loc-af8b", method: "GET", path: "/state" });
  assert.equal(r.status, 503); assert.equal(r.body.notRunning, true); assert.ok(Date.now() - t0 < 2000);
});

// ---- L6: the security key's session is one, used again and cleared ----
test("AD9 each security-key sign-in uses the same in-memory session, cleared after each", async () => {
  const { makeKeys, KEY_PARTITION } = require("../key.js");
  assert.equal(KEY_PARTITION, "gofarther-security-key");
  assert.doesNotMatch(KEY_PARTITION, /^persist:/);
  const made = [], parts = new Map(); let cleared = 0;
  const session = { fromPartition: (name) => {
    made.push(name);
    if (!parts.has(name)) {
      let on = false;
      parts.set(name, { protocol: { isProtocolHandled: () => on, handle: () => { if (on) throw new Error("already handled"); on = true; }, unhandle: () => { on = false; } }, clearStorageData: async () => { cleared++; } });
    }
    return parts.get(name);
  } };
  class BrowserWindow {
    constructor() { this.gone = false; this.webContents = { executeJavaScript: async () => ({ credential: { id: "a" } }) }; }
    async loadURL() {} once() {} isDestroyed() { return this.gone; } close() { this.gone = true; }
  }
  const keys = makeKeys({ BrowserWindow, session });
  const ch = Buffer.alloc(32, 3).toString("base64url");
  for (let i = 0; i < 3; i++) assert.deepEqual(await keys.get({ origin: "https://github.com", request: { challenge: ch } }), { credential: { id: "a" } });
  assert.deepEqual(made, [KEY_PARTITION, KEY_PARTITION, KEY_PARTITION]);
  assert.equal(parts.size, 1); assert.equal(cleared, 3);
});
