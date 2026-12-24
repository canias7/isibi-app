// FOLDERS AND REPOSITORIES' COPIES AT THEIR LIMITS (2026-12-22, docs/features/chats-github-rewind.md): desktop/folders.js with real
// git and repositories on this disk in GitHub's place. Runs on Linux, Mac and Windows. No network, no account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oldCopy } from "./fixtures/old-copy.mjs";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path, { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeFolders, MAX } = require("../folders.js");
const G = { ...process.env, GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@test.dev", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@test.dev" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: G, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

const within = (f, branches = []) => async (t) => {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "sf-"))), home = join(top, "home"), bare = join(top, "bare.git"), seed = join(top, "seed");
  for (const d of [home, bare, seed]) mkdirSync(d);
  git(bare, "init", "-q", "--bare", "-b", "main"); git(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "one"); git(seed, "push", "-q", bare, "main");
  for (const b of branches) { git(seed, "branch", b); git(seed, "push", "-q", bare, b); }
  const make = (o = {}) => makeFolders({ file: join(home, "app", "folders.json"), home, ...o });
  const copy = (f, from = bare, repo = "ana/shop") => oldCopy({ f, file: join(home, "app", "folders.json"), home, from, repo });
  try { await f({ t, top, home, bare, seed, make, copy, mirror: join(home, ".coder", "repos", "ana__shop") }); }
  finally { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
};

test("SF1 a folder you trusted stays trusted, and so does a chat's own, however many chats come after; the list still shows 50", within(({ home, make }) => {
  const f = make(), shop = join(home, "my shop (été)"); mkdirSync(shop); f.add(shop); assert.equal(f.trust(shop), true);
  const first = f.scratch();
  for (let i = 0; i < 300; i++) f.scratch(Date.now() + i);
  assert.equal(f.recent().length, MAX);
  for (const p of [shop, first.path]) { assert.equal(f.isTrusted(p), true, p); assert.ok(f.trusted().includes(realpathSync.native(p))); }
  const again = make(); assert.equal(again.isTrusted(shop), true, "after a restart");
  assert.equal(again.forget(shop), true); assert.equal(again.isTrusted(shop), false, "until you take it out");
}));

test("SF2 a folder that is gone leaves the list and can't be used; back, it is as it was", within(({ home, make }) => {
  const f = make(), p = join(home, "gone"); mkdirSync(p); f.add(p); f.trust(p); rmSync(p, { recursive: true });
  assert.deepEqual(f.recent(), []); assert.equal(f.trusted().length, 0); assert.equal(f.isTrusted(p), false);
  mkdirSync(p); assert.equal(f.isTrusted(p), true);
}));

test("SF3 names with spaces, quotes, accents, emoji and a very long one", within(({ home, make }) => {
  const f = make(), long = join(home, ...Array.from({ length: 8 }, (_, i) => "a-rather-long-folder-name-number-" + i));
  const names = [join(home, "a  b"), join(home, "it's & 100% $HOME"), join(home, "日本語 🛒"), long];
  for (const p of names) { mkdirSync(p, { recursive: true }); const x = f.add(p); assert.ok(x && x.path, p); assert.equal(f.trust(p), true, p); assert.equal(f.isTrusted(p), true, p); }
  assert.ok(long.length > 260 || process.platform !== "win32");
}));

// (SF4 to SF10, the clone and the branch list, went with them, 2026-12-24.)
test("SF11 no work is lost when a chat's copy is let go: a changed, a new or a committed file, one with accents, and work inside a submodule keep it", within(async ({ top, make, copy }) => {
  const lib = join(top, "lib"), sup = join(top, "sup"); for (const d of [lib, sup]) { mkdirSync(d); git(d, "init", "-q", "-b", "main"); }
  writeFileSync(join(lib, "l.txt"), "l\n"); git(lib, "add", "-A"); git(lib, "commit", "-qm", "l");
  writeFileSync(join(sup, "a.txt"), "a\n"); git(sup, "add", "-A"); git(sup, "-c", "protocol.file.allow=always", "submodule", "add", "-q", lib, "lib"); git(sup, "commit", "-qm", "s");
  const f = make();
  const go = async (work) => { const w = copy(f, sup, "ana/sup"); await work(w.path); return [await f.drop(w.path), existsSync(w.path), await f.worktreeState(w.path).catch(() => null)]; };
  assert.deepEqual((await go(() => {})).slice(0, 2), [true, false], "nothing in it: gone");
  assert.deepEqual((await go((p) => writeFileSync(join(p, "a.txt"), "b\n"))).slice(0, 2), [false, true]);
  const acc = await go((p) => writeFileSync(join(p, "été.txt"), "x\n")); assert.deepEqual(acc.slice(0, 2), [false, true]); assert.deepEqual(acc[2].files, ["été.txt"]);
  assert.deepEqual((await go((p) => { writeFileSync(join(p, "n.txt"), "n\n"); git(p, "add", "-A"); git(p, "commit", "-qm", "n"); })).slice(0, 2), [false, true]);
  const inSub = await go((p) => { git(p, "-c", "protocol.file.allow=always", "submodule", "update", "-q", "--init"); writeFileSync(join(p, "lib", "new.txt"), "work\n"); });
  assert.deepEqual(inSub.slice(0, 2), [false, true], "work inside a submodule");
}));

test("SF12 a folder that can't be written still opens and is trusted; the home folder and a whole drive never are", { skip: process.platform === "win32" && "file permissions as on Linux and Mac" }, within(({ home, make }) => {
  const f = make(), p = join(home, "readonly"); mkdirSync(p); chmodSync(p, 0o555); f.add(p);
  assert.equal(f.trust(p), true); assert.equal(f.isTrusted(p), true); chmodSync(p, 0o755);
  for (const x of [home, path.parse(home).root]) { f.add(x); assert.equal(f.trust(x), false, x); }
}));

test("SF13 the clean-up at the app's start: a half clone a day old goes, a new one and one with work stay", within(async ({ home, make, mirror, copy }) => {
  const f = make(); copy(f);
  const mk = (n, commit) => { const d = mirror + n; mkdirSync(d); git(d, "init", "-q"); if (commit) git(d, "commit", "-q", "--allow-empty", "-m", "x"); return d; };
  const a = mk(".new-aaaa"), b = mk(".new-bbbb"), c = mk(".old-cccc", true), old = Date.now() / 1000 - 2 * 86400;
  for (const d of [a, c]) utimesSync(d, old, old);
  await f.sweepLoose(new Set());
  assert.deepEqual([a, b, c, mirror].map((d) => existsSync(d)), [false, true, true, true]); void home;
}));

test("SF14 the home folder, and any folder it is in, are never given to a chat as trusted, a list kept by an older version included", within(({ top, home, make }) => {
  const f = make(), shop = join(home, "shop"); mkdirSync(shop); f.add(shop); f.trust(shop);
  const file = join(home, "app", "folders.json"), list = JSON.parse(readFileSync(file, "utf8")), rows = Array.isArray(list) ? list : list.folders;
  const wide = [home, top, path.parse(home).root]; assert.ok(Array.isArray(rows));
  for (const p of wide) rows.push({ path: p, trusted: true, at: 1 });
  writeFileSync(file, JSON.stringify(list));
  const g = make(); assert.deepEqual(g.trusted(), [shop]);
  for (const p of wide) { assert.equal(g.isTrusted(p), false, p); g.add(p); assert.equal(g.trust(p), false, p); }
}));
