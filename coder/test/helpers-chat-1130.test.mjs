// HELPERS IN THE CHAT, ONE LINE EACH (2026-11-30; the owner turned down cards and picked docs/screens/helper-opt-A.png,
// "like the background tasks"): a helper's or workflow's line, "View transcript" opening the background tasks' panel, the
// panel row's model, a helper's permission card saying "From helper" in grey, and a helper the owner stopped staying stopped.
// The model is stubbed: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { screensDir } from "./shots.mjs";

const G = await import("../container/coder-agents.mjs");
const A = await import("../container/coder-agent.mjs");
const ROOT = "/work/shop";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = [], usage = { in: 1, out: 1 }) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage });
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));
const REVIEWER = "---\nname: reviewer\ndescription: Reviews code\ncolor: purple\ntools: Read, Grep, Bash\n---\nYou review code.";
const agentExec = (files) => async (x) => (x.command === G.agentFilesScript() ? { code: 0, output: files.map((f) => G.AGENT_FILES_MARK + f.file + "\n" + f.text + "\n").join("") } : null);

async function job(steps, sub, { opts = {}, ask = null } = {}) {
  const events = [];
  let n = 0, m = 0;
  const exec = agentExec([{ file: ".coder/agents/reviewer.md", text: REVIEWER }]);
  const r = await A.runCoder({
    send: async (req) => (isSub(req) ? sub[Math.min(m++, sub.length - 1)] : steps[Math.min(n++, steps.length - 1)]),
    exec: async (x) => { const g = await exec(x); if (g) return g; return /--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-1130", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: ask || (async () => ({ choice: "yes" })), toolSearch: "false", nestedSkills: false,
  }, { text: "go", mode: "auto", ...opts });
  return { r, events };
}

const SUB = [
  say("", [call("bash", { command: "grep -rn TODO src", description: "Find the TODOs" }, "s1")], { in: 900, out: 100 }),
  say("", [call("subagent_handback", { message: "## Findings\n- **3 TODOs** in `src/`" }, "s2")], { in: 1500, out: 200 }),
];

test("HC1 the line's data: running then done, with what it does, tool uses, tokens, time, model, prompt and tool calls; its steps carry the line's id", async () => {
  const { events } = await job([say("", [call("agent", { description: "Review the TODOs", prompt: "Find the TODOs", subagent_type: "reviewer", name: "rev", run_in_background: false }, "a1")]), say("Done.")], SUB);
  const lines = events.filter((e) => e.type === "agent" && e.id === "a1");
  assert.ok(lines.length >= 2, "running, then its end");
  assert.equal(lines[0].status, "running");
  const end = lines.at(-1);
  assert.equal(end.status, "done");
  assert.equal(end.description, "Review the TODOs"); assert.equal(end.agentType, "reviewer"); assert.ok(end.model);
  assert.equal(end.toolUses, 1, "its bash (the handback is not counted, as totalToolUseCount)");
  assert.equal(end.tokens, 1700);
  assert.equal(end.prompt, "Find the TODOs");
  assert.deepEqual(end.steps.map((x) => x.tool), ["bash", "subagent_handback"]);
  assert.equal(end.steps[0].arg, "grep -rn TODO src");
  assert.ok(events.filter((e) => e.type === "bash" && e.parent === "a1").length >= 2, "its steps carry parent a1");
  assert.ok(!events.some((e) => e.type === "subusage"));
});

test("HC2 a background helper's line ends done; stopHelper marks it stopped by the owner", async () => {
  const { events } = await job([say("", [call("agent", { description: "Slow review", prompt: "review", subagent_type: "reviewer" }, "b1")]), say("Started it."), say("It finished.")], SUB);
  const end = events.filter((e) => e.type === "agent" && e.id === "b1").at(-1);
  assert.equal(end.status, "done"); assert.equal(end.background, true);
  const S = await import("../container/server.mjs");
  const entry = { id: "agent-9", description: "x" };
  S.HELPERS.set("h900", { key: "h900", project: "p1", id: "agent-9", kind: "agent", b: { entry }, end: null });
  assert.equal(S.stopHelper("p1", "h900"), true);
  assert.equal(entry.stopReq, true); assert.equal(entry.ownerStopped, true);
  const row = S.helpersOf("p1").find((r) => r.id === "h900");
  assert.equal(row.agentId, "agent-9");
  S.HELPERS.delete("h900");
});

test("HC3 a permission card raised by a helper carries its name", () => {
  const out = [];
  const em = G.taggedEmit((e) => out.push(e), "agent-1-", "rev", { callId: "a9", background: () => false, steps: [] });
  em({ type: "permission", pid: "p1", id: "x", why: "run it" });
  em({ type: "bash", id: "s", command: "ls" });
  assert.equal(out[0].agent, "rev"); assert.equal(out[0].agentColor, undefined);
  assert.equal(out[1].parent, "a9");
});

test("HC4 (Claude Code's docs) an agent the owner stopped is cancelled: send_message is refused", async () => {
  const agents = new Map([["agent-1", { id: "agent-1", name: "rev", status: "stopped by the owner", ownerStopped: true, messages: [] }]]);
  const out = [];
  await G.agentToolCall({ id: "m1", name: "send_message", args: { to: "rev", message: "go on" } }, { emit: (e) => out.push(e), reply: () => {}, agents, budget: { take: () => true } });
  assert.ok(out.some((e) => e.type === "result" && /cancelled/.test(e.output)), JSON.stringify(out));
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)
async function openChat(browser, project, events) {
  const ORIGIN = "https://gofarther.test";
  const st = { posts: [] };
  const api = (m, p) => ({
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    ["GET /api/coder/projects/" + project.id]: { project, events, queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    ["POST /api/coder/projects/" + project.id + "/background"]: { ok: true, background: [], untold: 1, project },
  }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
  // (Verbose since 2026-12-30: in the Normal view a helper is a step of the tool line, tool-line-page.test.mjs; this box is what Verbose shows.)
  await ctx.addInitScript('try { localStorage.setItem("cd.tview", "verbose"); } catch (e) { /* none */ }');
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { if (m !== "GET") st.posts.push(m + " " + u.pathname + " " + (route.request().postData() || "")); return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  return { page, st, errors };
}
const shot = async (page, name) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, "helpers-line-1130-" + name + ".png") }); };

test("HC5 the page: one plain line per helper and workflow, no card; View transcript opens its chat: what it was asked and its steps", { skip: !chromium && "playwright not installed" }, async () => {
  const { events } = await job([say("", [call("agent", { description: "Review the TODOs", prompt: "Find the TODOs", subagent_type: "reviewer", name: "rev", run_in_background: false }, "a1")]), say("The reviewer found 3 TODOs.")], SUB);
  const at = Date.now();
  const wf = { runId: "wf-1", name: "audit-files", description: "Audit each file", status: "done", phases: [], agents: [{ label: "src/a.js", status: "done", ms: 4000 }, { label: "src/b.js", status: "done", ms: 7000 }], logs: [], result: "" };
  const evs = [{ type: "user", text: "Review the TODOs with a helper", at }, ...events.filter((e) => ["bash", "result", "agent", "text", "done"].includes(e.type)), { type: "note", text: "Workflow audit-files", workflow: "wf-1", wfView: wf }];
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, project, evs);
    await page.waitForSelector(".cd-hl", { timeout: 15000 });
    const lines = await page.$$eval(".cd-hl", (l) => l.map((x) => x.textContent));
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^◇HelperReview the TODOs( · \d+s)?View transcript$/);
    // (A workflow run is a card now, its phases as nodes: the owner's option E, 2026-12-09, test/wfcard-1209.test.mjs.)
    assert.match((await page.innerText(".cd-wfc")).replace(/\s+/g, " "), /^✓ Audit files › Workflow · 2 helpers · 7s · 1 step /);
    assert.equal(await page.$(".cd-helper, .cd-agent-dot, .cd-wf"), null, "no card, no dot, no workflow block");
    // (A finished helper: its steps are counted on a small line under its header, not drawn: mockup 39, 2026-12-11.)
    assert.equal(await page.$$eval(".cd-hl-kids .cd-fold1", (n) => n.length), 0);
    assert.equal(await page.$$eval(".cd-hd-sum", (n) => n.length), 1);
    await shot(page, "chat");
    await page.locator(".cd-hl").nth(0).locator(".cd-hl-v").click();
    // (A chat since 2026-12-30: helper-transcript-1230.)
    await page.waitForSelector(".hc-win .hc-th .tl");
    assert.equal((await page.textContent(".hc-name h2")).trim(), "Review the TODOs");
    await page.waitForSelector(".hc-th .tl-list"); // (open by itself in Verbose, as in the chat)
    const tr = await page.textContent(".hc-log");
    assert.ok(tr.includes("Find the TODOs") && tr.includes("grep -rn TODO src"), tr); assert.doesNotMatch(tr, /SubagentHandback/);
    await shot(page, "transcript");
    await page.click("[data-bg-back]");
    await page.click(".cd-bgp [data-bg-close]");
    await page.click(".cd-wfc-chev");
    await page.waitForSelector(".cd-bgp .cd-bgp-step");
    assert.equal((await page.textContent(".cd-bgp-title")).trim(), "Helper team");
    assert.ok((await page.textContent(".cd-bgp-body")).includes("src/b.js"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HC6 the page: a running helper's line says running; the panel lists it with its model; a helper's permission card says From helper in grey", { skip: !chromium && "playwright not installed" }, async () => {
  const at = Date.now();
  const evs = [
    { type: "user", text: "Check the uploads in the background", at },
    { type: "bash", id: "b1", tool: "agent", verb: "Started an agent in the background", command: "Check the uploads" },
    { type: "agent", id: "b1", agentId: "agent-1", name: "uploads", agentType: "general-purpose", description: "Check the uploads", background: true, status: "running", toolUses: 4, tokens: 4200, ms: 9000, startedAt: at - 22000, model: "grok-4.7", effort: "low" },
    { type: "bash", id: "agent-1-c1", parent: "b1", command: "“uploads” · npm test", verb: "Ran" },
    { type: "permission", pid: "p12", id: "agent-1-c2", tool: "bash", lines: ["rm -rf tmp"], desc: "Clear tmp", agent: "uploads", why: "Its agent “uploads”: clear tmp" },
  ];
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "running", mode: "default", turn: 1, at, background: [{ id: "h1", desc: "Check the uploads", command: "", at: at - 22000, deadline: 0, helper: "agent", agentId: "agent-1", model: "grok-4.7", effort: "low" }] };
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, project, evs);
    await page.waitForSelector(".cd-hl", { timeout: 15000 });
    assert.match(await page.textContent(".cd-hl"), /^◇HelperCheck the uploads · 4 steps · 2\ds/);
    assert.equal(await page.$(".cd-perm-from"), null, "no From helper label (2026-12-11)");
    assert.equal(await page.$(".cd-perm .cd-agent-dot"), null, "no color");
    await page.click("[data-bg-panel]");
    await page.waitForSelector(".cd-bgp-card");
    assert.ok((await page.textContent(".cd-bgp-card")).includes("Grok 4.7 · Low"), "as the composer's button shows it (live fix 1215)");
    await shot(page, "panel");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
