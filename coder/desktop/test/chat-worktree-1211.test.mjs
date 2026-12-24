// EACH GITHUB CHAT ITS OWN WORKTREE (owner, 2026-12-11, as the reference app's cloud sessions): folders.js clone keeps
// ~/.coder/repos/<owner>__<repo> as a mirror (fetch --prune, never pulled, never worked in) and makes each pick a worktree of
// its own under ~/.coder/worktrees/<owner>__<repo>/<id> at the branch picked; envs.js removes it about 30 days after the chat is
// archived or last opened, or when the chat is removed, and its coder/<chat> branch with it when GitHub has all its commits.
// (No copy is made any more, 2026-12-24: CW1 to CW4, the clone and the branch list, went with it. The copies people have are looked after
// as before, tried on ones made the same way, fixtures/old-copy.mjs.)
//   CW5  worktreeState, drop (only when nothing is in it), claim, sweepLoose (a day old, not claimed, nothing in it).
//   CW6  envs.js: a GitHub chat's worktree waits its 30 days even when clean; removeFor and sweep take the coder/ branch when
//        GitHub has its commits, keep it when not; isTrusted holds for a worktree off the folder list.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, realpathSync, existsSync, rmSync, utimesSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { oldCopy } from "./fixtures/old-copy.mjs";

const require = createRequire(import.meta.url);
const { makeFolders } = require("../folders.js");
const { makeEnvs } = require("../envs.js");
const made = [];
const tmp = (n) => { const d = realpathSync.native(mkdtempSync(path.join(tmpdir(), "cw-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

function origin() {
  const bare = tmp("bare"), seed = tmp("seed");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(seed, "switch", "-q", "-c", "fix"); writeFileSync(path.join(seed, "b.txt"), "two\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "fix"); git(seed, "push", "-q", bare, "fix");
  return { bare, seed };
}
const realGit = (args, cwd) => new Promise((res, rej) => { try { res(execFileSync("git", args, { cwd, env: { ...GENV, GIT_TERMINAL_PROMPT: "0" }, stdio: ["ignore", "pipe", "pipe"] }).toString()); } catch (e) { rej(e); } });
function setup() {
  const o = origin(), home = tmp("home");
  const file = path.join(home, "app", "local-folders.json"), f = makeFolders({ file, home, git: realGit });
  return { ...o, home, f, copy: () => oldCopy({ f, file, home, from: o.bare }) };
}

test("CW5b a worktree a chat made inside its copy (enter_worktree, 2026-12-22): its work is counted, and drop keeps the copy", async () => {
  const { f, copy } = setup();
  const a = copy();
  const side = path.join(a.path, ".coder", "worktrees", "side");
  git(a.path, "worktree", "add", "-q", side, "-b", "worktree-side");
  // (enter_worktree writes this line in the shared git folder, so the copy's own status shows nothing.)
  writeFileSync(path.resolve(a.path, git(a.path, "rev-parse", "--git-common-dir"), "info", "exclude"), "/.coder/worktrees/\n");
  assert.deepEqual(await f.worktreeState(a.path), { files: [], unpushed: 0, inside: 1 });
  writeFileSync(path.join(side, "n.txt"), "n\n");
  assert.deepEqual((await f.worktreeState(a.path)).files, [".coder/worktrees/side/n.txt"]);
  assert.equal(await f.drop(a.path), false);
  git(side, "add", "-A"); git(side, "commit", "-qm", "own");
  assert.deepEqual(await f.worktreeState(a.path), { files: [], unpushed: 1, inside: 1 });
  assert.equal(await f.drop(a.path), false);
  assert.ok(existsSync(path.join(side, "n.txt")));
});

test("CW5 worktreeState, drop, claim and sweepLoose", async () => {
  const { f, home, copy } = setup();
  const a = copy(), b = copy(), c = copy();
  writeFileSync(path.join(a.path, "new.txt"), "x\n");
  assert.deepEqual(await f.worktreeState(a.path), { files: ["new.txt"], unpushed: 0 });
  assert.equal(await f.drop(a.path), false, "something in it: kept");
  assert.equal(await f.drop(b.path), true); assert.equal(existsSync(b.path), false);
  assert.equal(f.claim(c.path, "local-abc123"), true);
  assert.equal(f.claim(path.join(home, "x"), "local-abc123"), false);
  const d = copy();
  const old = (Date.now() - 2 * 24 * 3600 * 1000) / 1000;
  for (const p of [a.path, c.path, d.path]) utimesSync(p, old, old);
  assert.equal(await f.sweepLoose(new Set()), 1, "only the left, empty, unclaimed one");
  assert.equal(existsSync(d.path), false); assert.ok(existsSync(a.path)); assert.ok(existsSync(c.path));
});

test("CW6 envs.js: a GitHub chat's worktree waits its 30 days; removed with its coder/ branch when GitHub has the commits", async () => {
  const { f, home, bare, copy } = setup();
  let t = Date.now();
  const e = makeEnvs({ file: path.join(home, "app", "local-envs.json"), folders: f, now: () => t });
  const w = copy();
  e.remember("local-aaaa1", { env: "", worktree: false });
  e.noteWorktree("local-aaaa1", { path: w.path, root: f.worktreeInfo(w.path).root, branch: "coder/local-aaaa1" });
  git(w.path, "switch", "-q", "-c", "coder/local-aaaa1");
  assert.deepEqual(e.archived("local-aaaa1", true), { kept: true, removed: false }, "clean, still kept");
  assert.ok(existsSync(w.path));
  assert.ok(e.paths().has(w.path));
  t += 31 * 24 * 3600 * 1000;
  assert.equal(e.sweep(), 1);
  assert.equal(existsSync(w.path), false);
  const root = f.worktreeInfo(w.path).root;
  assert.equal(git(root, "branch", "--list", "coder/local-aaaa1"), "", "no commits of its own: the branch went too");
  // (A removed chat with a commit GitHub doesn't have: the worktree goes, the branch stays.)
  const w2 = copy();
  e.remember("local-bbbb2", { env: "", worktree: false });
  e.noteWorktree("local-bbbb2", { path: w2.path, root, branch: "coder/local-bbbb2" });
  git(w2.path, "switch", "-q", "-c", "coder/local-bbbb2"); writeFileSync(path.join(w2.path, "c.txt"), "c\n"); git(w2.path, "add", "-A"); git(w2.path, "commit", "-qm", "mine");
  assert.equal(e.removeFor("local-bbbb2"), true);
  assert.equal(existsSync(w2.path), false);
  assert.match(git(root, "branch", "--list", "coder/local-bbbb2"), /coder\/local-bbbb2/);
  assert.equal(e.worktreeOf("local-bbbb2"), null);
  // (Pushed: the branch goes.)
  const w3 = copy();
  e.remember("local-cccc3", { env: "", worktree: false });
  e.noteWorktree("local-cccc3", { path: w3.path, root, branch: "coder/local-cccc3" });
  git(w3.path, "switch", "-q", "-c", "coder/local-cccc3"); writeFileSync(path.join(w3.path, "d.txt"), "d\n"); git(w3.path, "add", "-A"); git(w3.path, "commit", "-qm", "d");
  git(w3.path, "push", "-q", "origin", "coder/local-cccc3");
  assert.equal(e.removeFor("local-cccc3"), true);
  assert.equal(git(root, "branch", "--list", "coder/local-cccc3"), "");
  assert.ok(git(bare, "rev-parse", "coder/local-cccc3"), "GitHub keeps it");
  // (Trusted off the list: the folder list's 50 don't push a chat's worktree out. Since 2026-12-13 only for a repository
  // you trusted: a clone alone is not trusted, test/clone-trust-1213.test.mjs.)
  const w4 = copy();
  assert.equal(w4.trusted, false); assert.equal(f.isTrusted(w4.path), false);
  assert.equal(f.trust(w4.path), true);
  writeFileSync(path.join(home, "app", "local-folders.json"), "[]");
  assert.equal(f.isTrusted(w4.path), true);
  assert.equal(f.isTrusted(path.join(home, ".coder", "worktrees", "ana__shop", "missing")), false);
});
