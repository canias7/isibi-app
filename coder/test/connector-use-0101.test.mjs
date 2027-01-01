// CONNECTORS WHILE THEY ARE USED (audit of 2027-01-01): what an app gives, what its card says and what is sent. The real agent loop and the real page's own
// words, a made-up AI and made-up apps. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCoder, connectorTools } from "../container/coder-agent.mjs";
import { coderSend, wholeLetters } from "../container/coder-model.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";

const obj = (properties = {}, required = []) => ({ type: "object", properties, ...(required.length ? { required } : {}) });
const tool = (app, name, more = {}) => ({ name: "mcp__" + app.toLowerCase() + "__" + name, label: app + ": " + name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, " "), connector: app, server: "s-" + app.toLowerCase(), tool: name, perm: "allow", description: "Does " + name.replace(/_/g, " ") + ".", parameters: obj(), ...more });
const MATE = { system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])) };
const CODER = { github: false, hooks: [], checker: false, rules: null, sessionRules: null };

test("U1 half an emoji from an app, or from a cut through its answer, never reaches the AI's service as half a letter", async () => {
  const half = (body) => /(?<!\\)(?:\\\\)*\\ud[89a-f]../.test(body), T = tool("Docs", "read_page", { readOnly: true, description: "Reads a page. " + "x".repeat(4096 - 15) + "😀 and more." });
  for (const [who, W] of [["Mate", MATE], ["Coder", CODER]]) for (const [what, text, isError] of [["a long answer", "a".repeat(1999) + "😀".repeat(30000), false], ["a long error", "a".repeat(4999) + "😀".repeat(8000) + "b", true], ["the app's own half", "Shortened by the app \ud83d", false]]) {
    const bodies = [], answer = (output) => new Response(JSON.stringify({ status: "completed", output, usage: {} }), { headers: { "content-type": "application/json" } });
    const send = coderSend({ XAI_API_KEY: "made-up" }, { fetchFn: async (url, init) => { bodies.push(String(init.body)); return answer(bodies.length === 1 ? [{ type: "function_call", call_id: "k1", name: T.name, arguments: "{}" }] : [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Read." }] }]); } });
    await runCoder({ send: (q) => send({ ...q, onDelta: undefined, idleMs: 0 }), exec: async () => ({ code: 0, output: "ok" }), emit() {}, mcp: async () => ({ text, isError }) }, { text: "Read my page.", ...W, connectors: connectorTools([T]) });
    assert.ok(bodies.length >= 2 && bodies[1].includes("function_call_output"), who + ", " + what + ": its answer was sent on");
    for (const b of bodies) assert.equal(half(b), false, who + ", " + what);
    assert.ok(isError || what !== "the app's own half" || bodies[1].includes("Shortened by the app \ufffd"));
  }
  // (Whole emoji, and words that only look like one written out, stay as they are.)
  for (const t of ["😀 é 漢", "the text \\ud83d in a program", "C:\\udocs", "\\\\ud83d"]) assert.equal(JSON.parse(wholeLetters(JSON.stringify({ t }))).t, t);
  assert.equal(JSON.parse(wholeLetters(JSON.stringify({ t: "\\\ud83d\ud83d!\ude00" }))).t, "\\\ufffd\ufffd!\ufffd");
});
