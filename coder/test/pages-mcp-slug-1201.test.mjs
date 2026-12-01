// A page may name a connector the way Coder's tool names spell it ("lt13_deepwiki" for "LT13 DeepWiki"). Live test 13
// (2026-12-01): the publish check skipped it and the page said "your account hasn't connected" it. Both now match either form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mcpToolsProblem } from "../src/coder-artifacts.mjs";
import { listKey, connectorSlug, sameConnector } from "../src/coder-mcp.mjs";
import { readFileSync } from "node:fs";

const memBucket = () => { const m = new Map(); return { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); } }; };

test("MS1 the slug is the one Coder's tool names use", () => {
  assert.equal(connectorSlug("LT13 DeepWiki"), "lt13_deepwiki");
  assert.ok(sameConnector("lt13_deepwiki", "LT13 DeepWiki"));
  assert.ok(sameConnector("DeepWiki", "deepwiki"));
  assert.ok(sameConnector("lt13-deepwiki", "LT13 DeepWiki"));
  assert.ok(!sameConnector("", ""));
  assert.ok(!sameConnector("Notion", "DeepWiki"));
  const agent = readFileSync(new URL("../container/coder-agentmcp.mjs", import.meta.url), "utf8");
  assert.match(agent, /const slug = \(s\) => String\(s \|\| ""\)\.toLowerCase\(\)\.replace\(\/\[\^a-z0-9_-\]\+\/g, "_"\)\.replace\(\/\^_\+\|_\+\$\/g, ""\)\.slice\(0, 20\)/);
});

test("MS2 the publish check finds a connector named by its slug, and refuses a tool that isn't read-only", async () => {
  const b = memBucket();
  await b.put(listKey("u1"), JSON.stringify([{ id: "c1", name: "LT13 DeepWiki", url: "https://mcp.deepwiki.com/mcp", tools: [{ name: "ask_wiki_question", readOnly: false }] }]));
  const r = await mcpToolsProblem(b, "u1", { mcp: { servers: [{ server: "lt13_deepwiki", tools: ["ask_wiki_question"] }] } });
  assert.match(r.error || "", /lt13_deepwiki\/ask_wiki_question/);
  const ok = await mcpToolsProblem(b, "u1", { mcp: { servers: [{ server: "lt13_deepwiki", tools: ["ask_wiki_question"], write: true }] } });
  assert.deepEqual(ok, { warnings: [] });
});

test("MS3 the page's connector lookup compares names the same way", () => {
  const live = readFileSync(new URL("../src/coder-artifact-live.mjs", import.meta.url), "utf8");
  assert.match(live, /sameConnector\(x\.name, s\.server\)/);
  assert.match(live, /sameConnector\(x\.server, args\.server\)/);
});
