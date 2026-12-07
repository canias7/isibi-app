// WORKTREES RECHECK (2026-12-01) against Claude Code's worktrees docs, tools reference, hooks reference, settings reference,
// status line page and changelog. What this round built, with real git in temp folders (no model calls):
// - exit: submodules count ("uncommitted work inside checked-out submodules"), a commit count git can't give is unknown
//   ("can't count the worktree's changes ... it prompts you rather than removing"), and removal deletes the worktree's own
//   branch, not another branch checked out in it ("Either answer keeps that other branch and its commits").
// - the sweep: workflow agents' worktrees (wf-*) too, and a dirty submodule keeps one.
// - the top bar: the status line's worktree.original_cwd.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { realpathSync, readFileSync, existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as W from "../container/coder-worktree.mjs";
import { runCoder } from "../container/coder-agent.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8" }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };
async function repo(prefix = "coder-rwt-") {
  const d = realpathSync(await mkdtemp(join(tmpdir(), prefix)));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  g("update-ref", "refs/remotes/origin/main", "HEAD");
  return { d, g };
}
const shell = (d) => { const st = { cwd: d }; st.exec = async ({ command }) => { const r = sh(st.cwd, command + "\necho \"@@PWD $(pwd -P)\""); const p = /@@PWD (.*)/.exec(r.output); if (p) st.cwd = p[1].trim(); return { code: r.code, output: r.output.replace(/@@PWD .*\n?/, "") }; }; return st; };

test("RW1 exit facts: a submodule with uncommitted work counts, even when its config says ignore", async () => {
  const sub = await repo("coder-rwt-sub-");
  const { d, g } = await repo();
  g("-c", "protocol.file.allow=always", "submodule", "add", "-q", sub.d, "lib"); g("commit", "-q", "-m", "sub");
  const wt = join(d, ".claude/worktrees/s");
  g("worktree", "add", "-q", "-b", "worktree-s", wt);
  execFileSync("git", ["-C", wt, "-c", "protocol.file.allow=always", "submodule", "update", "-q", "--init"]);
  execFileSync("git", ["-C", wt, "config", "-f", ".gitmodules", "submodule.lib.ignore", "all"]);
  execFileSync("git", ["-C", wt, "commit", "-q", "-am", "ignore sub"]);
  await writeFile(join(wt, "lib", "new.txt"), "x\n");
  const st = W.exitState(W.markOf(sh(wt, W.exitFactsScript()).output).rest);
  assert.ok(st.files >= 1, JSON.stringify(st));
  assert.match(W.atRiskWords(st), /uncommitted/);
});

test("RW2 a commit count git can't give is unknown, never clean", () => {
  const st = W.exitState("/r/.claude/worktrees/x|worktree-x|/r|0|?|worktree-x");
  assert.equal(st.commits, -1);
  assert.equal(W.atRiskWords(st), "commits that could not be counted");
  assert.match(W.exitRefusedText(st), /discard_changes: true/);
  // An old five-field line still reads, its own branch being the checked-out one.
  assert.equal(W.exitState("/r/w|b|/r|0|0").own, "b");
});

test("RW3 another branch checked out in the worktree: remove deletes only the worktree's own branch", async () => {
  const { d, g } = await repo();
  const st = shell(d);
  const s = scripted([
    say("", [call("enter_worktree", { name: "fix" })]),
    say("", [call("bash", { command: "git checkout -q -b other && echo b > b.txt && git add b.txt && git commit -q -m other" })]),
    say("", [call("exit_worktree", { action: "remove", discard_changes: true })]),
    say("Done."),
  ]);
  const events = [];
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), ask: async () => ({ choice: "yes" }) }, { text: "go", mode: "auto" });
  const out = s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content).join("\n");
  assert.ok(!existsSync(join(d, ".claude/worktrees/fix")), out);
  assert.equal(sh(d, "git show-ref --verify --quiet refs/heads/worktree-fix").code, 1, "own branch gone");
  assert.equal(sh(d, "git show-ref --verify --quiet refs/heads/other").code, 0, "the other branch and its commit stay: " + out);
  assert.match(out, /its branch worktree-fix/);
});

test("RW4 the sweep removes an old clean workflow agent's worktree (wf-*) and keeps one with a dirty submodule", async () => {
  const { d } = await repo();
  const items = [join(d, ".claude/worktrees/wf-abc-1"), join(d, ".claude/worktrees/wf-abc-2"), join(d, ".claude/worktrees/mine")];
  const list = ["worktree " + d, "branch refs/heads/main", "", ...items.flatMap((p) => ["worktree " + p, "branch refs/heads/worktree-" + p.split("/").pop(), ""])].join("\n");
  const seenStatus = [];
  const git = async (args, { workTree = "" } = {}) => {
    if (args[0] === "worktree") return { code: 0, stdout: list };
    if (args[0] === "rev-parse" && !workTree) return { code: 0, stdout: "abc\n" };
    if (args[0] === "status") { seenStatus.push(args); return { code: 0, stdout: workTree.endsWith("-2") ? " M lib\n" : "" }; }
    if (args[0] === "rev-parse") return { code: 1, stdout: "" };
    if (args[0] === "rev-list") return { code: 0, stdout: "0\n" };
    return { code: 1, stdout: "" };
  };
  const removed = [];
  const gone = await W.sweepStaleWorktrees({ main: d, git, age: async () => 0, remove: async (p) => { removed.push(p); return true; }, days: 30, now: 100 * 86400000 });
  assert.deepEqual(gone.map((x) => x.path), [items[0]]);
  assert.ok(seenStatus.every((a) => a.includes("--ignore-submodules=none")));
  assert.ok(W.HELPER_WT.test("agent-a1") && W.HELPER_WT.test("wf-r-1") && !W.HELPER_WT.test("mine"));
});

test("RW5 the top bar's worktree event carries the status line's original_cwd, and the chip's hover shows it", async () => {
  const { d, g } = await repo();
  g("worktree", "add", "-q", "-b", "worktree-fix", join(d, ".claude/worktrees/fix"));
  const h = W.markOf(sh(join(d, ".claude/worktrees/fix"), W.hereScript()).output);
  const [p, b, m] = h.rest.split("|");
  assert.deepEqual(W.worktreeEvent(p, b, m), { type: "worktree", name: "fix", branch: "worktree-fix", path: join(d, ".claude/worktrees/fix"), originalCwd: d });
  assert.deepEqual(W.worktreeEvent("", "", d), { type: "worktree", name: "", branch: "", path: "" });
  const st = shell(d), events = [];
  const s = scripted([say("", [call("enter_worktree", { name: "two" })]), say("Done.")]);
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e) }, { text: "go" });
  const ev = events.find((e) => e.type === "worktree" && e.path);
  assert.equal(ev.originalCwd, d);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /from: String\(ev\.originalCwd \|\| ''\)/);
  assert.match(js, /wtNow\(\)\.from \? ', from ' \+ wtNow\(\)\.from/);
});

// THE HELPER-WORKTREE LOCK (2026-12-01, the owner: "match Claude Code on the worktree lock"; worktrees docs, "Worktree locks
// and manual removal").
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));
async function helperJob(d, subSteps) {
  const st = shell(d), events = [], listed = [];
  let mi = 0, si = 0;
  const main = [say("", [call("agent", { subagent_type: "general-purpose", description: "iso", prompt: "work", run_in_background: false, isolation: "worktree" }, "a1")]), say("ok")];
  const exec = async (x) => { const r = await st.exec(x); if (/worktree list --porcelain/.test(String(x.command))) listed.push(r.output); return r; };
  await runCoder({ send: async (req) => { return isSub(req) ? subSteps[Math.min(si++, subSteps.length - 1)] : main[Math.min(mi++, main.length - 1)]; }, exec, emit: (e) => events.push(e), chatId: "chat1", jobId: "job-live-1", jobStart: 1700000000000, host: "box1", sleep: async () => {}, ask: async () => ({ choice: "yes" }) }, { text: "go", mode: "bypassPermissions", rules: { allow: ["Bash"], ask: [], deny: [] } });
  return { events, listed };
}
const lockedIn = (porcelain) => String(porcelain).split("\n").filter((l) => l.startsWith("locked"));

test("RW6 a helper's worktree is locked while it runs, its reason naming the chat, the job and the machine; a clean finish unlocks and removes it", async () => {
  const { d } = await repo();
  const t = await helperJob(d, [say("", [call("bash", { command: "git worktree list --porcelain", description: "list" }, "s1")]), say("report")]);
  const locks = t.listed.flatMap(lockedIn);
  assert.equal(locks.length, 1, t.listed.join("\n"));
  assert.equal(locks[0], "locked coder-agent chat=chat1 job=job-live-1 host=box1 start=1700000000000");
  assert.deepEqual(W.parseLockReason(locks[0].slice(7)), { chat: "chat1", job: "job-live-1", host: "box1", start: 1700000000000 });
  const after = sh(d, "git worktree list --porcelain").output;
  assert.ok(!after.includes(".claude/worktrees/agent-"), "removed: " + after);
});

test("RW7 a helper that leaves work: its worktree is kept, and unlocked once it finishes", async () => {
  const { d } = await repo();
  await helperJob(d, [say("", [call("bash", { command: "touch new.txt", description: "write" }, "s1")]), say("report")]);
  const after = sh(d, "git worktree list --porcelain").output;
  assert.match(after, /\.claude\/worktrees\/agent-/);
  assert.equal(lockedIn(after).length, 0, after);
});

async function oldLocked(d, g, name, reason) {
  const p = join(d, ".claude/worktrees", name);
  g("worktree", "add", "-q", "-b", "worktree-" + name, p);
  g("worktree", "lock", "--reason", reason, p);
  return p;
}
const realGit = (d) => async (args, { workTree = "" } = {}) => { const r = spawnSync("git", ["-C", workTree || d, ...args], { encoding: "utf8" }); return { code: r.status, stdout: r.stdout || "" }; };
const sweep = (d, live) => W.sweepStaleWorktrees({ main: d, git: realGit(d), age: async () => 0, remove: async (p, br) => { const r = spawnSync("git", ["-C", d, "worktree", "remove", "--force", p]); if (br) spawnSync("git", ["-C", d, "branch", "-D", br]); return r.status === 0; }, days: 30, now: 100 * 86400000, live });

test("RW8 the sweep: a live job's lock is kept; a dead job's lock is released and the clean old worktree swept; the owner's lock stays", async () => {
  const { d, g } = await repo();
  const liveP = await oldLocked(d, g, "agent-live", W.lockReason({ chat: "c1", job: "job-run", host: "box1", start: 1 }));
  const curP = await oldLocked(d, g, "agent-cur", W.lockReason({ chat: "c2", job: "job-c2", host: "box1", start: 2 }));
  const deadP = await oldLocked(d, g, "wf-dead-1", W.lockReason({ chat: "c1", job: "job-old", host: "box1", start: 3 }));
  const ownerP = await oldLocked(d, g, "agent-owner", "mine, keep");
  const live = { runningJobs: new Set(["job-run"]), currentJobOf: (c) => (c === "c2" ? "job-c2" : c === "c1" ? "job-run" : "") };
  const gone = await sweep(d, live);
  assert.deepEqual(gone.map((x) => x.path), [deadP]);
  const after = sh(d, "git worktree list --porcelain").output;
  for (const p of [liveP, curP, ownerP]) assert.ok(after.includes("worktree " + p), p);
  assert.ok(!after.includes(deadP));
  assert.match(after, /locked mine, keep/);
  // Without the machine's live list nothing is released.
  const { d: d2, g: g2 } = await repo();
  await oldLocked(d2, g2, "agent-x", W.lockReason({ chat: "c", job: "j", host: "h", start: 1 }));
  assert.deepEqual(await sweep(d2, null), []);
});

test("RW9 a dead job's lock on a worktree with work: released, but the worktree stays", async () => {
  const { d, g } = await repo();
  const p = await oldLocked(d, g, "agent-work", W.lockReason({ chat: "c1", job: "job-old", host: "box1", start: 3 }));
  await writeFile(join(p, "w.txt"), "w\n");
  assert.deepEqual(await sweep(d, { runningJobs: new Set(), currentJobOf: () => "" }), []);
  const after = sh(d, "git worktree list --porcelain").output;
  assert.ok(after.includes("worktree " + p));
  assert.equal(lockedIn(after).length, 0);
  assert.equal(W.lockIsStale({ chat: "c", job: "j" }, { runningJobs: new Set(), currentJobOf: () => "j" }), false, "the chat's current job is that one");
  assert.equal(W.parseLockReason("coder-agent chat=a job=b host=c start=x"), null);
});
