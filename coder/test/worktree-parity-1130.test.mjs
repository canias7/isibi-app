// CLAUDE CODE'S worktree SETTINGS IN CODER (2026-11-30): worktree.baseRef ("fresh", the default, from origin/<default-branch>;
// "head", from the local HEAD), worktree.sparsePaths (git sparse-checkout) and worktree.symlinkDirectories, for enter_worktree
// and a helper's isolation "worktree", on Coder's layout (worktreeNow, as root) and in the chat's shell (enterNewScript).
// Real git in temp folders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync, lstatSync, realpathSync, readlinkSync, readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as W from "../container/coder-worktree.mjs";
import { worktreeNow, repoSettings } from "../container/server.mjs";
import { agentWorktreeScript } from "../container/coder-agents.mjs";

const HERE = (p) => join(dirname(fileURLToPath(import.meta.url)), "..", p);
const quiet = async () => () => {};

// A repository laid out as on Coder's machines (its git folder apart from the checkout), with origin/main one commit behind HEAD.
async function coderRepo() {
  const t = realpathSync(await mkdtemp(join(tmpdir(), "coder-wtp-")));
  const root = join(t, "proj"), gitRoot = join(t, "git"), d = join(root, "chat1");
  await mkdir(d, { recursive: true }); await mkdir(gitRoot, { recursive: true });
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  execFileSync("git", ["init", "-q", "-b", "main", "--separate-git-dir=" + join(gitRoot, "chat1"), d]);
  return setup(d, g, { root, gitRoot });
}
async function plainRepo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wtq-")));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  execFileSync("git", ["init", "-q", "-b", "main", d]);
  return setup(d, g, {});
}
async function setup(d, g, rest) {
  g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await mkdir(join(d, "pkg"), { recursive: true }); await mkdir(join(d, "other"), { recursive: true });
  await writeFile(join(d, "a.txt"), "one\n"); await writeFile(join(d, "pkg/p.txt"), "p\n"); await writeFile(join(d, "other/o.txt"), "o\n");
  await writeFile(join(d, ".gitignore"), "node_modules\n");
  g("add", "."); g("commit", "-q", "-m", "one");
  g("update-ref", "refs/remotes/origin/main", "HEAD");
  await writeFile(join(d, "a.txt"), "two\n"); g("commit", "-q", "-am", "two (not pushed)");
  await mkdir(join(d, "node_modules/x"), { recursive: true }); await writeFile(join(d, "node_modules/x/i.js"), "1\n");
  return { d, g, ...rest };
}
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8" }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };

test("WP1 worktree settings: baseRef fresh|head, the two lists merge across files, bad paths and other keys are dropped", () => {
  const a = W.worktreeSettingsFrom({ worktree: { baseRef: "head", symlinkDirectories: ["node_modules", "./.cache/", "../out", "/abs", 3], sparsePaths: ["pkg", "a/../b"], bgIsolation: "none" } });
  assert.deepEqual(a, { baseRef: "head", symlinkDirectories: ["node_modules", ".cache"], sparsePaths: ["pkg"] });
  const b = W.worktreeSettingsFrom({ worktree: { baseRef: "main", symlinkDirectories: ["node_modules", "vendor"] } }, a);
  assert.deepEqual(b, { baseRef: "head", symlinkDirectories: ["node_modules", ".cache", "vendor"], sparsePaths: ["pkg"] });
  assert.equal(W.worktreeSettingsFrom({ worktree: { baseRef: "fresh" } }, a).baseRef, "fresh");
  assert.equal(W.freshBase(null), true); assert.equal(W.freshBase({ baseRef: "" }), true); assert.equal(W.freshBase({ baseRef: "head" }), false);
  assert.deepEqual(W.freshRefs("develop"), ["refs/remotes/origin/HEAD", "refs/remotes/origin/develop", "refs/remotes/origin/main", "refs/remotes/origin/master"]);
  assert.deepEqual(W.freshRefs("x/../y"), ["refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master"]);
});

test("WP2 repoSettings reads worktree from .coder/settings.json and settings.local.json", async () => {
  const { d } = await plainRepo();
  await mkdir(join(d, ".coder"), { recursive: true });
  await writeFile(join(d, ".coder/settings.json"), JSON.stringify({ worktree: { symlinkDirectories: ["node_modules"] } }));
  await writeFile(join(d, ".coder/settings.local.json"), JSON.stringify({ worktree: { baseRef: "head", symlinkDirectories: [".cache"] } }));
  const s = repoSettings(d);
  assert.equal(s.worktree.baseRef, "head");
  assert.deepEqual([...s.worktree.symlinkDirectories].sort(), [".cache", "node_modules"]);
});

test("WP3 Coder's service: a new worktree is fresh by default (origin/<base>, without the unpushed commit); baseRef head carries it", async () => {
  const { d, g, root, gitRoot } = await coderRepo();
  const o = { dirs: [d], gitRoot, root, owner: null, quiet };
  const f = await worktreeNow({ ...o, op: "add", main: d, name: "f1", defaultBranch: "main" });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(readFileSync(join(f.path, "a.txt"), "utf8"), "one\n");
  const h = await worktreeNow({ ...o, op: "add", main: d, name: "h1", cfg: { baseRef: "head" } });
  assert.equal(readFileSync(join(h.path, "a.txt"), "utf8"), "two\n");
  // (No remote branch cached at all: fresh falls back to HEAD, as Claude Code's.)
  g("update-ref", "-d", "refs/remotes/origin/main");
  const n = await worktreeNow({ ...o, op: "add", main: d, name: "n1" });
  assert.equal(readFileSync(join(n.path, "a.txt"), "utf8"), "two\n");
});

test("WP4 Coder's service: sparsePaths checks out only those folders plus the root's files; symlinkDirectories links node_modules; removing keeps the main copy", async () => {
  const { d, root, gitRoot } = await coderRepo();
  const o = { dirs: [d], gitRoot, root, owner: null, quiet };
  const r = await worktreeNow({ ...o, op: "add", main: d, name: "sp", cfg: { baseRef: "head", sparsePaths: ["pkg"], symlinkDirectories: ["node_modules", "missing", "pkg"] } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(existsSync(join(r.path, "a.txt")));
  assert.ok(existsSync(join(r.path, "pkg/p.txt")));
  assert.ok(!existsSync(join(r.path, "other")));
  assert.ok(lstatSync(join(r.path, "node_modules")).isSymbolicLink());
  assert.equal(readlinkSync(join(r.path, "node_modules")), join(d, "node_modules"));
  assert.ok(!existsSync(join(r.path, "missing")));
  assert.ok(!lstatSync(join(r.path, "pkg")).isSymbolicLink(), "a folder the worktree already has is not replaced by a link");
  const rm = await worktreeNow({ ...o, op: "remove", main: d, path: r.path, branch: r.branch });
  assert.equal(rm.ok, true, JSON.stringify(rm));
  assert.ok(!existsSync(r.path));
  assert.equal(await readFile(join(d, "node_modules/x/i.js"), "utf8"), "1\n");
  assert.ok(existsSync(join(d, "other/o.txt")), "the main checkout stays whole");
});

test("WP5 the chat's shell (no service): enterNewScript follows the same settings", async () => {
  const { d } = await plainRepo();
  const f = W.markOf(sh(d, W.enterNewScript("s1", { fresh: true, defaultBranch: "main" })).output);
  assert.equal(f.kind, "OK", JSON.stringify(f));
  const wt = f.rest.split("|")[0];
  assert.equal(readFileSync(join(wt, "a.txt"), "utf8"), "one\n");
  const h = W.markOf(sh(d, W.enterNewScript("s2", { fresh: W.freshBase({ baseRef: "head" }), cfg: { sparsePaths: ["pkg"], symlinkDirectories: ["node_modules"] } })).output);
  assert.equal(h.kind, "OK", JSON.stringify(h));
  const wt2 = h.rest.split("|")[0];
  assert.equal(readFileSync(join(wt2, "a.txt"), "utf8"), "two\n");
  assert.ok(!existsSync(join(wt2, "other")));
  assert.ok(existsSync(join(wt2, "pkg/p.txt")));
  assert.ok(lstatSync(join(wt2, "node_modules")).isSymbolicLink());
  // A helper's worktree script takes the settings too (head here: the unpushed commit is there).
  const a = W.markOf(sh(d, agentWorktreeScript("agent-z", { cfg: { baseRef: "head" } })).output);
  assert.equal(a.kind, "OK", JSON.stringify(a));
  assert.equal(readFileSync(join(a.rest.split("|")[0], "a.txt"), "utf8"), "two\n");
  const a2 = W.markOf(sh(d, agentWorktreeScript("agent-y")).output);
  assert.equal(readFileSync(join(a2.rest.split("|")[0], "a.txt"), "utf8"), "one\n");
});

test("WP6 the wiring: the tool's words name worktree.baseRef; the server hands the repository's worktree settings and base branch to worktreeNow and runCoder; helpers no longer force fresh", () => {
  assert.match(W.ENTER_WORKTREE_DESCRIPTION, /worktree\.baseRef.*fresh.*\(default\) branches from origin\/<default-branch>; `head` branches from your current local HEAD/s);
  const s = readFileSync(HERE("container/server.mjs"), "utf8");
  assert.match(s, /const w = \{ fetchPr, cfg: \(t\.repoSet && t\.repoSet\.worktree\) \|\| null, defaultBranch: String\(body\.base \|\| ""\)/);
  assert.match(s, /return worktreeNow\(\{ \.\.\.a, \.\.\.w \}\);/);
  assert.match(s, /worktreeSet: LOCAL && !gloopy \? worktreeSettingsWith\(body\.userSettings, repoSet\.worktree\) : repoSet\.worktree \|\| null/);
  assert.match(s, /if \(j\.worktree\) out\.worktree = worktreeSettingsFrom\(j, out\.worktree\)/);
  const a = readFileSync(HERE("container/coder-agent.mjs"), "utf8");
  assert.ok(!a.includes('{ base: "fresh" }'));
  assert.match(a, /enterNewScript\(name, \{ fresh: freshBase\(worktreeSet\), cfg: worktreeSet, defaultBranch: base(?:, pr: v\.args\.pr \|\| null)?(?:, inside)? \}\)/);
  assert.match(a, /agentWorktreeScript\(name, \{ cfg: worktreeSet, defaultBranch: base, inside: [^}]*\} : null \}\)/);
});

test("WP7 a folder linked by symlinkDirectories is never work at risk, even with .gitignore's `node_modules/`: exit_worktree's check and a helper's clean-up skip it; real untracked files still count", async () => {
  const { agentWorktreeFinishScript } = await import("../container/coder-agents.mjs");
  for (const layout of ["plain", "coder"]) {
    const r0 = layout === "plain" ? await plainRepo() : await coderRepo();
    const { d } = r0;
    await writeFile(join(d, ".gitignore"), "node_modules/\n"); r0.g("commit", "-qam", "folder pattern");
    let wt;
    if (layout === "plain") {
      const m = W.markOf(sh(d, W.enterNewScript("l1", { fresh: false, cfg: { symlinkDirectories: ["node_modules"] } })).output);
      assert.equal(m.kind, "OK", JSON.stringify(m));
      wt = m.rest.split("|")[0];
    } else {
      const r = await worktreeNow({ dirs: [d], gitRoot: r0.gitRoot, root: r0.root, owner: null, quiet, op: "add", main: d, name: "l1", cfg: { baseRef: "head", symlinkDirectories: ["node_modules"] } });
      assert.equal(r.ok, true, JSON.stringify(r)); wt = r.path;
    }
    assert.ok(lstatSync(join(wt, "node_modules")).isSymbolicLink());
    // (Without the filter git would list it: `node_modules/` doesn't match a link.)
    assert.match(sh(wt, "git status --porcelain").output, /\?\? node_modules/);
    const f = W.markOf(sh(wt, W.exitFactsScript()).output);
    assert.equal(f.kind, "STATE", JSON.stringify(f));
    assert.equal(W.exitState(f.rest).files, 0, layout + ": " + f.rest);
    await writeFile(join(wt, "new.txt"), "x\n");
    assert.equal(W.exitState(W.markOf(sh(wt, W.exitFactsScript()).output).rest).files, 1);
    sh(wt, "rm new.txt");
    const fin = W.markOf(sh(d, agentWorktreeFinishScript({ path: wt, branch: "" }, { service: layout === "coder" })).output);
    assert.equal(fin.kind, layout === "coder" ? "CLEAN" : "REMOVED", layout + ": " + JSON.stringify(fin));
    assert.equal(await readFile(join(d, "node_modules/x/i.js"), "utf8"), "1\n");
  }
});
