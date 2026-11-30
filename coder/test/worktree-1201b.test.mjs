// WORKTREES RECHECK 2 (2026-12-01b) against Claude Code's worktrees page ("How Claude Code enforces isolation"):
// "A session becomes isolated when you start it with --worktree but not --tmux, or Claude moves it with EnterWorktree. The
// same enforcement covers every subagent Claude spawns from the isolated session." Before this, Coder applied the checks only
// to a helper in its own worktree; the chat itself, after enter_worktree, could still edit and run git in the main checkout.
// Real git in temp folders, scripted model (no model calls).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { realpathSync, readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sessionIsolationCheck, worktreeCommandCheck } from "../container/coder-worktree.mjs";
import { runCoder } from "../container/coder-agent.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8" }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };
async function repo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wt1201b-")));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  g("update-ref", "refs/remotes/origin/main", "HEAD");
  return { d, g };
}
const shell = (d) => { const st = { cwd: d }; st.exec = async ({ command }) => { const r = sh(st.cwd, command + "\necho \"@@PWD $(pwd -P)\""); const p = /@@PWD (.*)/.exec(r.output); if (p) st.cwd = p[1].trim(); return { code: r.code, output: r.output.replace(/@@PWD .*\n?/, "") }; }; return st; };

const W = "/r/.claude/worktrees/x", M = ["/r"];

test("WT1b-1 a session in a worktree: an edit aimed at the main checkout is refused, one in the worktree is not", () => {
  for (const n of ["write", "edit", "multi_edit", "notebook_edit"]) {
    const no = sessionIsolationCheck(n, { file_path: "/r/src/a.js", path: "/r/src/a.js", notebook_path: "/r/n.ipynb" }, { wt: W, mains: M });
    assert.match(no, /^This session is isolated in the worktree \/r\/\.claude\/worktrees\/x, but this edit targets \/r\/.* in the main checkout \/r\./, n);
  }
  assert.equal(sessionIsolationCheck("write", { path: W + "/src/a.js" }, { wt: W, mains: M }), null);
  assert.equal(sessionIsolationCheck("write", { path: "src/a.js" }, { wt: W, mains: M }), null, "a short path counts from the worktree");
  assert.equal(sessionIsolationCheck("write", { path: "/tmp/a.js" }, { wt: W, mains: M }), null, "outside the repository: not this check's business");
  assert.equal(sessionIsolationCheck("read", { path: "/r/a.js" }, { wt: W, mains: M }), null, "reads are not edits");
  assert.equal(sessionIsolationCheck("write", { path: "/r/.claude/worktrees/x/../../../a.js" }, { wt: W, mains: M }) !== null, true, "a .. path out of the worktree");
});

test("WT1b-2 the command's working directory: a cd into the main checkout, or one that can't be verified, is refused", () => {
  assert.match(sessionIsolationCheck("bash", { command: "cd /r && ls" }, { wt: W, mains: M }), /working directory resolved to the shared checkout \/r\. Refusing/);
  assert.match(sessionIsolationCheck("bash", { command: "cd ../../.. ; npm test" }, { wt: W, mains: M }), /resolved to the shared checkout/);
  assert.match(sessionIsolationCheck("bash", { command: "cd \"$X\" && ls" }, { wt: W, mains: M }), /can't be verified/);
  assert.equal(sessionIsolationCheck("bash", { command: "cd src && npm test" }, { wt: W, mains: M }), null);
  assert.equal(sessionIsolationCheck("bash", { command: "cd /tmp && ls" }, { wt: W, mains: M }), null);
  assert.equal(sessionIsolationCheck("bash", { command: "cp a.txt /r/a.txt" }, { wt: W, mains: M }), null, "\"a command that writes into the main checkout without running git there, such as cp ... isn't refused\"");
});

test("WT1b-3 git redirects and command shape apply to the session, worded for a session; PowerShell gets only the folder check", () => {
  assert.match(sessionIsolationCheck("bash", { command: "git -C /r status" }, { wt: W, mains: M }), /^This session is isolated in the worktree .*points git at the main checkout \/r with -C/);
  assert.match(sessionIsolationCheck("bash", { command: "GIT_DIR=/r/.git git log" }, { wt: W, mains: M }), /through GIT_DIR/);
  assert.match(sessionIsolationCheck("bash", { command: "echo ${!x}" }, { wt: W, mains: M }), /too complex to verify/);
  assert.equal(sessionIsolationCheck("bash", { command: "git -C /r status" }, { wt: W, mains: M, ps: true }), null);
  assert.match(sessionIsolationCheck("bash", { command: "Set-Location /r" }, { wt: W, mains: M, ps: true }), /resolved to the shared checkout/);
  assert.match(worktreeCommandCheck("git -C /r status", { wt: W, mains: M }), /^This subagent is isolated/, "a helper's wording is unchanged");
  assert.equal(sessionIsolationCheck("bash", { command: "git -C /r status" }, { wt: "", mains: M }), null, "not in a worktree: nothing");
});

test("WT1b-4 live loop: after enter_worktree the chat's edit, cd and git into the main checkout are refused; after exit they run", async () => {
  const { d } = await repo();
  const st = shell(d);
  const s = scripted([
    say("", [call("enter_worktree", { name: "iso" })]),
    say("", [call("write", { path: join(d, "main-only.txt"), content: "x\n" })]),
    say("", [call("bash", { command: "cd " + d + " && touch from-cd.txt" })]),
    say("", [call("bash", { command: "git -C " + d + " status --short" })]),
    say("", [call("bash", { command: "echo w > inside.txt" })]),
    say("", [call("exit_worktree", { action: "keep" })]),
    say("", [call("bash", { command: "cd " + d + " && touch after-exit.txt" })]),
    say("Done."),
  ]);
  const events = [];
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), ask: async () => ({ choice: "yes" }) }, { text: "go", mode: "auto" });
  const tools = s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
  const out = tools.join("\n");
  assert.equal(sh(d, "test -e main-only.txt").code, 1, "the edit into the main checkout did not happen: " + out);
  assert.equal(sh(d, "test -e from-cd.txt").code, 1, "the cd into the main checkout did not run");
  assert.equal(tools.filter((t) => /This session is isolated in the worktree .*\.claude\/worktrees\/iso, but/.test(t)).length, 3, out);
  assert.equal(readFileSync(join(d, ".claude/worktrees/iso/inside.txt"), "utf8"), "w\n", "work inside the worktree runs");
  assert.equal(sh(d, "test -e after-exit.txt").code, 0, "after exit_worktree the chat is no longer isolated: " + out);
});
