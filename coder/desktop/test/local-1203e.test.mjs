// LOCAL FIXES 2026-12-03 e, the desktop side of item 1 (a new local chat's first message failed with two red "not running"
// boxes; sending again worked): a start waits for a runner already starting, a runner that failed or stopped is forgotten
// (so the next message starts a fresh one), and a call to it says why, never a bare "not running".
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const { makeLocal } = require("../local.js");
const { makeFolders } = require("../folders.js");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));

async function setup(how) {
  const d = tmp("desk"), home = tmp("home"), folder = join(home, how);
  mkdirSync(folder);
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  folders.add(folder); folders.trust(folder);
  const local = makeLocal({ server: "https://gofarther.dev", script: join(here, "fixtures", "runner-1203e.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  await local.signin({ token: "t" });
  return { folder, local };
}

test("LE1 a second start while the runner is starting waits until it is up (it answered at once before)", async () => {
  const { folder, local } = await setup("slow");
  try {
    const first = local.start({ chat: "local-slow1", folder });
    let second = null; const p = local.start({ chat: "local-slow1", folder }).then((x) => (second = x));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(second, null, "the second start has not answered before the runner is ready");
    await first; await p;
    assert.equal(second.ok, true); assert.equal(second.again, true);
    const r = await local.call({ chat: "local-slow1", method: "POST", path: "/turn", body: {} });
    assert.equal(r.status, 200);
  } finally { local.stopAll(); }
});

test("LE2 a start that fails: its error, the runner forgotten, and a call says the error (not 'not running')", async () => {
  const { folder, local } = await setup("fails");
  try {
    await assert.rejects(local.start({ chat: "local-fail1", folder }), /not a folder/);
    assert.deepEqual(local.running(), [], "forgotten, so the next message starts a fresh one");
    const r = await local.call({ chat: "local-fail1", method: "POST", path: "/turn", body: {} });
    assert.equal(r.status, 404); assert.equal(r.body.error, "not a folder"); assert.equal(r.body.notRunning, true);
  } finally { local.stopAll(); }
});

test("LE3 the cause: a runner that stops after it was ready made /turn answer 'not running'; now it says what it printed", async () => {
  const { folder, local } = await setup("dies");
  try {
    const s = await local.start({ chat: "local-dies1", folder });
    assert.equal(s.ok, true, "the start itself worked");
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(local.running(), []);
    const r = await local.call({ chat: "local-dies1", method: "POST", path: "/turn", body: {} });
    assert.equal(r.status, 404);
    assert.match(r.body.error, /^Coder stopped on this computer \(exit 3\): TypeError: something broke$/);
    assert.equal(r.body.notRunning, true);
  } finally { local.stopAll(); }
});

test("LE4 a chat never started still says 'not running' (the page starts it, then sends)", async () => {
  const { local } = await setup("plain");
  const r = await local.call({ chat: "local-none1", method: "GET", path: "/state" });
  assert.deepEqual(r, { status: 404, body: { error: "not running", notRunning: true } });
});

test("LE-out the runner is started on its own on every system, so an app that is killed doesn't take it along before it has ended the chats' commands", async () => {
  const cp = require("node:child_process"), was = cp.spawn, seen = [], file = require.resolve("../local.js");
  cp.spawn = (...a) => { seen.push(a[2]); return was(...a); }; delete require.cache[file];
  try {
    const d = tmp("desk"), home = tmp("home"), folder = join(home, "ok"); mkdirSync(folder);
    const folders = makeFolders({ file: join(d, "local-folders.json"), home }); folders.add(folder); folders.trust(folder);
    for (const platform of ["linux", "win32"]) {
      const local = require("../local.js").makeLocal({ server: "https://gofarther.dev", script: join(here, "fixtures", "runner-1203e.mjs"), execPath: process.execPath, folders, platform, installFile: join(d, "i.json"), fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
      await local.signin({ token: "t" }); await local.start({ chat: "local-out" + platform, folder }); local.stopAll();
    }
  } finally { cp.spawn = was; delete require.cache[file]; }
  assert.deepEqual(seen.filter((o) => o.stdio && o.stdio.includes("ipc")).map((o) => [o.detached, o.windowsHide]), [[true, true], [true, true]]);
});
