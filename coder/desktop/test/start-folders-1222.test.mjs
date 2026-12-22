// FOLDERS AND REPOSITORIES' COPIES AT THEIR LIMITS (2026-12-22, docs/features/chats-github-rewind.md): desktop/folders.js with real
// git and repositories on this disk in GitHub's place. Runs on Linux, Mac and Windows. No network, no account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path, { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeFolders, MAX, OFFLINE } = require("../folders.js");
const G = { ...process.env, GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@test.dev", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@test.dev" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: G, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

const within = (f, branches = []) => async (t) => {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "sf-"))), home = join(top, "home"), bare = join(top, "bare.git"), seed = join(top, "seed");
  for (const d of [home, bare, seed]) mkdirSync(d);
  git(bare, "init", "-q", "--bare", "-b", "main"); git(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "one"); git(seed, "push", "-q", bare, "main");
  for (const b of branches) { git(seed, "branch", b); git(seed, "push", "-q", bare, b); }
  const make = (o = {}) => makeFolders({ file: join(home, "app", "folders.json"), home, remote: () => bare, ...o });
  try { await f({ t, top, home, bare, seed, make, mirror: join(home, ".coder", "repos", "ana__shop") }); }
  finally { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
};
/** makeFolders' own git, with one command made to fail as git itself says it. */
const failing = (when, stderr) => async (args, cwd, env) => { if (when(args)) { const e = new Error("Command failed: git " + args.join(" ")); e.code = 128; e.stderr = stderr; throw e; } return new Promise((ok, no) => { try { ok(execFileSync("git", args, { cwd, env: { ...G, ...(env || {}) }, stdio: ["ignore", "pipe", "pipe"] }).toString()); } catch (e) { e.stderr = String(e.stderr || ""); no(e); } }); };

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

test("SF4 several chats started at once in a repository, new here or not: each gets its own copy, none is lost, none says GitHub was away", within(async ({ make, seed, bare }) => {
  const f = make();
  for (let round = 0; round < 2; round++) {
    writeFileSync(join(seed, "a.txt"), "round " + round + "\n"); git(seed, "commit", "-qam", "r" + round); git(seed, "push", "-q", bare, "main");
    const r = await Promise.all(Array.from({ length: 5 }, () => f.clone("ana/shop")));
    for (const x of r) { assert.equal(x.error, undefined); assert.equal(x.note, undefined); assert.equal(readFileSync(join(x.path, "a.txt"), "utf8").trim(), "round " + round); }
    assert.equal(new Set(r.map((x) => x.path)).size, 5);
  }
}));

test("SF5 a clone cut off half way (the app closed) is made again; a copy with work in it is never touched", within(async ({ home, make, mirror }) => {
  mkdirSync(mirror, { recursive: true }); git(mirror, "init", "-q");
  const r = await make().clone("ana/shop"); assert.equal(r.error, undefined); assert.ok(existsSync(join(r.path, "a.txt")));
  // GitHub refuses now: the copy that has commits stays, with its chats' work.
  writeFileSync(join(r.path, "mine.txt"), "mine\n");
  const f = make({ git: failing((a) => a[0] === "fetch", "remote: Repository not found.\nfatal: repository 'https://github.com/ana/shop.git/' not found") });
  const x = await f.clone("ana/shop");
  assert.equal(x.note, "GitHub refused access to ana/shop; starting from the copy already on this computer.");
  assert.equal(readFileSync(join(r.path, "mine.txt"), "utf8"), "mine\n");
  assert.deepEqual(readdirSync(join(home, ".coder", "repos")), ["ana__shop"]);
}));

test("SF6 why the copy is old: away, a full disk, another program's lock; an old lock left by a git that was killed is cleared", within(async ({ make, mirror, seed, bare }) => {
  await make().clone("ana/shop");
  const say = async (stderr) => (await make({ git: failing((a) => a[0] === "fetch", stderr) }).clone("ana/shop")).note;
  assert.equal(await say("fatal: unable to access 'https://github.com/ana/shop.git/': Could not resolve host: github.com"), OFFLINE);
  assert.match(await say("fatal: write error: No space left on device"), /^This computer's disk is full/);
  assert.match(await say("error: cannot lock ref 'refs/remotes/origin/main': Unable to create"), /another program has Coder's copy open/);
  writeFileSync(join(seed, "a.txt"), "two\n"); git(seed, "commit", "-qam", "two"); git(seed, "push", "-q", bare, "main");
  const lock = join(mirror, ".git", "refs", "remotes", "origin", "main.lock");
  writeFileSync(lock, "");
  assert.match((await make().clone("ana/shop")).note, /another program/, "a new lock may be in use: left"); assert.ok(existsSync(lock));
  const old = Date.now() / 1000 - 3600; utimesSync(lock, old, old);
  const r = await make().clone("ana/shop"); assert.equal(r.note, undefined); assert.equal(readFileSync(join(r.path, "a.txt"), "utf8").trim(), "two");
}));

test("SF7 a chat's copy that can't be made says why (a full disk), and leaves nothing behind", within(async ({ home, make }) => {
  const f = make({ git: failing((a) => a[0] === "worktree" && a[1] === "add", "fatal: unable to write new index file: No space left on device") });
  assert.equal((await f.clone("ana/shop")).error, "This chat's copy of the repository could not be made: this computer's disk is full.");
  assert.deepEqual(readdirSync(join(home, ".coder", "worktrees", "ana__shop")), []);
  assert.equal((await make().clone("ana/shop")).error, undefined);
}));

test("SF8 branches named as git allows are listed and start; what git doesn't allow is refused", within(async ({ make }) => {
  const f = make(), L = await f.branches("ana/shop");
  for (const b of ["fix#12", "deps/@types/node", "a+b", "été"]) { assert.ok(L.branches.includes(b), b); const r = await f.clone("ana/shop", b); assert.equal(r.branch, b, r.error); }
  for (const b of ["-x", "a..b", "a b", "a~1", "x.lock", "a:b", "@{u}", "/a", "a/", "a\\b"]) assert.equal((await f.clone("ana/shop", b)).error, "That isn't a branch name.", b);
}, ["fix#12", "deps/@types/node", "a+b", "été"]));

test("SF9 a repository with nothing in it: said, for its branches and its start; once it has a file it works", within(async ({ top, make, seed }) => {
  const empty = join(top, "empty.git"); mkdirSync(empty); git(empty, "init", "-q", "--bare", "-b", "main");
  const f = make({ remote: () => empty });
  for (const r of [await f.branches("ana/new"), await f.clone("ana/new")]) assert.match(r.error, /^ana\/new has no commits yet/);
  git(seed, "push", "-q", empty, "main");
  const r = await f.clone("ana/new"); assert.equal(r.error, undefined); assert.ok(existsSync(join(r.path, "a.txt")));
}));

test("SF10 the default branch renamed, and a branch where a folder of branches was, on GitHub since", within(async ({ make, bare }) => {
  const f = make(); git(bare, "branch", "x", "main"); assert.equal((await f.clone("ana/shop", "x")).error, undefined);
  git(bare, "branch", "-D", "x"); git(bare, "branch", "x/y", "main"); assert.equal((await f.clone("ana/shop", "x/y")).error, undefined);
  git(bare, "branch", "-m", "main", "trunk"); git(bare, "symbolic-ref", "HEAD", "refs/heads/trunk");
  const r = await f.clone("ana/shop"); assert.deepEqual([r.branch, r.note], ["trunk", undefined]);
}));

test("SF11 no work is lost when a chat's copy is let go: a changed, a new or a committed file, one with accents, and work inside a submodule keep it", within(async ({ top, make }) => {
  const lib = join(top, "lib"), sup = join(top, "sup"); for (const d of [lib, sup]) { mkdirSync(d); git(d, "init", "-q", "-b", "main"); }
  writeFileSync(join(lib, "l.txt"), "l\n"); git(lib, "add", "-A"); git(lib, "commit", "-qm", "l");
  writeFileSync(join(sup, "a.txt"), "a\n"); git(sup, "add", "-A"); git(sup, "-c", "protocol.file.allow=always", "submodule", "add", "-q", lib, "lib"); git(sup, "commit", "-qm", "s");
  const f = make({ remote: () => sup });
  const go = async (work) => { const w = await f.clone("ana/sup"); assert.equal(w.error, undefined); await work(w.path); return [await f.drop(w.path), existsSync(w.path), await f.worktreeState(w.path).catch(() => null)]; };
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

test("SF13 the clean-up at the app's start: a half clone a day old goes, a new one and one with work stay", within(async ({ home, make, mirror }) => {
  const f = make(); await f.clone("ana/shop");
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
