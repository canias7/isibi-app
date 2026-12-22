// FIVE WORKTREE GAPS, MATCHED TO THE REFERENCE TOOL (2026-12-08, local mode): (1) a linked .coder or .coder/worktrees is
// refused; (2) the desktop Worktree switch makes its worktree through the same script as enter_worktree (filter drivers off,
// baseRef, sparsePaths, symlinkDirectories, .worktreeinclude with the **/ rule); (3) exit goes back to the folder the commands
// were in before entering; (4) or the repository's root when that folder is gone; (5) removing the last sparse worktree undoes
// extensions.worktreeConfig when Coder turned it on. Real git in temporary folders; no model is called.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync, realpathSync, lstatSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import * as W from "../container/coder-worktree.mjs";
import * as RUN from "../container/coder-local.mjs";

const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8" }); return { code: r.status, output: String(r.stdout || "") }; };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
const gitOk = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
function repo(files = {}) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "coder-wt5-")));
  git(d, "init", "-q", "-b", "main"); git(d, "config", "user.email", "a@b.c"); git(d, "config", "user.name", "A");
  for (const [f, c] of Object.entries({ "a.txt": "a\n", ...files })) { mkdirSync(join(d, f, ".."), { recursive: true }); writeFileSync(join(d, f), c); }
  git(d, "add", "-A"); git(d, "commit", "-qm", "first");
  return d;
}
const cfgGet = (d, k) => gitOk(d, "config", "--get", k).stdout.trim();
const noHome = () => realpathSync(mkdtempSync(join(tmpdir(), "coder-wt5-home-")));

test("1 a linked .coder or .coder/worktrees is refused with a plain error, by the tool and by the desktop switch", () => {
  for (const which of [".coder", ".coder/worktrees"]) {
    const d = repo(), out = realpathSync(mkdtempSync(join(tmpdir(), "coder-wt5-out-")));
    if (which === ".coder") symlinkSync(out, join(d, ".coder"));
    else { mkdirSync(join(d, ".coder")); symlinkSync(out, join(d, ".coder", "worktrees")); }
    const m = W.markOf(sh(d, W.enterNewScript("x1")).output);
    assert.equal(m.kind, "ERR");
    assert.match(m.rest, /^Refusing to create the worktree: .* is a symbolic link\./);
    assert.ok(m.rest.includes(join(d, which)));
    assert.throws(() => RUN.localWorktree(d, "lnk-x2", { cfg: null }), /is a symbolic link/);
    assert.deepEqual(readdirSync(out), [], "nothing was made through the link");
    assert.equal(gitOk(d, "rev-parse", "--verify", "-q", "refs/heads/worktree-x1").status, 1, "no branch either");
    rmSync(d, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true });
  }
  // A real folder inside the repository is fine.
  const d = repo();
  assert.equal(W.markOf(sh(d, W.enterNewScript("ok1")).output).kind, "OK");
  assert.equal(RUN.localWorktree(d, "ok2", { cfg: null }).made, true);
  assert.equal(RUN.worktreeDirCheck(d), "");
  rmSync(d, { recursive: true, force: true });
});

test("2 the desktop switch shares enter_worktree's path: filter drivers off, includeIf refused, baseRef, sparse, links, .worktreeinclude **/", () => {
  // (Filter drivers: a smudge that would write a marker never runs.)
  const marker = join(realpathSync(tmpdir()), "coder-wt5-smudge-" + process.pid);
  rmSync(marker, { force: true });
  const d = repo({ ".gitattributes": "*.txt filter=evil\n", "src/s.txt": "s\n", "docs/d.md": "d\n", ".gitignore": "node_modules/\nvendor/\n.env\n", ".worktreeinclude": ".env\n**/vendor/config.json\n**/config.json\n" });
  git(d, "config", "filter.evil.smudge", "touch " + marker + "; cat");
  mkdirSync(join(d, "node_modules", "pkg"), { recursive: true }); writeFileSync(join(d, "node_modules", "pkg", "i.js"), "1");
  mkdirSync(join(d, "vendor"), { recursive: true }); writeFileSync(join(d, "vendor", "config.json"), "{}"); writeFileSync(join(d, ".env"), "X=1\n");
  const wt = RUN.localWorktree(d, "desk1", { cfg: { baseRef: "head", sparsePaths: ["src"], symlinkDirectories: ["node_modules"] } });
  assert.equal(wt.made, true);
  assert.equal(existsSync(marker), false, "the repository's filter driver did not run");
  assert.equal(existsSync(join(wt.path, "src", "s.txt")), true, "sparsePaths: src is there");
  assert.equal(existsSync(join(wt.path, "docs", "d.md")), false, "sparsePaths: docs is not");
  assert.equal(existsSync(join(wt.path, "a.txt")), true, "root files are there");
  assert.equal(lstatSync(join(wt.path, "node_modules")).isSymbolicLink(), true, "symlinkDirectories: linked");
  assert.equal(existsSync(join(wt.path, ".env")), true, ".worktreeinclude copies .env");
  assert.equal(existsSync(join(wt.path, "vendor", "config.json")), true, "the **/ rule: the first name after **/ is in the folder's path");
  // The same repository through the tool: the same result.
  const m = W.markOf(sh(d, W.enterNewScript("tool1", { fresh: false, cfg: { sparsePaths: ["src"], symlinkDirectories: ["node_modules"] } })).output);
  assert.equal(m.kind, "OK");
  const tp = m.rest.split("|")[0];
  for (const f of ["src/s.txt", "a.txt", ".env", "vendor/config.json"]) assert.equal(existsSync(join(tp, f)), true, f);
  assert.equal(existsSync(join(tp, "docs", "d.md")), false);
  rmSync(d, { recursive: true, force: true });
  // (Only **/config.json: vendor/ is wholly ignored and "config.json" is not a name in its path, so nothing is copied.)
  const e = repo({ ".gitignore": "vendor/\n", ".worktreeinclude": "**/config.json\n" });
  mkdirSync(join(e, "vendor")); writeFileSync(join(e, "vendor", "config.json"), "{}");
  assert.equal(existsSync(join(RUN.localWorktree(e, "desk2", { cfg: null }).path, "vendor", "config.json")), false);
  rmSync(e, { recursive: true, force: true });
  // (includeIf in the repository's own config: refused, word for word as the tool.)
  const f = repo(); git(f, "config", "includeIf.gitdir:/x/.path", "/x");
  assert.throws(() => RUN.localWorktree(f, "desk3", { cfg: null }), (e) => e.message.includes(W.WT_CONFIG_ERRORS.includeIf));
  rmSync(f, { recursive: true, force: true });
  // (baseRef: "fresh" (the default) branches from origin's default branch, "head" from the local HEAD.)
  const origin = realpathSync(mkdtempSync(join(tmpdir(), "coder-wt5-origin-")));
  const g = repo(); git(origin, "init", "-q", "--bare"); git(g, "remote", "add", "origin", origin); git(g, "push", "-q", "origin", "main"); git(g, "remote", "set-head", "origin", "main");
  writeFileSync(join(g, "local.txt"), "x"); git(g, "add", "local.txt"); git(g, "commit", "-qm", "unpushed");
  const fresh = RUN.localWorktree(g, "fresh1", { home: noHome() });
  assert.equal(existsSync(join(fresh.path, "local.txt")), false, "fresh: from origin/main");
  mkdirSync(join(g, ".coder"), { recursive: true }); writeFileSync(join(g, ".coder", "settings.json"), JSON.stringify({ worktree: { baseRef: "head" } }));
  assert.deepEqual(RUN.worktreeSettingsOf(g, noHome()).baseRef, "head");
  const head = RUN.localWorktree(g, "head1", { home: noHome() });
  assert.equal(existsSync(join(head.path, "local.txt")), true, "head: from the local HEAD");
  // (Branch prefix and an earlier run's branch: still work.)
  const pre = RUN.localWorktree(g, "pre1", { prefix: "me/", cfg: null });
  assert.equal(pre.branch, "me/worktree-pre1");
  assert.equal(git(pre.path, "branch", "--show-current"), "me/worktree-pre1");
  git(g, "worktree", "remove", "--force", pre.path);
  assert.equal(RUN.localWorktree(g, "pre1", { prefix: "me/", cfg: null }).made, true, "the branch of an earlier run is checked out again");
  rmSync(g, { recursive: true, force: true }); rmSync(origin, { recursive: true, force: true });
  // (The switch's source: one code path, enterNewScript.)
  const src = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
  assert.match(src, /enterNewScript\(name, \{ fresh: freshBase\(set\), cfg: set,/);
  assert.doesNotMatch(src, /git\(\["worktree", "add"/);
});

test("3 and 4 exit goes back to the folder the commands were in (repo/src), or the root when that folder is gone", () => {
  const d = repo({ "src/s.txt": "s\n" });
  const ent = W.markOf(sh(join(d, "src"), W.enterNewScript("back1")).output);
  assert.equal(ent.kind, "OK");
  const [wt, br, main, , , orig] = ent.rest.split("|");
  assert.equal(orig, join(d, "src"), "the enter script says where the commands were");
  assert.equal(main, d);
  const out = W.markOf(sh(wt, W.exitScript({ top: wt, main, branch: br, remove: false, back: orig })).output);
  assert.deepEqual(out, { kind: "OK", rest: join(d, "src") });
  // (Removed, then the original folder deleted: the repository's root, no failure.)
  const out2 = W.markOf(sh(wt, W.exitScript({ top: wt, main, branch: br, remove: true, back: join(d, "gone") })).output);
  assert.deepEqual(out2, { kind: "OK", rest: d });
  rmSync(join(d, "src"), { recursive: true, force: true });
  const e2 = W.markOf(sh(d, W.enterNewScript("back2")).output).rest.split("|");
  assert.deepEqual(W.markOf(sh(e2[0], W.exitScript({ top: e2[0], main: e2[2], branch: e2[1], remove: true, back: join(d, "src") })).output), { kind: "OK", rest: d });
  // (A "back" inside the worktree itself never counts.)
  const e3 = W.markOf(sh(d, W.enterNewScript("back3")).output).rest.split("|");
  assert.equal(W.markOf(sh(e3[0], W.exitScript({ top: e3[0], main: e3[2], branch: e3[1], remove: false, back: e3[0] })).output).rest, d);
  // (enter by path records it too.)
  mkdirSync(join(d, "lib"));
  const e4 = W.markOf(sh(join(d, "lib"), W.enterPathScript(e3[0])).output);
  assert.equal(e4.kind, "OK"); assert.equal(e4.rest.split("|")[5], join(d, "lib"));
  rmSync(d, { recursive: true, force: true });
  // (The tool keeps it with the chat and passes it on exit; the answer names where the commands are.)
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  // (Since 2026-12-14 a switch from one worktree to another keeps the folder from before the first enter: wtswitch-1214.)
  assert.match(agent, /const \[wt, br, wtMain, copied, reo, orig0, wtRepo\] = m\.rest\.split\("\|"\);/);
  assert.match(agent, /const orig = prevWt \? prevWt\.orig \|\| prevWt\.mains\[0\] \|\| orig0 : orig0;/);
  assert.match(agent, /emit\(wtEvent\(wt, br, wtMain, orig \|\| "", \{ repo: wtRepo \}\)\);/);
  assert.match(agent, /exitScript\(\{ top: st\.top, main: st\.main, branch: st\.own, remove, service: byService, back: back0 \}\)/);
  assert.match(agent, /originalCwd: backTo,/);
});

test("5 removing the last sparse worktree undoes extensions.worktreeConfig when Coder turned it on", () => {
  const cfg = { sparsePaths: ["src"] };
  const d = repo({ "src/s.txt": "s\n", "docs/d.md": "d\n" });
  const common = join(d, ".git");
  const a = W.markOf(sh(d, W.enterNewScript("sp1", { cfg })).output).rest.split("|");
  const b = W.markOf(sh(d, W.enterNewScript("sp2", { cfg })).output).rest.split("|");
  assert.equal(cfgGet(d, "extensions.worktreeConfig"), "true", "git turned it on for the sparse worktree");
  assert.equal(existsSync(join(common, W.SPARSE_NOTE)), true, "Coder noted that it did");
  // One of two removed: the other still needs it.
  W.markOf(sh(a[0], W.exitScript({ top: a[0], main: a[2], branch: a[1], remove: true })).output);
  assert.equal(cfgGet(d, "extensions.worktreeConfig"), "true");
  // The last one removed: undone, note gone.
  assert.equal(W.markOf(sh(b[0], W.exitScript({ top: b[0], main: b[2], branch: b[1], remove: true })).output).kind, "OK");
  assert.equal(cfgGet(d, "extensions.worktreeConfig"), "", "unset");
  assert.equal(existsSync(join(common, W.SPARSE_NOTE)), false);
  rmSync(d, { recursive: true, force: true });
  // The person's own setting: never touched.
  const e = repo({ "src/s.txt": "s\n" });
  git(e, "config", "extensions.worktreeConfig", "true");
  const c = W.markOf(sh(e, W.enterNewScript("sp3", { cfg })).output).rest.split("|");
  assert.equal(existsSync(join(e, ".git", W.SPARSE_NOTE)), false);
  sh(c[0], W.exitScript({ top: c[0], main: c[2], branch: c[1], remove: true }));
  assert.equal(cfgGet(e, "extensions.worktreeConfig"), "true", "kept: it was the person's");
  rmSync(e, { recursive: true, force: true });
  // A helper's finish and the stale sweep run the same undo.
  assert.match(readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8"), /sparseUndoScript\("\."\)/);
  assert.match(readFileSync(new URL("../container/coder-worktree-local.mjs", import.meta.url), "utf8"), /sparseUndoScript\(main\)/);
});
