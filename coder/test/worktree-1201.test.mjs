// WORKTREES: FULL PARITY WITH THE REFERENCE DOCS (2026-12-01). The gaps left after the earlier worktree rounds, from the
// worktrees page, the errors page and the changelog (code.claude.com/docs/en/worktrees.md, errors.md, changelog.md):
//  - isolated sessions and agents are refused `git bisect run`, `git maintenance register|start` and scalar's set-up commands,
//    and a subagent in its own worktree is refused git commands that can rewrite branches shared with the checkout;
//  - `Failed to resolve base branch "HEAD"` when the base commit doesn't resolve; the partial-clone error; no lazy fetch;
//  - a WorktreeCreate hook path that goes through a symlink inside the project is refused;
//  - entering a path outside .claude/worktrees/ asks unless the mode is bypassPermissions;
//  - resuming: "Your worktree <path> no longer exists", "Did not re-enter your worktree <path>";
//  - a subagent in its own worktree is shown that worktree's git status, not the chat's;
//  - .worktreeinclude's `**/` rule for files inside a wholly gitignored folder.
// Real git in temp folders; no model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, readFile, symlink, rm } from "node:fs/promises";
import { realpathSync, existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isolationBlockedGit, worktreeCommandCheck, sessionIsolationCheck, enterNewScript, enterMadeScript, baseUnresolvedText, PARTIAL_CLONE_TEXT, isPartialCloneFailure, worktreeRootOf, worktreeGoneText, notReenteredText, reenterCheckScript } from "../container/coder-worktree.mjs";
import { enterHookWorktreeScript } from "../container/coder-hookevents.mjs";
import { withOwnGit, worktreeGitSnapshotScript } from "../container/coder-agents.mjs";

const here = new URL(".", import.meta.url).pathname;
const src = (f) => readFile(join(here, "..", f), "utf8");
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8", env: { ...process.env, HOME: cwd } }); return (r.stdout || "") + (r.stderr || ""); };
async function repo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201-")));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  return { d, g };
}

test("WT1201-1 bisect run, maintenance register|start and scalar set-up: refused for a session and a subagent, told what still works", () => {
  for (const who of ["session", "subagent"]) {
    assert.match(isolationBlockedGit("git bisect run npm test", who).why, /git bisect run/);
    assert.match(isolationBlockedGit("git bisect run npm test", who).works, /git bisect start, good, bad, skip and reset still work/);
    assert.ok(isolationBlockedGit("git maintenance register", who));
    assert.ok(isolationBlockedGit("cd x && git -C . maintenance start", who));
    assert.ok(isolationBlockedGit("scalar register", who));
    assert.ok(isolationBlockedGit("scalar clone https://example.com/r.git", who));
    assert.equal(isolationBlockedGit("git maintenance run", who), null);
    assert.equal(isolationBlockedGit("git bisect start && git bisect good", who), null);
    assert.equal(isolationBlockedGit("scalar diagnose", who), null);
  }
});

test("WT1201-2 a subagent in its own worktree may not rewrite branches shared with the checkout; a session may", () => {
  const cases = ["git branch -D main", "git branch -f main HEAD", "git branch -m old new", "git branch --delete x", "git update-ref refs/heads/main HEAD", "git symbolic-ref HEAD refs/heads/main", "git checkout -B main", "git switch -C main", "git rebase --update-refs main", "git push . HEAD:main", "git fetch . HEAD:main"];
  for (const c of cases) {
    const b = isolationBlockedGit(c, "subagent");
    assert.ok(b, c);
    assert.match(b.why, /can rewrite branches shared with your checkout/);
    assert.equal(isolationBlockedGit(c, "session"), null, c);
  }
  for (const c of ["git branch", "git branch -a", "git branch --list", "git branch new-one", "git checkout -b mine", "git switch -c mine", "git rebase main", "git push origin HEAD", "git symbolic-ref HEAD", "git commit -m x"]) assert.equal(isolationBlockedGit(c, "subagent"), null, c);
  const w = "/r/.coder/worktrees/agent-1";
  const said = worktreeCommandCheck("git branch -D main", { wt: w, mains: ["/r"] });
  assert.match(said, /^This subagent is isolated in the worktree \/r\/\.coder\/worktrees\/agent-1, but this command can rewrite branches shared with your checkout \(git branch -D\)\. Refusing to run it — /);
  assert.equal(sessionIsolationCheck("bash", { command: "git branch -D main" }, { wt: w, mains: ["/r"] }), null);
  assert.match(sessionIsolationCheck("bash", { command: "git bisect run make" }, { wt: w, mains: ["/r"] }), /^This session is isolated in the worktree .*git bisect run/);
});

test("WT1201-3 a base commit that doesn't resolve: Failed to resolve base branch \"HEAD\", with the likely reasons", async () => {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201-empty-")));
  execFileSync("git", ["-C", d, "init", "-q", "-b", "main"]);
  const out = sh(d, enterNewScript("n1"));
  assert.match(out, /@@CODER-WT ERR Failed to resolve base branch "HEAD": git found no commit for it\. Likely reasons: the repository has no commit yet/);
  assert.equal(existsSync(join(d, ".coder/worktrees/n1")), false);
  assert.match(baseUnresolvedText(), /^Failed to resolve base branch "HEAD"/);
  const s = await src("container/server.mjs");
  assert.match(s, /return no\(baseUnresolvedText\("HEAD"\)\)/);
  assert.match(s, /GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1"/);
  assert.match(s, /isPartialCloneFailure\(a\.output\) \? PARTIAL_CLONE_TEXT/);
  await rm(d, { recursive: true, force: true });
});

test("WT1201-4 a partial clone's failure gets the docs' error, with its sentence ending in try again", () => {
  assert.match(PARTIAL_CLONE_TEXT, /^This repository is a partial clone/);
  assert.match(PARTIAL_CLONE_TEXT, /try again\.$/);
  assert.ok(isPartialCloneFailure("fatal: could not fetch abc123 from promisor remote"));
  assert.ok(!isPartialCloneFailure("fatal: 'x' is already checked out"));
  assert.match(enterNewScript("n"), /GIT_NO_LAZY_FETCH=1/);
});

test("WT1201-5 a WorktreeCreate hook path through a symlink inside the project is refused; the real path is fine", async () => {
  const { d } = await repo();
  const other = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201-other-")));
  await mkdir(join(other, "wt"));
  await symlink(other, join(d, "lnk"));
  const bad = sh(d, enterHookWorktreeScript(join(d, "lnk", "wt")));
  assert.match(bad, /@@CODER-WT ERR the WorktreeCreate hook's path .*\/lnk\/wt goes through the symbolic link .*\/lnk inside the project; have the hook print the real path/);
  const good = sh(d, enterHookWorktreeScript(join(other, "wt")));
  assert.match(good, /@@CODER-WT OK /);
  await rm(d, { recursive: true, force: true }); await rm(other, { recursive: true, force: true });
});

test("WT1201-6 entering a path outside .coder/worktrees/: only bypassPermissions skips the question", async () => {
  const s = await src("container/coder-agent.mjs");
  assert.match(s, /const a = modeNow\(\) === "bypassPermissions" \? \{ choice: "yes" \} : await askOwner\(\{ tool: "enter_worktree"/);
});

test("WT1201-7 resuming: a gone worktree, and one that fails the identity check", async () => {
  assert.deepEqual(worktreeRootOf("/p/.coder/worktrees/a/src"), { wt: "/p/.coder/worktrees/a", main: "/p" });
  assert.equal(worktreeRootOf("/p/src"), null);
  assert.match(worktreeGoneText("/p/.coder/worktrees/a", "/p"), /^Your worktree \/p\/\.coder\/worktrees\/a no longer exists\./);
  assert.match(notReenteredText("/p/.coder/worktrees/a", "x."), /^Did not re-enter your worktree \/p\/\.coder\/worktrees\/a: x\./);
  const s = await src("container/server.mjs");
  assert.match(s, /t\.events\.push\(\{ at: Date\.now\(\), type: "note", text: worktreeGoneText\(wr\.wt, home0\) \}\)/);
  const a = await src("container/coder-agent.mjs");
  assert.match(a, /emit\(\{ type: "note", text: notReenteredText\(rw, why\.join\("\|"\)\) \}\)/);
  // (A folder under .claude/worktrees/ whose .git points at the main repository's own .git: refused.)
  const { d, g } = await repo();
  const bad = join(d, ".coder/worktrees/bad");
  await mkdir(bad, { recursive: true });
  await writeFile(join(bad, ".git"), "gitdir: " + join(d, ".git") + "\n");
  const out = sh(bad, reenterCheckScript());
  assert.match(out, /@@CODER-WT REFUSED .*\/\.coder\/worktrees\/bad\|.*\|its \.git file points at the main repository's own \.git directory/);
  // (A real worktree: fine.)
  g("worktree", "add", "-q", "-b", "worktree-ok", join(d, ".coder/worktrees/ok"));
  assert.match(sh(join(d, ".coder/worktrees/ok"), reenterCheckScript()), /@@CODER-WT FINE/);
  assert.match(sh(d, reenterCheckScript()), /@@CODER-WT FINE/);
  await rm(d, { recursive: true, force: true });
});

test("WT1201-8 a subagent in its own worktree is shown that worktree's git status, not the chat's", async () => {
  const ctx = [{ key: "i:CODER.md", text: "x" }, { key: "i:GIT STATUS", text: "GIT STATUS chat" }];
  assert.equal(withOwnGit(ctx, undefined), ctx);
  assert.deepEqual(withOwnGit(ctx, "GIT STATUS own").map((p) => p.text), ["x", "GIT STATUS own"]);
  assert.deepEqual(withOwnGit(ctx, "").map((p) => p.key), ["i:CODER.md"]);
  const { d, g } = await repo();
  const w = join(d, ".coder/worktrees/agent-x");
  g("worktree", "add", "-q", "-b", "worktree-agent-x", w);
  await writeFile(join(w, "new.txt"), "n\n");
  const out = sh("/", worktreeGitSnapshotScript(w));
  assert.match(out, /^GIT STATUS \(a snapshot of your worktree/);
  assert.match(out, /Current branch: worktree-agent-x\n/);
  assert.match(out, /\?\? new\.txt/);
  assert.match(out, /Recent commits:\n[0-9a-f]+ one/);
  const a = await src("container/coder-agents.mjs");
  assert.match(a, /withOwnGit\(subagentContext\(c, entry\.type, entry\.def\), entry\.wtGit\)/);
  await rm(d, { recursive: true, force: true });
});

test("WT1201-9 .worktreeinclude: a **/ pattern reaches a wholly ignored folder only by its first name or the folder itself", async () => {
  const { d, g } = await repo();
  await writeFile(join(d, ".gitignore"), "vendor/\n.coder/\n.env\nlogs/\n");
  for (const [f, t] of [["vendor/a/config.json", "v"], [".coder/skills/x.md", "s"], [".env", "e"], ["logs/app.log", "l"]]) { await mkdir(join(d, f, ".."), { recursive: true }); await writeFile(join(d, f), t); }
  g("add", ".gitignore"); g("commit", "-q", "-m", "ignore");
  const make = async (name, include) => {
    await writeFile(join(d, ".worktreeinclude"), include);
    const w = join(d, ".coder/worktrees", name);
    g("worktree", "add", "-q", "-b", "worktree-" + name, w);
    const out = sh(d, enterMadeScript({ path: w, branch: "worktree-" + name, main: d }));
    assert.match(out, /@@CODER-WT OK /);
    return w;
  };
  const w1 = await make("one", "**/config.json\n**/.coder/skills/*.md\n.env\n**/logs\n");
  assert.equal(existsSync(join(w1, "vendor/a/config.json")), false, "**/config.json does not reach into the wholly ignored vendor/");
  assert.equal(existsSync(join(w1, ".coder/skills/x.md")), true, "the first name after **/ is .coder");
  assert.equal(existsSync(join(w1, ".env")), true);
  assert.equal(existsSync(join(w1, "logs/app.log")), true, "the folder itself matches **/logs");
  const w2 = await make("two", "vendor/**/config.json\n");
  assert.equal(existsSync(join(w2, "vendor/a/config.json")), true, "naming the folder reaches it");
  await rm(d, { recursive: true, force: true });
});

test("WT1201-10 after a move outside .coder/worktrees/, project instructions and settings are read from that worktree", async () => {
  const { configDirFor } = await import("../container/server.mjs");
  const { d, g } = await repo();
  const out = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201-out-")));
  const w = join(out, "wt");
  g("worktree", "add", "-q", "-b", "outside", w);
  await mkdir(join(w, "src"));
  assert.equal(await configDirFor(d, join(w, "src")), w, "a linked worktree outside .coder/worktrees/");
  g("worktree", "add", "-q", "-b", "inside", join(d, ".coder/worktrees/in"));
  assert.equal(await configDirFor(d, join(d, ".coder/worktrees/in")), d, "under .coder/worktrees/: the repository's");
  assert.equal(await configDirFor(d, d), d);
  assert.equal(await configDirFor(d, out), d, "not a worktree");
  assert.equal(await configDirFor(d, ""), d);
  const other = await repo();
  assert.equal(await configDirFor(d, other.d), d, "another repository");
  const s = await src("container/server.mjs");
<<<<<<< HEAD
  // (repoSet: with the person's own skill settings laid over it since 2026-12-22, still read from that folder.)
  for (const re of [/const cfgDir = await configDirFor\(dir, /, /repoInstructions\(cfgDir, /, /const rsIns = repoSettings\(cfgDir, /, /const repoSet = (?:withUserSkillSettings\()?repoSettings\(cfgDir, /, /instructionWithhold\(cfgDir, /, /hooksForTurn\(cfgDir, body\.hooks/]) assert.match(s, re);
=======
  for (const re of [/const cfgDir = await configDirFor\(dir, /, /repoInstructions\(cfgDir, /, /const rsIns = repoSettings\(cfgDir, /, /const repoSet = withUserSkillSettings\(repoSettings\(cfgDir, /, /instructionWithhold\(cfgDir, /, /hooksForTurn\(cfgDir, body\.hooks/]) assert.match(s, re);
>>>>>>> d9e39eec22bb17b842091d8ca98a59cf619575d8
  for (const x of [d, out, other.d]) await rm(x, { recursive: true, force: true });
});
