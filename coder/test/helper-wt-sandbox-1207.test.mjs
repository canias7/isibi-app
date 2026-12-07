// A WORKTREE HELPER'S COMMANDS AND THE SANDBOX (2026-12-07; the Agent tool review's fifth pass: row 128 and the sandbox gaps 2
// and 4). A helper started with isolation "worktree" works in its own git worktree, as Claude Code's does:
//   HW1  its background commands and monitors run in its worktree too, not only its foreground ones (row 128);
//   HW2  the sandbox: the helper's worktree, and the repository's git folder its .git file points into, are writable for that
//        helper's commands alone, so its writes and commits work when the chat is in a subfolder (gap 2);
//   HW3  the protected paths are worked out inside the helper's worktree too: its settings files, agents folder, and the
//        repository's git hooks and config stay write-denied for its sandboxed commands (gap 4);
//   HW4  the same through the real local runner with a made-up model and REAL bubblewrap (skipped, with the reason printed,
//        where bubblewrap cannot start).
// No model call anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync, readdirSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import * as A from "../container/coder-agent.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { runBuilt } from "../container/coder-sandbox-selftest.mjs";

const tmp = (n) => realpathSync(mkdtempSync(join(tmpdir(), n + "-")));
const which = (name) => { for (const d of String(process.env.PATH || "").split(delimiter).filter(Boolean)) { if (existsSync(join(d, name))) return join(d, name); } return ""; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const BWRAP = process.platform === "linux" ? which("bwrap") : "";
const REAL = (() => {
  if (process.platform !== "linux") return { ok: false, why: "bubblewrap is Linux's; this is " + process.platform };
  if (!BWRAP) return { ok: false, why: "bubblewrap (bwrap) is not installed here" };
  const r = spawnSync(BWRAP, ["--unshare-user", "--unshare-net", "--unshare-pid", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "true"], { encoding: "utf8", timeout: 10_000 });
  return r.status === 0 ? { ok: true, why: "" } : { ok: false, why: "bubblewrap cannot start here: " + String(r.stderr || (r.error && r.error.message) || "").split("\n")[0] };
})();
const real = (name, fn) => test(name, { skip: REAL.ok ? false : "SKIPPED: " + REAL.why }, fn);
const GENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, encoding: "utf8" }).trim();

/** A repository at `top` with the chat in its subfolder `app`, and two helper worktrees under .claude/worktrees/. */
function repo() {
  const top = tmp("hw1207");
  const home = join(top, "home"), r = join(top, "repo"), app = join(r, "app");
  mkdirSync(home); mkdirSync(app, { recursive: true });
  git(r, "init", "-q", "-b", "main"); writeFileSync(join(app, "a.txt"), "1\n"); git(r, "add", "-A"); git(r, "commit", "-qm", "one");
  const wt1 = join(r, ".claude", "worktrees", "agent-1"), wt2 = join(r, ".claude", "worktrees", "agent-2");
  git(r, "worktree", "add", "-q", "-b", "worktree-agent-1", wt1); git(r, "worktree", "add", "-q", "-b", "worktree-agent-2", wt2);
  return { top, home, r, app, wt1, wt2, done: () => { try { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a background process may still be finishing */ } } };
}

// ── HW1: BACKGROUND COMMANDS AND MONITORS IN THE HELPER'S WORKTREE ───────────────────────────────────────────────────────
test("HW1a a worktree helper's background command and monitor get the same cd as a foreground one, and the worktree is named", async () => {
  const ran = [];
  const WT = "/work/shop/.claude/worktrees/agent-1";
  const f = A.inFolder({ root: "/work/shop", exec: async (o) => { ran.push(o); return { code: 0, output: "" }; } }, WT);
  await f.exec({ command: "npm test", follow: true });
  await f.exec({ command: "npm run watch", inBg: true });
  await f.exec({ command: "tail -f log.txt", monitor: true, inBg: true });
  for (const o of ran) {
    assert.match(o.command, /^\( cd -- '\/work\/shop\/\.claude\/worktrees\/agent-1' 2>\/dev\/null \|\| \{ echo 'error: the worktree /, o.command);
    assert.equal(o.wtDir, WT, "the runner is told the helper's worktree");
  }
  // (Coder's own WebSocket watch and a file tool are not wrapped.)
  ran.length = 0;
  await f.exec({ command: "coder-tools x", inBg: true, monitor: true, ws: true });
  assert.equal(ran[0].command, "coder-tools x");
  assert.equal(ran[0].wtDir, undefined);
});

test("HW1b really run: a background command started by a worktree helper writes in its worktree, not the chat's folder", async () => {
  const c = repo();
  try {
    const shell = (o) => { const r = spawnSync("bash", ["-c", o.command], { cwd: c.app, encoding: "utf8" }); return { code: r.status, output: r.stdout + r.stderr }; };
    const f = A.inFolder({ root: c.r, exec: async (o) => shell(o) }, c.wt1);
    await f.exec({ command: "pwd -P > bg-where.txt", inBg: true });
    await f.exec({ command: "pwd -P > mon-where.txt", inBg: true, monitor: true });
    assert.equal(readFileSync(join(c.wt1, "bg-where.txt"), "utf8").trim(), c.wt1);
    assert.equal(readFileSync(join(c.wt1, "mon-where.txt"), "utf8").trim(), c.wt1);
    assert.equal(existsSync(join(c.app, "bg-where.txt")), false, "nothing in the chat's folder");
    // A worktree that is gone: the background command fails, as a foreground one does, instead of running in the chat's folder.
    const g = A.inFolder({ root: c.r, exec: async (o) => shell(o) }, join(c.r, ".claude", "worktrees", "gone"));
    const r = await g.exec({ command: "touch made.txt", inBg: true });
    assert.equal(r.code, 1);
    assert.match(r.output, /of this subagent is gone, so the command was not run/);
    assert.equal(existsSync(join(c.app, "made.txt")), false);
  } finally { c.done(); }
});

// ── HW2/HW3: THE SANDBOX'S PART FOR A HELPER'S WORKTREE ──────────────────────────────────────────────────────────────────
test("HW2a worktreeSandboxPaths: the worktree and the repository's git folder are writable; its own protected paths are listed", () => {
  const c = repo();
  try {
    const p = SB.worktreeSandboxPaths(c.wt1);
    assert.deepEqual(p.write, [c.wt1, join(c.r, ".git")]);
    for (const x of [".claude/settings.json", ".claude/settings.local.json", ".claude/agents", ".claude/skills", ".claude/hooks", ".mcp.json", ".bashrc", ".gitconfig", ".vscode"]) assert.ok(p.protect.includes(join(c.wt1, x)), x);
    assert.ok(p.protect.includes(join(c.r, ".git", "hooks")) && p.protect.includes(join(c.r, ".git", "config")), "the repository's git hooks and config");
    assert.equal(p.protect.includes(join(c.wt1, ".git", "hooks")), false, "not under the worktree's .git, which is a file");
    assert.deepEqual(SB.worktreeSandboxPaths("relative/x"), { write: [], protect: [] });
    // In bubblewrap's arguments: the worktree bound writable, its settings file and the git hooks read-only.
    const cfg = SB.fullConfig({ enabled: true, dirs: p.write }); cfg.protectExtra = p.protect;
    const args = SB.bwrapPlan(cfg, { folder: c.app, home: c.home, tmp: join(c.top, "t") }).args.join(" ");
    assert.match(args, new RegExp("--bind " + c.wt1 + " " + c.wt1));
    assert.match(args, new RegExp("--ro-bind " + join(c.r, ".git", "hooks") + " " + join(c.r, ".git", "hooks")));
  } finally { c.done(); }
});

/** The real engine for the chat's folder, with the sandbox on. */
function engine(c) { return SB.makeLocalSandbox({ folder: c.app, home: c.home, env: { PATH: process.env.PATH, HOME: c.home }, cmdEnv: { ...GENV, HOME: c.home }, config: () => SB.fullConfig({ enabled: true }) }); }
async function inside(box, cmd, o) {
  const w = await box.wrap(cmd, o);
  assert.equal(w.sandboxed, true, JSON.stringify(w));
  const r = await runBuilt(w.build(cmd, { ...GENV, HOME: o.home }), { cwd: o.cwd, timeoutMs: 30_000 });
  await w.after();
  return r.out + r.err;
}

real("HW2b real bubblewrap: a helper's write and git commit in its worktree work with the chat in a subfolder; without it, they are refused", async () => {
  const c = repo();
  const box = engine(c);
  try {
    const cmd = "cd " + c.wt1 + " && echo hi > new.txt && git add new.txt && git commit -qm helper && echo COMMITTED";
    const before = await inside(box, cmd, { cwd: c.app, home: c.home });
    assert.doesNotMatch(before, /COMMITTED/, "the worktree is not writable without the helper's part: " + before);
    const out = await inside(box, cmd, { cwd: c.app, home: c.home, worktree: c.wt1 });
    assert.match(out, /COMMITTED/, out);
    assert.equal(git(c.r, "log", "-1", "--format=%s", "worktree-agent-1"), "helper");
    // Only its own: the other helper's worktree stays read-only for this helper's commands.
    const other = await inside(box, "echo x > " + join(c.wt2, "x.txt") + " && echo WROTE", { cwd: c.app, home: c.home, worktree: c.wt1 });
    assert.doesNotMatch(other, /WROTE/, other);
    assert.equal(existsSync(join(c.wt2, "x.txt")), false);
  } finally { box.close(); c.done(); }
});

real("HW3 real bubblewrap: inside a helper's worktree its settings files, agents folder and the repository's git hooks and config stay write-denied", async () => {
  const c = repo();
  const box = engine(c);
  try {
    mkdirSync(join(c.wt1, ".claude", "agents"), { recursive: true }); writeFileSync(join(c.wt1, ".claude", "settings.json"), "{}");
    const tries = {
      settings: "echo '{\"x\":1}' > .claude/settings.json",
      local: "echo '{}' > .claude/settings.local.json",
      agents: "echo x > .claude/agents/evil.md",
      hooks: "echo x > " + join(c.r, ".git", "hooks", "pre-commit"),
      config: "echo x >> " + join(c.r, ".git", "config"),
    };
    for (const [k, t] of Object.entries(tries)) {
      const out = await inside(box, "cd " + c.wt1 + " && " + t + " && echo WROTE-" + k, { cwd: c.app, home: c.home, worktree: c.wt1 });
      assert.doesNotMatch(out, new RegExp("WROTE-" + k), k + ": " + out);
    }
    assert.equal(readFileSync(join(c.wt1, ".claude", "settings.json"), "utf8"), "{}");
    assert.equal(existsSync(join(c.wt1, ".claude", "agents", "evil.md")), false);
    assert.equal(existsSync(join(c.r, ".git", "hooks", "pre-commit")), false);
    assert.doesNotMatch(readFileSync(join(c.r, ".git", "config"), "utf8"), /^x$/m);
    assert.equal(existsSync(join(c.wt1, ".claude", "settings.local.json")) && readFileSync(join(c.wt1, ".claude", "settings.local.json"), "utf8").trim() !== "", false);
  } finally { box.close(); c.done(); }
});

// ── HW4: THROUGH THE REAL LOCAL RUNNER ──────────────────────────────────────────────────────────────────────────────────
const call = (name, args, id = name + "-" + Math.random().toString(36).slice(2, 8)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const sysOf = (req) => (req.messages || []).filter((m) => m.role === "system").map((m) => String(m.content)).join("\n");
const isSub = (req) => /You are an agent for Coder|You run as a subagent of Coder/.test(sysOf(req));
const toolsOf = (req) => (req.messages || []).filter((m) => m.role === "tool").map((m) => String(m.content));

real("HW4 the runner: a sandboxed worktree helper, chat in a subfolder, commits in its worktree; its background command runs there", async () => {
  const c = repo();
  // (The helper's worktree is made by Coder itself; the ones made above are not used here.)
  git(c.r, "worktree", "remove", "--force", c.wt1); git(c.r, "worktree", "remove", "--force", c.wt2);
  const roots = { memRoot: join(c.top, "mem"), gitRoot: join(c.top, "git"), bgRoot: join(c.top, "bg") };
  for (const d of Object.values(roots)) mkdirSync(d, { recursive: true });
  const box = engine(c);
  let subLast = null, mainN = 0, subN = 0;
  const send = async (req) => {
    if (isSub(req)) {
      subLast = req; subN++;
      if (subN === 1) return say("", [call("bash", { command: "echo hi > helper.txt && git add helper.txt && git commit -qm 'from the helper' && echo COMMITTED SBX=$CODER_SANDBOX && cat .git" })]);
      if (subN === 2) return say("", [call("bash", { command: "pwd -P > bg-where.txt", run_in_background: true })]);
      if (subN === 3) { await sleep(800); return say("", [call("bash", { command: "cat bg-where.txt; echo '{}' > .mcp.json && echo WROTE-MCP" })]); }
      return say("Done.");
    }
    mainN++;
    if (mainN === 1) return say("", [call("agent", { subagent_type: "general-purpose", description: "Unit", prompt: "UNIT: add helper.txt and commit it.", isolation: "worktree", run_in_background: false })]);
    return say("Done.");
  };
  const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", HOME: c.home, CODER_ENABLE_PROMPT_SUGGESTION: "false", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
  const r = await RUN.makeLocalRunner({ folder: c.app, send, home: c.home, login: {}, env: ENV, platform: "linux", ...roots });
  S.setLocalSandbox(box);
  try {
    const project = "local-hw4";
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode: "bypassPermissions", rules: { allow: [] } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    const seen = new Set();
    for (let k = 0; k < 1500 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of (st && st.events) || []) if (e.type === "permission" && e.pid && !seen.has(e.pid)) { seen.add(e.pid); await r.call("POST", "/answer", { project, pid: e.pid, choice: "yes" }); }
      await sleep(20);
    }

    assert.ok(st && st.result, "the turn ended");
    const out = toolsOf(subLast).join("\n");
    assert.doesNotMatch(out, /WROTE-MCP/, "the worktree's .mcp.json is protected: " + out.slice(0, 1500));
    assert.match(out, /COMMITTED SBX=1/, "the helper's commit worked inside the sandbox: " + out.slice(0, 1500));
    const wts = readdirSync(join(c.r, ".claude", "worktrees"));
    assert.equal(wts.length, 1, wts.join(","));
    const wt = join(c.r, ".claude", "worktrees", wts[0]);
    assert.match(out, new RegExp(wt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\n"), "the background command ran in the helper's worktree: " + out.slice(0, 1500));
    assert.equal(existsSync(join(c.app, "bg-where.txt")), false);
    assert.equal(existsSync(join(wt, ".mcp.json")) && readFileSync(join(wt, ".mcp.json"), "utf8").trim() !== "", false, "the worktree's .mcp.json is protected");
    assert.equal(existsSync(join(c.app, "bg-where.txt")), false);
    const branch = git(wt, "rev-parse", "--abbrev-ref", "HEAD");
    assert.equal(git(c.r, "log", "-1", "--format=%s", branch), "from the helper");
  } finally { r.close(); S.setLocalSandbox(null); box.close(); c.done(); }
});
