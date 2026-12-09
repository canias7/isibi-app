// THE TASK LIST AND THE SUGGESTION CARD, 2026-12-09 (Claude Code's changelog fixes, checked one by one): a link to a task that
// does not exist is not reported; TaskCompleted hooks see this update's subject and description; TaskGet leaves out completed
// blockers; TaskCreate's result object is { task: { id, subject } }; continue: false from TaskCreated/TaskCompleted is
// ignored; a foreground helper has the chat's task tools and shares its list; a suggestion card waits while the box has text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const K = await import("../container/coder-tasks.mjs");
const H = await import("../container/coder-hooks.mjs");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("T1 a link to a missing task is not reported as added; a real one is", async () => {
  const st = K.emptyTasks();
  K.createTask(st, { subject: "A", description: "a" });
  K.createTask(st, { subject: "B", description: "b" });
  let r = await K.updateTask(st, { taskId: "1", addBlocks: ["9"] });
  assert.deepEqual(r.data.updatedFields, []);
  assert.equal(r.changed, false);
  r = await K.updateTask(st, { taskId: "1", addBlockedBy: ["9"] });
  assert.deepEqual(r.data.updatedFields, []);
  r = await K.updateTask(st, { taskId: "1", addBlocks: ["9", "2"] });
  assert.deepEqual(r.data.updatedFields, ["blocks"]);
  assert.deepEqual(K.findTask(st, "2").blockedBy, ["1"]);
});

test("T2 TaskCompleted hooks see the subject and description the same update gives", async () => {
  const st = K.emptyTasks();
  K.createTask(st, { subject: "Old", description: "old" });
  let seen = null;
  await K.updateTask(st, { taskId: "1", subject: "New", description: "new", status: "completed" }, { beforeComplete: async (t) => { seen = t; return []; } });
  assert.equal(seen.subject, "New");
  assert.equal(seen.description, "new");
  K.createTask(st, { subject: "Keep", description: "k" });
  const r = await K.updateTask(st, { taskId: "2", subject: "Changed", status: "completed" }, { beforeComplete: async () => ["no"] });
  assert.equal(r.data.success, false);
  assert.equal(K.findTask(st, "2").subject, "Keep", "a blocked completion changes nothing");
});

test("T3 TaskGet leaves out completed blockers; TaskCreate's result is { task: { id, subject } }", async () => {
  const st = K.emptyTasks();
  const a = K.createTask(st, { subject: "A", description: "a" });
  K.createTask(st, { subject: "B", description: "b" });
  K.createTask(st, { subject: "C", description: "c" });
  await K.updateTask(st, { taskId: "3", addBlockedBy: ["1", "2"] });
  await K.updateTask(st, { taskId: "1", status: "completed" });
  const t = K.openBlockers(K.findTask(st, "3"), st);
  assert.deepEqual(t.blockedBy, ["2"]);
  assert.deepEqual(K.findTask(st, "3").blockedBy, ["1", "2"], "the stored task keeps its links");
  assert.match(K.getText(t), /Blocked by: #2$/m);
  assert.equal(K.openBlockers(null, st), null);
  assert.deepEqual(K.createdFacts(a), { task: { id: "1", subject: "A" } });
  assert.match(read("container/coder-agent.mjs"), /openBlockers\(findTask\(st, a\.taskId\), st\)/);
});

test("T4 continue: false from TaskCreated or TaskCompleted is ignored; other events still stop", () => {
  const run = (ev) => H.hooksOutcome(ev, [{ hook: { type: "command" }, result: { kind: "ok", json: { continue: false, stopReason: "stop" } } }]);
  for (const ev of ["TaskCreated", "TaskCompleted"]) assert.ok(!run(ev).stop, ev);
  assert.ok(run("Stop").stop);
});

test("T5 a foreground helper has the chat's task tools and shares its list; a background one keeps todo_write; the comment says it is the owner's choice", () => {
  const src = read("container/coder-agent.mjs");
  assert.match(src, /tasksOff: subBg === true \? true : tasksOff/);
  assert.match(src, /tasks: \{ load: tasksNow, save: saveTasks, shared: true \}/);
  assert.match(src, /deps\.tasks\.shared && got && Array\.isArray\(got\.tasks\) \? got : readTasks\(got\)/);
  const tasks = read("container/coder-tasks.mjs");
  assert.match(tasks, /owner's choice \(2026-12-09/);
  assert.doesNotMatch(tasks, /Every Coder chat is a cloud session/);
});

test("T6 malformed stored lists and history read as empty, not a failure", () => {
  assert.deepEqual(K.readTasks({ tasks: [null, 5, { id: "1" }], mark: "x" }), { mark: 0, tasks: [] });
  assert.deepEqual(K.readTasks("junk"), { mark: 0, tasks: [] });
  assert.doesNotThrow(() => K.taskReminderDue([{ role: "user", content: null }, { role: "assistant", content: [1, 2], tool_calls: [null, { function: null }] }, null]));
});

function pluginsUI(boxValue) {
  const listeners = {};
  const box = { value: boxValue };
  const document = { getElementById: (id) => (id === "cdIn" ? box : null), addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter((x) => x !== f); }, querySelectorAll: () => [], querySelector: () => null };
  const window = {};
  vm.runInContext(read("public/coder-plugins.js"), vm.createContext({ window, document, console, setTimeout, clearTimeout }));
  let draws = 0;
  window.CoderPluginsUI.init({ call: async () => null, draw: () => { draws++; }, project: () => null, events: () => [] });
  return { UI: window.CoderPluginsUI, box, listeners, draws: () => draws };
}

test("T7 a suggestion card waits while the box has text, shows once it is sent or cleared, then stays", () => {
  const e = { type: "plugins_suggest", id: "s1", plugins: [{ name: "lint", description: "Lint", installed: false }] };
  const p = pluginsUI("half typed");
  assert.equal(p.UI.cardHTML(e), "", "held while typing");
  p.box.value = "";
  const before = p.draws();
  for (const f of [...(p.listeners.input || [])]) { try { f({ target: p.box }); } catch { /* the page's other listeners */ } }
  assert.ok(p.draws() > before, "drawn again once the box is empty");
  assert.match(p.UI.cardHTML(e), /Suggested plugins/);
  p.box.value = "typing again";
  assert.match(p.UI.cardHTML(e), /Suggested plugins/, "a card already shown stays");
  const g = pluginsUI("x");
  assert.match(g.UI.cardHTML({ type: "guide_shared", url: "https://x", name: "G" }), /Onboarding guide/, "not a suggestion: never held");
  assert.equal(g.UI.cardHTML({ type: "skills_suggest", id: "k", skills: [] }), "");
});
