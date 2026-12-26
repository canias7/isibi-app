// /goal CHANGED WHILE ITS TURN RUNS: replaced, cleared or stopped, the running turn goes by the goal as it is now, and a
// verdict on an old goal never touches the new one. The real local runner; the model is scripted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chat, say, sleep } from "./hunt-9-kit.mjs";
import { goalAfter } from "../container/coder-goal.mjs";

const judged = (req) => /You judge whether an AI/.test(String(req.messages[0].content));
const goals = (st) => st.events.filter((e) => e.type === "goal").map((e) => e.state + ":" + e.condition);

test("H9-G1 a verdict on a goal replaced since leaves the new goal as it is", () => {
  const goal = { condition: "new", at: 20, turns: 0, tokens: 0, reason: "" };
  assert.deepEqual(goalAfter(goal, { state: "met", at: 10, turns: 1, tokens: 5 }), {});
  assert.equal(goalAfter(goal, { state: "met", at: 20, turns: 1, tokens: 5 }).goal, null);
  assert.equal(goalAfter(goal, { state: "met", turns: 1, tokens: 5 }).goal, null, "a turn that did not say which: as before");
});

test("H9-G2 the desktop app's store too", () => {
  const src = readFileSync(new URL("../desktop/chat-store.js", import.meta.url), "utf8");
  const fn = new Function(src.slice(src.indexOf("function goalAfter("), src.indexOf("const firstTitle =")) + "return goalAfter;")();
  assert.deepEqual(fn({ condition: "new", at: 20 }, { state: "met", at: 10 }, 30), {});
  assert.equal(fn({ condition: "new", at: 20 }, { state: "met", at: 20 }, 30).goal, null);
});

test("H9-G3 a goal cleared while the turn runs is not worked on any more", { timeout: 60000 }, async () => {
  let checks = 0;
  const o = await chat({ model: async (req) => { if (judged(req)) { checks++; return say('{"ok":false,"reason":"not yet"}'); } await sleep(700); return say("Working."); } });
  try {
    await o.start("go", { goal: { condition: "tests pass", at: 5 } });
    await sleep(250);
    assert.equal((await o.post("/rules", { goal: null })).ok, true);
    const st = await o.wait();
    assert.equal(st.result.status, "done"); assert.equal(checks, 0); assert.equal(st.result.goal, undefined);
  } finally { await o.end(); }
});

test("H9-G4 a goal replaced while it is being checked: the new one is checked, and the result says which", { timeout: 60000 }, async () => {
  const asked = [];
  const o = await chat({ model: async (req) => { if (judged(req)) { asked.push(/condition:\n(.*)/.exec(req.messages[1].content)[1]); await sleep(600); return say('{"ok":true,"reason":"yes"}'); } return say("Working."); } });
  try {
    await o.start("go", { goal: { condition: "old", at: 5 } });
    for (let k = 0; k < 100 && !asked.length; k++) await sleep(30);
    assert.equal((await o.post("/rules", { goal: { condition: "new", at: 9 } })).ok, true);
    const st = await o.wait();
    assert.deepEqual(asked, ["old", "new"]); assert.deepEqual(goals(st), ["met:new"]);
    assert.equal(st.result.goal.at, 9); assert.equal(st.result.goal.turns, 1);
    assert.equal((await o.post("/rules", { goal: null })).notRunning, true);
  } finally { await o.end(); }
});

test("H9-G5 Stop while the goal is being checked stops at once, the answer kept", { timeout: 60000 }, async () => {
  let checking = false;
  const o = await chat({ model: async (req) => { if (judged(req)) { checking = true; await sleep(8000); return say('{"ok":false,"reason":"no"}'); } return say("First part."); } });
  try {
    await o.start("go", { goal: { condition: "old", at: 5 } });
    for (let k = 0; k < 100 && !checking; k++) await sleep(30);
    const t = Date.now(); await o.post("/stop");
    const st = await o.wait();
    assert.ok(Date.now() - t < 4000, "took " + (Date.now() - t)); assert.equal(st.result.status, "stopped");
    assert.deepEqual(goals(st), []); assert.ok(st.events.some((e) => e.type === "text" && e.text === "First part."));
  } finally { await o.end(); }
});

test("H9-G6 the page tells a running local chat's turn of its new goal, and only then", async () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const at = src.indexOf("  async function goalAsk("), fn = src.slice(at, src.indexOf("\n  }\n", at) + 4);
  const told = [], go = (LT, goal) => new Function("call", "LT", "S", "ltCall", fn + "return goalAsk;")(async () => ({ status: 200, data: { project: { goal } } }), LT, {}, async (...a) => { told.push(a); });
  await go(new Map([["local-a", 1]]), { condition: "c", at: 7, turns: 0 })("local-a", { condition: "c" });
  await go(new Map([["local-a", 1]]), null)("local-a", { clear: true });
  await go(new Map(), null)("local-a", { clear: true });
  assert.deepEqual(told, [["local-a", "POST", "/rules", { goal: { condition: "c", at: 7 } }], ["local-a", "POST", "/rules", { goal: null }]]);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.equal((routes.match(/post\("\/rules", \{ project: id, goal: /g) || []).length, 2, "a cloud chat's machine too");
});
