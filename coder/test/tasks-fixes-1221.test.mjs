// THE TASK LIST'S FINDINGS TL1 TO TL7 FIXED (2026-12-21; docs/tool-by-tool.md section 12). Each as Claude Code does it:
// TL1 a link to a task that doesn't exist is not reported (2.1.335); TL2 task_get leaves out a completed blocker (2.1.332);
// TL3 the TaskCompleted hook sees the update's new fields (2.1.334); TL4 the chat and its helpers share one list, read fresh
// at each call; TL5 a foreground helper of a chat with the task tools is not also offered todo_write; TL6 the page gets every
// task; TL7 the page is told which tasks are blocked, and marks them; OT1 (the owner's call) loops are refused. The whole runner
// is tried in tasks-limits-1221.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as K from "../container/coder-tasks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(HERE, "..", f), "utf8");

test("TL1 a dependency on a task that doesn't exist is not reported as added; one real link among them is", async () => {
  const st = K.emptyTasks();
  K.createTask(st, { subject: "A", description: "a" });
  K.createTask(st, { subject: "B", description: "b" });
  let r = await K.updateTask(st, { taskId: "2", addBlockedBy: ["99"] });
  assert.equal(K.updateText(r.data), "Updated task #2 ");
  assert.equal(r.changed, false);
  assert.deepEqual(K.findTask(st, "2").blockedBy, []);
  r = await K.updateTask(st, { taskId: "1", addBlocks: ["42"] });
  assert.deepEqual(r.data.updatedFields, []);
  r = await K.updateTask(st, { taskId: "2", addBlockedBy: ["99", "1"], subject: "B2" });
  assert.deepEqual(r.data.updatedFields, ["subject", "blockedBy"]);
  assert.deepEqual([K.findTask(st, "1").blocks, K.findTask(st, "2").blockedBy], [["2"], ["1"]]);
});

test("TL2 task_get leaves out a completed blocker, and keeps an open one", async () => {
  const st = K.emptyTasks();
  for (const n of ["A", "B", "C"]) K.createTask(st, { subject: n, description: n });
  await K.updateTask(st, { taskId: "3", addBlockedBy: ["1", "2"] });
  assert.match(K.getText(K.findTask(st, "3"), st), /\nBlocked by: #1, #2$/);
  await K.updateTask(st, { taskId: "1", status: "completed" });
  assert.match(K.getText(K.findTask(st, "3"), st), /\nBlocked by: #2$/);
  assert.deepEqual(K.getFacts(K.findTask(st, "3"), st).task.blockedBy, ["2"]);
  await K.updateTask(st, { taskId: "2", status: "completed" });
  assert.doesNotMatch(K.getText(K.findTask(st, "3"), st), /Blocked by/);
  assert.match(K.getText(K.findTask(st, "1"), st), /\nBlocks: #3$/, "what it blocks still shows");
});

test("TL3 the TaskCompleted hook is given the subject and description the same update sets; a blocked update changes nothing", async () => {
  const st = K.emptyTasks();
  K.createTask(st, { subject: "Old", description: "old d" });
  let seen = null;
  let r = await K.updateTask(st, { taskId: "1", status: "completed", subject: "KEEPOPEN", description: "new d" }, { beforeComplete: async (t) => { seen = { s: t.subject, d: t.description }; return /KEEPOPEN/.test(t.subject) ? ["no"] : []; } });
  assert.deepEqual(seen, { s: "KEEPOPEN", d: "new d" });
  assert.equal(r.data.success, false);
  assert.deepEqual([K.findTask(st, "1").subject, K.findTask(st, "1").status], ["Old", "pending"]);
  r = await K.updateTask(st, { taskId: "1", status: "completed", subject: "Fine" }, { beforeComplete: async (t) => { seen = t.subject; return []; } });
  assert.equal(seen, "Fine");
  assert.deepEqual(r.data.updatedFields, ["subject", "status"]);
  assert.equal(K.findTask(st, "1").status, "completed");
});

test("TL4 one list for the chat and its helpers: each call reads it fresh, ids never collide, nothing is written over", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tl4-"));
  try {
    const store = K.taskStore(join(dir, "chat.tasks.json"));
    const chat = K.sharedTaskList(store), helper = K.sharedTaskList(store);
    const make = (list, subject) => list.run(async (st, save) => { const t = K.createTask(st, { subject, description: "x" }); await save(); return t.id; });
    assert.equal(await make(chat, "Main"), "1");
    assert.equal(await make(helper, "From helper"), "2");
    assert.deepEqual(await chat.run(async (st) => K.listText(K.listTasks(st))), "#1 [pending] Main\n#2 [pending] From helper");
    assert.equal(await make(chat, "After"), "3");
    assert.deepEqual((await store.load()).tasks.map((t) => t.subject), ["Main", "From helper", "After"]);
    // 60 calls at once, from both: each its own id, all kept.
    const ids = await Promise.all(Array.from({ length: 60 }, (_, k) => make(k % 2 ? chat : helper, "P" + k)));
    assert.equal(new Set(ids).size, 60);
    assert.equal((await store.load()).tasks.length, 63);
    // Another chat on the same named list (another store, the same file) sees them too.
    const other = K.sharedTaskList(K.taskStore(join(dir, "chat.tasks.json")));
    assert.equal(await make(other, "Elsewhere"), "64");
    assert.equal(await chat.run(async (st) => st.tasks.length), 64);
    // A save that fails keeps the list in memory for everyone on the store.
    let fail = true;
    const flaky = { load: async () => null, save: async () => { if (fail) throw new Error("disk full"); } };
    const a = K.sharedTaskList(flaky), b = K.sharedTaskList(flaky);
    await make(a, "Kept");
    assert.equal(await make(b, "Next"), "2");
    fail = false;
    // With no store, one run keeps its own list.
    const own = K.sharedTaskList(null);
    assert.equal(await make(own, "x"), "1");
    assert.equal(await make(own, "y"), "2");
    assert.equal(await make(K.sharedTaskList(null), "z"), "1");
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // The agent loop uses it: no per-run copy of the list is left.
  const agent = read("container/coder-agent.mjs");
  assert.match(agent, /const taskList = sharedTaskList\(deps\.tasks \|\| null\);/);
  assert.doesNotMatch(agent, /tasksNow|taskState/);
});

test("TL5 a foreground helper of a chat with the task tools is not offered todo_write; a background one, or one of a chat with todo_write, keeps it", () => {
  const agent = read("container/coder-agent.mjs");
  assert.match(agent, /\(t\.function\.name === "todo_write" && subBg === false && !todosOn\)/);
});

test("TL6 the page gets every task and every todo (no cap); TL7 each blocked task carries its open blockers", () => {
  const st = K.emptyTasks();
  for (let k = 1; k <= 141; k++) K.createTask(st, { subject: "T" + k, description: "d" });
  st.tasks[0].status = "completed"; st.tasks[1].status = "completed"; st.tasks[2].status = "completed";
  const items = K.pageItems(st);
  assert.equal(items.length, 141);
  assert.equal(items.filter((x) => x.status === "done").length, 3);
  assert.equal(items[140].text, "T141");
  assert.equal(K.todoItems(Array.from({ length: 150 }, (_, k) => ({ content: "I" + k, status: "pending", activeForm: "Doing" }))).length, 150);
  // TL7: blockers that are not completed; none on a completed task; gone once they complete.
  const s2 = K.emptyTasks();
  for (const n of ["A", "B", "C"]) K.createTask(s2, { subject: n, description: n });
  K.findTask(s2, "3").blockedBy = ["1", "2"]; K.findTask(s2, "1").blocks = ["3"]; K.findTask(s2, "2").blocks = ["3"];
  assert.deepEqual(K.pageItems(s2).map((x) => x.blockedBy || null), [null, null, ["1", "2"]]);
  K.findTask(s2, "1").status = "completed";
  assert.deepEqual(K.pageItems(s2)[2].blockedBy, ["2"]);
  K.findTask(s2, "2").status = "completed";
  assert.equal(K.pageItems(s2)[2].blockedBy, undefined);
  K.findTask(s2, "3").status = "completed"; K.findTask(s2, "2").status = "pending";
  assert.equal(K.pageItems(s2)[2].blockedBy, undefined, "a completed task is never marked");
});

test("TL7 the page marks a blocked task, in the list and in /todos", () => {
  const ui = read("public/coder.js");
  const bStart = ui.indexOf("  function todoBlockers(x) {");
  const todoBlockers = new Function("return " + ui.slice(bStart, ui.indexOf("\n", bStart)).trim())();
  assert.equal(todoBlockers({ status: "pending", blockedBy: ["1", "3"] }), "#1, #3");
  assert.equal(todoBlockers({ status: "done", blockedBy: ["1"] }), "");
  assert.equal(todoBlockers({ status: "pending" }), "");
  const tStart = ui.indexOf("  function todosText(events) {");
  const todosText = new Function("TODO_MARK", "todoBlockers", "return " + ui.slice(tStart, ui.indexOf("\n  }\n", tStart) + 4).trim())({ done: "[x]", in_progress: "[~]", pending: "[ ]" }, todoBlockers);
  assert.equal(todosText([{ type: "todo", items: [{ text: "A", status: "done" }, { text: "B", status: "pending", blockedBy: ["1"] }] }]), "Tasks · 1/2 done\n[x] A\n[ ] B \u203a blocked by #1");
  // Floating, as everything in the chat: no box, no border, no background on the mark.
  const css = read("public/coder.css");
  assert.match(css, /\n\.cd-todo-b\{color:#6c6c6c;font-weight:400\}\n/);
  assert.match(read("public/coder-dark.css"), /\.cd-todo-b \{ color: #9d9d9d \}/);
});

test("OT1 dependency loops are refused and change nothing: a task waiting on itself, a pair, a loop of three; a chain is fine", async () => {
  const st = K.emptyTasks();
  for (const n of ["A", "B", "C", "D"]) K.createTask(st, { subject: n, description: n });
  const u = async (i, o) => K.updateText((await K.updateTask(st, i, o)).data);
  const links = () => JSON.stringify(st.tasks.map((t) => [t.id, t.blocks, t.blockedBy]));
  // Itself, either way round.
  let before = links();
  assert.equal(await u({ taskId: "3", addBlocks: ["3"] }), "Task #3 can't wait on itself: it could never start.");
  assert.equal(await u({ taskId: "3", addBlockedBy: ["3"], subject: "C2" }), "Task #3 can't wait on itself: it could never start.");
  assert.equal(links(), before);
  assert.equal(K.findTask(st, "3").subject, "C", "nothing else in the update is applied");
  // A chain 2 → 3 → 4 is fine.
  assert.equal(await u({ taskId: "3", addBlockedBy: ["2"] }), "Updated task #3 blockedBy");
  assert.equal(await u({ taskId: "3", addBlocks: ["4"] }), "Updated task #3 blocks");
  // A pair.
  before = links();
  assert.equal(await u({ taskId: "2", addBlockedBy: ["3"] }), "Task #2 can't wait on #3: #3 already waits on #2, so neither could start.");
  assert.equal(await u({ taskId: "3", addBlocks: ["2"] }), "Task #2 can't wait on #3: #3 already waits on #2, so neither could start.");
  // A loop of three, 2 → 3 → 4 → 2.
  assert.equal(await u({ taskId: "4", addBlocks: ["2"] }), "Task #2 can't wait on #4: #4 already waits on #2 (through #3), so none of them could start.");
  assert.equal(links(), before);
  // Several links in one call: the loop they would make together is refused, all of them with it.
  assert.equal(await u({ taskId: "1", addBlocks: ["2"], addBlockedBy: ["4"] }), "Task #1 can't wait on #4: #4 already waits on #1 (through #3, #2), so none of them could start.");
  assert.equal(links(), before);
  // No hook is asked about a refused update.
  let asked = false;
  assert.match(await u({ taskId: "2", status: "completed", addBlockedBy: ["4"] }, { beforeComplete: async () => { asked = true; return []; } }), /can't wait on #4/);
  assert.equal(asked, false);
  assert.equal(K.findTask(st, "2").status, "pending");
  // A task not on the list is no link, so no loop; a fine link still goes in; deleting is never refused.
  assert.equal(await u({ taskId: "1", addBlocks: ["2", "99"] }), "Updated task #1 blocks");
  assert.equal(await u({ taskId: "4", status: "deleted", addBlocks: ["2"] }), "Updated task #4 deleted");
});
