// SWITCHING WORKTREES MID-CHAT (2026-12-14, the owner: "add switching work copy mid chat"). Claude Code's changelog:
// "EnterWorktree can now switch between Claude-managed worktrees mid-session"; its tools reference: "From inside a worktree:
// from within a worktree session, only the path form is available and the target must be under .claude/worktrees/ of the
// session's repository"; worktrees.md: "Claude can switch directly to another one under .claude/worktrees/ by calling
// EnterWorktree with the target path; the previous worktree stays on disk untouched"; ExitWorktree "returns to the original
// working directory". Coder's names: enter_worktree, exit_worktree, .coder/worktrees/.
// The real local runner (coder-local.mjs makeLocalRunner) with a scripted model (no model is called) and real git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, realpathSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as W from "../container/coder-worktree.mjs";

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

function setup() {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), "wtswitch-")));
  const dirs = {}; for (const d of ["app", "home", "mem", "git", "bg"]) { dirs[d] = path.join(base, d); mkdirSync(dirs[d]); }
  const g = (...a) => execFileSync("git", ["-C", dirs.app, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  mkdirSync(path.join(dirs.app, "src"));
  writeFileSync(path.join(dirs.app, "a.txt"), "a\n"); writeFileSync(path.join(dirs.app, "src", "s.txt"), "s\n");
  g("add", "."); g("commit", "-q", "-m", "one");
  return { dirs, g, wt: (n) => path.join(dirs.app, ".coder", "worktrees", n) };
}
/** A scripted model: each turn's steps by the user's text; a step is a list of calls or the final words. */
function model(script) {
  const at = {}, outs = {};
  const send = async (req) => {
    if (!Array.isArray(req.tools) || !req.tools.length) return say("");
    const users = (req.messages || []).filter((m) => m.role === "user");
    const last = JSON.stringify(users.slice(-1));
    if (last.includes("Write only the message the owner would most likely send you next")) return say("");
    for (const m of req.messages || []) if (m.role === "tool") outs[m.tool_call_id] = String(m.content);
    const own = JSON.stringify(users.filter((u) => !u.appNote).slice(-1));
    const key = Object.keys(script).find((k) => own.includes(k)) || "";
    const n = (at[key] = (at[key] || 0) + 1) - 1;
    const steps = script[key] || [];
    const step = steps[n];
    if (!step) return say("done");
    return Array.isArray(step) ? say("", step) : say(step);
  };
  return { send, outs };
}
const ENV = (home) => ({ PATH: process.env.PATH, SHELL: "/bin/bash", HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" });
async function runner(dirs, send) { return RUN.makeLocalRunner({ folder: dirs.app, send, home: dirs.home, login: {}, env: ENV(dirs.home), platform: "linux", memRoot: dirs.mem, gitRoot: dirs.git, bgRoot: dirs.bg }); }
async function turn(r, project, text, prev) {
  const t = await r.call("POST", "/turn", { project, text, messages: prev.messages || [], ...(prev.cwd ? { cwd: prev.cwd } : {}), mode: "bypassPermissions", allowBypass: true, rules: { allow: [] } });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let i = 0; i < 1500 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(20); }
  assert.ok(st && st.result, "the turn did not end");
  return { messages: Array.isArray(st.result.messages) ? st.result.messages : prev.messages, cwd: st.result.cwd || prev.cwd, events: st.events || [] };
}
const stop = async (r) => { try { await (r.close ? r.close() : r.stop ? r.stop() : null); } catch { /* ignore */ } };

test("SW1 enter, write in the work copy, leave and switch back by path; a new name from inside is refused; the switch survives a runner restart and exit goes back to the first folder", async () => {
  const { dirs, g, wt } = setup();
  const m = model({
    TURN1: [
      [call("bash", { command: "cd src && pwd" }, "t1a")],
      [call("enter_worktree", { name: "one" }, "t1b")],
      [call("write", { path: path.join(wt("one"), "w1.txt"), content: "in one\n" }, "t1c")],
      [call("exit_worktree", { action: "keep" }, "t1d")],
      [call("enter_worktree", { name: "two" }, "t1e")],
      [call("enter_worktree", { name: "three" }, "t1f")],
      [call("enter_worktree", { path: wt("one") }, "t1g")],
      [call("write", { path: path.join(wt("one"), "w2.txt"), content: "after the switch\n" }, "t1h")],
      [call("bash", { command: "pwd" }, "t1i")],
      "turn one over",
    ],
    TURN2: [[call("bash", { command: "pwd" }, "t2a")], [call("write", { path: path.join(dirs.app, "main.txt"), content: "x" }, "t2g")], [call("exit_worktree", { action: "keep" }, "t2b")], [call("bash", { command: "pwd" }, "t2c")], "turn two over"],
  });
  const project = "local-wtswitch";
  let r = await runner(dirs, m.send);
  let st;
  try { st = await turn(r, project, "TURN1", {}); } finally { await stop(r); }
  const o = m.outs;
  assert.match(o.t1b, /Created worktree at .*\.coder\/worktrees\/one on branch worktree-one/);
  assert.ok(existsSync(path.join(wt("one"), "w1.txt")), "written in the work copy");
  assert.ok(!existsSync(path.join(dirs.app, "w1.txt")), "not in the original folder");
  assert.match(o.t1d, /Your commands now start in .*\/app\/src/);
  assert.match(o.t1e, /Created worktree at .*worktrees\/two/);
  // A new name from inside a worktree: refused, as Claude Code's ("only the path form is available"), naming the path to use.
  assert.match(o.t1f, /Already in a worktree session.*pass path instead of name.*\.coder\/worktrees\//);
  assert.ok(!existsSync(wt("three")), "nothing made for the refused name");
  // The switch by path: into one; two stays on disk, untouched.
  assert.match(o.t1g, /Switched to worktree at .*worktrees\/one; the worktree you left, .*worktrees\/two, stays on disk untouched/);
  assert.ok(existsSync(wt("two")), "the worktree switched away from stays");
  assert.ok(existsSync(path.join(wt("one"), "w2.txt")) && !existsSync(path.join(wt("two"), "w2.txt")) && !existsSync(path.join(dirs.app, "w2.txt")));
  assert.equal(String(o.t1i).trim().split("\n")[0], wt("one"));
  assert.ok(st.events.some((e) => e && e.type === "result" && e.label === "Switched to worktree one"), "the step row says so");
  const chip = st.events.filter((e) => e && e.type === "worktree").at(-1);
  assert.equal(chip.path, wt("one"));
  // The machine's record keeps the first folder, so a restart still knows where exit goes back to.
  const rec = JSON.parse(readFileSync(path.join(dirs.mem, "worktree-chats.json"), "utf8")).chats[project];
  assert.equal(rec.wt, wt("one")); assert.equal(rec.orig, path.join(dirs.app, "src")); assert.equal(rec.made, false);
  // A new runner (the app restarted), the saved cwd sent back as the page does.
  r = await runner(dirs, m.send);
  try { st = await turn(r, project, "TURN2", st); } finally { await stop(r); }
  assert.equal(String(o.t2a).trim().split("\n")[0], wt("one"), "still in the work copy after the restart");
  // Still isolated after the restart (the turn-start check now runs where the commands are): the main checkout is refused.
  assert.match(o.t2g, /isolated in the worktree/);
  assert.ok(!existsSync(path.join(dirs.app, "main.txt")));
  assert.ok(st.events.some((e) => e && e.type === "worktree" && e.path === wt("one")), "the top bar shows the work copy on the next message");
  assert.match(o.t2b, /Exited the worktree\. Your work is preserved at .*worktrees\/one.*Your commands now start in .*\/app\/src\./);
  assert.equal(String(o.t2c).trim().split("\n")[0], path.join(dirs.app, "src"));
  assert.ok(existsSync(wt("one")) && existsSync(wt("two")), "keep keeps both");
  assert.match(g("branch", "--list", "worktree-one", "worktree-two"), /worktree-one[\s\S]*worktree-two/);
});

test("SW2 remove: a clean work copy this chat made is removed with its branch, and a file read in it is not blamed on the next command; leaving when not in one is a no-op", async () => {
  const { dirs, g, wt } = setup();
  const m = model({
    GO: [
      [call("exit_worktree", { action: "keep" }, "x0")],
      [call("enter_worktree", { name: "four" }, "x1")],
      [call("read", { path: path.join(wt("four"), "a.txt") }, "x2")],
      [call("exit_worktree", { action: "remove" }, "x3")],
      [call("bash", { command: "echo after" }, "x4")],
      "over",
    ],
  });
  const r = await runner(dirs, m.send);
  try { await turn(r, "local-wtrm", "GO", {}); } finally { await stop(r); }
  const o = m.outs;
  assert.equal(o.x0, W.NO_WORKTREE);
  assert.match(o.x2, /a/);
  assert.match(o.x3, /Exited and removed the worktree at .*worktrees\/four and its branch worktree-four/);
  assert.ok(!existsSync(wt("four")));
  assert.equal(g("branch", "--list", "worktree-four").trim(), "");
  assert.doesNotMatch(o.x4, /deleted or moved|you read before changed/, "the removal is not put down to the next command");
});

test("SW3 refusals: outside git; a path that is not a worktree of this repository", async () => {
  const { dirs } = setup();
  const plain = path.join(dirs.home, "plain"); mkdirSync(plain);
  const m = model({ NOGIT: [[call("enter_worktree", { name: "x" }, "n1")], "over"] });
  const r = await RUN.makeLocalRunner({ folder: plain, send: m.send, home: dirs.home, login: {}, env: ENV(dirs.home), platform: "linux", memRoot: dirs.mem, gitRoot: dirs.git, bgRoot: dirs.bg });
  try { await turn(r, "local-nogit", "NOGIT", {}); } finally { await stop(r); }
  assert.match(m.outs.n1, /not in a git repository/);
  const m2 = model({ BADPATH: [[call("enter_worktree", { name: "five" }, "p0")], [call("enter_worktree", { path: dirs.home }, "p1")], "over"] });
  const r2 = await runner(dirs, m2.send);
  try { await turn(r2, "local-badpath", "BADPATH", {}); } finally { await stop(r2); }
  assert.match(m2.outs.p1, /is not a worktree of this repository/);
});

test("SW4 the record keeps the first folder; the refusal's words", () => {
  const f = path.join(realpathSync(mkdtempSync(path.join(tmpdir(), "wtsw-b-"))), "b.json");
  const b = W.worktreeBindStore(f);
  b.put("c1", { wt: "/r/.coder/worktrees/one", made: true, base: "main", orig: "/r/src" });
  assert.equal(b.get("c1").orig, "/r/src");
  b.put("c1", { wt: "/r/.coder/worktrees/two", made: false, base: "" });
  assert.equal(b.get("c1").orig, undefined);
  assert.match(W.ALREADY_IN_TEXT("/r"), /^Already in a worktree session: .* under \/r\/\.coder\/worktrees\/ /);
  assert.doesNotMatch(W.ALREADY_IN_TEXT("/r"), /Claude|Anthropic/);
});
