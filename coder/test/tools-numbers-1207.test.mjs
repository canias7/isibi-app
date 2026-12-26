// NO SIZE NUMBERS ON THE TOOLS PAGE (the owner, 2026-12-07): the lines "Instructions N · Input N characters" under each
// row, and under each of a Browser row's tools, are gone. A row keeps its name, its line, its (i) tip and its picker; a
// row that stands for several tools still lists their names, with no numbers.
import { openAllFolds } from "./pm-open-all.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { rowSize } from "../src/coder-routes.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, cleanToolChoices, changeToolChoice, applyToolChoices } from "../container/coder-toolchoices.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = process.env.TOOLS_PUB || new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.TOOLS_SHOTS || "";

test("TN1 the page's code no longer writes the size lines", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /cd-tl-size|' · Input '|characters<\/small>/);
  assert.doesNotMatch(readFileSync(new URL("../public/coder.css", import.meta.url), "utf8"), /cd-tl-size/);
});

test("TN2 in the browser: no numbers under any row; Browser rows list their tools' names; tips and pickers stay", { skip: !chromium && "playwright not installed" }, async () => {
  const rows = SHOWN_TOOL_ROWS.map((r) => ({ ...r, size: rowSize(r) }));
  const API = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
    "GET /api/coder/tool-choices": { ok: true, rows, groups: SHOWN_TOOL_GROUPS, choices: { agent: "deny" } } };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/tools", { waitUntil: "domcontentloaded" });
    // (The page's groups fold since 2026-12-17: all opened here.)
    await page.waitForSelector(".cd-tools .cd-pm-fold", { timeout: 15000 });
    await openAllFolds(page);
    await page.waitForSelector('.cd-tools .cd-tl-row[data-tool="browser"]', { timeout: 15000 });
    const helpers = page.locator('.cd-pm-fold[data-pm-fold="g:Helpers"]');
    const browserRow = page.locator('.cd-tl-row[data-tool="browser"]');
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await helpers.screenshot({ path: path.join(SHOTS, "helpers.png") }); await browserRow.evaluate((r) => r.scrollIntoView({ block: "center" })); await browserRow.screenshot({ path: path.join(SHOTS, "browser-row.png") }); }
    if (process.env.TOOLS_PUB) return; // (the "before" pictures, from the old page)
    const text = await page.textContent(".cd-tools");
    assert.doesNotMatch(text, /Instructions \d|Input \d|characters/);
    assert.equal(await page.$$eval(".cd-tl-size", (x) => x.length), 0);
    const names = await browserRow.locator(".cd-tl-names").textContent();
    assert.match(names, /navigate/); assert.doesNotMatch(names, /\d/);
    // (The tool rows: the Permissions page of 2026-12-15 also has command, folder and connector rows below them.)
    assert.equal(await page.$$eval('.cd-pm-fold[data-pm-fold^="g:"] .cd-tl-row', (rs) => rs.every((r) => r.querySelector(".cd-ti-tip") && (r.querySelector(".gfp-sw") || r.querySelector("[data-search-sw]") || r.querySelector(".cd-tl-locked")) && r.querySelector("small"))), true);
    assert.equal(await page.$$eval('.cd-tl-row[data-tool="read"] .cd-tl-names', (x) => x.length), 0, "a one-tool row lists nothing");
    // (Agent: no row since 2026-12-11, always allowed.)
    assert.equal(await page.$$eval('.cd-tl-row[data-tool="agent"]', (x) => x.length), 0);
    for (const id of ["write", "artifact"]) assert.deepEqual(await page.$$eval('.cd-tl-row[data-tool="' + id + '"] input[type=radio]', (o) => o.map((x) => x.value)), ["allow", "ask", "deny"], id + " keeps Never");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TN3 Agent is always allowed (2026-12-11): a saved Never or Ask reads as Always allow; a written deny rule still blocks it", () => {
  // (Since 2026-12-15 saved choices are moved to the two lists, v 2; Agent has none in the Auto list either.)
  assert.deepEqual(cleanToolChoices({ agent: "deny", write: "deny" }), { agent: "allow", write: "deny", "auto:write": "deny", v: 2 });
  assert.deepEqual(cleanToolChoices({ agent: "ask" }), { agent: "allow", v: 2 });
  assert.match(changeToolChoice({}, "agent", "ask").error, /always allowed/);
  assert.ok(!SHOWN_TOOL_ROWS.some((r) => r.id === "agent"), "no Agent row on the Tools page");
  const r = applyToolChoices({}, { agent: "deny" });
  assert.ok(!r.deny.includes("Agent") && !r.toolChoices.deny.includes("Agent"), "the page's Never is not applied");
  assert.ok(applyToolChoices({ deny: ["Agent"] }, {}, { starting: true }).deny.includes("Agent"), "a settings file's deny rule stays");
});
