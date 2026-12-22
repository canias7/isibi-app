// FIVE GAPS AGAINST CLAUDE CODE'S DOCS, CLOSED (2026-11-29; sub-agents.md, tools-reference.md, artifacts.md): a subagent's cd
// never carries over (not to the chat, not to its own next command); a fork with isolation "worktree" gets the worktree notice
// in its first message, its system prompt staying the parent's; a subagent in plan mode gets exit_plan_mode; a foreground
// subagent inherits the chat's built-in tools but the first filter's; an artifact publish that declares capabilities, the first
// one of each artifact in plan mode, and one in a turn a scheduled task started always ask. The model is stubbed: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RESOURCE_TOOL_NAMES } from "../container/coder-resources.mjs";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const W = await import("../container/coder-worktree.mjs");
const S = await import("../container/coder-schedule.mjs");

const ROOT = "/data/coder/projects/r3";
const WT = ROOT + "/.coder/worktrees/agent-1-x";
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const isSub = (req) => (req.messages || []).some((m) => (m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content))) || (m.role === "user" && String(m.content).includes(G.FORK_DIRECTIVE)));
const names = (req) => (req.tools || []).map((t) => t.function.name);
const sys = (req) => String(((req.messages || []).find((m) => m.role === "system") || {}).content || "");
const toolReq = (cmd) => { const m = /coder-tools\.mjs (\S+)/.exec(String(cmd || "")); if (!m || m[1].startsWith("@")) return null; try { return JSON.parse(Buffer.from(m[1], "base64").toString("utf8")); } catch { return null; } };

async function job(main, sub, { mode = "auto", rules = { allow: [], ask: [], deny: [] }, deps = {}, text = "go", files = {} } = {}) {
  const seen = [], subSeen = [], execs = [], events = [];
  let mi = 0, si = 0;
  const r = await A.runCoder({
    send: async (req) => { const s = isSub(req); (s ? subSeen : seen).push(JSON.parse(JSON.stringify(req))); return s ? sub[Math.min(si++, sub.length - 1)] : main[Math.min(mi++, main.length - 1)]; },
    exec: async (x) => {
      execs.push(x);
      const c = String(x.command || "");
      const q = toolReq(c);
      if (q && q.tool === "send_file") return files[q.args.path] ? { code: 0, output: JSON.stringify({ path: q.args.path, name: q.args.path.split("/").pop(), size: files[q.args.path].length, data: Buffer.from(files[q.args.path]).toString("base64") }) } : { code: 1, output: "error: no such file" };
      if (/--porcelain=v1/.test(c)) return { code: 0, output: "__git_rc=128\n" };
      if (c.includes("worktree add")) return { code: 0, output: W.MARK + " OK " + WT + "|worktree-agent-1-x|" + ROOT + "\n" };
      if (c.includes("git status --porcelain")) return { code: 0, output: W.MARK + " CLEAN\n" };
      return { code: 0, output: "ok\n" };
    },
    emit: (e) => events.push(e), sleep: async () => {}, here: () => ROOT + "/moved", root: ROOT, home: "/home/dev", chatId: "r3", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    toolSearch: "false", nestedSkills: false, ...deps,
  }, { text, mode, rules });
  const told = (id, list = subSeen) => { for (const req of list) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { r, seen, subSeen, execs, events, told };
}
const agentCall = (args, id = "a1") => call("agent", { subagent_type: "general-purpose", description: "help", prompt: "do it", run_in_background: false, ...args }, id);

test("R3-1 a subagent's commands start in the project's folder, and its cd moves neither the chat nor its next command", async () => {
  const t = await job([say("", [agentCall({})]), say("", [call("bash", { command: "pwd", description: "where" }, "pb")]), say("done")],
    [say("", [call("bash", { command: "cd /tmp", description: "go" }, "sb1")]), say("", [call("bash", { command: "pwd", description: "where" }, "sb2")]), say("report")]);
  const own = t.execs.filter((x) => !x.tool && !x.hook && /^(cd \/tmp|pwd)$/.test(String(x.command)));
  assert.equal(own.length, 3, "two of the subagent's, one of the chat's");
  for (const x of own.slice(0, 2)) { assert.equal(x.here, false, "a subagent's command starts in the project's folder"); assert.equal(x.follow, false, "and moves nothing"); }
  assert.equal(own[2].here, true, "the chat's own still starts where its cd left it");
  assert.equal(own[2].follow, true);
  const f = A.ownFolder({ root: ROOT, exec: async (o) => o });
  assert.equal(f.here(), ROOT);
  assert.deepEqual(await f.exec({ command: "x", here: true, follow: true }), { command: "x", here: false, follow: false });
  assert.deepEqual(await f.exec({ command: "h", here: true, hook: true }), { command: "h", here: true, hook: true }, "its hooks run as the chat's");
  assert.match(G.SUBAGENT_SYSTEM, /a cd never carries over/);
});

test("R3-1b a subagent in a worktree: its commands go there in a subshell, from the project's folder, moving nothing", async () => {
  const t = await job([say("", [agentCall({ isolation: "worktree" })]), say("done")], [say("", [call("bash", { command: "cd sub", description: "go" }, "sb1")]), say("report")], { mode: "bypassPermissions" });
  const x = t.execs.find((e) => !e.tool && String(e.command).includes("cd sub"));
  assert.ok(x, "ran");
  assert.match(x.command, new RegExp("cd -- '" + WT.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") + "'"));
  assert.equal(x.here, false); assert.equal(x.follow, false);
});

test("R3-2 a fork with isolation worktree: the notice in its first message, after the fork's directive; its system prompt the parent's", async () => {
  const t = await job([say("", [agentCall({ subagent_type: "fork", isolation: "worktree" }, "f1")]), say("done")], [say("FORK DONE")], { mode: "bypassPermissions" });
  assert.equal(t.subSeen.length >= 1, true);
  const f = t.subSeen[0];
  assert.equal(sys(f), sys(t.seen[0]), "the parent's system prompt");
  assert.ok(!sys(f).includes("isolated git worktree"), "no notice in the system prompt");
  const first = f.messages.find((m) => m.role === "user" && String(m.content).includes(G.FORK_DIRECTIVE));
  assert.ok(first, "the fork's first message");
  assert.match(first.content, /You are operating in an isolated git worktree at /);
  assert.ok(String(first.content).startsWith(G.FORK_DIRECTIVE + "\n\n" + A.worktreeNotice(ROOT, WT)));
  assert.match(first.content, /do it$/);
  assert.equal(A.forkFirstMessage("x", ""), "x");
  assert.equal(A.forkFirstMessage("task", "N"), "N\n\ntask");
});

test("R3-3 exit_plan_mode for a subagent in plan mode (general-purpose, a custom agent with permissionMode plan), in the background too; not otherwise", async () => {
  const gp = await job([say("", [agentCall({})]), say("done")], [say("report")], { mode: "plan" });
  assert.ok(names(gp.subSeen[0]).includes("exit_plan_mode"), "a general-purpose one in the chat's Plan");
  const ex = await job([say("", [agentCall({ subagent_type: "Explore" })]), say("done")], [say("report")], { mode: "plan" });
  assert.ok(!names(ex.subSeen[0]).includes("exit_plan_mode"), "Explore's own fixed tools");
  const auto = await job([say("", [agentCall({})]), say("done")], [say("report")], { mode: "auto" });
  assert.ok(!names(auto.subSeen[0]).includes("exit_plan_mode"), "not out of plan mode");
  const bg = G.subagentTools([...A.STOCK_TOOLS.values()], "general-purpose", G.planWithExit(G.typeTools("general-purpose"), "plan"), { mode: "plan", background: true }).map((t) => t.function.name);
  assert.ok(bg.includes("exit_plan_mode"), "wherever it runs");
  assert.ok(!G.subagentTools([...A.STOCK_TOOLS.values()], "general-purpose", G.planWithExit(G.typeTools("general-purpose"), "auto"), { mode: "auto", background: false }).some((t) => t.function.name === "exit_plan_mode"));
  // (A custom agent with permissionMode plan, the chat in Plan off.)
  const def = { name: "planner", description: "d", permissionMode: "plan", tools: null, disallowedTools: [], plugin: false };
  const custom = await job([say("", [agentCall({ subagent_type: "planner" })]), say("done")], [say("report")], { mode: "default", deps: { customAgents: () => [{ ...def, prompt: "Plan things." }] } });
  assert.ok(names(custom.subSeen[0]).includes("exit_plan_mode"), "permissionMode plan");
  const listed = await job([say("", [agentCall({ subagent_type: "planner" })]), say("done")], [say("report")], { mode: "default", deps: { customAgents: () => [{ ...def, tools: ["Read"], prompt: "P" }] } });
  assert.ok(!names(listed.subSeen[0]).includes("exit_plan_mode"), "a tools field without ExitPlanMode leaves it out");
});

test("R3-3b a subagent's exit_plan_mode, approved, ends its own plan mode, never the chat's", async () => {
  const modes = [];
  let chatMode = "plan";
  const t = await job([say("", [agentCall({})]), say("done")], [say("", [call("exit_plan_mode", { plan: "1. do it" }, "x1")]), say("report")],
    { mode: "plan", deps: { mode: () => chatMode, setMode: (m) => { modes.push(m); chatMode = m; }, ask: async () => ({ choice: "auto" }) } });
  assert.ok(t.told("x1") && !/not one of|unknown tool|not in plan mode/i.test(t.told("x1")), "it ran: " + t.told("x1")); 
  assert.deepEqual(modes, [], "the chat's mode untouched");
  assert.equal(chatMode, "plan");
});

test("R3-4 a foreground subagent inherits the chat's built-in tools but the first filter's; a background one keeps the second filter's", async () => {
  const fg = await job([say("", [agentCall({})]), say("done")], [say("", [call("cron_list", {}, "c1"), call("task_list", {}, "t1")]), say("report")]);
  const got = names(fg.subSeen[0]);
  for (const n of ["list_agents", "cron_create", "cron_delete", "cron_list", "remote_trigger", "task_create", "task_get", "task_list", "task_update", "send_user_file", "report_findings"]) assert.ok(got.includes(n), n + " in the foreground");
  for (const n of ["ask_user", "end_conversation", "enter_plan_mode", "exit_plan_mode", "propose_skills", "schedule_wakeup", "workflow", "navigate", "computer"]) assert.ok(!got.includes(n), n + " stays out");
  assert.ok(fg.told("c1") && !/not one of|unknown tool/i.test(fg.told("c1")), "cron_list works: " + fg.told("c1"));
  assert.ok(fg.told("t1") && !/not one of|unknown tool/i.test(fg.told("t1")), "task_list works: " + fg.told("t1"));
  const bg = await job([say("", [agentCall({ run_in_background: true })]), say("done")], [say("report")]);
  if (bg.subSeen.length) { const b = names(bg.subSeen[0]); for (const n of ["list_agents", "cron_create", "task_create", "remote_trigger"]) assert.ok(!b.includes(n), n + " not in the background"); }
  // (Only what the chat has: a foreground extra the chat lacks is not given.)
  const only = G.subagentTools([...A.STOCK_TOOLS.values()], "general-purpose", null, { background: false, inherited: ["bash", "read"] }).map((t) => t.function.name);
  assert.ok(only.includes("bash") && !only.includes("cron_create"));
  for (const n of G.SUBAGENT_FOREGROUND_EXTRA) assert.ok(A.STOCK_TOOLS.has(n) || RESOURCE_TOOL_NAMES.includes(n), n + " is one of Coder's tools");
  assert.ok(G.resolveAgentTools("x", { name: "x", tools: ["CronCreate", "TaskCreate", "ExitPlanMode", "Read"], disallowedTools: [] }).names.includes("cron_create"), "Claude Code's names in a tools field");
});

test("R3-5 artifact: an allow rule never skips the card for a publish that declares capabilities, the first publish in plan mode, or one in a scheduled turn", async () => {
  const api = [];
  const envApi = async (b) => { api.push(b); return { ok: true, text: "ok", id: "pabcdefghij", version: api.length }; };
  const files = { "p.html": "<h1>x</h1>" };
  const allow = { allow: ["Artifact"], ask: [], deny: [] };
  const run = async (steps, o = {}) => { const cards = []; await job(steps, [say("r")], { rules: allow, files, ...o, deps: { envApi, ask: async () => { cards.push(1); return { choice: "yes" }; }, ...(o.deps || {}) } }); return cards.length; };
  assert.equal(await run([say("", [call("artifact", { file_path: "p.html", title: "P" }, "a1")]), say("ok")], { mode: "default" }), 0, "a plain private publish under an allow rule: no card");
  assert.equal(await run([say("", [call("artifact", { file_path: "p.html", title: "P", capabilities: { db: {} } }, "a1")]), say("", [call("artifact", { file_path: "p.html", title: "P", url: "pabcdefghij", capabilities: { db: {} } }, "a2")]), say("ok")], { mode: "default" }), 2, "capabilities: every publish");
  assert.equal(await run([say("", [call("artifact", { file_path: "p.html", title: "P" }, "a1")]), say("", [call("artifact", { file_path: "p.html", title: "P", url: "pabcdefghij" }, "a2")]), say("ok")], { mode: "plan" }), 1, "plan mode: the first publish of each");
  const cron = S.cronRunText("cron", { id: "ab12cd34", cron: "*/5 * * * *", prompt: "publish it", recurring: true });
  assert.equal(S.scheduledTurn(cron), true);
  assert.equal(S.scheduledTurn(S.cronRunText("wake", { reason: "r", prompt: "p" })), true);
  assert.equal(S.scheduledTurn("publish it"), false);
  assert.equal(await run([say("", [call("artifact", { file_path: "p.html", title: "P" }, "a1")]), say("", [call("artifact", { file_path: "p.html", title: "P", url: "pabcdefghij" }, "a2")]), say("ok")], { mode: "default", text: cron }), 1, "a scheduled turn: the first publish of each");
});
