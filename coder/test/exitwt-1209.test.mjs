// EXIT_WORKTREE AS CLAUDE CODE'S EXITWORKTREE (2026-12-09, the owner: "match Claude Code"): it removes only the worktree this
// chat created with enter_worktree; another chat still in it keeps it; Remove on the card is checked again before anything
// is deleted; after leaving, the next message re-reads the instruction files and memory; the commits at risk are those not on
// the branch the chat came from, pushed or not. Real git in temp folders, a scripted model (no model calls).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { existsSync, realpathSync, readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as W from "../container/coder-worktree.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { contextNotes, exitedWorktreeSince, piece, REREAD_WHEN } from "../container/coder-context.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const toolMsgs = (s) => s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
const exitOut = (s) => JSON.parse(toolMsgs(s).find((x) => x.includes("\"action\"") && x.includes("originalCwd")));
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8" }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };
async function repo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-xwt-")));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  return { d, g };
}
const shell = (d) => { const st = { cwd: d, hooks: [] }; st.exec = async ({ command }) => { for (const h of st.hooks) await h(command); const r = sh(st.cwd, command + "\necho \"@@PWD $(pwd -P)\""); const p = /@@PWD (.*)/.exec(r.output); if (p) st.cwd = p[1].trim(); return { code: r.code, output: r.output.replace(/@@PWD .*\n?/, "") }; }; return st; };
const binds = async () => W.worktreeBindStore(join(realpathSync(await mkdtemp(join(tmpdir(), "coder-xwb-"))), "worktree-chats.json"));

test("XW-2a a worktree this chat did not create (made by hand) is only left: remove is kept, with a plain message", async () => {
  const { d, g } = await repo();
  const wt = join(d, ".coder/worktrees/hand");
  g("worktree", "add", "-q", "-b", "worktree-hand", wt);
  const st = shell(wt);
  const s = scripted([say("", [call("exit_worktree", { action: "remove", discard_changes: true })]), say("Done.")]);
  await runCoder({ send: s.send, exec: st.exec, emit: () => {}, chatId: "c1", wtBinds: await binds() }, { text: "x", mode: "default" });
  const r = exitOut(s);
  assert.equal(r.action, "keep");
  assert.equal(r.message.startsWith(W.notMadeHereText(wt)), true, r.message);
  assert.ok(existsSync(wt), "still on disk");
  assert.equal(st.cwd, d);
});

test("XW-2b the chat's own worktree is remembered across messages and removed by a later message", async () => {
  const { d } = await repo();
  const b = await binds(), st = shell(d);
  const s1 = scripted([say("", [call("enter_worktree", { name: "mine" })]), say("Done.")]);
  await runCoder({ send: s1.send, exec: st.exec, emit: () => {}, chatId: "c1", wtBinds: b }, { text: "enter", mode: "default" });
  const wt = join(d, ".coder/worktrees/mine");
  assert.equal(b.get("c1").made, true); assert.equal(b.get("c1").base, "main"); assert.equal(b.get("c1").wt, wt);
  const s2 = scripted([say("", [call("exit_worktree", { action: "remove" })]), say("Done.")]);
  await runCoder({ send: s2.send, exec: st.exec, emit: () => {}, chatId: "c1", wtBinds: b }, { text: "leave", mode: "default", local: { folder: d, home: d, platform: "linux", os: "Linux", shell: "bash" } });
  assert.equal(exitOut(s2).action, "remove");
  assert.ok(!existsSync(wt));
  assert.equal(b.get("c1"), null, "the binding is cleared");
});

test("XW-2c another chat's worktree (an older chat made it) is not removed by this one", async () => {
  const { d } = await repo();
  const b = await binds(), st = shell(d);
  const s1 = scripted([say("", [call("enter_worktree", { name: "old" })]), say("", [call("exit_worktree", { action: "keep" })]), say("Done.")]);
  await runCoder({ send: s1.send, exec: st.exec, emit: () => {}, chatId: "old-chat", wtBinds: b }, { text: "x", mode: "default" });
  const wt = join(d, ".coder/worktrees/old");
  const st2 = shell(wt);
  const s2 = scripted([say("", [call("exit_worktree", { action: "remove", discard_changes: true })]), say("Done.")]);
  await runCoder({ send: s2.send, exec: st2.exec, emit: () => {}, chatId: "new-chat", wtBinds: b }, { text: "x", mode: "default" });
  assert.equal(exitOut(s2).action, "keep");
  assert.match(exitOut(s2).message, /did not create it with enter_worktree/);
  assert.ok(existsSync(wt));
});

test("XW-3 Remove is checked again: work that appeared while the card was up shows a new card; nothing shown is deleted unseen", async () => {
  const { d } = await repo();
  const st = shell(d), events = [], cards = [];
  const s = scripted([
    say("", [call("enter_worktree", { name: "re" })]),
    say("", [call("bash", { command: "echo x > first.txt" })]),
    say("", [call("exit_worktree", { action: "remove" })]),
    say("Done."),
  ]);
  const wt = join(d, ".coder/worktrees/re");
  const ask = async (pid) => {
    const c = events.find((e) => e.type === "permission" && e.pid === pid); cards.push(c);
    if (cards.filter((x) => x.tool === "exit_worktree").length === 1) await writeFile(join(wt, "sneaky.txt"), "s\n");
    return { choice: "yes" };
  };
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), ask }, { text: "x", mode: "default" });
  const ex = cards.filter((c) => c.tool === "exit_worktree");
  assert.equal(ex.length, 2, "the card again");
  assert.deepEqual(ex[0].files, ["first.txt"]);
  assert.deepEqual([...ex[1].files].sort(), ["first.txt", "sneaky.txt"]);
  assert.match(ex[1].why, /^New work appeared in it since you were asked\./);
  assert.equal(exitOut(s).action, "remove");
  assert.ok(!existsSync(wt));
});

test("XW-3b new work that keeps appearing: after three cards the worktree is kept, with a message", async () => {
  const { d } = await repo();
  const st = shell(d), events = [];
  let n = 0;
  const s = scripted([say("", [call("enter_worktree", { name: "busy" })]), say("", [call("bash", { command: "echo x > f0.txt" })]), say("", [call("exit_worktree", { action: "remove" })]), say("Done.")]);
  const wt = join(d, ".coder/worktrees/busy");
  const ask = async (pid) => { const c = events.find((e) => e.type === "permission" && e.pid === pid); if (c.tool === "exit_worktree") await writeFile(join(wt, "f" + ++n + ".txt"), "n\n"); return { choice: "yes" }; };
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), ask }, { text: "x", mode: "default" });
  assert.equal(n, 3);
  const r = exitOut(s);
  assert.equal(r.action, "keep");
  assert.ok(r.message.startsWith(W.changedSinceAskedText(wt)), r.message);
  assert.ok(existsSync(join(wt, "f3.txt")));
});

test("XW-4 another chat in the worktree (even idle) keeps it: \"Worktree kept at <path>: another chat is using it.\"", async () => {
  const { d } = await repo();
  const b = await binds(), st = shell(d);
  const s = scripted([say("", [call("enter_worktree", { name: "shared" })]), say("", [call("exit_worktree", { action: "remove", discard_changes: true })]), say("Done.")]);
  const wt = join(d, ".coder/worktrees/shared");
  st.hooks.push(async () => { if (existsSync(wt) && !b.get("idle-chat")) b.put("idle-chat", { wt, made: false }); });
  await runCoder({ send: s.send, exec: st.exec, emit: () => {}, chatId: "c1", wtBinds: b }, { text: "x", mode: "default" });
  const r = exitOut(s);
  assert.equal(r.action, "keep");
  assert.ok(r.message.startsWith("Worktree kept at " + wt + ": another chat is using it."), r.message);
  assert.ok(existsSync(wt));
  assert.deepEqual(b.others("c1", wt), ["idle-chat"]);
});

test("XW-4b the machine's record: a chat not heard from in 30 days no longer counts; put(null) clears", async () => {
  let t = 1_000;
  const dir = realpathSync(await mkdtemp(join(tmpdir(), "coder-xwb-")));
  const b = W.worktreeBindStore(join(dir, "w.json"), { now: () => t });
  b.put("a", { wt: "/r/.coder/worktrees/x/", made: true, base: "main" });
  b.put("b", { wt: "/r/.coder/worktrees/x" });
  assert.deepEqual(b.others("a", "/r/.coder/worktrees/x"), ["b"]);
  assert.equal(JSON.parse(readFileSync(join(dir, "w.json"), "utf8")).chats.a.made, true);
  t += 31 * 86_400_000;
  assert.deepEqual(b.others("a", "/r/.coder/worktrees/x"), []);
  assert.equal(b.get("b"), null);
  b.put("a", null);
  assert.equal(JSON.parse(readFileSync(join(dir, "w.json"), "utf8")).chats.a, undefined);
});

test("XW-5 after exit_worktree, the next message re-reads the instruction files and memory (the original folder's)", () => {
  const ctxAll = contextNotes([], [piece("i:CODER.md", "\n\nworktree rules"), piece("s:STATE", "\n\nx")]);
  const exited = [...ctxAll, { role: "assistant", content: "", tool_calls: [call("exit_worktree", { action: "keep" })] }, { role: "tool", content: "{}" }];
  assert.equal(exitedWorktreeSince(exited), true);
  assert.equal(exitedWorktreeSince(ctxAll), false);
  const now = [piece("i:CODER.md", "\n\nmain rules"), piece("s:STATE", "\n\nx")];
  // (Without a reason the changed instruction file is not told; after leaving a worktree it is.)
  assert.deepEqual(contextNotes(exited, now, { reason: "" }), []);
  const told = contextNotes(exited, now, { reason: "worktree_exit" });
  assert.equal(told.length, 1);
  assert.match(told[0].content, new RegExp("re-read " + REREAD_WHEN.worktree_exit));
  assert.match(told[0].content, /main rules/);
  // (Once told, the exit is behind the note: no re-read again.)
  assert.equal(exitedWorktreeSince([...exited, ...told]), false);
});

test("XW-5b the agent passes worktree_exit at a message's start; the plans folder and config follow the chat's folder each message", () => {
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /reason: resumed === true \? "session_start" : exitedWorktreeSince\(convo\) \? "worktree_exit" : ""/);
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /const cfgDir = await configDirFor\(dir, typeof body\.cwd === "string" \? body\.cwd : ""\);/);
  assert.match(server, /wtBinds = gloopy \? null : worktreeBindStore\(join\(memRoot, "worktree-chats\.json"\)\)/);
});

test("XW-6 commits at risk are those not on the original branch, pushed or not", async () => {
  const { d, g } = await repo();
  const wt = join(d, ".coder/worktrees/c");
  g("worktree", "add", "-q", "-b", "worktree-c", wt);
  const gw = (...a) => execFileSync("git", ["-C", wt, ...a], { encoding: "utf8" });
  await writeFile(join(wt, "b.txt"), "b\n"); gw("add", "."); gw("commit", "-q", "-m", "Pushed one");
  // (Pushed: a remote-tracking ref at the worktree's HEAD, as after a push.)
  g("update-ref", "refs/remotes/origin/worktree-c", "HEAD"); gw("update-ref", "refs/remotes/origin/worktree-c", "worktree-c");
  const old = W.exitState(W.markOf(sh(wt, W.exitFactsScript()).output).rest);
  assert.equal(old.commits, 0, "without a base, a pushed commit was not counted");
  const now = W.exitState(W.markOf(sh(wt, W.exitFactsScript({ base: "main" })).output).rest);
  assert.equal(now.commits, 1);
  assert.match(W.riskListOf(sh(wt, W.riskListScript({ base: "main" })).output).commits[0], /^[0-9a-f]+ Pushed one$/);
  // (On the original branch already: not at risk.)
  g("merge", "-q", "--ff-only", "worktree-c");
  assert.equal(W.exitState(W.markOf(sh(wt, W.exitFactsScript({ base: "main" })).output).rest).commits, 0);
  // (A base that is gone: the old count.)
  assert.equal(W.exitState(W.markOf(sh(wt, W.exitFactsScript({ base: "no-such" })).output).rest).commits, 0);
});

test("XW-6b enter_worktree records the branch the chat came from", async () => {
  const { d, g } = await repo();
  g("checkout", "-q", "-b", "feature");
  const b = await binds(), st = shell(d);
  const s = scripted([say("", [call("enter_worktree", { name: "f" })]), say("Done.")]);
  await runCoder({ send: s.send, exec: st.exec, emit: () => {}, chatId: "c9", wtBinds: b }, { text: "x", mode: "default" });
  assert.equal(b.get("c9").base, "feature");
});
