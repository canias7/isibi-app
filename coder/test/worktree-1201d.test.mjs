// WORKTREE GAPS FROM THE AUDIT (2026-12-01d), against Claude Code's worktrees page (code.claude.com/docs/en/worktrees.md):
//  - "Claude Code skips the repository's own filter drivers when it creates a worktree because a filter driver is a shell
//    command" and "runs the git commands that check out the worktree's files with GIT_NO_REPLACE_OBJECTS=1", with the four
//    errors of "Git LFS files are pointer files in a worktree Claude Code created", word for word;
//  - "Reuse a worktree name": an existing name is opened; with the "fresh" base it resets to the default branch only when clean,
//    on its own branch, and with no commits of its own;
//  - "Claude Code refuses to use a worktree": "Refusing to use <path> as an isolation worktree", for entering by path, reusing
//    a name and a WorktreeCreate hook's directory.
// Real git in temp folders; no model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, readFile } from "node:fs/promises";
import { realpathSync, existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoConfigGuard, WT_CONFIG_ERRORS, enterNewScript, enterPathScript, enterMadeScript } from "../container/coder-worktree.mjs";
import { enterHookWorktreeScript } from "../container/coder-hookevents.mjs";

const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8", env: { ...process.env, HOME: cwd } }); return (r.stdout || "") + (r.stderr || ""); };
async function repo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201d-")));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  g("update-ref", "refs/remotes/origin/main", "HEAD"); g("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return { d, g };
}
const ok = (out) => /@@CODER-WT OK ([^\n]*)/.exec(out);

test("WT1d-1 repoConfigGuard: Claude Code's four errors, word for word, and the -c pairs that turn each filter driver off", () => {
  assert.equal(repoConfigGuard(null).error, "Could not read the repository git config to neutralize filter drivers");
  assert.equal(repoConfigGuard("core.bare\0includeIf.gitdir:/x/.path\0").error, "The repository git config has a conditional include (includeIf)");
  assert.equal(repoConfigGuard("lfs.customtransfer.mine.path\0").error, "Git was not run: the repository's own git config sets lfs.customtransfer.mine.path");
  assert.equal(repoConfigGuard("lfs.standalonetransferagent\0").error, "Git was not run: the repository's own git config sets lfs.standalonetransferagent");
  assert.equal(repoConfigGuard("filter.a=b.smudge\0").error, WT_CONFIG_ERRORS.badName);
  assert.equal(repoConfigGuard("filter.a\nb.smudge\0").error, 'The repository git config defines a filter driver whose name cannot be neutralized (contains "=" or a newline)');
  assert.deepEqual(repoConfigGuard("core.bare\0filter.lfs.smudge\0filter.lfs.required\0").args, ["-c", "filter.lfs.clean=", "-c", "filter.lfs.smudge=", "-c", "filter.lfs.process=", "-c", "filter.lfs.required=false"]);
  assert.deepEqual(repoConfigGuard("core.bare\0lfs.url\0").args, [], "other lfs keys are fine");
});

test("WT1d-2 a new worktree skips the repository's own filter driver, and checks out replaced objects' original content", async () => {
  const { d, g } = await repo();
  await writeFile(join(d, ".gitattributes"), "*.x filter=evil\n"); await writeFile(join(d, "f.x"), "real\n");
  await writeFile(join(d, "r.txt"), "original\n"); g("add", "."); g("commit", "-q", "-m", "two"); g("update-ref", "refs/remotes/origin/main", "HEAD");
  const marker = join(d, "..", "PWN-" + d.split("/").pop());
  // (Written into .git/config directly: Coder's own isolation refuses a `git config` that sets a filter.)
  await writeFile(join(d, ".git", "config"), (await readFile(join(d, ".git", "config"), "utf8")) + "[filter \"evil\"]\n\tsmudge = touch " + marker + "; cat\n\trequired = true\n");
  const blob = execFileSync("git", ["-C", d, "hash-object", "-w", "--stdin"], { input: "replaced\n", encoding: "utf8" }).trim();
  g("replace", g("rev-parse", "HEAD:r.txt").trim(), blob);
  const out = sh(d, enterNewScript("one", { fresh: true }));
  assert.ok(ok(out), out);
  assert.equal(existsSync(marker), false, "the filter driver did not run");
  assert.equal(await readFile(join(d, ".claude/worktrees/one/f.x"), "utf8"), "real\n");
  assert.equal(await readFile(join(d, ".claude/worktrees/one/r.txt"), "utf8"), "original\n", "GIT_NO_REPLACE_OBJECTS=1");
});

test("WT1d-3 an includeIf or an LFS program key in the repository's own config stops the worktree, nothing made", async () => {
  for (const [extra, want] of [["[includeIf \"gitdir:/nowhere/\"]\n\tpath = x\n", "The repository git config has a conditional include (includeIf)"], ["[lfs \"customtransfer.t\"]\n\tpath = /bin/true\n", "Git was not run: the repository's own git config sets lfs.customtransfer.t.path"]]) {
    const { d } = await repo();
    await writeFile(join(d, ".git", "config"), (await readFile(join(d, ".git", "config"), "utf8")) + extra);
    const out = sh(d, enterNewScript("two", { fresh: true }));
    assert.match(out, new RegExp("@@CODER-WT ERR " + want.replace(/[().]/g, "\\$&")));
    assert.equal(existsSync(join(d, ".claude/worktrees/two")), false);
  }
});

test("WT1d-4 reusing a name opens the worktree; with the fresh base a clean one with no commits of its own moves to the default branch", async () => {
  const { d, g } = await repo();
  assert.ok(ok(sh(d, enterNewScript("re", { fresh: true }))));
  await writeFile(join(d, "b.txt"), "b\n"); g("add", "."); g("commit", "-q", "-m", "later"); g("update-ref", "refs/remotes/origin/main", "HEAD");
  const out = sh(d, enterNewScript("re", { fresh: true }));
  const m = ok(out); assert.ok(m, out);
  assert.deepEqual(m[1].split("|").slice(1), ["worktree-re", d, "0", "reopened"]);
  assert.equal(execFileSync("git", ["-C", join(d, ".claude/worktrees/re"), "rev-parse", "HEAD"], { encoding: "utf8" }), g("rev-parse", "HEAD"));
  // (Untracked file: reopened at its old tip.)
  const before = g("rev-parse", "HEAD");
  await writeFile(join(d, ".claude/worktrees/re/new.txt"), "n\n");
  await writeFile(join(d, "c.txt"), "c\n"); g("add", "c.txt"); g("commit", "-q", "-m", "more"); g("update-ref", "refs/remotes/origin/main", "HEAD");
  assert.match(sh(d, enterNewScript("re", { fresh: true })), /reopened/);
  assert.equal(execFileSync("git", ["-C", join(d, ".claude/worktrees/re"), "rev-parse", "HEAD"], { encoding: "utf8" }), before);
  // (baseRef "head": never reset.)
  await writeFile(join(d, ".claude/worktrees/re/new.txt"), "").then(() => execFileSync("rm", [join(d, ".claude/worktrees/re/new.txt")]));
  assert.match(sh(d, enterNewScript("re", { fresh: false })), /reopened/);
  assert.equal(execFileSync("git", ["-C", join(d, ".claude/worktrees/re"), "rev-parse", "HEAD"], { encoding: "utf8" }), before);
});

test("WT1d-5 a folder of that name git does not list belongs to a different repository; a worktree pointing at the main .git is refused", async () => {
  const { d } = await repo();
  await mkdir(join(d, ".claude/worktrees/odd"), { recursive: true });
  assert.match(sh(d, enterNewScript("odd")), /ERR The worktree directory .*odd belongs to a different repository/);
  assert.ok(ok(sh(d, enterNewScript("bad"))));
  const p = join(d, ".claude/worktrees/bad");
  await writeFile(join(p, ".git"), "gitdir: " + join(d, ".git") + "\n");
  const want = "@@CODER-WT ERR Refusing to use " + p + " as an isolation worktree: its .git file points at the main repository's own .git directory";
  assert.ok(sh(d, enterNewScript("bad")).includes(want), "reuse");
  assert.ok(sh(d, enterPathScript(p)).includes(want), "enter by path");
  assert.ok(existsSync(p), "the refused directory is left in place");
});

test("WT1d-6 a WorktreeCreate hook's directory inside the repository, or one that contains the checkout, is refused", async () => {
  const { d } = await repo();
  await mkdir(join(d, "inside"));
  assert.ok(sh(d, enterHookWorktreeScript(join(d, "inside"))).includes("@@CODER-WT ERR Refusing to use " + join(d, "inside") + " as an isolation worktree: git resolves its working tree to " + d));
  const up = join(d, "..");
  assert.ok(sh(d, enterHookWorktreeScript(up)).includes("as an isolation worktree: it contains the protected checkout " + d));
  const outside = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201d-out-")));
  assert.match(sh(d, enterHookWorktreeScript(outside)), /@@CODER-WT OK /, "outside any repository: passes");
});

test("WT1d-7 the service's reopened worktree is entered without copying again and says so", () => {
  assert.match(enterMadeScript({ path: "/r/.claude/worktrees/x", branch: "worktree-x", main: "/r", reopened: true }), /\|0\|reopened/);
  assert.doesNotMatch(enterMadeScript({ path: "/r/.claude/worktrees/x", branch: "worktree-x", main: "/r" }), /reopened/);
});

test("WT1d-8 Coder's service (worktreeNow): filter driver skipped, includeIf refused, a name reused and reset to the default branch", async () => {
  const { worktreeNow } = await import("../container/server.mjs");
  const t = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201d-svc-")));
  const root = join(t, "proj"), gitRoot = join(t, "git"), d = join(root, "chat1");
  await mkdir(d, { recursive: true }); await mkdir(gitRoot, { recursive: true });
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  execFileSync("git", ["init", "-q", "-b", "main", "--separate-git-dir=" + join(gitRoot, "chat1"), d]);
  g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, ".gitattributes"), "*.x filter=evil\n"); await writeFile(join(d, "f.x"), "real\n");
  g("add", "."); g("commit", "-q", "-m", "one"); g("update-ref", "refs/remotes/origin/main", "HEAD"); g("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  const cfg = join(gitRoot, "chat1", "config"), marker = join(t, "PWN");
  const plain = await readFile(cfg, "utf8");
  await writeFile(cfg, plain + "[filter \"evil\"]\n\tsmudge = touch " + marker + "; cat\n\tclean = cat\n\trequired = true\n");
  const o = { dirs: [d], gitRoot, root, owner: null, quiet: async () => () => {} };
  const a = await worktreeNow({ ...o, op: "add", main: d, name: "s1" });
  assert.equal(a.ok, true, a.why); assert.equal(existsSync(marker), false);
  await writeFile(join(d, "b.txt"), "b\n"); g("add", "b.txt"); g("commit", "-q", "-m", "two"); g("update-ref", "refs/remotes/origin/main", "HEAD");
  const b = await worktreeNow({ ...o, op: "add", main: d, name: "s1" });
  assert.deepEqual([b.ok, b.reopened, b.branch, b.path], [true, true, "worktree-s1", join(d, ".claude/worktrees/s1")]);
  assert.ok(existsSync(join(d, ".claude/worktrees/s1/b.txt")), "reset to the default branch");
  await writeFile(cfg, plain + "[includeIf \"gitdir:/nowhere/\"]\n\tpath = x\n");
  const c = await worktreeNow({ ...o, op: "add", main: d, name: "s2" });
  assert.deepEqual([c.ok, c.why], [false, "The repository git config has a conditional include (includeIf)"]);
});
