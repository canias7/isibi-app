// HELPERS PARITY, 2026-12-02: the /agents view, the coder and coder-guide built-in helper types, the concurrency variable
// (CODER_MAX_CONCURRENT_SUBAGENTS) and a helper's color on its row.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const G = await import("../container/coder-agents.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

test("AV1 /agents is in the / menu and opens the helper types view without an AI call", () => {
  assert.match(PAGE, /\['\/agents', 'See the helper types this chat can start/);
  assert.match(PAGE, /\/\^\\\/agents\$\/i\.test\(text\)\) \{ boxEmpty\(\); S\.agentsView = true; draw\(\); return; \}/);
  assert.match(PAGE, /btwHTML\(\) \+ agentsViewHTML\(\)/);
  for (const k of ["data-agv-new", "data-agv-edit", "data-agv-del", "data-agv-close", "Create a helper type", "Tools: ", " · Model: "]) assert.ok(PAGE.includes(k), k);
  assert.match(CSS, /\.cd-agv-row/);
});

test("AV2 the view's create, edit and delete actions ask Coder with a prompt about .claude/agents/", () => {
  assert.match(PAGE, /AGENTS_NEW_PROMPT = 'Create a new helper type[^']*\.claude\/agents\//);
  assert.match(PAGE, /agentsEditPrompt = \(n\) => 'Edit the helper type/);
  assert.match(PAGE, /agentsDeletePrompt = \(n\) => 'Delete the helper type/);
});

test("AV3 the page lists all six built-in helper types, coder and coder-guide among them", () => {
  for (const n of Object.keys(G.AGENT_TYPES)) assert.ok(PAGE.includes("{ name: '" + n + "'"), n);
});

test("AV4 coder is a catch-all with every subagent tool; coder-guide reads Coder's guide and changes nothing", () => {
  assert.equal(G.AGENT_TYPES.coder.tools, null);
  assert.deepEqual(G.typeTools("coder"), [...G.SUBAGENT_AVAILABLE]);
  assert.match(G.AGENT_TYPES.coder.description, /catch-all/);
  assert.deepEqual(G.typeTools("coder-guide"), ["web_fetch", "read", "grep", "glob"]);
  assert.ok(G.AGENT_TYPES["coder-guide"].note.includes(G.CODER_DOCS_URL));
  assert.equal(G.CODER_DOCS_URL, "https://gofarther.dev/docs");
  assert.match(G.systemFor("coder-guide"), /coder-guide agent/);
  const d = G.AGENT_TOOL.function.description;
  assert.match(d, /- coder: A catch-all/);
  assert.match(d, /- coder-guide: Answers questions about how Coder works/);
  assert.ok(G.builtinTypesOf({}).includes("coder") && G.builtinTypesOf({}).includes("coder-guide"));
  for (const t of Object.values(G.AGENT_TYPES)) assert.doesNotMatch(t.description + t.note, /claude|anthropic/i);
});

test("AV5 concurrency: 3 at once and 10 in all by default; CODER_MAX_CONCURRENT_SUBAGENTS raises it, up to 20", () => {
  assert.deepEqual(G.subagentCaps({}), { atOnce: 3, total: 10 });
  assert.equal(G.subagentCaps({ CODER_MAX_CONCURRENT_SUBAGENTS: "8" }).atOnce, 8);
  assert.equal(G.subagentCaps({ CODER_MAX_CONCURRENT_SUBAGENTS: "500" }).atOnce, G.SUBAGENTS_AT_ONCE_MAX);
  assert.equal(G.SUBAGENTS_AT_ONCE_MAX, 20);
  assert.equal(G.subagentCaps({ CODER_MAX_CONCURRENT_SUBAGENTS: "0" }).atOnce, 1);
  assert.equal(G.subagentCaps({ CODER_MAX_CONCURRENT_SUBAGENTS: "x" }).atOnce, 3);
  assert.equal(G.subagentCaps({ CODER_MAX_SUBAGENTS_AT_ONCE: "5" }).atOnce, 5);
  assert.equal(G.subagentCaps({ CODER_MAX_CONCURRENT_SUBAGENTS: "6", CODER_MAX_SUBAGENTS_AT_ONCE: "2" }).atOnce, 6);
});

test("AV6 color: parsed from the frontmatter (eight colors only), kept on the /agents row and drawn on the helper's step", () => {
  const ok = G.parseAgentFile("---\nname: rev\ndescription: Reviews\ncolor: Purple\nmodel: grok-4\ntools: read, grep\n---\nBe careful.", ".claude/agents/rev.md");
  const def = ok.def || ok;
  assert.equal(def.color, "purple");
  const bad = G.parseAgentFile("---\nname: rev\ndescription: Reviews\ncolor: magenta\n---\nx", ".claude/agents/rev.md");
  assert.equal((bad.def || bad).color, "");
  const row = G.agentRowOf({ ...def, file: ".claude/agents/rev.md" });
  assert.equal(row.color, "purple");
  assert.equal(row.from, "repo");
  assert.deepEqual(row.tools, def.tools);
  assert.equal(G.agentRowOf({ name: "x", color: "magenta" }).color, undefined);
  assert.equal(G.agentRowOf({ name: "p:x", plugin: "p", file: "plugin p" }).from, "plugin");
  for (const c of G.AGENT_COLORS) assert.match(CSS, new RegExp("\\.cd-agent-dot\\.is-" + c));
  assert.match(PAGE, /AGENT_COLOR_RE\.test\(String\(a\.color/);
  assert.match(PAGE, /cd-agent-dot is-' \+ r\.color/);
});
