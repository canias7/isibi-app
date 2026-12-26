// STOP, wherever the turn is (the real local runner, no AI): while a helper thinks, while a summary is written; and a
// background helper still out when a turn ends on the AI's error is still told to the chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chat, say, call, sleep } from "./hunt-9-kit.mjs";

const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(40); } return false; };

test("H9-S1 Stop while a helper the chat waits for is thinking ends the turn at once", { timeout: 90000 }, async () => {
  let k = 0, thinking = false, later = null;
  const o = await chat({ model: async (req, x) => { if (x.sub) { thinking = true; await new Promise((ok) => { later = ok; }); return say("late"); } return k++ ? say("ok") : call(["agent", { description: "d", prompt: "p", run_in_background: false }, "h1"]); } });
  try {
    await o.start("go");
    assert.ok(await until(() => thinking));
    await o.post("/stop");
    const st = await o.wait(null, 20000);
    assert.ok(st.result, "the turn ended while the helper's answer had not come");
    assert.equal(st.result.status, "stopped");
    assert.equal(st.result.messages.filter((m) => m.role === "tool" && m.tool_call_id === "h1").length, 1);
    assert.equal((await o.turn("again")).result.status, "done");
  } finally { if (later) later(); await o.end(); }
});

test("H9-S2 Stop while /compact writes its summary: no summary, the conversation as it was", { timeout: 90000 }, async () => {
  let writing = false, later = null;
  const o = await chat({ model: async (req) => { if (/summary/i.test(String(req.messages.at(-1).content)) && req.messages.length > 4) { writing = true; await new Promise((ok) => { later = ok; }); return say("<summary>SUM</summary>"); } return say("ok"); } });
  try {
    o.messages = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }, { role: "assistant", content: "d" }];
    await o.start("/compact", { compact: { focus: "", label: "/compact" } });
    assert.ok(await until(() => writing));
    await o.post("/stop");
    const st = await o.wait(null, 20000);
    assert.ok(st.result, "the turn ended while the summary had not come");
    assert.equal(st.result.status, "stopped");
    assert.equal(st.result.compact.done, false);
    assert.deepEqual(st.result.messages.filter((m) => !m.appNote).map((m) => m.content).slice(0, 4), ["a", "b", "c", "d"]);
    assert.ok(st.events.some((e) => e.type === "stopped"));
  } finally { if (later) later(); await o.end(); }
});

test("H9-S3 a turn that ends on the AI's error: its background helper's report still reaches the chat", { timeout: 90000 }, async () => {
  let k = 0;
  const o = await chat({ model: async (req, x) => { if (x.sub) { await sleep(500); return say("HELPER-REPORT"); } k++; if (k === 1) return call(["agent", { description: "d", prompt: "p", run_in_background: true }]); if (k === 2) throw new Error("400 bad request"); return say("ok"); } });
  try {
    const st = await o.turn("go");
    assert.equal(st.result.status, "send");
    assert.ok(await until(async () => (await o.r.call("GET", "/bgstate?project=" + o.project)).body.untold === 1), "the machine followed the helper to its end");
    o.reqs.length = 0;
    await o.turn("and now?");
    assert.match(JSON.stringify(o.reqs[0].messages), /HELPER-REPORT/);
  } finally { await o.end(); }
});
