// RENAME CHAT NEVER ASKS (the owner, 2026-12-20: "for rename, skip the approval"). Live: the voice said "Rename this chat to
// game night", Coder called rename_chat in Manual and a card asked "Use Rename chat. Okay?". Its Permissions page row started
// at Ask. It only changes the chat's name, so, like the task list's bookkeeping, it now starts at Always allow and offers no
// Ask (Always allow or Never, both lists): no card in any mode, an old saved Ask read as Always allow. Never still refuses it
// and PreToolUse hooks still apply, as they do to task_create.
//   RN1  Manual and Auto with the page's starting choices: renamed, no card (task_create the same)
//   RN2  an old saved Ask on the row: still no card; the page won't set Ask again
//   RN3  Never on the row refuses it (as the task list's Never refuses task_create)
//   RN4  a PreToolUse hook's deny still stops it
//   RN5  nothing else loosened: other rows that start at Ask still ask
// No network, no paid call: stand-ins only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_ROWS, applyToolChoices, changeToolChoice, cleanToolChoices, rowDefault } from "../container/coder-toolchoices.mjs";

const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const EMPTY = { allow: [], ask: [], deny: [] };

async function once(c, rules, { mode = "default", hooks = null, hookRun = () => ({}) } = {}) {
  const A = await import("../container/coder-agent.mjs");
  const H = await import("../container/coder-hooks.mjs");
  const events = [], cards = [], hookCalls = [];
  let n = 0;
  const steps = [say("", [c]), say("ok")];
  const r = await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async (x) => {
      const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command));
      if (mark && x.hook === true) { const input = JSON.parse(x.payload); hookCalls.push(input); const a = (await hookRun(input)) || {}; return { code: Number.isInteger(a.code) ? a.code : 0, output: String(a.stdout || "") + "\n" + mark[0] + "\n" + String(a.stderr || "") }; }
      return { code: 0, output: "ok\n" };
    },
    emit: (e) => events.push(e),
    here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async (pid) => { cards.push(pid); return { choice: "yes" }; },
  }, { text: "Rename this chat to game night", mode, rules, messages: [], checkWhere: { key: "rn-" + Math.random() }, ...(hooks ? { hooks: H.hooksFrom({ hooks }, "settings").list } : {}) });
  const told = String((r.messages.find((m) => m.role === "tool") || {}).content || "");
  return { card: cards.length > 0, cardEv: events.find((e) => e.type === "permission"), renamed: events.filter((e) => e.type === "renamed").map((e) => e.text), told, hookCalls };
}
const RENAME = () => call("rename_chat", { title: "Game night" });
const starting = (saved = {}) => applyToolChoices(EMPTY, saved, { starting: true });

test("RN1 Manual with the page's starting choices: renamed, no card; task_create the same", async () => {
  const row = TOOL_ROWS.find((r) => r.id === "renamechat");
  assert.equal(row.fixed, undefined);
  assert.deepEqual(row.choices, ["allow", "deny"]);
  assert.equal(rowDefault(row, "manual"), "allow");
  assert.equal(rowDefault(row, "auto"), "allow");
  for (const mode of ["default", "auto"]) {
    const a = await once(RENAME(), starting(), { mode });
    assert.equal(a.card, false, mode + ": " + a.told);
    assert.deepEqual(a.renamed, ["Game night"], mode);
    assert.match(a.told, /this chat is now named/);
  }
  const t = await once(call("task_create", { subject: "Scoreboard", description: "Add a scoreboard" }), starting());
  assert.equal(t.card, false, t.told);
  // No choices saved at all: no card either.
  const b = await once(RENAME(), EMPTY);
  assert.equal(b.card, false, b.told);
});

test("RN2 an old saved Ask on the row reads as Always allow; the page won't set Ask again", async () => {
  const a = await once(RENAME(), starting({ v: 2, renamechat: "ask" }));
  assert.equal(a.card, false, a.told);
  assert.deepEqual(a.renamed, ["Game night"]);
  assert.equal(cleanToolChoices({ v: 2, renamechat: "ask" }).renamechat, "allow");
  assert.match(changeToolChoice({}, "renamechat", "ask").error, /Rename chat can only be Always allow or Never/);
  assert.equal(changeToolChoice({}, "renamechat", "deny").choices.renamechat, "deny");
});

test("RN3 Never on the row refuses it, as the task list's Never refuses task_create", async () => {
  const d = await once(RENAME(), starting({ v: 2, renamechat: "deny" }));
  assert.equal(d.card, false);
  assert.deepEqual(d.renamed, []);
  assert.match(d.told, /denied|Never/i);
  const t = await once(call("task_create", { subject: "S", description: "D" }), starting({ v: 2, "task-list": "deny" }));
  assert.match(t.told, /denied|Never/i);
});

test("RN4 a PreToolUse hook's deny still stops it", async () => {
  const hooks = { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "hook.sh" }] }] };
  const h = await once(RENAME(), starting(), { hooks, hookRun: () => ({ code: 2, stderr: "No renaming today" }) });
  assert.ok(h.hookCalls.some((x) => x.hook_event_name === "PreToolUse"), "the hook ran");
  assert.deepEqual(h.renamed, []);
  assert.match(h.told, /No renaming today/);
});

test("RN5 nothing else loosened: rows that start at Ask still ask in Manual", async () => {
  const asks = TOOL_ROWS.filter((r) => !r.fixed && rowDefault(r, "manual") === "ask").map((r) => r.id);
  for (const id of ["artifact", "createscheduledtask", "updatescheduledtask", "enterworktree", "exitworktree", "page-data"]) assert.ok(asks.includes(id), id);
  const w = await once(call("enter_worktree", { name: "try" }), starting());
  assert.equal(w.card, true, w.told);
});
