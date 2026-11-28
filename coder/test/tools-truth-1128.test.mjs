// THE TOOLS PAGE TELLS THE TRUTH (the owner, 2026-11-28: Bash showed "(default) Ask" and `pwd && ls` ran with no card; "what
// the page shows must be exactly what happens"). For each tool x each choice x each chat mode, on Coder's own loop (a stub
// model, no model calls): Ask shows a card on every call, Always allow runs with no card (Plan mode still asks before a
// change), Never refuses; and a row never changed does what its "(default)" words say.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_ROWS, GITHUB_ROWS, DEF_TEXT, applyToolChoices } from "../container/coder-toolchoices.mjs";

const EMPTY = { allow: [], ask: [], deny: [] };
const MODES = ["default", "acceptEdits", "plan", "auto"];
const call = (name, args) => ({ id: "x1", type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
async function once(c, mode, rules) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const cards = [];
  let n = 0;
  const steps = [say("", [c]), say("ok")];
  const r = await runCoder({
    send: async (req) => { const sys = String((req.messages[0] && req.messages[0].content) || ""); if (/^You are the safety checker/.test(sys)) return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 1, out: 1 } }; return steps[Math.min(n++, steps.length - 1)]; },
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: () => {}, here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async (pid) => { cards.push(pid); return { choice: "yes" }; },
  }, { text: "go", mode, rules, checker: true, checkWhere: { key: "tt-" + Math.random() } });
  const told = String((r.messages.find((m) => m.role === "tool") || {}).content || "");
  return { card: cards.length > 0, denied: /has been denied/.test(told) };
}
// Each tool with a call that gets as far as its permission check here.
const CALLS = [
  ["read", "read", { path: "a.txt" }], ["write", "write", { path: "a.txt", content: "x" }], ["edit", "edit", { path: "a.txt", old_string: "hello", new_string: "bye" }],
  ["notebookedit", "notebook_edit", { notebook_path: "a.ipynb", new_source: "x", cell_id: "1" }],
  ["bash", "bash", { command: "pwd && ls" }], ["bash", "bash", { command: "npm install left-pad" }],
  ["monitor", "monitor", { command: "tail -f x.log", description: "d" }], ["taskstop", "stop_job", { task_id: "j1" }],
  ["webfetch", "web_fetch", { url: "https://example.com/", prompt: "x" }], ["workflow", "workflow", { script: "x" }],
  ["croncreate", "cron_create", { cron: "0 * * * *", prompt: "check" }], ["remotetrigger", "remote_trigger", { action: "list" }],
  ["senduserfile", "send_user_file", { path: "a.txt" }], ["pushnotification", "notify", { message: "done" }],
  ["enterworktree", "enter_worktree", {}], ["exitworktree", "exit_worktree", { action: "keep" }], ["undo", "undo_last_job", {}],
];
// Plan mode asks before these change something, whatever the page says (Claude Code's plan mode).
const PLAN_CHANGES = new Set(["write", "edit", "notebookedit", "undo"]);

for (const [row, name, args] of CALLS) {
  test("TT " + row + " (" + (args.command || name) + "): Ask always asks, Always allow never does (but Plan before a change), Never refuses, in every mode", async () => {
    for (const mode of MODES) {
      const a = await once(call(name, args), mode, applyToolChoices(EMPTY, { [row]: "ask" }));
      assert.deepEqual(a, { card: true, denied: false }, row + " Ask in " + mode);
      const y = await once(call(name, args), mode, applyToolChoices(EMPTY, { [row]: "allow" }));
      assert.deepEqual(y, { card: mode === "plan" && PLAN_CHANGES.has(row), denied: false }, row + " Always allow in " + mode);
      const d = await once(call(name, args), mode, applyToolChoices(EMPTY, { [row]: "deny" }));
      assert.deepEqual(d, { card: false, denied: true }, row + " Never in " + mode);
    }
  });
}

test("TT the (default) words say what a row never changed really does", async () => {
  const card = async (name, args, mode) => (await once(call(name, args), mode, EMPTY)).card;
  // Bash: reads run with no card; others ask (in Plan and Auto the checker decides instead of a card).
  assert.equal(TOOL_ROWS.find((r) => r.id === "bash").defText, "Reads run, others ask");
  for (const m of MODES) assert.equal(await card("bash", { command: "pwd && ls" }, m), false, "pwd && ls in " + m);
  for (const m of ["default", "acceptEdits"]) assert.equal(await card("bash", { command: "npm install left-pad" }, m), true, m);
  // Write: Manual asks, Accept edits and Auto don't (Plan asks before any change).
  assert.equal(TOOL_ROWS.find((r) => r.id === "write").defText, "Ask in Manual, else allow");
  const each = async (name, args) => { const o = []; for (const m of MODES) o.push(await card(name, args, m)); return o; };
  assert.deepEqual(await each("write", { path: "a.txt", content: "x" }), [true, false, true, false]);
  // Workflow: Manual only. Undo: Manual and Plan.
  assert.deepEqual(await each("workflow", { script: "x" }), [true, false, false, false]);
  assert.deepEqual(await each("undo_last_job", {}), [true, false, true, false]);
  // Rows shown as Always allow run with no card in any mode.
  for (const [row, name, args] of CALLS) {
    const r = TOOL_ROWS.find((x) => x.id === row);
    if (r.defText !== "Always allow") continue;
    for (const m of MODES) assert.equal(await card(name, args, m), false, row + " default in " + m);
  }
  // Every row and every GitHub row has its words; none says plain "Ask" for Bash, PowerShell or Monitor.
  for (const r of [...TOOL_ROWS, ...GITHUB_ROWS]) assert.ok(r.defText && r.defText.length <= 32, r.id);
  for (const id of ["bash", "powershell", "monitor"]) assert.notEqual(TOOL_ROWS.find((r) => r.id === id).defText, "Ask");
  assert.ok(Object.keys(DEF_TEXT).every((k) => [...TOOL_ROWS, ...GITHUB_ROWS].some((r) => r.id === k)));
});
