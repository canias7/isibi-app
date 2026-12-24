// THE NEW PERMISSION DESIGN (the owner, 2026-11-28; a deliberate difference from Claude Code): the Tools page is the only
// ask/allow setting, and the mode menu is one switch, Auto (Plan off) or Plan. For each tool x Ask / Always allow / Never x Plan on and
// off, on Coder's own loop (a stub model, no model calls): Ask shows a card on every call (even `ls`), Always allow runs with
// no card (Plan on still asks before a change, through the plan), Never refuses. Starting values: tools that only look start
// at Always allow, tools that change or run things at Ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_ROWS, GITHUB_ROWS, ALL_ROWS, applyToolChoices, startingChoices, changeToolChoice } from "../container/coder-toolchoices.mjs";

const EMPTY = { allow: [], ask: [], deny: [] };
const PLAN = ["default", "plan"]; // Plan off, Plan on
const call = (name, args) => ({ id: "x1", type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
let checkerCalls = 0;
async function once(c, mode, rules) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const cards = [];
  let n = 0;
  const steps = [say("", [c]), say("ok")];
  const r = await runCoder({
    send: async (req) => { const sys = String((req.messages[0] && req.messages[0].content) || ""); if (/^You are the safety checker/.test(sys)) { checkerCalls++; return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 1, out: 1 } }; } return steps[Math.min(n++, steps.length - 1)]; },
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: () => {}, here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async (pid) => { cards.push(pid); return { choice: "yes" }; },
  }, { text: "go", mode, rules, checker: true, checkWhere: { key: "pm-" + Math.random() } });
  const told = String((r.messages.find((m) => m.role === "tool") || {}).content || "");
  return { card: cards.length > 0, denied: /has been denied|^Not run: this command isn't one of the commands named/.test(told) };
}
// Each tool with a call that gets as far as its permission check here.
const CALLS = [
  ["read", "read", { path: "a.txt" }],
  ["write", "write", { path: "a.txt", content: "x" }], ["edit", "edit", { path: "a.txt", old_string: "hello", new_string: "bye" }],
  ["notebookedit", "notebook_edit", { notebook_path: "a.ipynb", new_source: "x", cell_id: "1" }],
  // (Since 2026-12-15 commands follow the Bash commands rows: "npm, pnpm, yarn", "Any other command"; a command that only
  // looks, like ls, always runs, so it is not here. Installing packages is a risky row: Ask or Never, below.)
  ["cmd:bash:npm", "bash", { command: "npm run build" }], ["cmd:bash:other", "bash", { command: "pwd && make all" }], ["cmd:bash:other", "bash", { command: "make all" }],
  ["monitor", "monitor", { command: "tail -f x.log", description: "d" }], ["taskstop", "stop_job", { task_id: "j1" }],
  ["webfetch", "web_fetch", { url: "https://example.com/", prompt: "x" }], ["workflow", "workflow", { script: "x" }],
  ["croncreate", "cron_create", { cron: "0 * * * *", prompt: "check" }], ["remotetrigger", "remote_trigger", { action: "list" }],
  ["senduserfile", "send_user_file", { files: ["a.txt"], status: "normal" }], ["pushnotification", "notify", { message: "done" }],
  ["enterworktree", "enter_worktree", {}], ["exitworktree", "exit_worktree", { action: "keep" }], ["undo", "undo_last_job", {}],
];
// With Plan on, these change something, so the plan comes first whatever the page says.
const PLAN_CHANGES = new Set(["write", "edit", "notebookedit", "undo"]);
const ok = (got, want, what) => assert.deepEqual(got, want, what);
// (Monitor's commands follow Bash's row too, so both are set alike here.)
// (A command row is saved in the Manual list, v 2; Plan and Manual use that list.)
const pick = (row, v) => applyToolChoices(EMPTY, row === "monitor" ? { monitor: v, bash: v } : row.startsWith("cmd:") ? { v: 2, [row]: v } : { [row]: v });

// (Read's row is locked at Always allow since 2026-12-09: a saved Ask or Never for it changes nothing.)
test("PM read (locked): a saved Ask or Never still runs it with no card, Plan on and off", async () => {
  const [, name, args] = CALLS[0];
  for (const mode of PLAN) for (const v of ["ask", "allow", "deny"]) ok(await once(call(name, args), mode, pick("read", v)), { card: false, denied: false }, "read " + v + " " + mode);
});
for (const [row, name, args] of CALLS) {
  if (row === "read") continue;
  test("PM " + row + " (" + (args.command || name) + "): Ask asks, Always allow doesn't (Plan on: plan first for a change), Never refuses, Plan on and off", async () => {
    for (const mode of PLAN) {
      const tag = row + " with Plan " + (mode === "plan" ? "on" : "off");
      const a = await once(call(name, args), mode, pick(row, "ask"));
      if (!(mode === "plan" && PLAN_CHANGES.has(row) && a.denied)) ok(a, { card: true, denied: false }, tag + ": Ask");
      ok(await once(call(name, args), mode, pick(row, "allow")), { card: mode === "plan" && PLAN_CHANGES.has(row), denied: false }, tag + ": Always allow");
      ok(await once(call(name, args), mode, pick(row, "deny")), { card: false, denied: true }, tag + ": Never");
    }
  });
}

test("PM starting values: tools that look start at Always allow, tools that change or run things at Ask", () => {
  const s = startingChoices();
  for (const id of ["read", "grep", "glob", "lsp", "taskstop", "askuserquestion", "task-list", "github:pr_read", "github:review", "agent"]) assert.equal(s[id], "allow", id); // (Agent: always allowed, 2026-12-11)
  // (WebFetch starts at Ask since 2026-12-14, once for each new site, as Claude Code's default asks: an address can carry
  // data out. It started at Always allow. fetchask-1214.test.mjs.)
  // (WebSearch starts at Ask since 2026-12-14 too, the owner: like web fetch and Claude Code. websearchask-1214.test.mjs.)
  for (const id of ["webfetch", "websearch", "write", "edit", "notebookedit", "bash", "powershell", "monitor", "browser", "workflow", "croncreate", "remotetrigger", "artifact", "enterworktree", "exitworktree", "connector-tools", "undo", "github:push_branch", "github:pull_request"]) assert.equal(s[id], "ask", id);
  // Every row shows plainly one of the three words: no "(default)" text.
  for (const r of ALL_ROWS) assert.ok(["Always allow", "Ask", "Never"].includes(r.defText), r.id);
});

test("PM with nothing saved, the starting values decide: another command asks, ls and Read run, in both Plan states", async () => {
  const start = applyToolChoices(EMPTY, null, { starting: true });
  for (const m of PLAN) {
    assert.equal((await once(call("bash", { command: "make all" }), m, start)).card, true, "make " + m);
    assert.equal((await once(call("bash", { command: "ls" }), m, start)).card, false, "ls only looks " + m);
    assert.equal((await once(call("read", { path: "a.txt" }), m, start)).card, false, "read " + m);
  }
  assert.equal((await once(call("write", { path: "a.txt", content: "x" }), "default", start)).card, true);
  // A saved choice stays as it is.
  const saved = applyToolChoices(EMPTY, { bash: "allow" }, { starting: true });
  assert.equal((await once(call("bash", { command: "make all" }), "default", saved)).card, false);
});

test("PM old modes (Auto, Accept edits, Manual) work as Plan off in a chat that is not local, and Auto's checker is not asked", async () => {
  // (A chat on the paused cloud machine keeps this; a local chat has Manual, Plan and Auto since 2026-12-15:
  // permissions-1215.test.mjs. "make all" is a command no row names, so it asks; ls only looks and always runs.)
  const start = applyToolChoices(EMPTY, null, { starting: true });
  checkerCalls = 0;
  for (const old of ["auto", "acceptEdits", "default", "bypassPermissions", ""]) {
    assert.equal((await once(call("bash", { command: "make all" }), old, start)).card, true, old);
    assert.equal((await once(call("write", { path: "a.txt", content: "x" }), old, applyToolChoices(EMPTY, { write: "allow" }))).card, false, old);
  }
  assert.equal(checkerCalls, 0);
});

test("PM written rules come first over the Tools page", async () => {
  const r = applyToolChoices({ allow: ["Bash(make all)"], ask: [], deny: [] }, { v: 2, "cmd:bash:other": "ask" });
  assert.equal((await once(call("bash", { command: "make all" }), "default", r)).card, false);
  const d = applyToolChoices({ allow: [], ask: [], deny: ["Read"] }, { read: "allow" });
  assert.equal((await once(call("read", { path: "a.txt" }), "default", d)).denied, true);
});

test("PM applying twice changes nothing; the Worker sends every row, a GitHub job only saved choices", async () => {
  const a = applyToolChoices(EMPTY, { bash: "allow" });
  assert.equal(applyToolChoices(a, null), a);
  assert.equal(applyToolChoices(EMPTY, null), EMPTY);
  const { toolsPageFor } = await import("../src/coder-routes.mjs");
  const bk = { get: async () => ({ text: async () => JSON.stringify({ bash: "allow" }), json: async () => ({ bash: "allow" }) }) };
  const full = await toolsPageFor(bk, "u1");
  // (Since 2026-12-15 an old Bash choice is moved to the command rows: Always allow for each ordinary row, but the Manual
  // list's "mkdir, cp, mv" stays on Ask.)
  assert.equal(full["cmd:bash:npm"], "allow"); assert.equal(full["auto:cmd:bash:npm"], "allow"); assert.equal(full["cmd:bash:files"], "ask");
  assert.equal(full.write, "ask"); assert.equal(full.read, "allow");
  // (A GitHub job gets only the saved choices, moved to the command rows as above, with no starting values.)
  const gh = await toolsPageFor(bk, "u1", true);
  assert.equal(gh["cmd:bash:npm"], "allow"); assert.equal(gh.write, undefined); assert.equal(gh.v, 2);
  assert.ok(changeToolChoice({ v: 2 }, "cmd:bash:npm", "allow").choices["cmd:bash:npm"] === "allow");
  assert.ok(TOOL_ROWS.length > 30 && GITHUB_ROWS.length === 8);
});

test("PM LSP: Ask asks, Always allow and Never decide for that tool alone; Grep and Glob are automatic (2026-12-15)", async () => {
  const { fileToolDecision } = await import("../container/coder-perms.mjs");
  for (const [row, tool] of [["grep", "grep"], ["glob", "glob"], ["lsp", "lsp"]]) {
    const at = (v) => fileToolDecision(tool, "/work/shop", { rules: applyToolChoices(EMPTY, { [row]: v }), root: "/work/shop" }).verdict;
    // (Grep and Glob have no row since 2026-12-15, the owner: a choice saved for them before changes nothing.)
    assert.equal(at("ask"), row === "lsp" ? "ask" : "", row);
    assert.equal(at("allow"), "", row);
    assert.equal(at("deny"), row === "lsp" ? "deny" : "", row);
  }
  // Read's Never refuses Read only, and Edit's Ask leaves Write to Write's row.
  assert.equal(fileToolDecision("grep", "/work/shop", { rules: applyToolChoices(EMPTY, { read: "deny" }), root: "/work/shop" }).verdict, "");
  assert.equal(fileToolDecision("write", "/work/shop/a.txt", { rules: applyToolChoices(EMPTY, { edit: "ask", write: "allow" }), root: "/work/shop" }).verdict, "");
});

test("PM Bash's row decides for commands: Edit's or Read's Ask does not make a command that writes or reads a file ask", async () => {
  const r = applyToolChoices(EMPTY, { bash: "allow", edit: "ask", read: "ask", write: "ask" });
  assert.equal((await once(call("bash", { command: "echo x > a.txt && cat a.txt" }), "default", r)).card, false);
  // The hard checks still ask: a write outside the working folders, a dangerous removal.
  const { bashDecision } = await import("../container/coder-perms.mjs");
  const at = (cmd) => bashDecision(cmd, { mode: "default", rules: r, cwd: "/work/shop", workdirs: ["/work/shop"] }).verdict;
  assert.equal(at("echo x > a.txt"), "allow");
  assert.notEqual(at("echo x > /etc/hosts"), "allow");
  assert.notEqual(at("rm -rf /"), "allow");
  // A rule the owner wrote still counts for commands, as before.
  const w = applyToolChoices({ allow: [], ask: ["Edit(a.txt)"], deny: [] }, { bash: "allow" });
  assert.equal((await once(call("bash", { command: "echo x > a.txt" }), "default", w)).card, true);
});

test("PM the Worker accepts Manual, Plan and Auto (2026-12-24; before, only Plan on and off)", async () => {
  const { CHAT_MODES, cloudMode } = await import("../src/coder-routes.mjs");
  assert.deepEqual([...CHAT_MODES], ["default", "plan", "auto"]);
  for (const m of ["acceptEdits", "bypassPermissions", "default", "x", undefined]) assert.equal(cloudMode(m), "default");
  assert.equal(cloudMode("plan"), "plan"); assert.equal(cloudMode("auto"), "auto");
});
