// THE RECORD THE TOOL LINE IS DRAWN FROM (2026-12-30): every call is one step with one end, however it ended. The model is a
// stand-in: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { capStep } from "../container/coder-checks.mjs";
import { stepInput } from "../container/coder-agent.mjs";
import { hideIn } from "../src/coder-routes.mjs";
import { runSteps, wrongSteps, call } from "./fixtures/step-kit.mjs";

const HELPER = { tools: [{ type: "function", function: { name: "bash", description: "Run", parameters: { type: "object", properties: { command: { type: "string" } } } } }, { type: "function", function: { name: "read", description: "Read", parameters: { type: "object", properties: { path: { type: "string" } } } } }], system: "You help.", asHelper: true, mode: undefined, rules: undefined };

test("SR1 a Stop while a helper's or a Mate's step runs: the step is closed as stopped, before the chat says it stopped", async () => {
  let stop = false;
  const r = await runSteps([[call("read", { path: "a.js" }, "c1"), call("read", { path: "b.js" }, "c2")]], { opts: HELPER, deps: { stopped: async () => stop, exec: async () => { stop = true; return { code: 0, output: "x" }; } } });
  assert.deepEqual(wrongSteps(r.evs), []);
  const last = r.results.at(-1);
  assert.equal(last.code, -1);
  assert.equal(r.out.status, "stopped");
  assert.match(last.output, /\(stopped by the owner while it ran\)$/);
  assert.ok(r.evs.indexOf(last) < r.evs.findIndex((e) => e.type === "stopped"));
});

test("SR2 out of time in the middle of a step: the step says so", async () => {
  let t = 1_000_000;
  const r = await runSteps([[call("read", { path: "a.js" }, "c1"), call("bash", { command: "true" }, "c2")]], { opts: { ...HELPER, maxMs: 60_000 }, deps: { now: () => t, exec: async () => { t += 120_000; return { code: 0, output: "x" }; } } });
  assert.deepEqual(wrongSteps(r.evs), []);
  assert.equal(r.results[0].output, "x", "the one that finished keeps its own end");
  assert.deepEqual([r.results[1].code, r.results[1].output], [-1, "(stopped: Coder ran out of time while it ran)"]);
});

test("SR3 a helper the safety check refused has its step, so its refusal shows", async () => {
  const C = await import("../container/coder-checker.mjs");
  C.setCheckerLocal(true);
  const block = (req) => (/^You are the safety checker/.test(String(req.messages[0] && req.messages[0].content)) ? { message: { role: "assistant", content: '{"decision":"block","rule":"Mass Delete","reason":"it empties the folder"}' }, usage: { in: 1, out: 1 } } : null);
  let n = 0;
  const main = [{ message: { role: "assistant", content: "", tool_calls: [call("agent", { description: "Empty the folder", prompt: "Delete it all", subagent_type: "general-purpose" }, "a1")] }, usage: {} }, { message: { role: "assistant", content: "Not done." }, usage: {} }];
  const r = await runSteps([], { deps: { send: async (req) => block(req) || main[Math.min(n++, 1)] }, opts: { local: true, checker: true } });
  assert.deepEqual(wrongSteps(r.evs), []);
  assert.deepEqual([r.steps[0].tool, r.steps[0].command, r.results[0].code, r.results[0].ran], ["agent", "Empty the folder", -1, false]);
  assert.match(r.results[0].output, /^Blocked by the safety check/);
});

const SECRET = "zz-made-up-0123456789-value";
test("SR4 a hidden value is taken out of every word of a saved step: its input, label, tasks and files, not only its command", () => {
  const evs = hideIn([
    { type: "bash", id: "a", tool: "connector", at: 5, command: "Send " + SECRET, desc: SECRET, input: JSON.stringify({ to: SECRET, deep: [{ a: "x " + SECRET }] }), tasks: [{ name: "n", task: "use " + SECRET }] },
    { type: "result", id: "a", code: 1, output: "error: " + SECRET, label: "Sent " + SECRET, change: { lines: ["+K=" + SECRET] } },
  ], [SECRET]);
  assert.ok(!JSON.stringify(evs).includes(SECRET), JSON.stringify(evs));
  assert.deepEqual([evs[0].id, evs[0].at, evs[0].tool, evs[1].code], ["a", 5, "connector", 1]);
});
test("SR5 the value as JSON writes it, broken over lines, line by line, and the piece of it left at a cut, are hidden too", () => {
  const quoted = 'pa"ss\\word-0123456789', key = "-----BEGIN MADE UP-----\nABCDEFGHIJKLMNOP1234\nQRSTUVWXYZabcdef5678\n-----END-----";
  const evs = hideIn([
    { type: "bash", id: "a", input: JSON.stringify({ p: quoted }) },
    { type: "result", id: "a", code: 0, output: "it is " + SECRET.slice(0, 9) + "\n" + SECRET.slice(9) },
    { type: "result", id: "b", code: 0, output: "x", change: { lines: key.split("\n").map((l) => "+" + l) } },
    { type: "result", id: "c", code: 0, output: "y".repeat(200) + SECRET.slice(0, 15) + "\n… [900 characters not shown] …\n" + SECRET.slice(-12) + " end " + "y".repeat(100) },
    { type: "result", id: "d", code: 0, output: "y".repeat(200) + SECRET.slice(0, 20) },
  ], [SECRET, quoted, key]);
  const all = JSON.stringify(evs);
  assert.ok(!all.includes("0123456789"), all);
  assert.ok(!/ABCDEFGH|QRSTUV/.test(all));
  assert.ok(!all.includes(SECRET.slice(0, 9)) && !all.includes(SECRET.slice(-12)), all);
  assert.match(evs[3].output, /\[hidden\]\n… \[900 characters not shown\] …\n\[hidden\] end /);
});
test("SR6 a long answer or input says that it was cut, and JSON stays JSON the page can read", () => {
  const page = JSON.parse(capStep(JSON.stringify({ text: "a".repeat(9000), title: "Plan" })));
  assert.equal(page.title, "Plan");
  assert.match(page.text, /^a+… \[\d+ characters not shown\]$/);
  const list = capStep(JSON.stringify({ items: Array.from({ length: 900 }, (_, i) => ({ name: "row " + i })) }));
  assert.ok(list.length <= 4000 && /\n… \[\d+ characters not shown\]$/.test(list));
  const words = capStep("start " + "\u{1F600}".repeat(4000) + " the end");
  assert.ok(words.length <= 4000 && words.isWellFormed() && words.startsWith("start ") && words.endsWith(" the end"));
  assert.match(words, /\n… \[\d+ characters not shown\] …\n/);
  assert.equal(capStep("short"), "short");
  assert.equal(JSON.parse(stepInput({ content: "b".repeat(9000), title: "T" }).input).title, "T");
});

const SHOP = [{ name: "mcp__shop__buy", label: "Shop: Buy", connector: "Shop", perm: "ask", description: "Buy", parameters: { type: "object", properties: {} } }];
test("SR7 a call that breaks inside has its end, a failure; a connector nobody could be asked about has its step; one the rules refuse is named as people know it", async () => {
  const go = (more) => runSteps([[call("mcp__shop__buy", { item: "tea" }, "c1")], "Done."], more);
  let r = await go({ answer: async () => ({ choice: "yes" }), deps: { mcp: async () => undefined }, opts: { mode: "default", connectors: SHOP } });
  assert.deepEqual(wrongSteps(r.evs), []);
  assert.equal(r.results[0].code, 1);
  assert.match(r.results[0].output, /^error: this call failed/);
  r = await go({ deps: { mcp: async () => ({ text: "ok" }) }, opts: { mode: "default", connectors: SHOP } });
  assert.deepEqual(wrongSteps(r.evs), []);
  assert.deepEqual([r.steps[0].command, r.results[0].code, r.results[0].ran, r.results[0].output], ["Shop: Buy", -1, false, "Not run: this needs your OK, and no one was here to give it."]);
  r = await go({ deps: { mcp: async () => ({ text: "ok" }) }, opts: { mode: "default", connectors: SHOP, rules: { allow: [], ask: [], deny: ["mcp__shop__buy"] } } });
  const note = r.evs.find((e) => e.type === "note" && e.warn).text;
  assert.equal(note, "Permission to use Shop: Buy has been denied.");
});

test("SR8 a chat on a Windows computer: PowerShell's steps have one end each, ok, failed, broken inside, refused by a rule and declined; Windows paths and line ends are kept as they came", async () => {
  const { fakeParse } = await import("./ps-fake.mjs");
  const go = (o = {}) => runSteps([[call("powershell", { command: "Get-ChildItem C:\\Users\\sam\\shop", description: "List" }, "p1")], "Done."], { ...o, deps: { psParse: async (c) => fakeParse(c), ...o.deps }, opts: { powershell: { bypass: true }, mode: "bypassPermissions", ...o.opts } });
  const end = (r) => { assert.deepEqual(wrongSteps(r.evs), []); assert.equal(r.steps.length, 1); return [r.results[0].code, r.results[0].ran === false]; };
  let r = await go({ deps: { exec: async () => ({ code: 0, output: "a.txt\r\nC:\\Users\\sam\\shop\\b.txt\r\n" }) } });
  assert.deepEqual(end(r), [0, false]); assert.match(r.results[0].output, /^a\.txt\r?\nC:\\Users\\sam\\shop\\b\.txt/); assert.equal(r.steps[0].command, "Get-ChildItem C:\\Users\\sam\\shop");
  assert.deepEqual(end(await go({ deps: { exec: async () => ({ code: 5, output: "no\r\n" }) } })), [5, false]);
  assert.deepEqual(end(await go({ deps: { exec: async () => { throw new TypeError("x"); } } })), [-1, false]);
  assert.deepEqual(end(await go({ opts: { rules: { allow: [], ask: [], deny: ["PowerShell"] } } })), [-1, true]);
  assert.deepEqual(end(await go({ answer: async () => ({ choice: "no" }), opts: { mode: "default", rules: { allow: [], ask: ["PowerShell"], deny: [] } } })), [-1, true]);
});

test("SR9 a review of a long change shows its start and its end, and says what is between is not shown", async () => {
  const diff = "diff --git a/a.js b/a.js\n" + "+ line\n".repeat(3000) + "+ the last line";
  const r = await runSteps([[call("review", { kind: "code" }, "v1")], "Done."], { deps: { exec: async () => ({ code: 0, output: diff }) } });
  assert.deepEqual(wrongSteps(r.evs), []);
  assert.match(r.results[0].output, /^diff --git a\/a\.js[\s\S]+… \[\d+ characters not shown\] …\n[\s\S]+\+ the last line$/);
});

test("SR10 a schedule the safety check refused has its step too, with the refusal under it", async () => {
  const C = await import("../container/coder-checker.mjs");
  C.setCheckerLocal(true);
  const T = await import("../container/coder-toolchoices.mjs"), rules = T.applyToolChoices({ allow: [], ask: [], deny: [] }, T.startingChoices(), { starting: false });
  for (const [name, args, verb] of [["cron_create", { cron: "13 11 * * *", prompt: "clean the folder" }, "Scheduled a prompt"], ["schedule_wakeup", { delaySeconds: 600, reason: "look", prompt: "clean the folder" }, "Scheduled a wake-up"], ["create_scheduled_task", { taskId: "clean-up", description: "Clean", prompt: "clean the folder", cronExpression: "0 9 * * *" }, "Created a scheduled task"]]) {
    let n = 0;
    const send = async (req) => (/^You are the safety checker/.test(String(req.messages[0] && req.messages[0].content)) ? { message: { role: "assistant", content: '{"decision":"block","rule":"Mass Delete","reason":"it empties the folder"}' }, usage: { in: 1, out: 1 } } : { message: n++ ? { role: "assistant", content: "Not done." } : { role: "assistant", content: "", tool_calls: [call(name, args, "a1")] }, usage: {} });
    const r = await runSteps([], { answer: async () => ({ choice: "no" }), deps: { send, chats: { sched: async () => ({ ok: true }) } }, opts: { rules, local: { folder: "/home/dev/shop", computer: "Studio" }, checker: true, checkWhere: { key: "sr10-" + name } } });
    assert.deepEqual(wrongSteps(r.evs), [], name);
    assert.deepEqual([r.steps.length, r.steps[0].tool, r.steps[0].verb, r.results[0].code, r.results[0].ran], [1, "schedule", verb, -1, false], name);
    assert.match(r.steps[0].command, name === "create_scheduled_task" ? /^clean-up$/ : /^clean the folder$/); assert.match(r.results[0].output, /^Blocked by the safety check/);
  }
});
