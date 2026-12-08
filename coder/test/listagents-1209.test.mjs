// list_agents, 2026-12-09: the first line names the caller ("you"), and long lists come in pages (Claude Code's ListAgents).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "../container/coder-agents.mjs";

const kitWith = (n, extra = {}) => {
  const said = [];
  const agents = new Map();
  for (let i = 1; i <= n; i++) agents.set("a" + i, { id: "a" + i, name: i === 1 ? "scout" : "", type: "general-purpose", status: "done", description: "task " + i });
  return { said, k: { emit: () => {}, reply: (t) => said.push(t), budget: A.subagentBudget({ atOnce: 2, total: 9 }), agents, runs: new Map(), customAgents: async () => [], ...extra } };
};
const list = async (kit, args = {}) => { await A.agentToolCall({ id: "l", name: "list_agents", args }, kit.k); return kit.said.at(-1); };

test("in the main chat the first line is main (you)", async () => {
  const out = await list(kitWith(1));
  assert.equal(out.split("\n")[0], "- main (you)");
  assert.doesNotMatch(out, /this chat: you/);
  assert.match(out, /- a1 \(scout\) · general-purpose · done · task 1/);
});

test("in a subagent its own row is marked (you) and main is the chat that started it", async () => {
  const out = await list(kitWith(0, { isSub: true, self: { id: "agent-7", type: "Explore" } }));
  const l = out.split("\n");
  assert.equal(l[0], "- agent-7 (you) · Explore · running");
  assert.equal(l[1], "- main (the chat that started you)");
  assert.doesNotMatch(out, /main \(you\)/);
  // Without its id the row still says (you).
  const bare = await list(kitWith(0, { isSub: true }));
  assert.equal(bare.split("\n")[0], "- this subagent (you) · running");
});

test("long lists come in pages with a cursor note; the next page continues; a bad cursor is refused", async () => {
  const kit = kitWith(60);
  const p1 = await list(kit);
  assert.equal((p1.match(/^- a\d+ /gm) || []).length, A.LIST_AGENTS_PAGE);
  assert.match(p1, /10 more agents not shown\. Call list_agents again with cursor "50" for the next page\./);
  assert.match(p1, /Agent types you can start/);
  const p2 = await list(kit, { cursor: "50" });
  assert.equal((p2.match(/^- a\d+ /gm) || []).length, 10);
  assert.doesNotMatch(p2, /main \(you\)|more agent/);
  const small = await list(kit, { limit: 5 });
  assert.match(small, /55 more agents not shown.*cursor "5"/);
  assert.match(await list(kit, { cursor: "x" }), /^error: cursor "x" is not one list_agents gave/);
  assert.match(await list(kitWith(3)), /^(?![\s\S]*more agent)/);
});

test("the tool takes limit and cursor and says how the first line and pages work", () => {
  const f = A.LIST_AGENTS_TOOL.function;
  assert.deepEqual(Object.keys(f.parameters.properties).sort(), ["cursor", "limit"]);
  assert.match(f.description, /your own row is marked \(you\)/);
  assert.match(f.description, /cursor for the next page/);
});
