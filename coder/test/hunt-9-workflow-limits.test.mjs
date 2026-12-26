// A WORKFLOW'S LONG PROMPTS AND ODD RESULTS: an agent gets its whole prompt (it was cut at 20,000 characters, and past
// 30,000 the run never finished), a result that is no JSON says so, and a typed input over 2,000 characters goes whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chat, say, call, sleep } from "./hunt-9-kit.mjs";
import { workflowStepHere, workflowSlashNote } from "../container/coder-agents.mjs";

const M = "export const meta = { name: 'w', description: 'd' }\n";

test("H9-W1 an agent's prompt of any length up to 1,000,000 characters arrives whole; over it, agent() says so", async () => {
  for (const n of [20000, 20001, 30001, 1000000]) {
    const s = await workflowStepHere({ script: M + "return await agent('x'.repeat(" + (n - 3) + ") + 'END')" });
    assert.equal(s.status, "pending"); assert.equal(s.pending[0].prompt.length, n); assert.ok(s.pending[0].prompt.endsWith("END"));
    const d = await workflowStepHere({ script: M + "return await agent('x'.repeat(" + (n - 3) + ") + 'END')", done: [[s.pending[0].key, { ok: "r" }]] });
    assert.equal(d.status, "done", n + ": its answer is found again"); assert.equal(d.result, "r");
  }
  const over = await workflowStepHere({ script: M + "return await agent('x'.repeat(1000001))" });
  assert.match(over.error, /agent\(\) got a prompt of 1000001 characters, more than the 1,000,000/);
});

test("H9-W2 two long prompts alike but for their end are two agents", async () => {
  const s = await workflowStepHere({ script: M + "return await parallel(['a','b'].map((e) => () => agent('x'.repeat(50000) + e)))" });
  assert.equal(new Set(s.pending.map((p) => p.key)).size, 2);
});

test("H9-W3 an empty prompt starts no agent", async () => {
  const s = await workflowStepHere({ script: M + "return await agent('  ')" });
  assert.equal(s.status, "error"); assert.match(s.error, /agent\(\) needs a prompt/);
});

test("H9-W4 a result that can't be JSON says so instead of [object Object]", async () => {
  const s = await workflowStepHere({ script: M + "const a = {}; a.a = a; return a" });
  assert.equal(s.status, "error"); assert.match(s.error, /can't be written as JSON/);
});

test("H9-W5 /<workflow> with a long input: nothing of it is cut", () => {
  const at = "x".repeat(2000), over = "x".repeat(2001);
  assert.ok(workflowSlashNote({ name: "deep-research", args: at, lead: true }).includes(JSON.stringify(at)));
  assert.match(workflowSlashNote({ name: "deep-research", args: over, lead: true }), /passing everything the owner typed after \/deep-research as args, word for word/);
});

test("H9-W6 in a real chat: a 45,000-character prompt reaches the agent whole and the run completes", { timeout: 90000 }, async () => {
  let got = 0, k = 0;
  const o = await chat({ env: { ENABLE_TOOL_SEARCH: "false" }, model: async (req, x) => {
    if (x.sub) { got = Math.max(got, ...req.messages.filter((m) => m.role === "user").map((m) => (String(m.content).match(/x{100,}/) || [""])[0].length)); return say("rep"); }
    if (!k++) return call(["workflow", { script: M + "return await agent('SUB ' + 'x'.repeat(45000))" }]);
    return say("ok");
  } });
  try {
    let text = "";
    await o.turn("go");
    for (let q = 0; q < 40 && !/wf_1<\/task-id>/.test(text); q++) { await sleep(300); const st = await o.turn("news?"); text = JSON.stringify(st.result.messages).replace(/\\n/g, "\n"); }
    assert.match(text, /Workflow wf_1 completed/); assert.equal(got, 45000);
  } finally { await o.end(); }
});
