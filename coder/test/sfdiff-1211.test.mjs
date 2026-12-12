// A FILE'S DIFF IN PLACE IN THE FILES CARD (owner-approved 2026-12-11, mockup 47in): a row's click opens its diff under it,
// a second click closes it; one coloured marker per line, never doubled; at most 10 lines high, a longer one scrolls.
// SFDIFF_SHOT=<file> saves a picture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PUB = new URL("../public/", import.meta.url).pathname;

test("the code: rows open in place, 10 lines high at most, Geist Mono", () => {
  const js = read("public/coder.js"), css = read("public/coder.css");
  assert.match(js, /data-sf-diff=/);
  assert.match(css, /#gfApp \.cd-sfd \{[^}]*border-radius: 8px;[^}]*max-height: 240px; overflow-y: auto;[^}]*12\.5px\/24px 'Geist Mono'/);
  assert.match(css, /#gfApp \.cd-sfd-l\.a \{ background: #e9f6ec; \}/);
  assert.match(css, /#gfApp \.cd-sfd-l\.a \.cd-sfd-m \{ color: #1f9d55; \}/);
  const fn = js.slice(js.indexOf("function sfDiffHTML"), js.indexOf("function aiMetaHTML"));
  assert.ok(!/Claude|Anthropic/.test(fn));
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

async function openPage(browser, { events: evIn = null, commits = [], marks = [{ turn: 1, ev: 0 }],  width = 1400, height = 900, starting = false, connectors = [{ id: "a", name: "Linear", on: true, tools: [] }, { id: "b", name: "Notion", on: true, tools: [] }, { id: "c", name: "Sentry", on: false, tools: [] }], store = null } = {}) {
  const ORIGIN = "https://gofarther.test";
  const at = Date.now();
  const st = { running: false, sent: 0, starting };
  const events = evIn || [
    { type: "user", text: "Fix the login button", at: at - 5 * 60000 },
    { type: "done", text: "Fixed: the button now signs you in.", at: at - 4 * 60000 },
  ];
  const project = () => ({ id: "c1", title: "Fix the login button", repo: "ana/shop", base: "main", branch: "coder/c1", status: st.running ? "running" : "done", mode: "acceptEdits", turn: 1, at, marks, commits, ...(st.running && st.starting ? { starting: { id: "s", at } } : {}) });
  const api = (method, p) => {
    if (method === "POST" && p === "/api/coder/projects/c1/rewind") { st.rewound = st.body; return { project: project(), events }; }
    if (method === "POST" && p === "/api/coder/projects/c1/message") { st.running = true; st.sent++; return { project: project() }; }
    return {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events, queue: [] },
      "GET /api/coder/projects/c1/state": { running: st.running, events: [], next: 2, project: project() },
      "GET /api/coder/projects/c1/env": { envId: "default", name: "Default", isDefault: true, environments: [{ id: "default", name: "Default" }] },
      "GET /api/coder/projects/c1/connectors": { connectors },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {};
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript((s) => {
    window.__copied = [];
    try { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); } catch { /* */ }
    if (s !== null) try { localStorage.setItem("cd.rpanel", s); } catch { /* */ }
  }, store);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e) + (process.env.CD_DEBUG ? e.stack : "")));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/") && route.request().method() === "POST") st.body = route.request().postDataJSON();
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname)) });
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#gfApp .cd-meta-u", { timeout: 15000 });
  return { page, st, errors };
}


test("in the page: a row opens its diff in place, again closes it; a 30-line diff scrolls in a 10-line box; no doubled markers", { skip: !chromium && "Playwright's Chromium is not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const at = Date.now();
    const long = Array.from({ length: 30 }, (_, k) => "+" + (k === 0 ? "# Title" : k === 1 ? "- item" : "line " + k + " of the new page, long enough to wrap when the window is narrow and the card is small"));
    const upd = ["@@ -3,2 +3,2 @@", " keep", "-#old", "+#new"];
    const events = [
      { type: "user", text: "Add a page", at: at - 60000 },
      { type: "bash", id: "a", tool: "write", command: "docs/page.md" }, { type: "result", id: "a", code: 0, change: { kind: "create", add: 30, del: 0, lines: long } },
      { type: "bash", id: "b", tool: "edit", command: "src/app.js" }, { type: "result", id: "b", code: 0, change: { kind: "update", add: 1, del: 1, lines: upd } },
      { type: "done", text: "Added the page.", at: at - 30000 },
    ];
    const { page, errors } = await openPage(browser, { width: 1000, events });
    await page.waitForSelector("#gfApp .cd-sf-file");
    assert.equal(await page.locator("#gfApp .cd-sfd").count(), 0, "closed at first");
    assert.equal(await page.locator("#gfApp .cd-rpanel .cd-lpr, #gfApp .cd-lpr-diff").count(), 0);
    await page.locator("#gfApp .cd-sf-file").first().click();
    await page.waitForSelector("#gfApp .cd-sfd");
    assert.equal(await page.locator("#gfApp .cd-sf-file").first().getAttribute("aria-expanded"), "true");
    const box = await page.locator("#gfApp .cd-sfd").evaluate((el) => { const s = getComputedStyle(el); return { h: el.clientHeight, sh: el.scrollHeight, oy: s.overflowY, mh: s.maxHeight, r: s.borderRadius, inCard: !!el.closest(".cd-sf-files") }; });
    assert.equal(box.mh, "240px"); assert.equal(box.oy, "hidden"); // (10 lines, then "Show all 30 lines ⌄": the flow video, 2026-12-12)
    assert.match(await page.textContent("#gfApp .cd-idiff-card [data-sfd-all]"), /^Show all 30 lines ⌄$/); assert.equal(box.r, "8px"); assert.ok(box.inCard);
    assert.ok(box.h <= 242 && box.sh > box.h, "cut at 10 lines: " + JSON.stringify(box));
    const rows = await page.$$eval("#gfApp .cd-sfd-l", (a) => a.map((x) => [x.querySelector(".cd-sfd-n").textContent, x.querySelector(".cd-sfd-m").textContent, x.querySelector(".cd-sfd-t").textContent]));
    assert.equal(rows.length, 30);
    assert.deepEqual(rows[0], ["1", "+", "# Title"]);
    assert.deepEqual(rows[1], ["2", "+", "- item"]);
    assert.ok(rows.every((r) => !/^[+\-]/.test(r[2]) || r[2] === "- item"), "no doubled marker");
    assert.equal(await page.locator("#gfApp .cd-sfd-l.a .cd-sfd-m").first().evaluate((el) => getComputedStyle(el).color), "rgb(31, 157, 85)");
    if (process.env.SFDIFF_SHOT) await page.locator("#gfApp .cd-sf-files").evaluate((el) => el.scrollIntoView({ block: "center" })), await page.screenshot({ path: process.env.SFDIFF_SHOT });
    await page.locator("#gfApp .cd-sf-file").first().click();
    await page.waitForFunction(() => !document.querySelector("#gfApp .cd-sfd"));
    await page.locator("#gfApp .cd-sf-file").nth(1).click();
    await page.waitForSelector("#gfApp .cd-sfd");
    const r2 = await page.$$eval("#gfApp .cd-sfd-l", (a) => a.map((x) => [x.querySelector(".cd-sfd-n").textContent, x.querySelector(".cd-sfd-m").textContent, x.querySelector(".cd-sfd-t").textContent]));
    assert.deepEqual(r2, [["3", "", "keep"], ["4", "−", "#old"], ["4", "+", "#new"]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
