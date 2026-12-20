// READ ONLY (owner, 2026-12-19; Claude Code 2.1.248's --restricted): the third answer to "Trust this folder?".
//   RO-D1 folders.js: "Read only" is remembered for the folder (not trusted), kept when the folder is chosen again, and
//         "Trust this folder" lifts it; never the home folder, never a folder off the list.
//   RO-D2 local.js: a read-only folder's chat starts with readOnly in `init` (no worktree); a folder neither trusted nor read
//         only is refused; a runner that does not answer readOnly in `ready` (an older copy) is ended.
//   RO-D3 local.js: a runner started read only for a folder trusted since is ended and started again with everything.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { makeFolders } = require("../folders.js");
const { makeLocal } = require("../local.js");
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), "ro-1219-" + n + "-"));

function setup() {
  const home = tmp("home"), proj = path.join(home, "projects", "shop");
  fs.mkdirSync(proj, { recursive: true });
  const file = path.join(home, "app", "local-folders.json");
  return { home, proj: fs.realpathSync.native(proj), file, f: makeFolders({ file, home }) };
}

test("RO-D1 read only is remembered for the folder; choosing it again keeps it; trusting lifts it", () => {
  const { home, proj, file, f } = setup();
  assert.equal(f.readOnly(proj), false, "not on the list yet: refused");
  f.add(proj);
  assert.equal(f.readOnly(proj), true);
  assert.equal(f.isReadOnly(proj), true);
  assert.equal(f.isTrusted(proj), false, "read only is not trust");
  assert.deepEqual(f.recent().map((x) => [x.path, x.trusted, x.readOnly === true]), [[proj, false, true]]);
  // (Remembered: a fresh copy reading the same file, as after the app restarts; and when the folder is chosen again.)
  const again = makeFolders({ file, home });
  assert.equal(again.isReadOnly(proj), true);
  assert.equal(again.add(proj).readOnly, true);
  assert.equal(again.isReadOnly(proj), true);
  // ("Trust this folder" lifts it.)
  assert.equal(again.trust(proj), true);
  assert.equal(again.isReadOnly(proj), false);
  assert.equal(again.isTrusted(proj), true);
  assert.equal("readOnly" in again.recent()[0], false);
  // (Read only never undoes trust, and never the home folder.)
  assert.equal(again.readOnly(proj), true);
  assert.equal(again.isTrusted(proj), true);
  assert.equal(again.isReadOnly(proj), false);
  f.add(home);
  assert.equal(f.readOnly(home), false);
  assert.equal(f.isReadOnly(home), false);
});

function runnerHarness(folders) {
  const d = tmp("loc"), kids = [];
  const spawn = (exe, args, opts) => { const c = new EventEmitter(); c.pid = 0; c.sent = []; c.send = (m) => { c.sent.push(m); }; c.kill = () => { c.killed = true; }; c.opts = opts; kids.push(c); return c; };
  const loc = makeLocal({ server: "https://gofarther.dev", script: "x.mjs", folders, installFile: path.join(d, "i.json"), platform: "linux", env: { PATH: "/usr/bin" }, spawn, gitChoice: () => ({ kind: "system", path: "git", dir: "" }), fetchFn: async () => Response.json({ credential: "c".repeat(40) }) });
  return { loc, kids };
}

test("RO-D2 a read-only folder's chat starts read only; other untrusted folders are refused; an older runner is ended", async () => {
  const state = { trusted: false, ro: true };
  const folders = { isTrusted: () => state.trusted, isReadOnly: () => state.ro };
  const { loc, kids } = runnerHarness(folders);
  await loc.signin({ token: "t", proof: "p" });
  const p = loc.start({ chat: "ro-chat-1", folder: "/proj", token: "t", worktree: true });
  const init = kids[0].sent.find((m) => m.type === "init");
  assert.equal(init.readOnly, true);
  assert.equal(init.worktree, false, "no worktree: it would write to the folder's git");
  kids[0].emit("message", { type: "ready", folder: "/proj", shell: "bash", readOnly: true });
  assert.equal((await p).readOnly, true);
  loc.stop({ chat: "ro-chat-1" });
  // (Neither trusted nor read only: refused, nothing started.)
  state.ro = false;
  assert.throws(() => loc.start({ chat: "ro-chat-2", folder: "/proj", token: "t" }), /Only a trusted folder can be used/);
  assert.equal(kids.length, 1);
  // (A trusted folder: no readOnly at all.)
  state.trusted = true;
  loc.start({ chat: "ro-chat-3", folder: "/proj", token: "t" }).catch(() => {});
  assert.equal("readOnly" in kids[1].sent.find((m) => m.type === "init"), false);
  loc.stop({ chat: "ro-chat-3" });
  // (An older runner that can't keep a chat read only says ready without it: ended, and the reason given.)
  state.trusted = false; state.ro = true;
  const old = loc.start({ chat: "ro-chat-4", folder: "/proj", token: "t" });
  kids[2].emit("message", { type: "ready", folder: "/proj", shell: "bash" });
  await assert.rejects(old, /can't keep a chat read only/);
});

test("RO-D3 trusted since: the read-only runner is ended and the next start is a full one", async () => {
  const state = { trusted: false, ro: true };
  const { loc, kids } = runnerHarness({ isTrusted: () => state.trusted, isReadOnly: () => state.ro });
  await loc.signin({ token: "t", proof: "p" });
  const a = loc.start({ chat: "ro-chat-5", folder: "/proj", token: "t" });
  kids[0].emit("message", { type: "ready", folder: "/proj", shell: "bash", readOnly: true });
  await a;
  state.trusted = true; state.ro = false;
  loc.start({ chat: "ro-chat-5", folder: "/proj", token: "t" }).catch(() => {});
  assert.equal(kids.length, 2, "a new runner");
  assert.equal("readOnly" in kids[1].sent.find((m) => m.type === "init"), false);
  loc.stop({ chat: "ro-chat-5" });
});

test("RO-D4 the page's bridge: local:readOnly, only for the app's own page", () => {
  const main = fs.readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const pre = fs.readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  assert.match(main, /ipcMain\.handle\("local:readOnly", allowed\(\(p\) => fold\(\)\.readOnly\(String\(p \|\| ""\)\)\)\)/);
  assert.match(pre, /readOnly: \(p\) => ipcRenderer\.invoke\("local:readOnly", String\(p \|\| ""\)\)/);
});
