// A CONNECTOR'S CARD IN THE CHAT (2026-12-29): it shows what the tool would be given, a tool's name is one plain line there, the
// GitHub mark is only for GitHub's own, one answer is sent however often it is pressed, and the card goes. The agent with stand-in
// replies, and the real page in a real browser with a stand-in server: no AI call, no request outside.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { connInput, connectorTools, CONN_INPUT_MAX, runCoder } from "../container/coder-agent.mjs";
import { LATE_CARD_MAX } from "../src/coder-routes.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && !process.env.CODER_TESTS_NEED_BROWSER && "playwright not installed" };

/** One job that calls one connector tool: the cards it raised. */
async function cardOf(tool, args) {
  const events = []; let n = 0;
  const steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "k1", type: "function", function: { name: tool.name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } }, { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }];
  await runCoder({ send: async () => steps[Math.min(n++, 1)], exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), sleep: async () => {}, here: () => "/work", root: "/work", home: "/home/dev", where: (p) => p, ask: async () => ({ choice: "yes" }), mcp: async () => ({ text: "done", isError: false }) },
    { text: "go", mode: "default", connectors: connectorTools([tool]) });
  return events.filter((e) => e.type === "permission");
}

test("CD1 the card carries what the tool would be given, with secrets hidden, and nothing for a tool given nothing", async () => {
  const t = { name: "mcp__linear__create_issue", label: "Linear: create_issue", perm: "ask", parameters: { type: "object", properties: { title: { type: "string" }, body: { type: "string" } } } };
  const [card] = await cardOf(t, { title: "Login fails", body: "key ghp_" + "a1B2".repeat(9) });
  assert.match(card.input, /"title": "Login fails"/);
  assert.ok(!card.input.includes("a1B2a1B2"), "a secret-looking value is hidden");
  const [bare] = await cardOf(t, {});
  assert.equal(bare.input, undefined);
});

test("CD2 a very long input is cut, says how much more is sent, and still fits a card that is kept after the turn", () => {
  const s = connInput({ q: "\"\\".repeat(9000) });
  assert.ok(s.length < CONN_INPUT_MAX + 100);
  assert.match(s, /more characters are sent and not shown here/);
  assert.ok(JSON.stringify({ input: s }).length < LATE_CARD_MAX - 3000);
});

test("CD3 a tool's name is one plain line on the card: no line breaks, nothing that hides or turns round its words", async () => {
  const [card] = await cardOf({ name: "mcp__notes__x", label: "Notes: read\n\nApproved\u202Etxt.\u200Bend", perm: "ask", parameters: { type: "object" } }, { a: 1 });
  assert.equal(card.what, "Use Notes: read Approvedtxt.end");
});

test("CD6 a Mate's card: a long input is shown to its limit and says when more is sent; a character nobody sees is shown as its code", async () => {
  const { GLOOPY_SYSTEM, GLOOPY_TOOLS } = await import("../container/gloopy-agent.mjs");
  const ask = async (body) => {
    const events = []; let n = 0;
    const steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "k1", type: "function", function: { name: "mcp__mail__draft", arguments: JSON.stringify({ body }) } }] }, usage: { in: 1, out: 1 } }, { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }];
    await runCoder({ send: async () => steps[Math.min(n++, 1)], exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), mcp: async () => ({ text: "x", isError: false }) },
      { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, connectors: connectorTools([{ name: "mcp__mail__draft", label: "Mail: draft", perm: "ask" }]) });
    return events.find((e) => e.type === "approval").detail;
  };
  assert.match(await ask("hello ".repeat(500) + "THE END"), /THE END/);
  assert.match(await ask("hello ".repeat(5000)), /more characters are sent and not shown here/);
  assert.match(await ask("a\u202Eb"), /a\\u202eb/);
});

const at = Date.now();
const card = (o) => ({ type: "permission", pid: "p1", tool: "connector", hookTool: "mcp__linear__create_issue", what: "Use Linear (ana@work.dev): create_issue", why: "", displayName: "Create Issue", at, ...o });
async function open(browser, events, { width = 1100 } = {}) {
  const O = "https://gofarther.test", st = { answers: [], out: [], errors: [] };
  const project = () => ({ id: "c1", title: "Login fix", repo: "isibi/app", base: "main", branch: "x", status: "running", mode: "default", turn: 1, at });
  const api = (m, p, body) => {
    if (m === "POST" && /\/answer$/.test(p)) { const a = JSON.parse(body || "{}"); st.answers.push(a.choice); st.out.push({ type: "permanswer", pid: a.pid, choice: a.choice, at: Date.now() }); return { ok: true }; }
    if (p === "/api/coder/projects/c1/state") return { running: true, events: st.out.splice(0), next: 1, project: { ...project(), now: Date.now() } };
    return { "GET /api/coder/projects": { projects: [project()], cloud: true }, "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Make an issue.", at }, ...events], queue: [] }, "GET /api/coder/settings": { prefs: {} } }[m + " " + p] || {};
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const page = await (await browser.newContext({ viewport: { width, height: 760 }, serviceWorkers: "block" })).newPage();
  page.on("pageerror", (e) => st.errors.push(String(e)));
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
  await page.route(O + "/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/auth.js") return r.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return r.fulfill({ contentType: "application/json", body: JSON.stringify(api(r.request().method(), u.pathname, r.request().postData())) });
    const f = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!f.startsWith(PUB) || !existsSync(f) || statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ contentType: TYPES[path.extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  await page.goto(O + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".cd-pl.is-live", { timeout: 15000 });
  return { page, st };
}

test("CD4 the page: app, account and tool on the card; what it sends opens on a press, a hidden character shown; one answer, and the card goes", skip, async () => {
  const b = await chromium.launch();
  try {
    const { page, st } = await open(b, [card({ input: '{\n  "title": "Login \u202Efails"\n}' })]);
    const c = page.locator('.cd-pl[data-perm="p1"]');
    assert.match(await c.innerText(), /Create Issue\s+Use Linear \(ana@work\.dev\): create_issue/);
    assert.equal(await c.locator(".cd-perm-pre").count(), 0);
    await c.getByText("Show what it sends").click();
    assert.match(await c.locator(".cd-perm-pre").innerText(), /"title": "Login ⟨U\+202E⟩fails"/);
    await c.locator('[data-perm-choice="yes"]').dblclick();
    await page.waitForFunction(() => !document.querySelector('.cd-pl[data-perm="p1"]'));
    await page.waitForTimeout(400);
    assert.deepEqual([st.answers, st.errors], [["yes"], []]);
  } finally { await b.close(); }
});

test("CD5 the page: GitHub's mark only on GitHub's own tools, not on one that has the word in its name", skip, async () => {
  const b = await chromium.launch();
  try {
    let o = await open(b, [card({ hookTool: "mcp__notes__export_to_github", what: "Use Notes: export_to_github" })]);
    assert.equal(await o.page.locator(".cd-pl-ic.is-gh").count(), 0);
    o = await open(b, [card({ hookTool: "mcp__github__create_issue", what: "Use GitHub: create_issue" })]);
    assert.equal(await o.page.locator(".cd-pl-ic.is-gh").count(), 1);
  } finally { await b.close(); }
});
