// HELPERS, GAPS FROM THE AUDIT (2026-12-01) against Claude Code's sub-agents docs and changelog:
// @-mentioning a helper in the chat box (the @ list shows agent types and running named helpers; @"name (agent)" and
// @agent-<name> resolve on send), the sibling roster in a new helper's starting context, and helpers' short progress
// summaries (from short notes, lowest effort, no tools, one line; CLAUDE_CODE_DISABLE_AGENT_PROGRESS_SUMMARIES=1 turns them off).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as A from "../container/coder-agents.mjs";

const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");

test("HL1 @\"name (agent)\" and @agent-<name> are read from a message, once each", () => {
  assert.deepEqual(A.agentMentionsOf('@"code-reviewer (agent)" look at the auth changes'), ["code-reviewer"]);
  assert.deepEqual(A.agentMentionsOf("ask @agent-my-plugin:code-reviewer. and @agent-Explore, @agent-Explore"), ["my-plugin:code-reviewer", "Explore"]);
  assert.deepEqual(A.agentMentionsOf("mail me@agent-x.com and see @src/a.js"), []);
});

test("HL2 the note: a type to run with the agent tool, a helper to continue with send_message", () => {
  const n = A.agentMentionNote(["code-reviewer", "Explore", "rev", "scout"], { types: ["Explore"], defs: [{ name: "code-reviewer" }, { name: "my-plugin:rev" }], running: [{ name: "scout", status: "running" }] });
  assert.match(n, /^The owner @-mentioned these agents/);
  assert.match(n, /- code-reviewer: run it for this task with the agent tool, subagent_type "code-reviewer"/);
  assert.match(n, /- Explore: .*subagent_type "Explore"/);
  assert.match(n, /- rev: .*subagent_type "my-plugin:rev"/);
  assert.match(n, /- scout: a helper of this chat \(running\); continue it with send_message, to: "scout"/);
  assert.equal(A.agentMentionNote([], {}), "");
  assert.match(A.agentMentionNote(["gone"], {}), /no agent type has this name; .*send_message, to: "gone"/);
});

test("HL3 the machine sends the agent list and the mention note (not from GitHub, not in a subagent)", () => {
  assert.match(main, /if \(defs.some\(\(d\) => !types.includes\(d.name\)\)\) emit\(\{ type: "agents", list:/);
  assert.match(main, /agentMentionNote\(said, \{ types, defs/);
  assert.match(main, /if \(!github && !subagent && chatTools\.some/);
});

test("HL4 the page's @ list: agents after the files, running helpers with their status, none while @agent- is typed", () => {
  assert.match(js, /function agentMentions\(q\)/);
  assert.match(js, /if \(q\.startsWith\('agent-'\)\) return \[\];/);
  assert.match(js, /helperState\(h\) !== 'running'/);
  assert.match(js, /\.\.\.agentMentions\(S\.mention\.q\)/);
  // (2026-12-14: a picked chat goes in as @"<title> (chat)", between the resource and the agent.)
  assert.match(js, /path = path\.resource \? path\.resource : path\.chat \? '"' \+ path\.title \+ ' \(chat\)"' : '"' \+ path\.agent \+ ' \(agent\)"'/);
  assert.match(js, /data-agent="/);
  assert.match(css, /#gfApp \.cd-mention-ag \{/);
});

test("HL5 the sibling roster: main and the other named agents, only with send_message, a snapshot", () => {
  const agents = new Map([["agent-1", { name: "scout", type: "Explore", status: "running" }], ["agent-2", { name: "", type: "Plan" }]]);
  const r = A.siblingRoster({ toolNames: ["read", "send_message"] }, agents);
  assert.match(r, /^<system-reminder>\n/);
  assert.match(r, /- main: Coder's chat/);
  assert.match(r, /- scout \(Explore, running\)/);
  assert.doesNotMatch(r, /Plan/);
  assert.equal(A.siblingRoster({ toolNames: ["read"] }, agents), "");
  assert.equal(A.siblingRoster({ toolNames: ["send_message"] }, new Map([["agent-2", { name: "" }]])), "");
  assert.equal(A.siblingRoster({ toolNames: ["send_message"], fork: {} }, agents), "");
});

test("HL6 the roster is no longer in a helper's system prompt, and lists only running agents (changed 2026-12-09, sendmsg-1209)", async () => {
  const systems = [];
  const kit = { emit: () => {}, reply: () => {}, budget: A.subagentBudget({ atOnce: 2, total: 5 }), agents: new Map(), runs: new Map(), customAgents: async () => [],
    startSub: async (o) => { systems.push(o.system); return { status: "done", handback: "ok", messages: [], usage: [] }; } };
  await A.agentToolCall({ id: "a1", name: "agent", args: { subagent_type: "general-purpose", description: "scout", prompt: "look", name: "scout", run_in_background: false } }, kit);
  await A.agentToolCall({ id: "a2", name: "agent", args: { subagent_type: "general-purpose", description: "second", prompt: "do", run_in_background: false } }, kit);
  assert.doesNotMatch(systems[0], /system-reminder/);
  assert.doesNotMatch(systems[1], /system-reminder/, "scout had finished, so no roster");
  // A subagent's send_message to main is delivered now.
  const said = [], got = [];
  await A.agentToolCall({ id: "m1", name: "send_message", args: { to: "main", message: "hi" } }, { ...kit, isSub: true, toMain: (t, f) => got.push([t, f]), emit: () => {}, reply: (t) => said.push(t) });
  assert.match(said[0], /Message sent to main/);
  assert.equal(got[0][0], "hi");
});

test("HL7 a summary's answer is one short line", () => {
  assert.equal(A.progressLineOf('"Running the test suite."\nThen more paragraphs'), "Running the test suite");
  assert.equal(A.progressLineOf("- Reading files\n"), "Reading files");
  const long = A.progressLineOf("x".repeat(500));
  assert.equal(long.length, A.PROGRESS_SUMMARY_MAX); assert.ok(long.endsWith("…"));
  assert.equal(A.progressLineOf(""), "");
});

test("HL8 progress summaries: on by default, from short notes, only with new steps, one at a time; off with the variable", async () => {
  assert.equal(A.progressSummariesOff({}), false);
  assert.equal(A.progressSummariesOff({ CLAUDE_CODE_DISABLE_AGENT_PROGRESS_SUMMARIES: "1" }), true);
  assert.equal(A.progressSummariesOff({ CODER_DISABLE_AGENT_PROGRESS_SUMMARIES: "true" }), true);
  const sent = [], asks = [];
  const card = { notes: ["bash: npm test", "read: src/a.js"], noteCount: 2, summary: "", send: (s) => sent.push([s, card.summary]) };
  const entry = { status: "running", description: "fix the tests" };
  const p = A.progressSummaries(entry, card, { env: {}, summarize: async (o) => { asks.push(o); return "Running the tests.\nmore"; } });
  await p.tick();
  assert.equal(asks.length, 1);
  assert.equal(asks[0].system, A.PROGRESS_SYSTEM);
  assert.match(asks[0].prompt, /fix the tests[\s\S]*- bash: npm test\n- read: src\/a\.js/);
  assert.deepEqual(sent, [["running", "Running the tests"]]);
  await p.tick(); // no new steps: no request
  assert.equal(asks.length, 1);
  card.noteCount = 3; entry.status = "completed";
  await p.tick(); // finished: no request
  assert.equal(asks.length, 1);
  p.stop();
  const off = A.progressSummaries(entry, card, { env: { CLAUDE_CODE_DISABLE_AGENT_PROGRESS_SUMMARIES: "1" }, summarize: async () => { throw new Error("no"); } });
  assert.equal(off.tick, undefined);
  assert.equal(A.PROGRESS_SUMMARY_MS, 30_000);
});

test("HL9 the summary is a Grok call at the lowest effort with no tools, counted; the page shows it under a running helper", () => {
  assert.match(main, /effort: m\.efforts\[0\], webSearch: false, tools: \[\], emptyOk: true/);
  assert.match(main, /if \(a && a\.usage\) usage\.push\(a\.usage\);/);
  assert.match(js, /st === 'running' && h\.summary \? '<div class="cd-hl-sum">'/);
  assert.match(css, /#gfApp \.cd-hl-sum \{/);
});

// ── HL10: in the browser, the @ list's helpers and a running helper's summary (screenshots when HELPERS_1201D_SHOTS=1).
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
test("HL10 browser: @ lists files, then agent types and running named helpers with their status; picking one writes @\"name (agent)\"; the summary shows", { skip: !chromium && "playwright not installed" }, async () => {
  const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const evs = [
    { type: "agents", list: [{ name: "general-purpose", description: "General-purpose agent for researching complex questions" }, { name: "Explore", description: "Fast agent for exploring codebases" }, { name: "code-reviewer", description: "Reviews code for bugs and style" }] },
    { type: "user", text: "Check the uploads in the background", at },
    { type: "bash", id: "b1", tool: "agent", verb: "Started an agent in the background", command: "Check the uploads" },
    { type: "agent", id: "b1", agentId: "agent-1", name: "uploads", agentType: "general-purpose", description: "Check the uploads", background: true, status: "running", toolUses: 4, tokens: 4200, ms: 9000, startedAt: at - 22000, model: "grok-4.7", effort: "low" },
    { type: "agent", id: "b1", agentId: "agent-1", status: "running", toolUses: 6, summary: "Running the upload tests" },
  ];
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "running", mode: "default", turn: 1, at };
  const api = (m, p) => ({
    "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project] },
    "GET /api/coder/projects/c1": { project, events: evs, queue: [] }, "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/projects/c1/files": { files: ["src/uploads.js", "src/code.js", "README.md"] },
  }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    // (Verbose since 2026-12-30: in the Normal view a helper is a step of the tool line, tool-line-page.test.mjs; this box is what Verbose shows.)
    await ctx.addInitScript('try { localStorage.setItem("cd.tview", "verbose"); } catch (e) { /* none */ }');
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) });
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-hl", { timeout: 15000 });
    assert.equal(await page.textContent(".cd-hl-sum"), "Running the upload tests");
    const shots = process.env.HELPERS_1201D_SHOTS === "1";
    if (shots) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: SHOTS + "helpers-1201d-summary.png" }); }
    await page.click("#cdIn"); await page.keyboard.type("@");
    await page.waitForSelector(".cd-mention-ag");
    const items = await page.$$eval(".cd-mention-i", (l) => l.map((x) => x.dataset.file ? "file:" + x.dataset.file : x.textContent));
    assert.ok(items[0].startsWith("file:"), "files first: " + items.join(" | "));
    assert.ok(items.includes("uploads (agent)runningCheck the uploads"), items.join(" | "));
    assert.ok(items.some((t) => t.startsWith("code-reviewer (agent)Reviews code")));
    if (shots) await page.screenshot({ path: SHOTS + "helpers-1201d-at-list.png" });
    await page.keyboard.type("code-r");
    assert.deepEqual(await page.$$eval(".cd-mention-i", (l) => l.map((x) => x.dataset.agent || x.dataset.file)), ["code-reviewer"]);
    await page.keyboard.press("Enter");
    assert.equal(await page.inputValue("#cdIn"), '@"code-reviewer (agent)" ');
    // While @agent- is typed, files only.
    await page.fill("#cdIn", ""); await page.keyboard.type("@agent-");
    assert.equal(await page.$(".cd-mention-ag"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
