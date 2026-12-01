// The context panel's memory row reads "Memory files", not "Memory / CLAUDE.md" (the owner, 2026-11-30).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("CTX1 the context panel says Memory files", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /\['Memory files', 'Memory files'\]/);
  assert.doesNotMatch(js, /Memory \/ CLAUDE\.md/);
});

test("CTX2 Memory files and MCP tools open to their items; the machine sends each memory file's full path and size", async () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  for (const k of ["'System prompt'", "'System tools'", "'MCP tools'", "'Memory files'", "deferred:"]) assert.ok(js.includes(k + ": { key:") || js.includes(k + " { key:"), k);
  assert.match(js, /System tools \(deferred\)/);
  assert.match(js, /data-ctx-part/);
  const { contextUsage } = await import("../container/coder-compact.mjs");
  const u = contextUsage({ memory: [{ name: "/data/work/x/CLAUDE.md", text: "a".repeat(1536) }], window: 100000 });
  assert.deepEqual(u.memory[0], { name: "/data/work/x/CLAUDE.md", tokens: Math.ceil(1536 / 4), bytes: 1536, chars: 1536 });
  const { contextKept } = await import("../src/coder-routes.mjs");
  assert.equal(contextKept({ ...u }).memory[0].bytes, 1536);
});

test("CTX3 the machine lists the system prompt's sections, each built-in tool and the deferred tools apart", async () => {
  const { contextUsage } = await import("../container/coder-compact.mjs");
  const u = contextUsage({ system: "Intro.\n\nHOW YOU WORK\n- a\n\nmore\n\nHOW YOU TALK (x)\n- b", tools: [{ type: "function", function: { name: "bash" } }], deferred: [{ type: "function", function: { name: "monitor" } }], window: 100000 });
  assert.deepEqual(u.systemSections.map((x) => x.name), ["Who Coder is", "How you work", "How you talk"]);
  assert.deepEqual(u.systemTools.map((x) => x.name), ["bash"]);
  assert.deepEqual(u.deferredTools.map((x) => x.name), ["monitor"]);
  assert.ok(u.deferredTokens > 0);
  const { contextKept } = await import("../src/coder-routes.mjs");
  const k = contextKept(u);
  assert.equal(k.systemSections.length, 3); assert.equal(k.deferredTools[0].name, "monitor"); assert.ok(k.deferredTokens > 0);
});

test("CTX4 the owner sees Artifact as Pages: Tools page row, cards and the page viewer; Claude Code's rule name stays Artifact", async () => {
  const { TOOL_ROWS } = await import("../container/coder-toolchoices.mjs");
  const row = TOOL_ROWS.find((r) => r.id === "artifact");
  assert.equal(row.name, "Pages"); assert.ok(row.rules.includes("Artifact"));
  const P = await import("../container/coder-perms.mjs");
  assert.match(P.toolChoiceAskWhy("Artifact"), /uses Pages\./);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /const kind = PAGE_TYPE_NAMES\[e\.pageType\] \|\| 'Page';/);
});
