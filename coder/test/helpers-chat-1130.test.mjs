// HELPERS IN THE CHAT (2026-11-30, the owner: "helpers show in the CHAT like Claude Code"; no sidebar item, no Helpers page,
// no agent teams). Each agent call gets a card: name, color dot, type, description, live counters (tool uses, tokens, time),
// its status; its own steps fold inside it; its conversation and its full report open from it. Background helpers and
// workflows show in the existing background list with Open and Stop; the "finished" notice links to the card; a permission
// card a helper raised wears its name and color. The model is stubbed: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";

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
  const exec = agentExec([{ file: ".claude/agents/reviewer.md", text: REVIEWER }]);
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

test("HC1 the card: running then done, with its name, color, type, counters, report and conversation; its steps carry the card's id", async () => {
  const { events } = await job([say("", [call("agent", { description: "Review the TODOs", prompt: "Find the TODOs", subagent_type: "reviewer", name: "rev", run_in_background: false }, "a1")]), say("Done.")], SUB);
  const cards = events.filter((e) => e.type === "agent" && e.id === "a1");
  assert.ok(cards.length >= 2, "a running card and its end");
  assert.equal(cards[0].status, "running");
  const end = cards.at(-1);
  assert.equal(end.status, "done");
  assert.equal(end.name, "rev"); assert.equal(end.color, "purple"); assert.equal(end.agentType, "reviewer"); assert.equal(end.description, "Review the TODOs");
  assert.equal(end.toolUses, 1, "its bash (the handback is not counted, as totalToolUseCount)");
  assert.equal(end.tokens, 1700, "the last answer's tokens");
  assert.ok(end.report.includes("**3 TODOs**"), "the report in full");
  assert.ok(Array.isArray(end.transcript) && end.transcript.some((x) => x.role === "user" && /Find the TODOs/.test(x.text)) && end.transcript.some((x) => (x.calls || []).some((c) => c.startsWith("bash "))));
  const kids = events.filter((e) => e.type === "bash" && e.parent === "a1");
  assert.ok(kids.length >= 2, "the helper's steps carry parent a1");
  assert.ok(!events.some((e) => e.type === "subusage"), "the token counts stay inside");
});

test("HC2 a background helper keeps running after the chat's answer; the finished notice names its card; stop marks the card stopped", async () => {
  const { events } = await job([say("", [call("agent", { description: "Slow review", prompt: "review", subagent_type: "reviewer" }, "b1")]), say("Started it."), say("It finished.")], SUB);
  const end = events.filter((e) => e.type === "agent" && e.id === "b1").at(-1);
  assert.equal(end.status, "done"); assert.equal(end.background, true);
  const note = events.find((e) => e.type === "note" && /Background agent agent-1 finished/.test(e.text));
  assert.ok(note && note.card === "b1", "the notice links to card b1");
  // Stop, the page's way (the background list's Stop calls the same stop stop_job uses).
  const bg = new Map(); const entry = { id: "agent-1", description: "x", stopReq: false }; bg.set("agent-1", { entry, done: false, kind: "agent" });
  assert.equal(G.stopBgTask(bg, "agent-1").code, 0); assert.equal(entry.stopReq, true);
});

test("HC3 a permission card raised by a helper carries its name, color and card", () => {
  const out = [];
  const em = G.taggedEmit((e) => out.push(e), "agent-1-", "rev", { callId: "a9", color: "green" });
  em({ type: "permission", pid: "p1", id: "x", why: "run it" });
  em({ type: "bash", id: "s", command: "ls" });
  assert.equal(out[0].agent, "rev"); assert.equal(out[0].agentColor, "green"); assert.equal(out[0].agentCard, "a9");
  assert.equal(out[1].parent, "a9");
});

test("HC4 the page's Stop reaches a helper: the route accepts an agent's id, the machine's /bgstop asks the turn's stop", () => {
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.ok(routes.includes("!/^(?:agent|wf)-[0-9a-z-]{1,40}$/.test(job)"));
  const srv = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.ok(/t\.agentStop\.fn\(String\(body\.id\)\)/.test(srv) && srv.includes("agentStop: t.agentStop,"));
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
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
const shot = async (page, name) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, "helpers-chat-1130-" + name + ".png") }); };

test("HC5 the page: the card folds its steps, opens them and its conversation; the report shows in full", { skip: !chromium && "playwright not installed" }, async () => {
  const { events } = await job([say("", [call("agent", { description: "Review the TODOs", prompt: "Find the TODOs", subagent_type: "reviewer", name: "rev", run_in_background: false }, "a1")]), say("The reviewer found 3 TODOs.")], SUB);
  const at = Date.now();
  const evs = [{ type: "user", text: "Review the TODOs with a helper", at }, ...events.filter((e) => ["bash", "result", "agent", "text", "done", "note"].includes(e.type) && !(e.type === "note" && !e.card))];
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, project, evs);
    await page.waitForSelector(".cd-helper", { timeout: 15000 });
    const text = await page.textContent(".cd-helper");
    for (const t of ["rev", "reviewer", "Review the TODOs", "Done", "1 tool use", "1.7k tokens"]) assert.ok(text.includes(t), t + " in " + text);
    assert.ok(await page.$(".cd-helper .cd-agent-dot.is-purple"));
    assert.equal(await page.$(".cd-helper-body"), null, "folded by default");
    assert.ok(!(await page.textContent("#cdLog")).includes("Find the TODOs”"), "its steps are not in the main chat");
    await shot(page, "card");
    await page.click(".cd-helper-head");
    await page.waitForSelector(".cd-helper-body");
    assert.ok((await page.textContent(".cd-helper-steps")).includes("grep -rn TODO src") || (await page.textContent(".cd-helper-steps")).includes("Find the TODOs"));
    assert.ok(await page.$(".cd-helper-report :is(strong, b, li)"), "the report as markdown: " + await page.innerHTML(".cd-helper-body"));
    await page.click("[data-helper-convo]");
    await page.waitForSelector(".cd-helper-convo .cd-helper-msg");
    await shot(page, "expanded");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HC6 the page: a running background helper in the background list with Open and Stop; Stop posts its id; a helper's permission card wears its badge", { skip: !chromium && "playwright not installed" }, async () => {
  const at = Date.now();
  const evs = [
    { type: "user", text: "Check the uploads in the background", at },
    { type: "bash", id: "b1", tool: "agent", verb: "Started an agent in the background", command: "Check the uploads" },
    { type: "agent", id: "b1", agentId: "agent-1", name: "uploads", color: "green", agentType: "general-purpose", description: "Check the uploads", background: true, status: "running", toolUses: 3, tokens: 4200, ms: 9000, startedAt: at - 9000 },
    { type: "bash", id: "agent-1-c1", parent: "b1", command: "“uploads” · npm test", verb: "Ran" },
    { type: "permission", pid: "p12", id: "agent-1-c2", tool: "bash", lines: ["rm -rf tmp"], desc: "Clear tmp", agent: "uploads", agentColor: "green", agentCard: "b1", why: "Its agent “uploads”: clear tmp" },
  ];
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "running", mode: "default", turn: 1, at };
  const browser = await chromium.launch();
  try {
    const { page, st, errors } = await openChat(browser, project, evs);
    await page.waitForSelector(".cd-bg-helper", { timeout: 15000 });
    assert.ok((await page.textContent(".cd-bg")).includes("1 helper running"));
    assert.ok((await page.textContent(".cd-helper")).includes("Running"));
    assert.ok(await page.$(".cd-perm .cd-perm-agent .cd-agent-dot.is-green"), "the permission card's badge");
    assert.ok((await page.textContent(".cd-perm-agent")).includes("From helper uploads"));
    await shot(page, "background");
    await page.click(".cd-bg-helper [data-helper-go]");
    await page.waitForSelector(".cd-helper.is-open");
    await page.click(".cd-bg-helper [data-bg-stop]");
    await page.waitForFunction(() => true);
    for (let i = 0; i < 50 && !st.posts.some((p) => p.includes("/background")); i++) await page.waitForTimeout(100);
    assert.ok(st.posts.some((p) => p.includes("/projects/c1/background") && p.includes('"id":"agent-1"')), JSON.stringify(st.posts));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HC7 (Claude Code's docs) the card names the helper's model; an agent the owner stopped is cancelled: send_message is refused", async () => {
  const { events } = await job([say("", [call("agent", { description: "Review", prompt: "Find the TODOs", subagent_type: "reviewer", name: "rev", run_in_background: false }, "a1")]), say("Done.")], SUB);
  assert.ok(events.filter((e) => e.type === "agent").at(-1).model, "its model on the card");
  const agents = new Map([["agent-1", { id: "agent-1", name: "rev", status: "stopped by the owner", ownerStopped: true, messages: [] }]]);
  const out = [];
  await G.agentToolCall({ id: "m1", name: "send_message", args: { to: "rev", message: "go on" } }, { emit: (e) => out.push(e), reply: () => {}, agents, budget: { take: () => true } });
  assert.ok(out.some((e) => e.type === "result" && /cancelled/.test(e.output)), JSON.stringify(out));
});
