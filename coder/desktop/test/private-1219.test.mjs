// PRIVATE CHATS IN THE DESKTOP APP (owner-approved, 2026-12-19; coder/container/coder-private.mjs):
//   DP1 a private chat's runner starts like any other, but nothing of it is remembered on this computer (no environment or
//       worktree note, no "opened", no list of files it sent); a normal chat still is;
//   DP2 Stop deletes its temporary folders; another chat's are never touched;
//   DP3 the sweep at the start, and when the page loads again, deletes every private chat's folders left from before;
//   DP4 the other chats can't message, read, rename or stop a private chat; Remote Control refuses it;
//   DP5 the page's bridge has dropPrivate, and the app answers it.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const D = require("../local.js");
const { makeFolders } = require("../folders.js");
const { makeRemote } = require("../remote.js");

const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const rnd = () => Array.from({ length: 16 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
const waitFor = async (f, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };

function setup() {
  const d = tmp("desk"), home = tmp("home"), folder = join(home, "proj");
  mkdirSync(folder);
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  folders.add(folder); folders.trust(folder);
  const seen = [];
  const envs = { chat: () => null, raw: () => null, remember: (c) => seen.push(["remember", c]), used: () => seen.push(["used"]), opened: (c) => seen.push(["opened", c]), noteWorktree: (c) => seen.push(["noteWorktree", c]), worktreeOf: () => null, settings: () => ({ worktreeLocation: "", branchPrefix: "" }) };
  const sent = [];
  const local = D.makeLocal({ server: "https://gofarther.dev", script: join(here, "fixtures", "runner.mjs"), execPath: process.execPath, folders, envs, onSent: (o) => sent.push(o), installFile: join(d, "desktop-install.json"), computer: "Test Mac", fetchFn: async () => new Response(JSON.stringify({ credential: "a".repeat(32) + ".abcdefghijklmnopqrstuvwxyz" }), { status: 200 }) });
  return { d, home, folder, local, seen, sent };
}

test("DP1 a private chat's runner starts, and nothing of it is remembered on this computer; a normal chat still is", async () => {
  const { folder, local, seen } = setup();
  await local.signin({ token: "t", proof: "p" });
  const priv = "priv-" + rnd();
  assert.ok(D.isPrivate(priv));
  const r = await local.start({ chat: priv, folder });
  try {
    assert.equal(r.ok, true);
    assert.deepEqual(seen, [], "no environment, worktree or opened note for it");
    await local.start({ chat: "loc-normal1", folder });
    assert.deepEqual(seen.map((x) => x[0]), ["remember", "used", "opened"], "a normal chat is remembered as before");
  } finally { local.stopAll(); }
});

test("DP2 Stop deletes a private chat's temporary folders, and only its own", async () => {
  const { folder, local } = setup();
  await local.signin({ token: "t", proof: "p" });
  const priv = "priv-" + rnd(), other = "priv-" + rnd();
  const [mine, scratch] = D.privateDirs(priv);
  const [theirs] = D.privateDirs(other);
  for (const x of [mine, theirs]) { mkdirSync(x, { recursive: true }); writeFileSync(join(x, "todos.json"), "[]"); }
  assert.equal(mine, join(tmpdir(), "coder-private-" + priv));
  if (process.platform !== "win32") assert.equal(scratch, "/tmp/coder-scratch/" + priv);
  assert.deepEqual(D.privateDirs("loc-normal1"), [], "never for a normal chat");
  await local.start({ chat: priv, folder });
  assert.deepEqual(local.stop({ chat: priv }), { ok: true, stopped: true });
  assert.equal(existsSync(mine), false, "deleted");
  assert.ok(existsSync(theirs), "another private chat's are left");
  // (Stopped when not running: its folders still go.)
  local.stop({ chat: other });
  assert.equal(existsSync(theirs), false);
  // (A runner that ends by itself: its folders go too.)
  const third = "priv-" + rnd(), [td] = D.privateDirs(third);
  await local.start({ chat: third, folder });
  mkdirSync(td, { recursive: true });
  assert.ok(await waitFor(() => existsSync(td)));
  local.stopAll();
  assert.ok(await waitFor(() => !existsSync(td)));
});

test("DP3 the sweep deletes every private chat's folders left from before, except those still running", () => {
  const t = tmp("sweep");
  try {
    const a = "priv-" + rnd(), b = "priv-" + rnd();
    for (const c of [a, b]) mkdirSync(join(t, "coder-private-" + c));
    mkdirSync(join(t, "coder-private-local-abc12345"));
    mkdirSync(join(t, "keep-me"));
    const n = D.sweepPrivate({ keep: [b], tmp: t, platform: "win32" });
    assert.equal(n, 1);
    assert.equal(existsSync(join(t, "coder-private-" + a)), false);
    assert.ok(existsSync(join(t, "coder-private-" + b)), "a running one is kept");
    assert.ok(existsSync(join(t, "coder-private-local-abc12345")) && existsSync(join(t, "keep-me")), "nothing else");
  } finally { rmSync(t, { recursive: true, force: true }); }
  const M = readFileSync(join(here, "..", "main.js"), "utf8");
  assert.match(M, /app\.whenReady\(\)\.then\(\(\) => \{ try \{ sweepPrivate\(\); \}/, "at the app's start");
  assert.match(M, /ipcMain\.handle\("local:dropPrivate", allowed\(\(\) => loc\(\)\.dropAllPrivate\(\)\)\);/, "and when the page loads again");
});

test("DP4 the other chats can't reach a private chat; Remote Control refuses it; the files it sends are not listed", async () => {
  const { d, folder, local, sent } = setup();
  await local.signin({ token: "t", proof: "p" });
  const priv = "priv-" + rnd();
  await local.start({ chat: priv, folder });
  await local.start({ chat: "loc-normal2", folder });
  try {
    for (const op of ["deliver", "read", "rename", "stop"]) {
      const r = await local.peer("loc-normal2", op, { to: priv, text: "hi", title: "x" });
      assert.equal(r.ok, false, op);
      assert.equal(r.status, "refused", op);
    }
    const LS = readFileSync(join(here, "..", "local.js"), "utf8");
    // (Since 2026-12-21 through reachable(), which also leaves out archived chats: OC2.)
    assert.match(LS, /\.filter\(\(c\) => c !== from && reachable\(c\)\)/, "never listed");
    assert.match(LS, /const reachable = \(chat\) => !isPrivate\(chat\) && !archivedChats\.has\(chat\);/);
    assert.match(LS, /else if \(m\.type === "sent" && typeof onSent === "function" && !priv\)/);
    assert.deepEqual(sent, []);
  } finally { local.stopAll(); }
  const rc = makeRemote({ server: "https://gofarther.dev", file: join(d, "remote.json"), local, computer: "Test Mac" });
  assert.deepEqual(rc.connect({ chat: priv, name: "x" }), { ok: false, reason: "private" });
  assert.equal(rc.list().length, 0);
  assert.equal(rc.connect({ chat: "loc-normal2", name: "x" }).ok, true, "a normal chat still connects");
});

test("DP5 the page's bridge: dropPrivate", () => {
  const PRE = readFileSync(join(here, "..", "preload.js"), "utf8");
  assert.match(PRE, /dropPrivate: \(\) => ipcRenderer\.invoke\("local:dropPrivate"\),/);
});
