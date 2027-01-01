// WORKFLOWS MIRROR CLAUDE CODE'S (the owner, 2026-11-30: "mirror Claude Code"). Sources: Claude Code's workflow-authoring
// skill text (pipeline(items, stage1, stage2, ...) with no barrier, (prevResult, originalItem, index), a throwing stage drops
// the item to null; agent opts agentType and isolation 'worktree'; the budget global as a hard ceiling; workflow(nameOrRef,
// args) one level deep; "Returns null if the user skips the agent mid-run"; caps min(16, CPUs - 2), 1000 agents, 4096 items;
// an inline script persisted to a file whose path is returned) and code.claude.com/docs/en/workflows (the progress view: each
// phase with its agent counts, each agent's token usage, x stops an agent; CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS 1-256).
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const G = await import("../container/coder-agents.mjs");
const META = "export const meta = { name: 'w', description: 'd' }\n";

/** Runs a script's passes with a stub for each agent: (q) => its result. → the last pass, the calls in order. */
async function runPasses(script, answer, extra = {}) {
  let done = [], calls = [], p;
  for (let n = 0; n < 30; n++) {
    p = await G.workflowStep({ script, done, ...extra });
    if (p.status !== "pending") break;
    for (const q of p.pending) { calls.push(q); done.push([q.key, answer(q)]); }
  }
  return { p, calls };
}

test("pipeline(items, s1, s2): each stage gets (prevResult, originalItem, index); no barrier; a throwing stage gives null and skips the rest", async () => {
  const script = META + "return await pipeline(['a', 'b', 'c'], (x, item, i) => agent('one ' + x + ' ' + item + ' ' + i), (prev, item, i) => { if (item === 'b') throw new Error('drop'); return agent('two ' + prev + ' ' + item + ' ' + i); }, (prev, item) => prev + '|' + item);";
  // NO BARRIER: once item a's first stage is done, its second stage starts while b and c are still in their first.
  const p1 = await G.workflowStep({ script, done: [] });
  assert.deepEqual(p1.pending.map((q) => q.prompt), ["one a a 0", "one b b 1", "one c c 2"]);
  const p2 = await G.workflowStep({ script, done: [[p1.pending[0].key, { ok: "A" }]] });
  assert.deepEqual(p2.pending.map((q) => q.prompt), ["one b b 1", "one c c 2", "two A a 0"]);
  const { p, calls } = await runPasses(script, (q) => ({ ok: q.prompt.toUpperCase() }));
  assert.equal(p.status, "done");
  assert.deepEqual(p.result, ["TWO ONE A A 0 A 0|a", null, "TWO ONE C C 2 C 2|c"]);
  assert.ok(!calls.some((q) => / b /.test(q.prompt) && q.prompt.startsWith("two")), "b's later stages were skipped");
  // A stage that isn't a function is an error; more than 4096 items too.
  assert.equal((await G.workflowStep({ script: META + "return await pipeline([1], 'x');", done: [] })).status, "error");
  assert.match((await G.workflowStep({ script: META + "return await pipeline(new Array(4097).fill(1), (x) => x);", done: [] })).error, /limit of 4,096/);
  // parallel(): a thunk that throws resolves to null; the call never rejects.
  const par = await G.workflowStep({ script: META + "return await parallel([() => { throw new Error('x'); }, () => 2]);", done: [] });
  assert.deepEqual(par.result, [null, 2]);
});

test("agent() takes agentType (subagent_type still works) and passes isolation: 'worktree' through", async () => {
  const p = await G.workflowStep({ script: META + "await parallel([() => agent('a', { agentType: 'Explore', isolation: 'worktree' }), () => agent('b', { subagent_type: 'Plan' })]);", done: [] });
  assert.equal(p.pending[0].subagent_type, "Explore");
  assert.equal(p.pending[0].isolation, "worktree");
  assert.equal(p.pending[1].subagent_type, "Plan");
  assert.equal(p.pending[1].isolation, undefined);
});

test("budget: total null without a target; a hard ceiling once spent() reaches total", async () => {
  const r0 = await G.workflowStep({ script: META + "return [budget.total, budget.spent(), budget.remaining()];", done: [] });
  assert.deepEqual(r0.result, [null, 0, null]); // Infinity becomes null in JSON
  const r1 = await G.workflowStep({ script: META + "return [budget.total, budget.spent(), budget.remaining()];", done: [], budget: { total: 500000, spent: 1200 } });
  assert.deepEqual(r1.result, [500000, 1200, 498800]);
  const r2 = await G.workflowStep({ script: META + "try { await agent('x'); return 'ran'; } catch (e) { return e.message; }", done: [], budget: { total: 1000, spent: 1000 } });
  assert.match(r2.result, /token budget is spent/);
  assert.equal(G.budgetTargetOf("audit it all +500k please"), 500000);
  assert.equal(G.budgetTargetOf("+1.5m"), 1500000);
  assert.equal(G.budgetTargetOf("2+500k"), null);
  assert.equal(G.budgetTargetOf("no target"), null);
});

test("workflow(name, args) runs a child one level deep; nested again, unknown or broken children throw", async () => {
  const kid = "export const meta = { name: 'kid', description: 'k' }\nphase('Scan'); const v = await agent('kid ' + args); let deep = ''; try { await workflow('again'); } catch (e) { deep = e.message; } return { v, deep };";
  const script = META + "phase('Main'); const r = await workflow('kid', 7); let bad = ''; try { await workflow('nope'); } catch (e) { bad = e.message; } let syn = ''; try { await workflow({ scriptPath: 'x.js' }); } catch (e) { syn = e.message; } return { r, bad, syn };";
  const first = await G.workflowStep({ script, done: [] });
  assert.deepEqual(first.needKids, ["name:kid"]);
  const children = { "name:kid": { script: kid }, "name:nope": { error: "workflow(): no saved workflow nope" }, "path:x.js": { script: "export const meta = { name: 'x', description: 'x' }\nreturn 1 +;" } };
  const { p, calls } = await runPasses(script, (q) => ({ ok: "got " + q.prompt }), { children });
  assert.equal(p.status, "done");
  assert.equal(calls[0].phase, "▸ kid · Scan", "the child's agents show under ▸ name");
  assert.equal(p.result.r.v, "got kid 7");
  assert.match(p.result.r.deep, /only nest one level/);
  assert.match(p.result.bad, /no saved workflow nope/);
  assert.match(p.result.syn, /failed its syntax check/);
});

test("the caps: min(16, CPUs - 2) at once and 1000 agents a run, with the env overrides", () => {
  assert.deepEqual(G.workflowCaps({}, 4), { atOnce: 2, total: 1000 });
  assert.deepEqual(G.workflowCaps({}, 64), { atOnce: 16, total: 1000 });
  assert.deepEqual(G.workflowCaps({}, 1), { atOnce: 1, total: 1000 });
  assert.equal(G.workflowCaps({ CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS: "40" }, 4).atOnce, 40);
  assert.equal(G.workflowCaps({ CODER_MAX_SUBAGENTS_AT_ONCE: "5" }, 64).atOnce, 5);
  assert.equal(G.workflowCaps({ CODER_MAX_SUBAGENTS_TOTAL: "20" }, 4).total, 20);
  assert.equal(G.WORKFLOW_ITEMS_MAX, 4096);
  assert.match(G.WORKFLOW_TOOL.function.description, /min\(16, available CPUs - 2\)/);
  assert.match(G.WORKFLOW_TOOL.function.description, /pipeline\(items, stage1, stage2, \.\.\.\)/);
  assert.match(G.WORKFLOW_TOOL.function.description, /budget/);
  assert.match(G.WORKFLOW_TOOL.function.description, /workflow\(nameOrRef, args\)/);
  assert.doesNotMatch(G.WORKFLOW_TOOL.function.description, /Claude|Anthropic/);
});

const kOf = (startSub, extra = {}) => {
  const replies = [], views = [], files = new Map();
  return { replies, views, files, k: { reply: (t) => replies.push(t), emit: (e) => { if (e && e.wfView) views.push(e.wfView); }, runs: new Map(), isSub: false, readText: async (f) => (files.has(f) ? { text: files.get(f) } : { error: "missing" }), writeText: async (f, t) => { files.set(f, t); }, step: G.workflowStep, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } }, startSub, stopped: async () => false, env: {}, chat: { model: "grok-4.7" }, ...extra } };
};
const doneRun = (text, out = 10) => ({ status: "done", messages: [{ role: "assistant", content: text }], usage: [{ in: 100, out }] });

test("the run: inline script saved, scriptPath returned; the chat block's state; a worktree for isolation; Skip gives null", async () => {
  const live = new Map();
  let release = null;
  const made = [], finished = [];
  const { k, replies, views, files } = kOf(async (o) => {
    if (/slow/.test(o.prompt)) { await new Promise((r) => { release = r; const t = setInterval(() => { if (o.stopReq()) { clearInterval(t); r(); } }, 5); }); return { status: "stopped", messages: [], usage: [] }; }
    return doneRun("ok " + o.prompt + (o.cwd ? " in " + o.cwd : ""));
  }, { wfLive: live, worktree: { create: async (n) => { made.push(n); return { path: "/wt/" + n, branch: "b" }; }, finish: async (w) => { finished.push(w.path); return {}; } } });
  const script = "export const meta = { name: 'mirror', description: 'tries it', phases: [{ title: 'Scan', detail: 'look' }] }\nphase('Scan'); log('starting'); return await parallel([() => agent('fast', { label: 'fast one', isolation: 'worktree' }), () => agent('slow', { label: 'slow one' })]);";
  const p = G.agentToolCall({ id: "w1", name: "workflow", args: { script } }, k);
  const slowN = () => { const v = views.at(-1); const a = v && v.agents.find((x) => x.label === "slow one"); return a ? a.n : 0; };
  for (let i = 0; i < 500 && !live.get("wf_1")?.skip(slowN()); i++) await new Promise((r) => setTimeout(r, 10));
  await p;
  assert.equal(files.get("/tmp/coder-agents/workflow-runs/wf_1.js"), script, "the inline script is saved");
  assert.match(replies.at(-1), /scriptPath: \/tmp\/coder-agents\/workflow-runs\/wf_1\.js/);
  assert.match(replies.at(-1), /result:\n\[\n  "ok fast in \/wt\/wf-1-1",\n  null\n\]/);
  assert.deepEqual(made, ["wf-1-1"]); assert.deepEqual(finished, ["/wt/wf-1-1"]);
  const v = views.at(-1);
  assert.equal(v.name, "mirror"); assert.equal(v.description, "tries it"); assert.equal(v.status, "done");
  assert.deepEqual(v.phases[0], { title: "Scan", detail: "look" });
  assert.deepEqual(v.logs, ["starting"]);
  const fast = v.agents.find((a) => a.label === "fast one"), slow = v.agents.find((a) => a.label === "slow one");
  assert.equal(fast.status, "done"); assert.equal(fast.phase, "Scan"); assert.equal(fast.tokens, 110); assert.equal(fast.model, "grok-4.7");
  assert.equal(slow.status, "skipped");
  assert.equal(live.size, 0, "the run leaves the live list when it ends");
  assert.ok(!views.some((x) => x.agents.some((a) => a.status === "queued")));
  // RESUME: the completed agent comes back from the cache, and the block says how many.
  const { k: k2, views: v2, replies: r2 } = kOf(async (o) => doneRun("again " + o.prompt), { runs: k.runs });
  await G.agentToolCall({ id: "w2", name: "workflow", args: { script, resumeFromRunId: "wf_1" } }, k2);
  assert.equal(v2.at(-1).cached, 1);
  assert.equal(v2.at(-1).agents.find((a) => a.status === "cached").label, "fast one");
  assert.match(r2.at(-1), /1 reused from cache/);
});

test("a workflow's agents use its own caps, not the job's 10; the budget ceiling stops new agents", async () => {
  let n = 0;
  const { k, replies } = kOf(async () => { n++; return doneRun("x", 600); }, { budget: { take: () => false, run: (f) => f(), caps: { total: 0 } }, ownerText: "do it +1k", turnSpent: () => 0 });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: META + "const out = []; for (let i = 0; i < 4; i++) { try { out.push(await agent('a' + i)); } catch (e) { out.push(e.message); } } return out;" } }, k);
  assert.equal(n, 2, "two agents spent 1,200 of the 1k target; the rest threw");
  assert.match(replies.at(-1), /token budget is spent/);
});

test("the background list and chat block code: no sidebar page, no product names", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /function wfLineHTML\(/);
  assert.match(js, /data-wf-skip/); assert.match(js, /data-wf-stop/);
  const block = js.slice(js.indexOf("function wfLatest()"), js.indexOf("function monitorHTML("));
  assert.doesNotMatch(block.replace(/\/\/.*$/gm, ""), /Claude|Anthropic/);
  assert.doesNotMatch(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), /Workflow " \+ runId \+ " · phase/);
  assert.doesNotMatch(readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8"), /"Workflow " \+ runId \+ " · phase: "/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /post\("\/wfctl"/);
  assert.match(readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8"), /url\.pathname === "\/wfctl"/);
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ───────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;

test("in the browser: one workflow block a run, phases and agents, Skip and Stop post to the machine", { skip: !chromium && "playwright not installed", timeout: 60_000 }, async () => {
  const { isAppPath } = await import("../src/coder-page.mjs");
  const view = (status, slowSt) => ({ runId: "wf-3", name: "audit-routes", description: "Audit every route handler for missing auth checks", status, phases: [{ title: "Find", detail: "one agent per file" }, { title: "Verify" }], cached: 1, logs: ["3 files found"], result: status === "done" ? "[\n  \"2 findings\"\n]" : "", error: "", agents: [
    { n: 1, label: "list files", phase: "Find", status: "cached", model: "", tokens: 0, ms: 0 },
    { n: 2, label: "src/routes/a.ts", phase: "Find", status: "done", model: "grok-4.7", tokens: 18400, ms: 42000 },
    { n: 3, label: "src/routes/b.ts", phase: "Find", status: "failed", model: "grok-4.7", tokens: 2100, ms: 9000 },
    { n: 4, label: "src/routes/c.ts", phase: "Verify", status: slowSt, model: "grok-4.7", tokens: 900, ms: 0, at: Date.now() - 5000 },
  ] });
  const events = [{ type: "user", text: "use a workflow to audit the routes" }, { type: "note", text: "Workflow audit-routes", workflow: "wf-3", wfView: view("running", "running") }, { type: "note", text: "Workflow audit-routes", workflow: "wf-3", wfView: view("running", "running") }];
  const projects = [{ id: "c1", title: "Audit routes", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const posts = [];
  let wfLive = true;
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events, queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), sendCode: async () => ({}), verifyCode: async () => ({}), onChange: () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (m === "POST" && u.pathname === "/api/coder/projects/c1/background") { posts.push(JSON.parse(route.request().postData() || "{}")); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }); }
      // (THE MACHINE STILL LISTS THE RUN, 2026-12-04: since 2026-12-02 a run counts as running only while the chat works or its
      // machine lists it, so a chat that is idle does not keep "1 running task" from old steps. This test's machine listed
      // nothing, so the line it waits for never came; nobody saw it fail because the deploy ran no browser test.)
      if (m === "GET" && u.pathname === "/api/coder/projects/c1/background") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ background: wfLive ? [{ id: "bg1", helper: "workflow", agentId: "wf-3", desc: "Workflow · audit-routes", at: Date.now() - 6000 }] : [], finished: [] }) });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#gfRecents .gf-item", { timeout: 15000 });
    await page.click("#gfRecents .gf-item");
    // (2026-11-30, the owner turned down blocks and cards: "can we do it like the background tasks?" A run is one plain line;
    // its agents are in its transcript, in the background tasks' panel, where its Stop is.)
    // (2026-12-09, the owner's option E: a run is one card, its phases as nodes; its chevron opens the same panel.)
    await page.waitForSelector("#gfApp .cd-wfc");
    assert.equal(await page.$$eval("#gfApp .cd-wfc", (x) => x.length), 1, "one card for the run's two notes");
    assert.match((await page.innerText("#gfApp .cd-wfc")).replace(/\s+/g, " "), /^Audit routes › Workflow · 4 helpers · \d+s · \d+ steps? /);
    assert.equal(await page.$("#gfApp .cd-wf"), null);
    await page.waitForSelector("#gfApp .cd-bgline", { timeout: 10000 });
    assert.match(await page.textContent("#gfApp .cd-bgline"), /^1 running task$/);
    assert.doesNotMatch(await page.textContent("#gfApp .cd-wfc"), /Claude|Anthropic/);
    await page.click("#gfApp .cd-wfc-chev");
    await page.waitForSelector("#gfApp .cd-bgp .cd-bgp-step");
    assert.equal((await page.textContent("#gfApp .cd-bgp-title")).trim(), "Helper team");
    assert.match(await page.textContent("#gfApp .cd-bgp-body"), /Steps \(4\).*src\/routes\/c\.ts \(running\)/s);
    await page.click("#gfApp [data-bg-back]");
    // (Its Stop is the machine's own row's, by that row's id: one row for the run, never a second one from the chat's steps.)
    await page.waitForSelector('#gfApp .cd-bgp [data-bg-stop="bg1"]');
    assert.equal(await page.$("#gfApp .cd-bgp [data-wf-stop]"), null);
    assert.equal(await page.$$eval("#gfApp .cd-bgp .cd-bgp-stop", (x) => x.length), 1, "one row, one Stop");
    assert.match(await page.textContent("#gfApp .cd-bgp"), /audit-routesTeam of helpers/);
    await page.click('#gfApp .cd-bgp [data-bg-stop="bg1"]');
    for (let i = 0; i < 50 && posts.length < 1; i++) await page.waitForTimeout(50);
    assert.deepEqual(posts, [{ id: "bg1" }]);
    await page.click("#gfApp .cd-bgp [data-bg-close]");
    events.push({ type: "note", text: "Workflow audit-routes", workflow: "wf-3", wfView: view("done", "skipped") });
    wfLive = false;
    await page.click("#gfRecents .gf-item");
    await page.waitForFunction(() => (document.querySelector("#gfApp .cd-wfc") || { dataset: {} }).dataset.st === "done");
    assert.equal(await page.$("#gfApp [data-wf-stop]"), null);
    assert.equal(await page.$("#gfApp [data-bg-stop]"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
