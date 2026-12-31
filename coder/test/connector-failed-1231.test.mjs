// A STEP THE APP ITSELF SAYS FAILED (2026-12-31; MCP's isError): the AI is told so when the app's own words don't say it, in Coder's chats and a Mate's.
import test from "node:test";
import assert from "node:assert/strict";
import * as A from "../container/coder-agent.mjs";
import * as G from "../container/gloopy-agent.mjs";

const words = (t) => ({ message: { role: "assistant", content: t }, usage: {} });
const call = () => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "k1", type: "function", function: { name: "mcp__shop__cancel", arguments: "{}" } }] }, usage: {} });
/** One turn that calls the app once: what the AI was told, and what the chat shows. */
async function turn(answer, mate) {
  const events = [], tool = { name: "mcp__shop__cancel", label: "Shop: Cancel order", description: "Cancels", parameters: { type: "object", properties: {} }, readOnly: false, perm: "allow", server: "c1", connector: "Shop" }; let n = 0;
  const r = await A.runCoder({ send: async (q) => (!(q.tools || []).length ? words('{"decision":"allow","kind":"none","why":""}') : n++ ? words("ok") : call()), exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), ask: async () => ({ choice: "yes" }), mcp: async () => answer, toolSearch: "false" },
    { text: "Cancel order 17", connectors: [tool], rules: null, sessionRules: null, hooks: [], nudges: false, github: false, checker: false, ...(mate ? { system: G.GLOOPY_SYSTEM, tools: G.GLOOPY_TOOLS, who: "Mate", permissions: { delete: "allow", buy: "allow" } } : { mode: "bypassPermissions" }) });
  return { told: String(r.messages.find((m) => m.role === "tool").content), shown: events.find((e) => e.type === "result") };
}
const NOTE = /The connector marked this answer as an error: the call failed/;

test("a call the app marks as failed is told as failed when its own words don't say so", async () => {
  for (const mate of [false, true]) for (const [text, isError, note] of [["(no output)", true, true], ["Order 17, Ana, 2 tickets", true, true], ["error: no such order", true, false], ["Error executing tool cancel", true, false], ["not done: the owner said no", true, false], ["Order 17 cancelled", false, false], ["(no output)", false, false]]) {
    const { told, shown } = await turn({ text, isError }, mate);
    assert.equal(NOTE.test(told), note, text + " " + isError + " " + mate); assert.ok(told.endsWith(text), told); assert.equal(shown.code, isError ? 1 : 0); assert.equal(shown.output, text);
  }
});
