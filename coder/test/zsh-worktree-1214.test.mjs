// CODER'S WORKTREE SCRIPTS DO NOT DEPEND ON THE PERSON'S SHELL (2026-12-14; the tool audit's RED-5 and YELLOW-10).
// On a Mac the chat's shell is zsh. zsh does not split an unquoted variable into words, so git got `--no-track -b <branch>`
// as ONE argument and enter_worktree could never make a worktree there; and when git failed, its reason was thrown away.
// Now each script runs in /bin/sh (as Claude Code runs its own scripts: `sh -c`, never `$SHELL`), git's words are separate
// arguments, and git's own reason comes back from its beginning.
//
// Each case runs the real code in every shell of this machine: bash, zsh when it is installed (the way Coder's runner
// starts it: `zsh -c 'eval <command>'`), and "bash that does not split" (IFS empty: an unquoted variable stays one word,
// as in zsh), so the regression is caught on a machine without zsh too. Real git in temp folders, a scripted model (no
// model calls).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, chmod, rm } from "node:fs/promises";
import { existsSync, realpathSync, readFileSync, lstatSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as W from "../container/coder-worktree.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { agentWorktreeScript, agentWorktreeFinishScript } from "../container/coder-agents.mjs";
import { localWorktree } from "../container/coder-local.mjs";

const ZSH = ["/bin/zsh", "/usr/bin/zsh", "/usr/local/bin/zsh"].find((p) => existsSync(p)) || "";
const REALGIT = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
// (The shells: how each starts a command of Coder's. zsh as server.mjs execNow does, through eval.)
const SHELLS = [
  { name: "bash", start: (cmd) => ["bash", ["-c", cmd]], env: { SHELL: "/bin/bash" } },
  { name: "bash that does not split words", start: (cmd) => ["bash", ["-c", "IFS=''\n" + cmd]], env: { SHELL: "/bin/bash" } },
  ...(ZSH ? [{ name: "zsh", start: (cmd) => [ZSH, ["-c", "\\builtin eval " + W.shq(cmd)]], env: { SHELL: ZSH } }] : []),
];
const tmp = async (p) => realpathSync(await mkdtemp(join(tmpdir(), p)));
async function repo({ commit = true } = {}) {
  const d = await tmp("coder-zwt-");
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  if (commit) { await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one"); }
  return { d, g };
}
/** A chat's shell: runs each command the way the shell `s` would, and follows where it ends. `path`: put first in PATH. */
function chatShell(s, d, { path = "" } = {}) {
  const st = { cwd: d, root: d, ran: [], shell: s };
  const env = { ...process.env, ...s.env, ...(path ? { PATH: path + ":" + process.env.PATH } : {}) };
  st.run = (command) => { const [file, args] = s.start(command + "\necho \"@@PWD $(\\pwd -P)\""); const r = spawnSync(file, args, { cwd: st.cwd, encoding: "utf8", env }); const out = (r.stdout || "") + (r.stderr || ""); const p = /@@PWD (.*)/.exec(out); if (p) st.cwd = p[1].trim(); st.ran.push(command); return { code: r.status, output: out.replace(/@@PWD .*\n?/, "") }; };
  st.exec = async ({ command }) => st.run(command);
  return st;
}
/** A `git` that writes each call's arguments, one a line between "--" lines, then runs the real git. */
async function loggingGit() {
  const bin = await tmp("coder-zwt-bin-"), log = join(bin, "calls.log");
  await writeFile(join(bin, "git"), "#!/bin/sh\n{ echo --; for a in \"$@\"; do printf '%s\\n' \"$a\"; done; } >> " + W.shq(log) + "\nexec " + W.shq(REALGIT) + " \"$@\"\n");
  await chmod(join(bin, "git"), 0o755);
  return { bin, calls: () => (existsSync(log) ? readFileSync(log, "utf8") : "").split("--\n").filter(Boolean).map((c) => c.split("\n").filter((x) => x !== "")) };
}
const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const toolMsgs = (s) => s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
const binds = async () => W.worktreeBindStore(join(await tmp("coder-zwb-"), "worktree-chats.json"));
/** One tool call through Coder's real loop; → { said: the tool's answer to the model, shown: the page's result events }. */
async function tool(st, b, name, args, extra = {}) {
  const s = scripted([say("", [call(name, args)]), say("Done.")]);
  const events = [];
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), chatId: "c1", wtBinds: b }, { text: "x", mode: "bypassPermissions", local: { folder: st.root, home: st.root, platform: "linux", os: "Linux", shell: st.shell.env.SHELL || "bash" }, ...extra });
  return { said: toolMsgs(s).at(-1), shown: events.filter((e) => e.type === "result").map((e) => String(e.output || "")) };
}

for (const s of SHELLS) {
  test("ZW1 [" + s.name + "] enter_worktree makes a worktree, on its branch, and the chat's commands move into it; git gets --no-track, -b and the branch as three arguments", async () => {
    const { d, g } = await repo();
    const lg = await loggingGit();
    const st = chatShell(s, d, { path: lg.bin }), b = await binds();
    const r = await tool(st, b, "enter_worktree", { name: "one" });
    const wt = join(d, ".coder/worktrees/one");
    const out = JSON.parse(r.said);
    assert.equal(out.worktreePath, wt, r.said);
    assert.equal(out.worktreeBranch, "worktree-one");
    assert.match(out.message, /^Created worktree at /);
    assert.equal(st.cwd, wt, "the chat's shell is in the worktree");
    assert.equal(g("-C", wt, "symbolic-ref", "--short", "HEAD").trim(), "worktree-one");
    assert.ok(existsSync(join(wt, "a.txt")));
    const add = lg.calls().find((c) => c.includes("worktree") && c.includes("add"));
    assert.ok(add, "git worktree add was run");
    const at = add.indexOf("--no-track");
    assert.deepEqual(add.slice(at, at + 4), ["--no-track", "-b", "worktree-one", wt], "each of git's words is its own argument: " + JSON.stringify(add));
    assert.ok(!add.some((a) => /\s/.test(a) && a.startsWith("--")), "no option holds a space");
  });

  test("ZW2 [" + s.name + "] exit_worktree: keep leaves it on disk and goes back; entering it again by name reopens it; remove deletes the worktree and its branch", async () => {
    const { d, g } = await repo();
    const st = chatShell(s, d), b = await binds();
    const wt = join(d, ".coder/worktrees/two");
    await tool(st, b, "enter_worktree", { name: "two" });
    assert.equal(st.cwd, wt);
    // (Uncommitted work is counted, in this shell too: without discard_changes and with no card to ask on, it is refused.)
    await writeFile(join(wt, "new.txt"), "x\n");
    const refused = await tool(st, b, "exit_worktree", { action: "remove" }, { mode: "auto" });
    assert.match(refused.said, /1 uncommitted file/, refused.said);
    assert.ok(existsSync(wt)); assert.equal(st.cwd, wt);
    await rm(join(wt, "new.txt"));
    const kept = JSON.parse((await tool(st, b, "exit_worktree", { action: "keep" })).said);
    assert.equal(kept.action, "keep"); assert.equal(kept.originalCwd, d);
    assert.equal(st.cwd, d, "back in the main checkout");
    assert.ok(existsSync(wt));
    const again = JSON.parse((await tool(st, b, "enter_worktree", { name: "two" })).said);
    assert.match(again.message, /^Opened the existing worktree at /, again.message);
    assert.equal(st.cwd, wt);
    await tool(st, b, "exit_worktree", { action: "keep" });
    // (A worktree this chat made, removed.)
    const wt3 = join(d, ".coder/worktrees/three");
    await tool(st, b, "enter_worktree", { name: "three" });
    assert.equal(st.cwd, wt3);
    const gone = JSON.parse((await tool(st, b, "exit_worktree", { action: "remove" })).said);
    assert.equal(gone.action, "remove", JSON.stringify(gone));
    assert.equal(st.cwd, d);
    assert.ok(!existsSync(wt3), "the worktree's folder is gone");
    assert.equal(g("branch", "--list", "worktree-three").trim(), "", "and its branch");
    assert.match((await tool(st, b, "exit_worktree", { action: "keep" })).said, /No-op/);
  });

  test("ZW3 [" + s.name + "] enter_worktree with path moves into a worktree made by hand, and exit goes back; leaving from a sub-folder goes back to that sub-folder", async () => {
    const { d, g } = await repo();
    await mkdir(join(d, "src")); await writeFile(join(d, "src/b.txt"), "b\n"); g("add", "."); g("commit", "-q", "-m", "two");
    const hand = join(d, ".coder/worktrees/hand");
    g("worktree", "add", "-q", "-b", "worktree-hand", hand);
    const st = chatShell(s, d), b = await binds();
    const r = JSON.parse((await tool(st, b, "enter_worktree", { path: hand })).said);
    assert.match(r.message, /^Switched to worktree at /, r.message);
    assert.equal(st.cwd, hand);
    await tool(st, b, "exit_worktree", { action: "keep" });
    assert.equal(st.cwd, d);
    const bad = await tool(st, b, "enter_worktree", { path: join(d, "src") });
    assert.match(bad.said, /is not a worktree of this repository/, bad.said);
    // (The leave script itself, with the folder the commands were in before; one that is gone falls back to the main checkout.)
    const in1 = chatShell(s, hand);
    assert.equal(W.markOf(in1.run(W.exitScript({ top: hand, main: d, branch: "worktree-hand", remove: false, back: join(d, "src") })).output).rest, join(d, "src"));
    assert.equal(in1.cwd, join(d, "src"));
    const in2 = chatShell(s, hand);
    in2.run(W.exitScript({ top: hand, main: d, branch: "worktree-hand", remove: false, back: join(d, "gone") }));
    assert.equal(in2.cwd, d);
  });

  test("ZW4 [" + s.name + "] a create that git refuses says git's own reason, from its beginning, to Coder and on the page", async () => {
    const { d, g } = await repo();
    // (A worktree's folder deleted by hand: git still has it registered, so `git worktree add` there fails.)
    const wt = join(d, ".coder/worktrees/lost");
    g("worktree", "add", "-q", "-b", "other", wt);
    await rm(wt, { recursive: true, force: true });
    const st = chatShell(s, d), b = await binds();
    const r = await tool(st, b, "enter_worktree", { name: "lost" });
    assert.match(r.said, /^error: git could not create the worktree: fatal: '.*lost' is a missing but already registered worktree/, r.said);
    assert.ok(r.said.includes("use 'prune'") || r.said.includes("'prune'"), "git's own advice is there: " + r.said);
    assert.ok(r.shown.some((o) => o.includes("is a missing but already registered worktree")), "the page shows it: " + JSON.stringify(r.shown));
    assert.equal(st.cwd, d, "the chat's shell did not move");
    assert.equal(g("branch", "--list", "worktree-lost").trim(), "", "no branch left behind, so the next try is not refused for it");
    // (A bad base: a repository with no commit. The reason is named, not a bare "could not".)
    const e = await repo({ commit: false });
    const r2 = await tool(chatShell(s, e.d), await binds(), "enter_worktree", { name: "x" });
    assert.match(r2.said, /^error: Failed to resolve base branch "HEAD": git found no commit for it/, r2.said);
    // (The desktop app's Worktree switch, the same script: a branch already checked out elsewhere.)
    const f = await repo();
    f.g("worktree", "add", "-q", "-b", "worktree-sw1", join(f.d, "elsewhere"));
    assert.throws(() => localWorktree(f.d, "sw1", { home: f.d, cfg: null, env: { ...process.env, ...s.env } }), (err) => /The worktree could not be made: git could not create the worktree: fatal: 'worktree-sw1' is already (used by worktree at|checked out at)/.test(err.message) || assert.fail(err.message));
  });

  test("ZW5 [" + s.name + "] the worktree settings work: baseRef head and fresh, sparsePaths, symlinkDirectories; removing a sparse worktree puts git's setting back", async () => {
    const { d, g } = await repo();
    const origin = await tmp("coder-zwo-");
    execFileSync("git", ["clone", "-q", "--bare", d, join(origin, "o.git")]);
    g("remote", "add", "origin", join(origin, "o.git")); g("fetch", "-q", "origin");
    await mkdir(join(d, "pkg")); await mkdir(join(d, "other")); await writeFile(join(d, "pkg/p.txt"), "p\n"); await writeFile(join(d, "other/o.txt"), "o\n");
    g("add", "."); g("commit", "-q", "-m", "local only");
    await mkdir(join(d, "node_modules")); await writeFile(join(d, "node_modules/m.js"), "m\n"); await writeFile(join(d, ".gitignore"), "node_modules/\n");
    const st = chatShell(s, d);
    const ok = (name, o) => { const r = st.run("(\n" + W.enterNewScript(name, o) + "\n)"); const m = W.markOf(r.output); assert.equal(m && m.kind, "OK", name + ": " + r.output); return m.rest.split("|")[0]; };
    // baseRef "head": from the local HEAD (it has the local-only commit).
    const h = ok("h", { fresh: W.freshBase({ baseRef: "head" }), cfg: { baseRef: "head" } });
    assert.ok(existsSync(join(h, "pkg/p.txt")));
    // baseRef "fresh" (the default): from origin's main, which has only the first commit.
    const f = ok("f", { fresh: W.freshBase(null), cfg: null, defaultBranch: "main" });
    assert.ok(existsSync(join(f, "a.txt")) && !existsSync(join(f, "pkg")), "from origin/main");
    assert.equal(g("-C", f, "rev-parse", "HEAD").trim(), g("rev-parse", "origin/main").trim());
    // sparsePaths and symlinkDirectories.
    const cfg = { baseRef: "head", sparsePaths: ["pkg"], symlinkDirectories: ["node_modules"] };
    const sp = ok("sp", { fresh: false, cfg });
    assert.ok(existsSync(join(sp, "pkg/p.txt")) && existsSync(join(sp, "a.txt")) && !existsSync(join(sp, "other")), "only pkg and the root's files");
    assert.ok(lstatSync(join(sp, "node_modules")).isSymbolicLink() && existsSync(join(sp, "node_modules/m.js")), "node_modules is linked in");
    assert.equal(g("config", "--get", "extensions.worktreeConfig").trim(), "true");
    // (The link is not work at risk; then remove through the tool's own leave script.)
    const facts = W.markOf(chatShell(s, sp).run(W.exitFactsScript({ base: "main" })).output);
    assert.equal(facts.kind, "STATE"); assert.equal(W.exitState(facts.rest).files, 0, facts.rest);
    const out = chatShell(s, sp);
    const left = W.markOf(out.run(W.exitScript({ top: sp, main: d, branch: "worktree-sp", remove: true })).output);
    assert.equal(left && left.kind, "OK"); assert.equal(out.cwd, d);
    assert.ok(!existsSync(sp) && existsSync(join(d, "node_modules/m.js")), "the worktree is gone, the main copy stays");
    assert.equal(spawnSync("git", ["-C", d, "config", "--get", "extensions.worktreeConfig"], { encoding: "utf8" }).stdout.trim(), "", "git's setting is put back");
  });

  test("ZW6 [" + s.name + "] a helper's own worktree is made and cleaned up (sparse too), and a pull request's worktree is fetched from origin", async () => {
    const { d, g } = await repo();
    const st = chatShell(s, d);
    const cfg = { baseRef: "head", sparsePaths: ["pkg"] };
    await mkdir(join(d, "pkg")); await writeFile(join(d, "pkg/p.txt"), "p\n"); g("add", "."); g("commit", "-q", "-m", "pkg");
    const m = W.markOf(st.run(agentWorktreeScript("agent-a1", { cfg })).output);
    assert.equal(m && m.kind, "OK", JSON.stringify(m));
    const wt = join(d, ".coder/worktrees/agent-a1");
    assert.equal(st.cwd, d, "the chat's shell stays where it is");
    assert.ok(existsSync(join(wt, "pkg/p.txt")));
    const fin = W.markOf(st.run(agentWorktreeFinishScript({ path: wt, branch: "worktree-agent-a1" })).output);
    assert.equal(fin && fin.kind, "REMOVED", JSON.stringify(fin));
    assert.ok(!existsSync(wt));
    assert.equal(spawnSync("git", ["-C", d, "config", "--get", "extensions.worktreeConfig"], { encoding: "utf8" }).stdout.trim(), "");
    // A pull request: origin (not github.com nor gitlab.com) has pull/7/head; `#7` tries both kinds of ref.
    const origin = join(await tmp("coder-zwo-"), "o.git");
    execFileSync("git", ["clone", "-q", "--bare", d, origin]);
    g("checkout", "-q", "-b", "feature"); await writeFile(join(d, "pr.txt"), "pr\n"); g("add", "."); g("commit", "-q", "-m", "pr");
    const sha = g("rev-parse", "HEAD").trim();
    g("push", "-q", origin, "HEAD:refs/pull/7/head"); g("checkout", "-q", "main"); g("remote", "add", "origin", origin);
    const b = await binds(), st2 = chatShell(s, d);
    const r = JSON.parse((await tool(st2, b, "enter_worktree", { name: "#7" })).said);
    assert.equal(r.worktreeBranch, "pr-7", JSON.stringify(r));
    assert.equal(g("-C", r.worktreePath, "rev-parse", "HEAD").trim(), sha);
    const none = await tool(chatShell(s, d), await binds(), "enter_worktree", { name: "#8" });
    assert.match(none.said, /Failed to fetch PR\/MR #8 from origin/, none.said);
  });

  test("ZW7 [" + s.name + "] the small checks answer: where the chat is, what runs in the worktree, the branch, the names at risk, the fresh fetch", async () => {
    const { d } = await repo();
    const st = chatShell(s, d);
    const wt = W.markOf(st.run(W.enterNewScript("chk")).output).rest.split("|")[0];
    assert.equal(st.cwd, wt);
    assert.equal(W.markOf(st.run(W.hereScript()).output).rest, wt + "|worktree-chk|" + d);
    assert.deepEqual(W.whereOf(W.markOf(st.run(W.whereScript()).output).rest), { top: wt, main: d, inwt: true });
    assert.equal(W.markOf(st.run(W.branchOfScript(d)).output).rest.trim(), "main");
    assert.equal(W.markOf(st.run(W.reenterCheckScript()).output).kind, "FINE");
    assert.match(W.markOf(st.run(W.busyScript(wt)).output).rest, /^(\d+|\?)$/);
    await writeFile(join(wt, "n.txt"), "n\n");
    assert.deepEqual(W.riskListOf(st.run(W.riskListScript({ base: "main" })).output).files, ["n.txt"]);
    assert.equal(W.markOf(st.run(W.worktreeAgainScript(wt, { base: "main" })).output).kind, "STATE");
    assert.equal(W.markOf(st.run(W.freshFetchScript("main")).output).rest, "no-remote");
    assert.equal(st.cwd, wt, "none of them moved the chat's shell");
    assert.equal(W.markOf(chatShell(s, d).run(W.exitFactsScript()).output).kind, "NONE");
    // (A second enter from inside is refused, and the shell stays.)
    const again = W.markOf(st.run(W.enterNewScript("chk2")).output);
    assert.equal(again.kind, "ERR"); assert.match(again.rest, /Already in a worktree session/);
    assert.equal(st.cwd, wt);
  });
}

test("ZW8 every script of the worktree module is handed to sh as one quoted argument, never read by the person's shell; no word list is left in a variable", () => {
  const cfg = { baseRef: "fresh", sparsePaths: ["pkg"], symlinkDirectories: ["node_modules"] };
  const scripts = {
    enterNew: W.enterNewScript("n", { fresh: true, cfg, defaultBranch: "main" }), enterPr: W.enterNewScript("", { pr: { number: 7, kind: "any" } }), enterReuse: W.enterNewScript("n", { reuseBranch: true, dir: "/x/y", branch: "b" }),
    enterPath: W.enterPathScript("/x"), enterMade: W.enterMadeScript({ path: "/x", branch: "b", main: "/m" }), enterMadeAgain: W.enterMadeScript({ path: "/x", branch: "b", main: "/m", reopened: true }),
    where: W.whereScript(), exitFacts: W.exitFactsScript({ base: "main" }), exit: W.exitScript({ top: "/m/.coder/worktrees/x", main: "/m", branch: "worktree-x", remove: true, back: "/m/src" }),
    busy: W.busyScript("/m/.coder/worktrees/x"), again: W.worktreeAgainScript("/m/.coder/worktrees/x"), riskList: W.riskListScript(), here: W.hereScript(), reenter: W.reenterCheckScript(),
    freshFetch: W.freshFetchScript("main"), sparseUndo: W.sparseUndoScript("/m"), branchOf: W.branchOfScript("/m"),
  };
  for (const [name, sc] of Object.entries(scripts)) {
    assert.ok(/^(\{ )?__cws=\/bin\/sh; \[ -x "\$__cws" \] \|\| __cws=sh; (__cwo=\$\()?"\$__cws" -c '/.test(sc), name + " starts sh: " + sc.slice(0, 90));
    // (Outside the one quoted argument, the person's shell reads only the few fixed lines of viaSh.)
    const outside = sc.replace(/"\$__cws" -c '(?:[^']|'\\'')*'/, "<SH>");
    assert.ok(!/git|\$__nb|\$__refs|\$__shas|for |case /.test(outside), name + ": nothing of the script is left to the person's shell: " + outside);
    assert.ok(!/\$__nb\b|in \$__refs|in \$__shas/.test(sc), name + ": no list of words in a variable");
    // (And the text sh gets is good sh: read by sh without running it.)
    const body = /"\$__cws" -c ('(?:[^']|'\\'')*')/.exec(sc)[1];
    const syn = spawnSync("/bin/sh", ["-c", "/bin/sh -n -c " + body], { encoding: "utf8" });
    assert.equal(syn.status, 0, name + ": " + syn.stderr);
  }
  assert.ok(scripts.enterNew.includes("--no-track -b \"$__br\" \"$__wt\" \"$__from\""), "git's words are written out, each its own");
  // (The two lock commands are one git call each, every word quoted: the same in any shell.)
  assert.equal(W.lockScript("/a b", "r s"), "git -C '/a b' worktree lock --reason 'r s' '/a b' >/dev/null 2>&1 || true");
});

test("ZW9 git's reason is cut to one line of at most " + W.WHY_MAX + " characters from its beginning; no reason at all is said so; a failed remove says git's reason too", async () => {
  const { d } = await repo();
  const bin = await tmp("coder-zwt-bin-");
  // (A git whose `worktree add` fails with many long lines, a tab and a backslash; whose `worktree remove` fails silently.)
  await writeFile(join(bin, "git"), "#!/bin/sh\ncase \" $* \" in *' worktree add '*) printf 'fatal: first line C:\\\\new\\there\\n' >&2; i=0; while [ $i -lt 40 ]; do echo 'more and more and more words of it' >&2; i=$((i+1)); done; echo THE-END >&2; exit 128;; *' worktree remove '*) exit 1;; esac\nexec " + W.shq(REALGIT) + " \"$@\"\n");
  await chmod(join(bin, "git"), 0o755);
  for (const s of SHELLS) {
    const st = chatShell(s, d, { path: bin });
    const m = W.markOf(st.run(W.enterNewScript("big")).output);
    assert.equal(m.kind, "ERR");
    const head = "git could not create the worktree: ";
    assert.ok(m.rest.startsWith(head + "fatal: first line C:\\new here more and more"), s.name + ": " + m.rest.slice(0, 120));
    assert.equal(m.rest.length, head.length + W.WHY_MAX, "cut to its beginning");
    assert.ok(!m.rest.includes("THE-END"));
    const x = W.markOf(st.run(W.exitScript({ top: join(d, ".coder/worktrees/none"), main: d, branch: "", remove: true })).output);
    assert.equal(x.kind, "ERR"); assert.equal(x.rest, "git could not remove the worktree: git gave no reason", s.name);
  }
  // (A real failed remove: git's own words.)
  const y = W.markOf(chatShell(SHELLS.at(-1), d).run(W.exitScript({ top: join(d, ".coder/worktrees/none"), main: d, branch: "", remove: true })).output);
  assert.match(y.rest, /^git could not remove the worktree: fatal: '.*none' is not a working tree/, y.rest);
});

test("ZW10 the person's aliases do not stand in for the few words their shell reads itself", { skip: false }, async () => {
  const { d } = await repo();
  // (bash reads aliases in a script only when told to; zsh in `eval` reads them always.)
  const pre = "alias printf='echo HACKED' sed='echo HACKED' cd='echo HACKED' pwd='echo HACKED' git='echo HACKED'\n";
  const shells = [{ name: "bash", start: (cmd) => ["bash", ["-O", "expand_aliases", "-c", pre + "eval " + W.shq(cmd)]], env: {} }, ...(ZSH ? [{ name: "zsh", start: (cmd) => [ZSH, ["-c", pre + "\\builtin eval " + W.shq(cmd)]], env: {} }] : [])];
  for (const s of shells) {
    const st = chatShell(s, d);
    const r = st.run(W.enterNewScript("al-" + s.name));
    assert.ok(!r.output.includes("HACKED"), s.name + ": " + r.output);
    assert.equal(W.markOf(r.output).kind, "OK", r.output);
    assert.equal(st.cwd, join(d, ".coder/worktrees/al-" + s.name));
  }
});
