// THE SCHEDULE PAGE'S TASKS, 2026-12-15 (the owner's approved list): a local chat lists, creates, edits, pauses and resumes
// them (list_scheduled_tasks, create_scheduled_task, update_scheduled_task: container/coder-schedtasks.mjs, server.mjs,
// desktop/local.js, desktop/scheduled.js); a task's Worktree switch, its "Always allowed" approvals, "Include completed",
// Keep computer awake; and "Chat finished" for every chat that finishes while the owner isn't looking at it. Grok is scripted
// here: no paid call. The desktop app's own side: coder/desktop/test/sched-1215.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const A = await import("../container/coder-agent.mjs");
const ST = await import("../container/coder-schedtasks.mjs");
const TS = await import("../container/coder-toolsearch.mjs");
const TC = await import("../container/coder-toolchoices.mjs");
const SV = await import("../container/server.mjs");
const S = require("../desktop/scheduled.js");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const ROOT = "/work/shop";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
async function job(steps, { deps: more = {}, extra = {} } = {}) {
  const events = []; let n = 0;
  const r = await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: (e) => events.push(e),
    here: () => ROOT, root: ROOT, chatId: "shop-s15", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }),
    ...more,
  }, { text: "go", mode: "auto", messages: [], ...extra });
  const told = (id) => { for (const m of r.messages) if (m.role === "tool" && m.tool_call_id === id) return m.content; return undefined; };
  return { r, events, told };
}
const LOAD = call("tool_search", { query: "select:list_scheduled_tasks,create_scheduled_task,update_scheduled_task", max_results: 5 }, "ts");

test("SC1 the three tools: the reference app's names, their inputs, no delete; Coder's own words (no other product named)", () => {
  assert.deepEqual(ST.SCHED_TASK_TOOL_NAMES, ["list_scheduled_tasks", "create_scheduled_task", "update_scheduled_task"]);
  const byName = Object.fromEntries(ST.SCHED_TASK_TOOLS.map((t) => [t.function.name, t.function]));
  assert.deepEqual(Object.keys(byName.create_scheduled_task.parameters.properties), ["taskId", "prompt", "description", "cronExpression", "fireAt", "folder", "worktree", "mode"]);
  // (The task's mode, the owner 2026-12-15: Manual, Plan or Auto, never Bypass.)
  assert.deepEqual(byName.create_scheduled_task.parameters.properties.mode.enum, ["manual", "plan", "auto"]);
  assert.deepEqual(byName.create_scheduled_task.parameters.required, ["taskId", "prompt"]);
  assert.deepEqual(Object.keys(byName.update_scheduled_task.parameters.properties), ["taskId", "prompt", "description", "cronExpression", "fireAt", "folder", "worktree", "enabled"]);
  assert.deepEqual(byName.update_scheduled_task.parameters.required, ["taskId"]);
  assert.deepEqual(byName.list_scheduled_tasks.parameters.properties, {});
  for (const t of ST.SCHED_TASK_TOOLS) assert.doesNotMatch(JSON.stringify(t), /Claude|Anthropic/);
  assert.doesNotMatch(read("container/coder-schedtasks.mjs").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n"), /Claude|Anthropic/);
  const names = A.CODER_TOOLS.map((t) => t.function.name);
  for (const n of ST.SCHED_TASK_TOOL_NAMES) { assert.ok(names.includes(n), n); assert.ok(TS.DEFERRED_TOOLS.includes(n), n + " is held back until tool_search"); }
  assert.ok(!names.some((n) => /delete_scheduled_task/.test(n)));
  assert.match(A.LOCAL_SCHEDULE_NOTE, /create_scheduled_task/);
  assert.match(read("container/Dockerfile"), /COPY package\.json [^\n]* coder-schedtasks\.mjs [^\n]*\.\//);
});

test("SC2 the Tools page: List is Always allow; Create and Change start at Ask; each can be changed", () => {
  const want = { listscheduledtasks: ["list_scheduled_tasks", "allow"], createscheduledtask: ["create_scheduled_task", "ask"], updatescheduledtask: ["update_scheduled_task", "ask"] };
  for (const [id, [tool, def]] of Object.entries(want)) {
    const row = TC.TOOL_ROWS.find((r) => r.id === id);
    assert.ok(row, id); assert.equal(row.def, def); assert.deepEqual(row.rules, [tool]); assert.equal(row.group, "Scheduling");
    assert.ok(TC.applyToolChoices({}, {}, { starting: true }).toolChoices[def].includes(tool), tool + " " + def + " by default");
    assert.ok(TC.applyToolChoices({}, { [id]: "deny" }).toolChoices.deny.includes(tool), tool + " Never");
    assert.ok(TC.SHOWN_TOOL_ROWS.some((r) => r.id === id), id + " shows on the page");
  }
});

test("SC3 the Ask card's words and the step's verb", () => {
  const W = A.RULE_ASK_WHAT;
  assert.equal(W.list_scheduled_tasks({}), "See your scheduled tasks");
  assert.equal(W.create_scheduled_task({ taskId: "daily-review", cronExpression: "0 9 * * *", prompt: "Review the commits." }), "Create the scheduled task “daily-review”, on 0 9 * * *: Review the commits. · mode: Manual");
  assert.equal(W.create_scheduled_task({ taskId: "deploy-check", fireAt: "2026-12-16T15:00:00", prompt: "Check it." }), "Create the scheduled task “deploy-check”, once at 2026-12-16T15:00:00: Check it. · mode: Manual");
  assert.equal(W.create_scheduled_task({ taskId: "tidy", prompt: "x" }), "Create the scheduled task “tidy”, run by hand: x · mode: Manual");
  // (The task's mode on the card, the owner 2026-12-15.)
  assert.equal(W.create_scheduled_task({ taskId: "tidy", prompt: "x", mode: "auto" }), "Create the scheduled task “tidy”, run by hand: x · mode: Auto");
  assert.equal(W.create_scheduled_task({ taskId: "tidy", prompt: "x", mode: "plan" }), "Create the scheduled task “tidy”, run by hand: x · mode: Plan");
  assert.equal(W.update_scheduled_task({ taskId: "tidy", enabled: false }), "Pause the scheduled task “tidy”");
  assert.equal(W.update_scheduled_task({ taskId: "tidy", enabled: true }), "Resume the scheduled task “tidy”");
  assert.equal(W.update_scheduled_task({ taskId: "tidy", prompt: "y" }), "Change the scheduled task “tidy”");
  assert.equal(ST.schedTaskVerb("update_scheduled_task", { enabled: false }), "Paused a scheduled task");
  assert.equal(ST.schedTaskVerb("create_scheduled_task"), "Created a scheduled task");
});

test("SC4 schedTaskCall: only the tools' own arguments go to the desktop app; no app, no answer and refusals are said plainly", async () => {
  const sent = [];
  // (A TASK'S MODE FROM THE CHAT, the owner 2026-12-15: Manual, Plan or Auto go on; Bypass is refused before the desktop app
  // is reached. Before, no mode was passed on at all.)
  let r = await ST.schedTaskCall("create_scheduled_task", { taskId: "a-b", prompt: "p", mode: "bypassPermissions", extra: 1 }, async (op, a) => { sent.push([op, a]); return { ok: true, text: "x" }; });
  assert.deepEqual(r, { text: "error: mode is manual, plan or auto (a scheduled task never runs in Bypass permissions). Nothing was changed.", failed: true });
  assert.deepEqual(sent, []);
  r = await ST.schedTaskCall("create_scheduled_task", { taskId: "a-b", prompt: "p", mode: "auto", extra: 1 }, async (op, a) => { sent.push([op, a]); return { ok: true, text: "Created the scheduled task a-b." }; });
  assert.deepEqual(sent, [["create", { taskId: "a-b", prompt: "p", mode: "auto" }]], "only the tools' own arguments, the mode among them");
  assert.equal(r.failed, false); assert.match(r.text, /It shows on the Schedule page \(sidebar, Schedule\)\.$/);
  r = await ST.schedTaskCall("list_scheduled_tasks", {}, null);
  assert.equal(r.failed, true); assert.match(r.text, /works only in a local chat on this computer; nothing was done/);
  r = await ST.schedTaskCall("update_scheduled_task", { taskId: "x" }, async () => null);
  assert.deepEqual(r, { text: "Not done: the desktop app did not answer.", failed: true });
  r = await ST.schedTaskCall("update_scheduled_task", { taskId: "x", enabled: false }, async () => ({ error: "No scheduled task is named x." }));
  assert.deepEqual(r, { text: "error: No scheduled task is named x. Nothing was changed.", failed: true });
  r = await ST.schedTaskCall("update_scheduled_task", { taskId: "x" }, async () => { throw new Error("boom"); });
  assert.equal(r.failed, true);
});

test("SC5 a chat's turn: Grok loads the tools, creates a task and pauses it; each step shows; the runner's chatTools passes them on", async () => {
  const seen = [];
  const sched = async (op, args) => { seen.push([op, args]); return op === "list" ? { ok: true, text: "- daily-review: ..." } : { ok: true, text: op === "create" ? "Created the scheduled task daily-review." : "Updated the scheduled task daily-review." }; };
  const asked = [];
  const j = await job([
    say("", [LOAD]),
    say("", [call("create_scheduled_task", { taskId: "daily-review", prompt: "Review yesterday's commits.", cronExpression: "0 9 * * 1-5" }, "c1")]),
    say("", [call("update_scheduled_task", { taskId: "daily-review", enabled: false }, "c2"), call("list_scheduled_tasks", {}, "c3")]),
    say("Made it and paused it."),
  ], { deps: { chats: { sched }, ask: async (q) => { asked.push(q); return { choice: "yes" }; } }, extra: { rules: TC.applyToolChoices({}, {}, { starting: true }) } });
  assert.deepEqual(seen.map((x) => x[0]), ["create", "update", "list"]);
  assert.deepEqual(seen[0][1], { taskId: "daily-review", prompt: "Review yesterday's commits.", cronExpression: "0 9 * * 1-5" });
  assert.match(j.told("c1"), /^Created the scheduled task daily-review\.\nIt shows on the Schedule page/);
  assert.match(j.told("c2"), /^Updated/);
  assert.equal(asked.length, 2, "asked twice: "); assert.deepEqual(j.events.filter((e) => e.type === "permission").map((e) => [e.tool, e.what]), [["create_scheduled_task", "Create the scheduled task “daily-review”, on 0 9 * * 1-5: Review yesterday's commits. · mode: Manual"], ["update_scheduled_task", "Pause the scheduled task “daily-review”"]], "the Tools page's defaults: Create and Change ask, List does not");
  const steps = j.events.filter((e) => e.type === "bash" && e.tool === "schedule");
  assert.deepEqual(steps.map((e) => [e.verb, e.command]), [["Created a scheduled task", "daily-review"], ["Paused a scheduled task", "daily-review"], ["Listed scheduled tasks", "the Schedule page"]]);
  // (No desktop app: said, nothing done.)
  const k = await job([say("", [LOAD]), say("", [call("list_scheduled_tasks", {}, "c9")]), say("ok")]);
  assert.match(k.told("c9"), /works only in a local chat on this computer/);
  // (The runner's side: server.mjs passes a call on to the desktop app as a "sched" peer message.)
  const peerSeen = [];
  SV.setChatPeer(async (op, args) => { peerSeen.push([op, args]); return { ok: true, text: "x" }; });
  try { await SV.chatTools("chat-alpha", null).sched("list", {}); } finally { SV.setChatPeer(null); }
  assert.deepEqual(peerSeen, [["sched", { op: "list", args: {} }]]);
});

test("SC6 through the desktop app's scheduler: what a chat makes is a real Schedule-page task, in the chat's folder, in Manual unless Coder sets Plan or Auto; never Bypass", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "sc15-")));
  mkdirSync(join(d, "p"));
  try {
    const s = S.makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => new Date(2026, 11, 15, 8, 0).getTime() });
    // (Bypass is refused, the owner 2026-12-15; before, any mode given was dropped for Manual.)
    assert.deepEqual(s.fromChat({ op: "create", folder: join(d, "p"), args: { taskId: "deploy-check", prompt: "Check the deploy.", fireAt: "2026-12-15T15:00:00", mode: "bypassPermissions" } }), { error: "mode is manual, plan or auto (a scheduled task never runs in Bypass permissions)." });
    for (const bad of ["acceptEdits", "constructor", "toString"]) assert.match(s.fromChat({ op: "create", folder: join(d, "p"), args: { taskId: "x-" + bad.toLowerCase(), prompt: "p", mode: bad } }).error, /^mode is manual, plan or auto/);
    const r = s.fromChat({ op: "create", folder: join(d, "p"), args: { taskId: "deploy-check", prompt: "Check the deploy.", fireAt: "2026-12-15T15:00:00" } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.task.mode, "default"); assert.equal(r.task.folder, join(d, "p")); assert.equal(r.task.schedule.kind, "once");
    assert.match(s.fromChat({ op: "list" }).text, /^- deploy-check: Check the deploy\. · once at 2026-12-15 15:00 local time · active/);
    assert.deepEqual(S.fromChatArgs("update", { taskId: "deploy-check", enabled: false }), { name: "deploy-check", edit: null, enabled: false });
    for (const [k, [m, want]] of [["auto", "auto"], ["plan", "plan"], ["manual", "default"], ["Auto", "auto"], ["", "default"]].entries()) {
      const t = s.fromChat({ op: "create", folder: join(d, "p"), args: { taskId: "mode-" + k, prompt: "p", mode: m } });
      assert.equal(t.ok, true, t.error); assert.equal(t.task.mode, want, m);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("SC7 Chat finished: the desktop app tells of every chat that finishes while the owner isn't looking, short ones too; the switch and the open chat still hold", () => {
  const ui = read("public/coder.js");
  const src = /function desktopNews\(before, now, o\) \{[\s\S]*?\n  \}/.exec(ui)[0];
  const desktopNews = new Function(src + "; return desktopNews;")();
  const run = { id: "a", repo: "", title: "Fix the cart", status: "running" };
  const on = { decides: true, actions: true, openId: "", focused: false };
  const done = [{ id: "a", title: "Coder finished · Fix the cart", body: "Open the chat to see what it did." }];
  assert.deepEqual(desktopNews([run], [{ ...run, status: "idle", ran: 5000 }], on), done, "five seconds");
  assert.deepEqual(desktopNews([run], [{ ...run, status: "idle" }], on), done, "no time known");
  assert.deepEqual(desktopNews([run], [{ ...run, status: "idle", ran: 5000 }], { ...on, decides: false }), [], "the switch is off");
  assert.deepEqual(desktopNews([run], [{ ...run, status: "idle", ran: 5000 }], { ...on, openId: "a", focused: true }), [], "the owner is looking at it");
  assert.deepEqual(desktopNews([run], [{ ...run, status: "idle", ran: 5000 }], { ...on, openId: "a", focused: false }), done, "the chat is open but the window isn't in front");
  assert.doesNotMatch(src, /3 \* 60000/);
  assert.match(ui, /A chat finished while you weren’t looking at it/);
});

test("SC8 the page: run approvals go to the task, a run's turn carries them, the Worktree switch goes to the chat's start", () => {
  const ui = read("public/coder.js");
  assert.match(ui, /function saveRuleOf\(chat, rule\) \{[\s\S]*?DESKTOP_SCHED\.allow\(\{ name: task, rule \}\)/);
  assert.equal((ui.match(/saveRuleOf\((run\.id|p\.id), (e\.rule|rule)\)/g) || []).length, 3);
  assert.match(ui, /devSet\(SCHED_TASK_KEY \+ chat, String\(run\.name \|\| ''\)\)/);
  assert.match(ui, /worktree: true/);
  assert.match(read("public/coder.css"), /#gfApp \.cd-lsc-allow/);
  assert.match(read("public/coder-dark.css"), /\.cd-lsc-menu \{/);
  const docs = read("public/docs.html");
  for (const id of ["scheduled", "st-ask", "st-options", "st-awake", "st-done"]) assert.match(docs, new RegExp("id=\"" + id + "\""), id);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
test("SC9 browser: Always allowed with Remove, the Edit form's Worktree switch, Include completed, Keep computer awake", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const { site15, openSchedule } = await import("./sched-1215-page.mjs");
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site15(browser);
    await openSchedule(p);
    // Include completed: hidden until ticked; the choice is kept.
    assert.equal(await p.locator('[data-lsc-pick="check-deploy"]').count(), 0);
    await p.click("[data-lsc-sort]"); await p.click("#cdLscDone");
    await p.waitForSelector('[data-lsc-pick="check-deploy"]');
    assert.match(await p.locator('[data-lsc-pick="check-deploy"]').innerText(), /Completed/);
    assert.equal(await p.evaluate(() => localStorage.getItem("coder.lscIncludeCompleted")), "1");
    // Always allowed, and Remove.
    await p.click('[data-lsc-pick="daily-code-review"]');
    await p.waitForSelector("#cdLscAllow");
    // (The folder's list, shared by every task working there: the owner, 2026-12-15.)
    assert.equal(await p.locator("#cdLscAllow").evaluate((u) => u.closest(".cd-sc-sec").querySelector("h4").textContent), "Always allowed in shop");
    assert.equal(await p.locator("#cdLscAllow li").count(), 3);
    await p.click('[data-lsc-revoke="2"]');
    await p.waitForFunction(() => document.querySelectorAll("#cdLscAllow li").length === 2);
    assert.deepEqual(await p.evaluate(() => window.__s15.filter((x) => x[0] === "revoke")), [["revoke", { name: "daily-code-review", rule: "Edit" }]]);
    // The Worktree switch: on for a Git folder; sent with Save.
    await p.click("[data-lsc-edit]"); await p.waitForSelector("#cdLscWt");
    assert.equal(await p.locator("#cdLscWt").isChecked(), true);
    assert.equal(await p.locator("#cdLscWt").isDisabled(), false);
    await p.uncheck("#cdLscWt");
    await p.click("[data-lsc-fgo]");
    await p.waitForFunction(() => window.__s15.some((x) => x[0] === "edit"));
    const ed = await p.evaluate(() => window.__s15.find((x) => x[0] === "edit")[1]);
    assert.equal(JSON.stringify(ed).includes("\"worktree\":false"), true, JSON.stringify(ed));
    // Keep computer awake.
    await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetAwake", { timeout: 15000 });
    assert.equal(await p.locator("#cdSetAwake").isChecked(), false);
    await p.click("#cdSetAwake");
    await p.waitForFunction(() => window.__awake.on === true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (THE WORKTREE SWITCH IN THE NEW TASK'S FORM TOO, the owner 2026-12-15, as the reference app's create form has it: the same
// switch and saved field as the Edit form's, off to start, available for a Git folder.)
test("SC10 browser: the new task's form has the Worktree switch, off to start; on, it is saved with the new task", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const { site15, openSchedule } = await import("./sched-1215-page.mjs");
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site15(browser);
    await openSchedule(p);
    await p.click("#cdLscNew");
    await p.waitForSelector("#cdLscName");
    const folder = await p.$eval("#cdLscFolder", (s) => s.value).catch(() => "");
    if (!folder) { await p.selectOption("#cdLscFolder", { index: 1 }); }
    await p.waitForFunction(() => { const w = document.querySelector("#cdLscWt"); return !!w && !w.disabled; }, null, { timeout: 10000 });
    assert.equal(await p.locator("#cdLscWt").isChecked(), false, "off to start");
    assert.match(await p.textContent("#cdLscWtHint"), /its own isolated Git worktree/);
    if (process.env.SCHED_NEW_SHOT) await p.locator(".cd-sc-form").screenshot({ path: process.env.SCHED_NEW_SHOT });
    await p.check("#cdLscWt");
    await p.fill("#cdLscName", "nightly-tests"); await p.fill("#cdLscPrompt", "Run the tests.");
    await p.click("[data-lsc-fgo]");
    await p.waitForFunction(() => window.__sched.some((x) => x[0] === "create"), null, { timeout: 10000 });
    const made = await p.evaluate(() => window.__sched.find((x) => x[0] === "create")[1]);
    assert.equal(made.worktree, true, JSON.stringify(made));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
