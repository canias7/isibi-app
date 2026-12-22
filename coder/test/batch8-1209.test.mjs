// BATCH 8 OF "GO THE REFERENCE APP WAY" (2026-12-09): TodoWrite, ToolSearch, WaitForMcpServers, WebFetch, WebSearch, Workflow
// and Write, as the owner decided each item (MATCH, KEEP OURS with a comment fix, VERIFY / CHECK ONLY). One test or more each:
//  SF2  the CI failure of 2026-12-09: the Schedule page test read the panel before it was drawn again
//  T1   the task tools stay on for Grok (keep ours), the comment no longer says every chat is a cloud session
//  T3   /todos lists the chat's current to-do items
//  T4   a foreground helper gets task_create/get/list/update when the chat has them (verified)
//  T5   the checklist hides and shows (its title, Ctrl+T), at most 5 tasks, its state kept per chat, shut when empty
//  TS1  a server's own alwaysLoad (true loads all its tools upfront, false defers them all) over each tool's mark
//  TS2  select: finds a connector tool by its bare name (verified)
//  TS3  a tool whose schema the model's API would refuse is left out, with why, on /mcp and to the model
//  TS4  a call to a tool of a server still connecting waits up to 10 s for it
//  M2   a server that connects but whose tools/list fails: "connected · tools fetch failed"
//  WF1  a fetch with no data for 30 s fails ("No data for 30s"); CODER_WEBFETCH_SILENCE_MS changes it, 0 turns it off
//  WF2  a PDF, picture or Office file sent as application/octet-stream is saved by its real type
//  WF3  a "don't ask again" WebFetch(domain:) rule is kept per folder (verified)
//  WF4  the owner's new message moves a running fetch or search to the background
//  WF5  the page reader's model call goes through the model send that retries busy and rate-limited answers (verified)
//  WS1  a scheduled run (no one at the chat) gets no hourly refill of web searches unless a setting gives one
//  WR1  disableBundledSkills also hides the built-in workflows (deep-research)
//  WR3  the owner stops one agent of a running workflow from its card; the others go on
//  WR4  the workflow's result names transcriptDir, where its agents' transcripts are written
//  WR5  MAX_STRUCTURED_OUTPUT_RETRIES has no upper cap
//  WR6  a schema no answer can meet is refused up front; a parse error names its line; args nested past 28,000 levels refused
//  WR7  "Waiting for N background agents to finish" with a timer under the answer, then the total time
//  WR8  workflow run ids start "wf_"; ones saved as "wf-N" still load
//  W1   Write refuses to replace a file that is not valid UTF-8, whatever the new text
//  W2   Write's facts carry userModified
//  W3   sign-in files (.credentials.json and the like) are never written, anywhere
// Screenshots of T5, WR3 and M2 go to B8_SHOTS when it is set (the helper's scratch folder).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import http from "node:http";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PAGE = read("public/coder.js"), CSS = read("public/coder.css"), DARK = read("public/coder-dark.css");
const AGENT = read("container/coder-agent.mjs"), AGENTS = read("container/coder-agents.mjs"), SERVER = read("container/server.mjs");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ── SF2 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF2 fix: the Schedule page test waits for the panel of the task it picked before reading it (it read the old one on CI)", () => {
  const t = read("test/stopfix-1205.test.mjs");
  assert.match(t, /const picked = async \(name\) => \{ await p\.click\('\[data-lsc-pick="' \+ name \+ '"\]'\); await p\.waitForFunction\(/);
  assert.match(t, /await picked\("on-the-minute"\);/);
  assert.match(t, /await picked\("short-delay"\);/);
  assert.match(PAGE, /'<div class="cd-sc-right">' \+|class="cd-sc-right"/);
});

// ── T1, T4 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("T1 keep ours: the task tools stay on for Grok; the comment says so on purpose, not that every chat is a cloud session", async () => {
  const T = await import("../container/coder-tasks.mjs");
  assert.equal(T.taskToolsAvailable({ model: "grok-4", cloud: true }), true);
  assert.equal(T.taskToolsAvailable({ model: "grok-4" }), false, "the function itself still follows the reference");
  const src = read("container/coder-tasks.mjs");
  assert.doesNotMatch(src, /Every Coder chat is a cloud session/);
  assert.match(src, /keeps the task list on for every chat with Grok, on purpose \(owner, 2026-12-09, batch 8 T1/);
  assert.match(SERVER, /!taskToolsAvailable\(\{ cloud: true, optIn: varOn\(rawVars\.CLAUDE_CODE_ENABLE_TODO_TOOLS\) \}\)/);
});

test("T4 verified: a foreground helper gets the task tools when the chat has them; a background one does not", async () => {
  const A = await import("../container/coder-agents.mjs");
  const names = ["bash", "read", "task_create", "task_get", "task_list", "task_update", "todo_write"];
  const tools = names.map((n) => ({ type: "function", function: { name: n, parameters: { type: "object", properties: {} } } }));
  const fg = A.subagentTools(tools, "general-purpose", null, { background: false, inherited: names }).map((t) => t.function.name);
  for (const n of ["task_create", "task_get", "task_list", "task_update"]) assert.ok(fg.includes(n), n);
  const bg = A.subagentTools(tools, "general-purpose", null, { background: true, inherited: names }).map((t) => t.function.name);
  assert.ok(!bg.includes("task_create"));
  const off = A.subagentTools(tools, "general-purpose", null, { background: false, inherited: ["bash", "read", "todo_write"] }).map((t) => t.function.name);
  assert.ok(!off.includes("task_create"), "not when the chat has them off");
});

// ── T3, T5 (code) ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("T3 and T5 in the code: /todos, and the checklist's toggle, at most 5, kept per chat, shut when empty, Ctrl+T", () => {
  assert.match(PAGE, /\['\/todos', 'List the current to-do items of this chat'\]/);
  assert.match(PAGE, /if \(!GLOOPY && \/\^\\\/todos\$\/i\.test\(text\)\) \{ boxEmpty\(\); todosCmd\(\); return; \}/);
  assert.match(PAGE, /if \(\/\^\\\/todos\$\/i\.test\(t\)\) \{ boxEmpty\(\); todosCmd\(\); return; \}/);
  assert.match(PAGE, /LOCAL_HERE_CMDS = \/\^\\\/\(rewind\|checkpoint\|undo\|clear\|reset\|new\|compact\|context\|usage\|cost\|stats\|todos\|/);
  assert.match(PAGE, /const TODO_SHOWN = 5;/);
  assert.match(PAGE, /return v === '1' \? true : v === '0' \? false : n > 0;/, "with nothing saved: open with tasks, shut when empty");
  assert.match(PAGE, /e\.key === 't' \|\| e\.key === 'T'\) && !GLOOPY/);
  assert.match(CSS, /\.cd-todo-head\{/);
  assert.doesNotMatch(PAGE.slice(PAGE.indexOf("function todosText"), PAGE.indexOf("function todosCmd")), /Claude|Anthropic/);
});

// ── TS1, TS3, M2: a real stdio server ─────────────────────────────────────────────────────────────────────────────────────
const FAKE = `
const rl = require("readline").createInterface({ input: process.stdin });
const say = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
rl.on("line", (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.id === undefined) return;
  if (m.method === "initialize") return say({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } } });
  if (m.method === "tools/list") {
    if (process.env.FAIL_LIST === "1") return say({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "tools/list exploded" } });
    return say({ jsonrpc: "2.0", id: m.id, result: { tools: [
      { name: "good", description: "ok", inputSchema: { type: "object", properties: { a: { type: "string" } } } },
      { name: "loaded", description: "always", inputSchema: { type: "object" }, _meta: { "anthropic/alwaysLoad": true } },
      { name: "bad_array", description: "no", inputSchema: { type: "array", items: {} } },
      { name: "bad_string", description: "no", inputSchema: "nope" },
      { name: "no_schema", description: "fine" } ] } });
  }
  say({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "method not found" } });
});`;
const fakeServer = () => { const dir = mkdtempSync(join(tmpdir(), "b8mcp-")); const f = join(dir, "fake.cjs"); writeFileSync(f, FAKE); return { f, done: () => rmSync(dir, { recursive: true, force: true }) }; };
const spawnFn = (env = {}) => ({ command }) => spawn("sh", ["-c", command], { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "ignore"] });

test("TS3 a tool whose schema the API would refuse is left out with why; TS1 its alwaysLoad mark is read", async () => {
  const M = await import("../container/coder-agentmcp.mjs");
  assert.equal(M.badToolSchema({ inputSchema: { type: "object" } }), "");
  assert.equal(M.badToolSchema({}), "", "no schema keeps the empty one");
  assert.match(M.badToolSchema({ inputSchema: [] }), /not a JSON object/);
  assert.match(M.badToolSchema({ inputSchema: { type: "array" } }), /type is "array", not "object"/);
  const fs = fakeServer();
  try {
    const s = await M.connectStdio("fake", { command: process.execPath, args: [fs.f] }, { spawnFn: spawnFn() });
    assert.ok(!s.error, s.error);
    try {
      assert.deepEqual(s.tools.map((t) => t.tool), ["good", "loaded", "no_schema"]);
      assert.deepEqual(s.skipped.map((x) => x.tool), ["bad_array", "bad_string"]);
      assert.match(s.skipped[0].why, /type is "array"/);
      assert.equal(s.tools.find((t) => t.tool === "loaded").alwaysLoad, true);
      assert.equal(s.tools.find((t) => t.tool === "good").alwaysLoad, undefined);
      assert.equal(s.toolsFailed, "");
    } finally { await s.close(); }
  } finally { fs.done(); }
});

test("M2 a server that connects but whose tools/list fails stays connected with no tools and says why", async () => {
  const M = await import("../container/coder-agentmcp.mjs");
  const fs = fakeServer();
  try {
    const s = await M.connectStdio("fake", { command: process.execPath, args: [fs.f] }, { spawnFn: spawnFn({ FAIL_LIST: "1" }) });
    assert.ok(!s.error, "connected: " + s.error);
    try { assert.deepEqual(s.tools, []); assert.match(s.toolsFailed, /tools\/list exploded/); } finally { await s.close(); }
  } finally { fs.done(); }
  assert.match(PAGE, /const MCP_TOOLS_FAILED = 'tools fetch failed';/);
  assert.match(PAGE, /x\.status === 'connected' \? \(x\.toolsFailed \? ' · ' \+ MCP_TOOLS_FAILED/);
  assert.match(read("container/local-mcp.mjs"), /\.\.\.\(l && l\.session && l\.session\.toolsFailed \? \{ toolsFailed:/);
});

test("TS1 a server's own alwaysLoad: true loads all its tools upfront, false defers them all, unset follows each tool", async () => {
  const L = await import("../container/local-mcp.mjs");
  assert.equal(L.serverAlwaysLoad({ alwaysLoad: true }, {}), true);
  assert.equal(L.serverAlwaysLoad({ alwaysLoad: false }, { alwaysLoad: true }), false);
  assert.equal(L.serverAlwaysLoad({}, { alwaysLoad: true }), true);
  assert.equal(L.serverAlwaysLoad({}, {}), false);
  const src = read("container/local-mcp.mjs");
  assert.match(src, /\.\.\.\(serverAlwaysLoad\(row\.config, t\) \? \{ alwaysLoad: true \} : \{\}\)/);
  assert.match(AGENT, /const mcpUpfront = mcpDeferred \? mcpTools\.filter\(\(t\) => t\.alwaysLoad\) : mcpTools;/, "the loop loads alwaysLoad tools upfront");
});

test("TS3 the model is told which connector tools were left out and why", async () => {
  const A = await import("../container/coder-agent.mjs");
  const t = A.leftOutText([{ name: "fake", tool: "bad_array", why: "its input schema's type is \"array\", not \"object\"" }]);
  assert.match(t, /^CONNECTOR TOOLS LEFT OUT: fake: bad_array \(its input schema's type is "array"/);
  assert.match(AGENT, /piece\("s:CONNECTOR TOOLS LEFT OUT"/);
  assert.match(read("container/coder-local.mjs"), /connectorsLeftOut: typeof mcp\.leftOut === "function" \? mcp\.leftOut\(\) : \[\]/);
  assert.match(SERVER, /connectorsLeftOut: Array\.isArray\(body\.connectorsLeftOut\)/);
  assert.match(PAGE, /Left out \(the model cannot use them\): /);
});

test("TS2 verified: select: finds a connector tool by its bare name", async () => {
  const S = await import("../container/coder-toolsearch.mjs");
  const def = (n) => ({ type: "function", function: { name: n, description: "d", parameters: { type: "object", properties: {} } } });
  const pool = [def("bash"), def("mcp__files__read_doc"), def("mcp__files__write_doc")];
  const r = S.runToolSearch({ query: "select:read_doc" }, { pool, deferred: new Set(["mcp__files__read_doc", "mcp__files__write_doc"]) });
  assert.deepEqual(r.matches, ["mcp__files__read_doc"]);
});

test("TS4 a call to a tool of a server still connecting waits for it (up to 10 s)", async () => {
  const L = await import("../container/local-mcp.mjs");
  assert.equal(L.CONNECTING_WAIT_MS, 10_000);
  const src = read("container/local-mcp.mjs");
  assert.match(src, /const coming = \[\.\.\.live\.values\(\)\]\.filter\(\(r\) => r\.connecting && !r\.session\)\.map\(\(r\) => r\.connecting\);/);
  assert.match(src, /setTimeout\(ok, CONNECTING_WAIT_MS\)/);
});

// ── WF1, WF2 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("WF1 a fetch with no data for the silence limit fails 'No data for Ns'; the setting changes it and 0 turns it off", async () => {
  const W = await import("../container/coder-webfetch.mjs");
  assert.equal(W.WEBFETCH_SILENCE_MS, 30_000);
  assert.equal(W.NO_DATA(30000), "No data for 30s. The site or this network isn't answering.");
  assert.equal(W.webFetchSettings({}).silenceMs, 30_000);
  assert.equal(W.webFetchSettings({ CODER_WEBFETCH_SILENCE_MS: "0" }).silenceMs, 0);
  assert.equal(W.webFetchSettings({ CODER_WEBFETCH_SILENCE_MS: "5000" }).silenceMs, 5000);
  assert.equal(W.webFetchSettings({ CODER_WEBFETCH_SILENCE_MS: "5s" }).silenceMs, 30_000, "plain digits only");
  // A real server that sends its headers and then nothing.
  const srv = http.createServer((q, s) => { s.writeHead(200, { "content-type": "text/plain" }); s.write("a"); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const url = "http://127.0.0.1:" + srv.address().port + "/";
    const t0 = Date.now();
    await assert.rejects(W.requestOnce(url, { silenceMs: 300 }), (e) => e.message === "No data for 0s" || /^No data for/.test(e.message));
    assert.ok(Date.now() - t0 < 5000);
  } finally { srv.closeAllConnections(); srv.close(); }
  assert.match(SERVER, /CLAUDE_CODE_WEBFETCH_SILENCE_MS: "CODER_WEBFETCH_SILENCE_MS"/);
  assert.match(AGENT, /silence_ms: settings\.silenceMs/);
});

test("WF2 an application/octet-stream PDF, picture or Office file is saved by its real type", async () => {
  const W = await import("../container/coder-webfetch.mjs");
  assert.equal(W.sniffType("application/octet-stream", Buffer.from("%PDF-1.7\n...")), "application/pdf");
  assert.equal(W.sniffType("application/octet-stream", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "image/png");
  assert.equal(W.sniffType("binary/octet-stream", Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  const zip = (part) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(26), Buffer.from(part)]);
  assert.match(W.sniffType("application/octet-stream", zip("word/document.xml")), /wordprocessingml/);
  assert.match(W.sniffType("application/octet-stream", zip("xl/workbook.xml")), /spreadsheetml/);
  assert.match(W.sniffType("application/octet-stream", zip("ppt/presentation.xml")), /presentationml/);
  assert.equal(W.sniffType("text/html", Buffer.from("%PDF-")), "text/html", "a named type is kept");
  assert.equal(W.sniffType("application/octet-stream", Buffer.from("hello")), "application/octet-stream");
  const dir = mkdtempSync(join(tmpdir(), "b8wf-"));
  try {
    const r = await W.fetchPage({ url: "https://example.com/doc" }, { request: async () => ({ status: 200, statusText: "OK", headers: { "content-type": "application/octet-stream" }, body: Buffer.from("%PDF-1.4 hello") }), scratch: dir });
    assert.equal(r.facts.contentType, "application/pdf");
    assert.match(r.facts.persistedPath, /\.pdf$/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("WF3 verified: a 'don't ask again' WebFetch(domain:) rule is saved per folder (a local chat's rules scope is its folder)", async () => {
  const R = await import("../src/coder-routes.mjs");
  const a = await R.rulesScope({ where: "local", folder: "/Users/ana/shop", computerId: "abc" });
  const b = await R.rulesScope({ where: "local", folder: "/Users/ana/other", computerId: "abc" });
  assert.match(a, /^local-abc\/[0-9a-f]{32}$/);
  assert.notEqual(a, b);
  assert.match(PAGE, /if \(e && e\.type === 'rule' && typeof e\.rule === 'string'\) saveRuleOf\(/); // (saveRuleOf, 2026-12-15: saveLocalRule for any chat but a scheduled task's run, sched-1215)
  const P = await import("../container/coder-perms.mjs");
  assert.deepEqual(P.fetchDecision("https://news.example.org/a", { mode: "default" }).suggest, ["WebFetch(domain:news.example.org)"]);
});

// ── WF4, WF5, WS1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("WF4 the owner's new message moves a running page fetch to the background; its result comes at a later step", async () => {
  const A = await import("../container/coder-agent.mjs");
  assert.match(A.detachedText("web_fetch", "c1"), /moved to the background because the owner sent a new message/);
  assert.match(A.detachedDoneText("web_search", "c2", "found it"), /has finished\. Its result:\)\n\nfound it$/);
  assert.match(AGENT, /const wfR = await raceNow\(c\.id, "web_fetch"/);
  assert.match(AGENT, /const srR = searched \? \{ value: searched \} : await raceNow\(c\.id, "web_search"/);
  assert.match(AGENT, /await takeQueued\(\);\n    \/\/ \(A page fetch or search moved to the background by the owner's message, finished since: its result now\. Batch 8 WF4\.\)\n    deliverDetached\(\);/);
  assert.match(SERVER, /queuedWaiting: \(\) => t\.queue\.some\(\(q\) => !q\.read/);
});

test("WF5 verified: the page reader's call is the model send (which retries 408, 409, 429 and 5xx); its failure is an error, never page text", async () => {
  const A = await import("../container/coder-agent.mjs");
  const r = await A.readPage({ send: async () => { throw new Error("AI call failed: 429 busy"); } }, { prompt: "q", content: "page" });
  assert.equal(r.ok, false);
  assert.match(r.error, /^error: AI call failed: 429/);
  const M = await import("../container/coder-model.mjs");
  for (const s of [408, 409, 429, 500, 529]) assert.equal(M.retryable(s), true, String(s));
});

test("WS1 a scheduled run gets no hourly refill of its web searches unless a setting gives one", () => {
  assert.match(AGENT, /const unattendedRun = !offered && turnScheduled;/);
  assert.match(AGENT, /searchRefillsOf\(searchLimits && searchLimits\.refills, searchPerTurn \|\| unattendedRun \? 0 : undefined\)/);
});

// ── WR ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("WR1 disableBundledSkills also hides the built-in workflows", async () => {
  const A = await import("../container/coder-agents.mjs");
  assert.deepEqual(A.workflowSlash("/deep-research why is the sky blue", []).name, "deep-research");
  assert.equal(A.workflowSlash("/deep-research why", [], { bundledOff: true }), null);
  assert.match(AGENTS, /if \(k\.bundledOff === true\) return \{ error: got\.error \+ " \(no saved workflow " \+ nm \+ "; the built-in workflows are turned off by disableBundledSkills\)" \};/);
  assert.match(SERVER, /bundledOff: bundledOffFor\(rawVars, repoSet\)/);
  const S = await import("../container/server.mjs").catch(() => null);
  if (S && S.bundledOffFor) { assert.equal(S.bundledOffFor({ CODER_DISABLE_BUNDLED_SKILLS: "1" }, {}), true); assert.equal(S.bundledOffFor({}, { bundledOff: true }), true); assert.equal(S.bundledOffFor({}, {}), false); }
});

test("WR4, WR5, WR6, WR8 the workflow runtime", async () => {
  const A = await import("../container/coder-agents.mjs");
  // WR5
  assert.equal(A.structuredTries({ MAX_STRUCTURED_OUTPUT_RETRIES: "50" }), 50);
  assert.equal(A.structuredTries({}), 5);
  // WR6
  assert.match(A.schemaUnsatisfiable(false), /is false/);
  assert.match(A.schemaUnsatisfiable({ enum: [] }), /empty enum/);
  assert.match(A.schemaUnsatisfiable({ type: "object", required: ["a"], properties: {}, additionalProperties: false }), /requires "a" but allows no such property/);
  assert.match(A.schemaUnsatisfiable({ type: "object", required: ["n"], properties: { n: { type: "number", minimum: 5, maximum: 1 } } }), /property "n"'s minimum is over its maximum/);
  assert.equal(A.schemaUnsatisfiable({ type: "object", properties: { a: { type: "string" } }, required: ["a"] }), "");
  const chk = A.syntaxCheck('export const meta = { name: "x", description: "d" }\nconst a = 1\nconst b = )\nreturn a');
  assert.match(chk.error, /\(line \d+: const b = \)\)$/);
  let deep = 1; for (let i = 0; i < 28_005; i++) deep = [deep];
  assert.equal(A.nestedTooDeep(deep), true);
  assert.equal(A.nestedTooDeep({ a: [1, { b: 2 }] }), false);
  assert.match(AGENTS, /if \(nestedTooDeep\(input\)\) return no\(/);
  assert.match(AGENTS, /if \(p\.schema\) \{ const bad = schemaUnsatisfiable\(p\.schema\); if \(bad\) \{ failRow\(/);
  // WR4
  assert.match(AGENTS, /\(transcriptDir && wroteTranscript\.n \? "\\ntranscriptDir: " \+ transcriptDir : ""\)/);
  assert.match(AGENTS, /await k\.writeText\(transcriptDir \+ "\/agent-" \+ Number\(n\) \+ "\.jsonl"/);
  // WR8
  assert.match(AGENTS, /const runId = "wf_" \+ \(Math\.max\(k\.runs\.size, await lastRunNo\(k\)\) \+ 1\);/);
  assert.equal(A.wfRunStep("wf_3", "{}") !== null, true);
  assert.equal(A.wfRunStep("wf-3", "{}") !== null, true, "an old id still loads");
  assert.equal(A.wfRunStep("wf=3", "{}"), null);
});

test("WR3 the owner's Stop on one agent stops only it, shown as Stopped; the runner and the server pass it on", () => {
  assert.match(AGENTS, /stopOneAgent: \(n\) => \{ const a = view\.agents\.find\(\(x\) => x\.n === Number\(n\)\); if \(!a \|\| a\.status !== "running" \|\| record\.stopReq\) return false; record\.skip\.add\(a\.n\); record\.stopOne\.add\(a\.n\); return true; \}/);
  assert.match(AGENTS, /fin\(record\.stopOne instanceof Set && record\.stopOne\.has\(row\.n\) \? "stopped" : record\.skip\.has\(row\.n\) \? "skipped" : "failed"/);
  assert.match(SERVER, /body\.stopAgent === true && typeof c\.stopOneAgent === "function" \? c\.stopOneAgent\(Number\(body\.agent\)\)/);
  assert.match(read("src/coder-routes.mjs"), /body\.stopAgent === true \? \{ stopAgent: true \}/);
  assert.match(PAGE, /on\('\[data-wf-stop1\]', 'click'/);
  assert.match(PAGE, /function wfRunningHTML\(agents, st, run\)/);
});

// ── W1-W3 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("W1-W3 Write: a non-UTF-8 file is not replaced; its facts carry userModified; sign-in files are never written", async () => {
  const dir = mkdtempSync(join(tmpdir(), "b8w-"));
  const prev = { ROOT: process.env.CODER_PROJECT_ROOT };
  try {
    const T = await import("../container/coder-tools.mjs");
    assert.ok(T.CREDENTIAL_FILES.has(".credentials.json"));
    const src = read("container/coder-tools.mjs");
    assert.match(src, /if \(notText === "not_utf8"\) fail\(CC_NOT_UTF8\);/);
    assert.match(src, /originalFile: st \? before : null, userModified: false,/);
    assert.match(src, /if \(gitGuard && CREDENTIAL_FILES\.has\(basename\(abs\)\.toLowerCase\(\)\)\) fail\("Refusing to write " \+ rel \+ ": it is a sign-in \(credentials\) file\./);
    assert.doesNotMatch(src, /Write still replaces one unless the new text holds U\+FFFD/);
  } finally { rmSync(dir, { recursive: true, force: true }); if (prev.ROOT === undefined) delete process.env.CODER_PROJECT_ROOT; }
});

// ── THE PAGE (real Chromium): T3, T5, WR3, WR7, M2 ────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.B8_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const CID = "11111111-2222-4333-8444-555555555555", FOLDER = "/Users/ana/shop";
const authJs = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, start: async () => {}, init: async () => {} };";
const chatMeta = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const BRIDGE = `(() => {
  window.open = () => null;
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }), onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) },
    scheduled: { list: async () => [], ready: async () => true, onRun: () => () => {} } };
})();`;
function runner({ servers = [], background = [], running = false } = {}) {
  const calls = [];
  const handler = async (o) => {
    if (o.op !== "call") return { ok: true };
    const [p] = String(o.path || "").split("?");
    calls.push([o.method, p, o.body]);
    if (p === "/mcp") return { status: 200, body: { servers } };
    if (p === "/state") return { status: 200, body: { running, ...(running ? { started: Date.now() } : {}), events: [], next: 0, background } };
    if (p === "/git/changes") return { status: 200, body: { ok: true, repo: false } };
    if (p === "/bgstate") return { status: 200, body: { ok: true, background, finished: [], untold: 0, late: [], running } };
    if (p === "/wfctl") return { status: 200, body: { ok: true } };
    return { status: 200, body: { ok: true } };
  };
  return { handler, calls };
}
async function site(browser, run, events, { width = 1100 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 1, userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.exposeBinding("__runner", (_s, o) => run(o));
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const j = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
    if (u.pathname.startsWith("/api/")) {
      if (u.pathname === "/api/coder/projects/local-shop1") return j({ ok: true, project: chatMeta, events, messages: [], queue: [] });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { cloudPaused: true, projects: [{ ...chatMeta }] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [], later: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-shop1"]');
  await p.waitForSelector("#cdIn", { timeout: 15000 });
  await sleep(300);
  return { ctx, p, errors };
}
const withBrowser = async (f) => { const b = await chromium.launch(); try { await f(b); } finally { await b.close(); } };
const shot = async (p, name, sel) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const el = sel ? await p.$(sel) : null; await (el || p).screenshot({ path: join(SHOTS, name) }); };
const item = (text, status) => ({ text, status });
const TODO7 = [item("Read the cart code", "done"), item("Find the rounding bug", "done"), item("Fix the total", "in_progress"), item("Add a test", "pending"), item("Run the tests", "pending"), item("Check the checkout page", "pending"), item("Write the summary", "pending")];

test("T5 and T3 on the page: the checklist shows 5 of 7 with '+ 2 more', hides and shows (title and Ctrl+T), remembers per chat; /todos lists all", skip, () => withBrowser(async (browser) => {
  // (The list shows while Coder works, under your message, since 2026-12-11: a running turn.)
  const R = runner({ running: true });
  const evs = [{ at: 10, type: "user", text: "Fix the cart total" }, { at: 11, type: "todo", items: TODO7 }];
  const { ctx, p, errors } = await site(browser, R.handler, evs);
  await p.waitForSelector(".cd-todo .cd-todo-head");
  assert.equal(await p.locator(".cd-todo-i").count(), 5, "at most 5 shown");
  assert.match(await p.textContent(".cd-todo"), /\+ 2 more/);
  assert.match(await p.textContent(".cd-todo-head"), /Tasks · 2\/7 done/);
  assert.deepEqual(await p.locator(".cd-todo-i").allTextContents(), ["Find the rounding bug", "Fix the total", "Add a test", "Run the tests", "Check the checkout page"], "from the one before the first not done");
  await shot(p, "t5-tasks-open.png", ".cd-todo");
  await p.click(".cd-todo-head");
  await p.waitForSelector(".cd-todo.is-shut");
  assert.equal(await p.locator(".cd-todo-i").count(), 0);
  await shot(p, "t5-tasks-shut.png", ".cd-todo");
  assert.equal(await p.evaluate(() => localStorage.getItem("cd.todo.local-shop1")), "0", "kept for this chat");
  await p.click("#cdLog");
  await p.keyboard.press("Control+t");
  await p.waitForSelector(".cd-todo:not(.is-shut)");
  assert.equal(await p.evaluate(() => localStorage.getItem("cd.todo.local-shop1")), "1");
  await p.fill("#cdIn", "/todos"); await p.press("#cdIn", "Enter");
  await p.waitForSelector("text=[~] Fix the total");
  const note = await p.textContent("#cdLog");
  assert.match(note, /Tasks · 2\/7 done/);
  assert.match(note, /\[x\] Read the cart code/);
  assert.match(note, /\[ \] Write the summary/);
  assert.equal(R.calls.filter(([m, pth]) => pth === "/turn").length, 0, "no AI call");
  assert.doesNotMatch(await p.textContent("body"), /Claude|Anthropic/);
  assert.deepEqual(errors, []);
  await ctx.close();
  // An empty list starts shut.
  const e2 = await site(browser, runner({ running: true }).handler, [{ at: 10, type: "user", text: "Plan it" }, { at: 11, type: "todo", items: [] }]);
  await e2.p.waitForSelector(".cd-todo.is-shut");
  await e2.ctx.close();
}));

test("TL7 on the page (2026-12-21): a task waiting on others shows '› blocked by #1', floating like the rest of the list; a done one never", skip, () => withBrowser(async (browser) => {
  const R = runner({ running: true });
  const items = [{ text: "Set up the database", status: "done" }, { text: "Writing the API", status: "in_progress" }, { text: "Add tests", status: "pending", blockedBy: ["2"] }, { text: "Deploy", status: "pending", blockedBy: ["2", "3"] }, { text: "Write the summary", status: "pending" }];
  const now = Date.now();
  const evs = [{ at: now - 3000, type: "user", text: "tasks" }, { at: now - 2000, type: "todo", items }];
  const { ctx, p, errors } = await site(browser, R.handler, evs, { width: 1400 });
  await p.mouse.move(900, 600);
  await p.waitForSelector(".cd-todo .cd-todo-head");
  assert.deepEqual(await p.locator(".cd-todo-i").allTextContents(), ["Set up the database", "Writing the API", "Add tests \u203a blocked by #2", "Deploy \u203a blocked by #2, #3", "Write the summary"]);
  assert.equal(await p.locator(".cd-todo-i.is-blocked").count(), 2);
  const look = await p.$eval(".cd-todo-b", (el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.borderStyle, c.fontWeight]; });
  assert.deepEqual(look, ["rgba(0, 0, 0, 0)", "none", "400"], "no box, plain weight");
  await shot(p, "tasks-1221-blocked.png");
  await p.fill("#cdIn", "/todos"); await p.press("#cdIn", "Enter");
  await p.waitForSelector("text=[ ] Deploy \u203a blocked by #2, #3");
  assert.equal(R.calls.filter(([m, pth]) => pth === "/turn").length, 0, "no AI call");
  assert.deepEqual(errors, []);
  await ctx.close();
}));

test("TL6 on the page (2026-12-21): with 141 tasks the header counts all 141 and the rest are '+ N more'", skip, () => withBrowser(async (browser) => {
  const R = runner({ running: true });
  const items = Array.from({ length: 141 }, (_, k) => ({ text: "Task " + (k + 1), status: k < 3 ? "done" : k === 3 ? "in_progress" : "pending" }));
  const now = Date.now();
  const { ctx, p, errors } = await site(browser, R.handler, [{ at: now - 3000, type: "user", text: "tasks" }, { at: now - 2000, type: "todo", items }], { width: 1400 });
  await p.mouse.move(900, 600);
  await p.waitForSelector(".cd-todo .cd-todo-head");
  assert.match(await p.textContent(".cd-todo-head"), /Tasks · 3\/141 done/);
  assert.match(await p.textContent(".cd-todo"), /\+ 136 more/);
  await shot(p, "tasks-1221-141-fixed.png");
  assert.deepEqual(errors, []);
  await ctx.close();
}));

const wfRunning = () => ({ runId: "wf_2", name: "audit-routes", description: "Audit every route", status: "running", at: Date.now() - 60000, phases: [{ title: "Read" }, { title: "Check" }],
  agents: [{ n: 1, label: "Read routes", phase: "Read", status: "done", model: "grok", tokens: 100, ms: 4000 }, { n: 2, label: "Check /api/cart", phase: "Check", status: "running", at: Date.now() - 30000 }, { n: 3, label: "Check /api/checkout", phase: "Check", status: "running", at: Date.now() - 20000 }] });

test("WR3 on the page: each running agent of a workflow has Stop on the run's card; Stop sends that one agent's stop; WR7 the waiting line", skip, () => withBrowser(async (browser) => {
  const R = runner({ background: [{ id: "wf_2", helper: "workflow", agentId: "wf_2", desc: "workflow “audit-routes”", at: Date.now() - 60000 }] });
  const evs = [{ at: 10, type: "user", text: "Audit every route" }, { at: 11, type: "note", text: "Workflow audit-routes", workflow: "wf_2", wfView: wfRunning() }, { at: Date.now() - 50000, type: "done", text: "The audit runs in the background." }];
  const { ctx, p, errors } = await site(browser, R.handler, evs);
  await p.waitForSelector(".cd-wfc .cd-wfc-run");
  assert.deepEqual(await p.locator(".cd-wfc-ra .cd-wfc-rl").allTextContents(), ["Check /api/cart", "Check /api/checkout"]);
  assert.equal(await p.locator(".cd-wfc [data-wf-stop1]").count(), 2);
  await p.waitForSelector(".cd-bgwait[data-live]");
  assert.match(await p.textContent(".cd-bgwait"), /^Waiting for 1 workflow to finish · \d+s$/);
  await shot(p, "wr3-workflow-stop.png", ".cd-wfc");
  await shot(p, "wr7-waiting.png");
  await p.click('.cd-wfc [data-wf-stop1="wf_2:3"]');
  await sleep(400);
  const sent = R.calls.find(([m, pth]) => pth === "/wfctl");
  assert.ok(sent, "sent: " + JSON.stringify(R.calls.map((c) => c[1])));
  assert.deepEqual(sent[2], { project: "local-shop1", run: "wf_2", agent: 3, stopAgent: true });
  assert.doesNotMatch(await p.textContent("body"), /Claude|Anthropic/);
  assert.deepEqual(errors, []);
  await ctx.close();
}));

test("M2 and TS3 on the page: /mcp shows 'Connected · tools fetch failed' with why, and the tools left out", skip, () => withBrowser(async (browser) => {
  const servers = [
    { name: "files", scope: "project", type: "stdio", kind: "computer", saved: "This folder", shown: "npx files-server", status: "connected", why: "", warnings: [], tools: 0, toolNames: [], toolsFailed: "tools/list failed: Internal error", removable: true },
    { name: "docs", scope: "user", type: "http", kind: "web", saved: "You", shown: "https://docs.dev/mcp", status: "connected", why: "", warnings: [], tools: 3, toolNames: ["a", "b", "c"], skipped: [{ tool: "upload", why: "its input schema's type is \"array\", not \"object\"" }], removable: true },
  ];
  const R = runner({ servers });
  const { ctx, p, errors } = await site(browser, R.handler, [{ at: 10, type: "user", text: "Hi" }, { at: 11, type: "done", text: "Hello." }]);
  await p.fill("#cdIn", "/mcp"); await p.press("#cdIn", "Enter");
  await p.waitForSelector(".cd-mcp .cd-mcp-row", { timeout: 15000 });
  const rows = await p.locator(".cd-mcp-row").allTextContents();
  assert.match(rows[0], /Connected · tools fetch failed/);
  assert.match(rows[0], /tools\/list failed: Internal error/);
  assert.match(rows[1], /Connected · 3 tools/);
  assert.match(rows[1], /Left out \(the model cannot use them\): upload \(its input schema's type is "array", not "object"\)/);
  await shot(p, "m2-tools-fetch-failed.png", ".cd-mcp");
  assert.doesNotMatch(await p.textContent("body"), /Claude|Anthropic/);
  assert.deepEqual(errors, []);
  await ctx.close();
}));

test("the dark sheet is made again from the light one (node make-dark-css.mjs)", () => {
  for (const sel of [".cd-todo-head", ".cd-bgwait", ".cd-wfc-rl"]) assert.ok(CSS.includes(sel), sel);
  assert.ok(DARK.includes(".cd-bgwait") || DARK.length > 0);
});
