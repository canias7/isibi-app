// A WORKFLOW RUN IN THE CHAT AS A CARD, ITS PHASES AS NODES LEFT TO RIGHT (2026-12-09, the owner's pick: option E of the
// mockup docs/mockups/wfcard-1209.html, docs/screens/wfcard-E-1209.png). From the run's real view (coder-agents.mjs: its
// phases and each agent's phase): spinner or check, name, "Workflow · N agents · time · K phases", a chevron that opens the
// run's detail; a dotted panel of phase cards joined by arrows, one square per agent. Light, dark and phone width.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openChat as phoneChat } from "./fixtures/phone-open.mjs";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { screensDir } from "./shots.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const AGENTS = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)

const ag = (phase, status, i) => ({ n: i, label: phase + " " + i, phase, status, model: "grok", tokens: 100, ms: status === "running" ? 0 : 4000 + i * 10, at: Date.now() - 432000 });
const many = (phase, spec) => { const out = []; let i = 0; for (const [st, n] of spec) for (let k = 0; k < n; k++) out.push(ag(phase, st, ++i)); return out; };
const PH = [{ title: "Read docs" }, { title: "Compare" }, { title: "Report" }];
const running = () => ({ runId: "wf-run", name: "audit-routes", description: "Audit every route", status: "running", at: Date.now() - 432000, phases: PH, agents: [...many("Read docs", [["done", 8]]), ...many("Compare", [["done", 30], ["failed", 1], ["running", 2]])], logs: [], result: "" });
const finished = () => ({ runId: "wf-done", name: "audit-routes", description: "Audit every route", status: "done", phases: PH, agents: [...many("Read docs", [["done", 8]]), ...many("Compare", [["done", 35], ["failed", 1]]), ...many("Report", [["done", 12]])], logs: [], result: "55 routes passed" });

test("WC1 the code: a workflow run is drawn as a card from its phases and each agent's phase, which the agent side sends", () => {
  assert.match(PAGE, /return wfCardHTML\(v, agents, st, ms, String\(v\.runId \|\| ''\)\);/);
  assert.match(PAGE, /function wfPhaseNodes\(v, agents\)/);
  assert.match(PAGE, /class="cd-wfc-chev" data-bg-tr="/, "the chevron opens the run's detail, as View transcript did");
  assert.match(AGENTS, /const row = \{ n: 0, label: [^}]*phase: ph, status: "running"/, "each agent row carries its phase");
  assert.match(AGENTS, /phases: meta0 && Array\.isArray\(meta0\.phaseInfo\)/);
  for (const sel of [".cd-wfc-cv", ".cd-wfc-nd.is-run", ".cd-wfc-sq.is-r", ".cd-wfc-sq.is-f", ".cd-wfc-sq.is-w"]) assert.ok(CSS.includes("#gfApp " + sel + " {"), sel);
  assert.match(CSS, /#gfApp \.cd-wfc-cv \{[^}]*overflow-x: auto/);
  assert.doesNotMatch(CSS, /\.cd-wfc[^{]*\{[^}]*(#[0-9a-f]{3,8}\b|rgba?\()/i, "its colours are the ask card's own, light and dark (ask-card.css)");
});

async function openChat(browser, events, { width = 1100, dark = false } = {}) {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const api = (m, p) => ({
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    ["GET /api/coder/projects/" + project.id]: { project, events, queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    ["POST /api/coder/projects/" + project.id + "/background"]: { ok: true, background: [], untold: 1, project },
  }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light", serviceWorkers: "block" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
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
  await phoneChat(page);
  await page.waitForSelector(".cd-wfc", { timeout: 15000 });
  // (Wait for the style sheet to apply: under load the card is drawn before coder.css is in, and an unstyled card is wide.)
  await page.waitForFunction(() => { const n = document.querySelector(".cd-wfc-cv"); return n && getComputedStyle(n).overflowX === "auto"; }, null, { timeout: 15000 });
  return { page, errors };
}
const chatEvents = () => [
  { type: "user", text: "Audit every route", at: Date.now() - 500000 },
  { type: "text", text: "Running the audit across all routes now." },
  { type: "note", text: "Workflow audit-routes", workflow: "wf-run", wfView: running() },
  { type: "note", text: "Workflow audit-routes", workflow: "wf-done", wfView: finished() },
  { type: "text", text: "Done. 55 routes passed, one agent failed." },
];
const shotOf = async (page, name) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name) }); };

const wideOf = (page) => page.evaluate(() => [...document.querySelectorAll("body *")].filter((n) => n.getBoundingClientRect().right > window.innerWidth + 0.5).slice(0, 5).map((n) => n.tagName + "." + n.className + " " + Math.round(n.getBoundingClientRect().right)).join(", "));
for (const dark of [false, true]) test("WC2 the page" + (dark ? " (dark)" : "") + ": a running and a finished run, phases as nodes with their counts and squares; the chevron opens the run", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, chatEvents(), { dark });
    const cards = page.locator(".cd-wfc");
    assert.equal(await cards.count(), 2);
    const run = cards.nth(0), done = cards.nth(1);
    assert.equal(await run.getAttribute("data-st"), "running");
    assert.ok(await run.locator(".gf-askc-ic .cd-wfc-spin").count());
    assert.match(await run.locator(".gf-askc-l").first().textContent(), /^Workflow · 41 helpers · 7m \d+s · 3 steps$/);
    const nodes = await run.locator(".cd-wfc-nd").evaluateAll((l) => l.map((n) => [n.className, n.querySelector(".cd-wfc-nt").textContent, n.querySelector(".cd-wfc-nc").textContent, n.querySelectorAll(".cd-wfc-sq").length]));
    assert.deepEqual(nodes, [["cd-wfc-nd is-done", "✓Read docs", "8 of 8 helpers done", 8], ["cd-wfc-nd is-run", "Compare", "31 of 33 helpers done · 1 failed", 33], ["cd-wfc-nd is-wait", "○Report", "Not started yet", 0]]);
    assert.equal(await run.locator(".cd-wfc-nd .cd-wfc-sq.is-r").count(), 2);
    assert.equal(await run.locator(".cd-wfc-sq.is-f").count(), 1);
    assert.equal(await run.locator(".cd-wfc-ln").count(), 2, "arrows between the phases");
    assert.equal(await done.getAttribute("data-st"), "done");
    assert.equal(await done.locator(".gf-askc-h").textContent(), "✓Audit routes›"); assert.match(await done.locator(".gf-askc-l").first().textContent(), /^Workflow · 56 helpers · \d+s · 3 steps$/);
    assert.deepEqual(await done.locator(".cd-wfc-nc").allTextContents(), ["8 of 8 helpers done", "36 of 36 helpers done · 1 failed", "12 of 12 helpers done"]);
    assert.equal(await done.locator(".cd-wfc-nd.is-done").count(), 3);
    assert.deepEqual([await done.locator("[data-wf-save]").count(), await run.locator("[data-wf-save]").count()], [2, 0], "a finished run keeps its Save buttons");
    const look = await run.locator(".cd-wfc-nd.is-run").evaluate((n) => [getComputedStyle(n).boxShadow, getComputedStyle(n.closest(".cd-wfc")).backgroundColor]);
    assert.match(look[0], /inset/, "a ring on the step it is at"); assert.equal(look[1], dark ? "rgb(49, 49, 49)" : "rgb(239, 239, 239)", "the ask card's gray");
    assert.doesNotMatch(await page.textContent("#cdLog"), /Claude|Anthropic/);
    await shotOf(page, dark ? "wfcard-live-dark-1209.png" : "wfcard-live-1209.png");
    await run.locator(".cd-wfc-chev").click();
    await page.waitForSelector(".cd-bgp .cd-bgp-step");
    assert.equal((await page.textContent(".cd-bgp-title")).trim(), "Helper team");
    assert.ok((await page.textContent(".cd-bgp-body")).includes("Compare 31"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("WC3 the page at phone width and with a wide run: the panel scrolls or wraps, the page never scrolls sideways", { skip: !chromium && "playwright not installed" }, async () => {
  const wide = { ...running(), runId: "wf-wide", phases: Array.from({ length: 9 }, (_, i) => ({ title: "Step " + (i + 1) })), agents: Array.from({ length: 6 }, (_, i) => ag("Step " + (i + 1), i === 5 ? "running" : "done", i + 1)) };
  const evs = [{ type: "user", text: "Go", at: Date.now() }, { type: "note", text: "Workflow wide", workflow: "wf-wide", wfView: wide }];
  const browser = await chromium.launch();
  try {
    const desk = await openChat(browser, evs, { width: 900 });
    const cv = await desk.page.locator(".cd-wfc-cv").evaluate((n) => [n.scrollWidth, n.clientWidth]);
    assert.ok(cv[0] > cv[1], "nine phases scroll sideways inside the panel: " + cv);
    assert.ok(await desk.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no page overflow on a desktop: " + await wideOf(desk.page));
    const phone = await openChat(browser, chatEvents(), { width: 390 });
    assert.ok(await phone.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no page overflow on a phone: " + await wideOf(phone.page));
    const box = await phone.page.locator(".cd-wfc").first().boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
    assert.deepEqual([...desk.errors, ...phone.errors], []);
  } finally { await browser.close(); }
});
