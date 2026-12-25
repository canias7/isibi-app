// THE SKILLS PAGE, LIKE CONNECTORS (owner, 2026-12-05: the Skills page "similar to the connectors"): Yours and Discover, a
// search, rows with an icon, /name, one line ending in "…" when cut, a grey source tag, a read-only detail view, Add moving a
// skill to Yours; the sidebar's info marks; and no sideways jump of the Connectors page between its tabs.
// SKILLS_SHOTS=<dir> also writes the owner's screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import * as W from "../src/coder-plugins.mjs";
import { skillEventList } from "../container/coder-skills.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.SKILLS_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name) }); };

const LONG = "Creating and developing startup hooks for cloud sessions. Use only when the owner asks for a SessionStart hook committed to their repository. Not for setting up a cloud environment or a repository checkout, and never for machine set-up scripts.".slice(0, 200);
const SKILLS = skillEventList([
  { name: "startup-hook-skill", description: LONG, user: true, dir: "/Users/ana/shop4/.coder/skills/startup-hook-skill", body: "# Startup hooks\n\nWrite .coder/hooks/start.sh and register it in settings.json." },
  { name: "deploy", description: "How we deploy the shop", user: true, dir: "/Users/ana/shop4/.coder/skills/deploy", body: "Run npm run build, then wrangler deploy." },
  { name: "batch", argHint: "<instruction>", description: "Make a large change across the codebase in parallel. Researches the codebase, splits the work into 5 to 30 independent units of similar size, and presents a plan for approval.", user: true, builtin: true, body: "Batch instructions." },
  { name: "simplify", argHint: "[what to focus on]", description: "Review the changed code for reuse, simplification and efficiency, then apply the fixes.", user: true, builtin: true, body: "Simplify instructions." },
  { name: "docs-writer:changelog", description: "Write a changelog entry", user: true, source: "plugin docs-writer", body: "Changelog steps." },
], "/Users/ana/shop4");

async function openPage(browser, { width = 1280, height = 860, scheme = "light" } = {}) {
  const at = Date.now();
  const project = () => ({ id: "c1", title: "Shop work", where: "local", folder: "/Users/ana/shop4", status: "idle", mode: "acceptEdits", turn: 1, at, marks: [] });
  const events = [{ type: "user", text: "hi" }, { type: "skills", list: SKILLS }, { type: "done", text: "Hello." }];
  const saved = [{ name: "standup", description: "Write my daily standup from yesterday's commits.", body: "Read git log --since=yesterday and write three lines." }];
  const posts = [];
  const many = Array.from({ length: 24 }, (_, i) => ({ name: "Service " + (i + 1), url: "https://mcp" + i + ".example.dev/mcp", about: "A test service", group: "Developer tools" }));
  const api = (m, p, body) => {
    if (m !== "GET") posts.push([m, p, body]);
    if (p === "/api/coder/owner-skills" && m === "POST") { const n = JSON.parse(body).name; const c = W.SKILL_CATALOG.find((s) => s.name === n); saved.push({ ...c }); return [200, { ok: true }]; }
    if (p.startsWith("/api/coder/owner-skills/") && m === "DELETE") { const n = decodeURIComponent(p.split("/").pop()); saved.splice(saved.findIndex((s) => s.name === n), 1); return [200, { ok: true }]; }
    if (p.startsWith("/api/coder/owner-skills/")) { const s = saved.find((x) => x.name === decodeURIComponent(p.split("/").pop())); return s ? [200, { ok: true, skill: s }] : [404, { error: "no such skill" }]; }
    if (p === "/api/coder/owner-skills") return [200, { ok: true, saved: saved.map(({ body: _b, ...s }) => s), plugin: [{ name: "docs-writer:changelog", description: "Write a changelog entry", source: "plugin docs-writer" }], catalog: W.SKILL_CATALOG.map((s) => ({ name: s.name, description: s.description, saved: saved.some((x) => x.name === s.name) })) }];
    return [200, { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events, queue: [] }, "GET /api/coder/projects/c1/state": { running: false, events: [], next: events.length, project: project() },
      "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [{ id: "k1", name: "mcpdemo", url: "https://demo.example.dev/mcp", status: "ok", tools: [], custom: true }], catalog: many } }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: scheme });
  if (scheme === "dark") await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, data] = api(route.request().method(), u.pathname, route.request().postData()); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }); }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  // (Not listed in a browser since 2026-12-24: opened by its address.)
  await page.waitForFunction(() => window.CoderView && window.CoderView._state.projects); await page.evaluate(() => { window.CoderView.split.open("c1"); });
  return { page, errors, posts };
}
async function openSkills(page) {
  await page.waitForSelector("#gfApp .cd-msg, #gfApp .cd-log", { timeout: 15000 });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  await page.click("#cdSidePlugins");
  await page.click('[data-hub-tab="skills"]');
  await page.waitForSelector(".sk [data-sk-open='standup']");
}

test("skillEventList: each skill's source, its file and the start of its text", () => {
  const by = Object.fromEntries(SKILLS.map((s) => [s.name, s]));
  assert.equal(by.deploy.source, "folder");
  assert.equal(by.deploy.file, ".coder/skills/deploy/SKILL.md");
  assert.equal(by.batch.source, "builtin");
  assert.equal(by.batch.hint, "<instruction>"); assert.equal(by.batch.text, undefined);
  assert.equal(by["docs-writer:changelog"].source, "plugin");
  assert.equal(by["docs-writer:changelog"].plugin, "docs-writer");
  const big = skillEventList([{ name: "x", user: true, body: "a".repeat(3000), dir: "/r/.coder/commands", command: true }], "/r")[0];
  assert.equal(big.text.length, 1500); assert.equal(big.cut, true); assert.equal(big.file, ".coder/commands/x.md");
  assert.deepEqual(skillEventList([{ name: "hidden", user: false }]), []);
});

test("the Worker gives one saved or catalog skill's text for the detail view", async () => {
  const store = new Map();
  const bucket = { get: async (k) => (store.has(k) ? { text: async () => store.get(k), json: async () => JSON.parse(store.get(k)) } : null), put: async (k, v) => { store.set(k, typeof v === "string" ? v : String(v)); }, delete: async (k) => { store.delete(k); }, list: async () => ({ objects: [] }) };
  const req = (m, b) => new Request("https://x/", { method: m, ...(b ? { body: JSON.stringify(b) } : {}) });
  await W.handlePluginRoutes(req("POST", { name: "mine", description: "Mine.", body: "Do it my way." }), bucket, "u1", ["owner-skills"]);
  const one = await (await W.handlePluginRoutes(req("GET"), bucket, "u1", ["owner-skills", "mine"])).json();
  assert.equal(one.skill.body, "Do it my way."); assert.equal(one.skill.source, "saved");
  const cat = await (await W.handlePluginRoutes(req("GET"), bucket, "u1", ["owner-skills", "explain-code"])).json();
  assert.equal(cat.skill.source, "catalog"); assert.match(cat.skill.body, /entry point/);
  assert.equal((await W.handlePluginRoutes(req("GET"), bucket, "u1", ["owner-skills", "nope"])).status, 404);
});

test("no vendor name is written by the Skills page's code", () => {
  const src = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  const part = src.slice(src.indexOf("THE SKILLS PAGE (the sidebar"), src.indexOf("window.CoderPluginsUI = {"));
  // (".claude/skills" is the folder path skills live in, not a name.)
  assert.doesNotMatch(part, /(?<!\.)claude|anthropic/i);
});

test("page in Chromium: the Skills page (tabs, search, one line with …, source tags, detail, Add, Remove) and Connectors without a sideways jump", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, posts } = await openPage(browser);
    await openSkills(page);
    // (No "i" marks in the sidebar since the settings screen, 2026-12-11: Plugins is one item.)
    assert.equal(await page.$("#gfColTools .gf-sinfo"), null);
    // Yours: the folder's own skills first (tagged with the folder's name), then yours, plugins', built in.
    const rows = () => page.$$eval(".sk [data-sk-open]", (r) => r.map((e) => [e.querySelector(".sk-n").textContent, e.querySelector(".sk-tag").textContent]));
    assert.deepEqual(await rows(), [["/startup-hook-skill", "shop4"], ["/deploy", "shop4"], ["/standup", "Yours"], ["/docs-writer:changelog", "Plugin"], ["/batch", "Built in"], ["/simplify", "Built in"]]);
    const text = await page.textContent(".sk");
    assert.doesNotMatch(text, /This repository|THIS REPOSITORY|From your plugins|install a plugin under Plugins|<instruction> ·|\[what to focus on\] ·/);
    // A description cut by the machine ends in "…" at a word; a long one is one line, cut by the page with an ellipsis.
    const line = (n) => page.$eval(".sk [data-sk-open='" + n + "'] .sk-line", (e) => ({ t: e.textContent, cs: getComputedStyle(e).textOverflow, ws: getComputedStyle(e).whiteSpace, h: e.getBoundingClientRect().height }));
    const cut = await line("startup-hook-skill");
    assert.equal(LONG.length, 200); assert.match(cut.t, /environment or a repository…$/); assert.equal(cut.cs, "ellipsis"); assert.equal(cut.ws, "nowrap"); assert.ok(cut.h < 24);
    assert.match((await line("batch")).t, /^Make a large change/);
    await shot(page, "01-skills-yours.png");
    // Search filters the open tab by name and description.
    await page.fill("#skQ", "deploy the");
    await page.waitForFunction(() => document.querySelectorAll(".sk [data-sk-open]").length === 1);
    assert.deepEqual(await rows(), [["/deploy", "shop4"]]);
    await shot(page, "02-skills-yours-searched.png");
    await page.fill("#skQ", "zzzz");
    await page.waitForFunction(() => /No skill matches\./.test(document.querySelector(".sk .sk-empty")?.textContent || ""));
    await page.fill("#skQ", "");
    await page.waitForFunction(() => document.querySelectorAll(".sk [data-sk-open]").length === 6);
    // The detail view, by keyboard: the hint, the file, the text read-only; back returns to the row.
    await page.focus(".sk [data-sk-open='batch']");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".sk .sk-how");
    assert.match(await page.textContent(".sk .sk-how"), /Type \/batch in the message box, then what it asks for: \/batch <instruction>/);
    assert.match(await page.textContent(".sk .sk-where"), /Built into Coder/);
    assert.equal(await page.$(".sk textarea, .sk input:not(#skQ)"), null);
    await page.click(".sk [data-sk='back']");
    await page.waitForFunction(() => document.activeElement && document.activeElement.dataset.skOpen === "batch");
    await page.click(".sk [data-sk-open='deploy']");
    await page.waitForSelector(".sk .sk-text");
    assert.equal(await page.textContent(".sk .sk-where"), "shop4/.coder/skills/deploy/SKILL.md");
    assert.match(await page.textContent(".sk .sk-text"), /wrangler deploy/);
    await shot(page, "03-skills-detail.png");
    await page.keyboard.press("Escape");
    // A saved skill's text comes from the Worker; Remove is offered there.
    await page.click(".sk [data-sk-open='standup']");
    await page.waitForFunction(() => /git log --since=yesterday/.test(document.querySelector(".sk .sk-text")?.textContent || ""));
    assert.ok(await page.$(".sk [data-sk='remove']"));
    await page.click(".sk [data-sk='back']");
    // Discover: the catalog with Add; after Add the skill is in Yours and gone from Discover.
    await page.click(".sk [data-tab='discover']");
    await page.waitForSelector(".sk [data-sk='add'][data-sk-name='explain-code']");
    assert.equal(await page.$(".sk [data-tab='discover'][aria-selected='true']") !== null, true);
    await shot(page, "04-skills-discover.png");
    await page.click(".sk [data-sk='add'][data-sk-name='explain-code']");
    await page.waitForFunction(() => /explain-code is added: it is in Yours/.test(document.querySelector(".sk").textContent) && !document.querySelector(".sk [data-sk-name='explain-code']"));
    assert.ok(posts.some((x) => x[0] === "POST" && x[1] === "/api/coder/owner-skills" && /explain-code/.test(x[2])));
    await page.click(".sk [data-tab='yours']");
    await page.waitForFunction(() => { const r = document.querySelector(".sk [data-sk-open='explain-code'] .sk-tag"); return r && r.textContent === "Yours"; });
    // Remove from the detail view.
    await page.click(".sk [data-sk-open='explain-code']");
    await page.click(".sk [data-sk='remove']"); await page.click(".cd-sure-yes"); // (Asked first since 2026-12-22.)
    await page.waitForFunction(() => /explain-code is deleted\./.test(document.querySelector(".sk").textContent) && !document.querySelector(".sk [data-sk-open='explain-code']"));
    // Skills's content does not move sideways between its tabs.
    const left = () => page.$eval(".sk .cx-in", (e) => Math.round(e.getBoundingClientRect().left));
    const l1 = await left(); await page.click(".sk [data-tab='discover']"); await page.waitForSelector(".sk [data-sk='add']");
    assert.equal(await left(), l1);
    // Connectors: the same, between a short Yours and a long Discover.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "connectors" })));
    await page.waitForSelector(".cd-page[data-page='pconnectors'] .cx [data-tab='discover']");
    const cl = () => page.$eval(".cd-page[data-page='pconnectors'] .cx-in", (e) => Math.round(e.getBoundingClientRect().left));
    const c1 = await cl();
    await shot(page, "07-connectors-yours.png");
    await page.click(".cx [data-tab='discover']");
    await page.waitForSelector(".cx [data-act='connect']");
    assert.ok(await page.evaluate(() => [...document.querySelectorAll(".cd-page, .cd-page .cx")].some((e) => e.scrollHeight > e.clientHeight)), "Discover is long enough to scroll"); // (the Plugins page's Connectors tab since 2026-12-12)
    assert.equal(await cl(), c1);
    await shot(page, "08-connectors-discover.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("page in Chromium: the Skills page in dark and at 640 px", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const dark = await openPage(browser, { scheme: "dark" });
    await openSkills(dark.page);
    assert.equal(await dark.page.$eval(".cd-page", (e) => getComputedStyle(e).backgroundColor), "rgb(27, 27, 27)");
    assert.notEqual(await dark.page.$eval(".sk .sk-tag", (e) => getComputedStyle(e).backgroundColor), "rgb(241, 241, 241)");
    await shot(dark.page, "05-skills-yours-dark.png");
    assert.deepEqual(dark.errors, []);
    const narrow = await openPage(browser, { width: 640, height: 860 });
    await narrow.page.waitForSelector("#gfApp .cd-log", { timeout: 15000 });
    await narrow.page.goto("https://gofarther.test/plugins/skills", { waitUntil: "domcontentloaded" });
    await narrow.page.waitForSelector(".sk [data-sk-open='standup']", { timeout: 15000 });
    assert.ok(await narrow.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    // (The list can be drawn again when the chat's fresh skills arrive: wait on the live element and measure it in the page.)
    await narrow.page.waitForFunction(() => { const e = document.querySelector(".sk [data-sk-open='standup'] .sk-tag"); return !!e && e.getBoundingClientRect().right <= window.innerWidth; }, null, { timeout: 15000 });
    await shot(narrow.page, "06-skills-yours-640.png");
    assert.deepEqual(narrow.errors, []);
  } finally { await browser.close(); }
});
