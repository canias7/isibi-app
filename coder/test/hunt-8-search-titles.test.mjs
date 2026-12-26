// THE TITLES OF A WEB SEARCH'S LINKS (bug hunt, 2026-12-26): a site a WebFetch rule denies, or asks about, is not opened for its
// title.
import { test } from "node:test";
import assert from "node:assert/strict";
const A = await import("../container/coder-agent.mjs");
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

test("H8-3 a denied or ask-first site is not opened for its title; the others are", async () => {
  const urls = ["https://secret.example/a", "https://ask.example/b", "https://ok.example/c"];
  const FOUND = { message: { role: "assistant", content: "x" }, searches: [{ query: "q", sources: urls }], usage: { in: 1, out: 1, searches: 1 } };
  const opened = [];
  const steps = [say("", [{ id: "w1", type: "function", function: { name: "web_search", arguments: JSON.stringify({ query: "q q" }) } }]), say("Done.")];
  let n = 0;
  await A.runCoder({
    send: async (req) => (req.webSearch ? FOUND : steps[Math.min(n++, 1)]),
    exec: async (x) => { let o = null; try { o = JSON.parse(x.payload || Buffer.from(String(x.command).split(" ").pop(), "base64").toString()); } catch { /* another command */ } if (o && o.tool === "page_titles") { opened.push(...o.args.urls); return { code: 0, output: "{}" }; } return { code: 0, output: "" }; },
    emit() {}, here: () => "/w", root: "/w", chatId: "h83", where: (p) => p, ask: async () => ({ choice: "yes" }),
  }, { text: "q", mode: "default", messages: [], model: "grok-4.7", effort: "low", rules: { allow: ["WebSearch"], ask: ["WebFetch(domain:ask.example)"], deny: ["WebFetch(domain:secret.example)"] } });
  assert.deepEqual(opened, ["https://ok.example/c"]);
});
