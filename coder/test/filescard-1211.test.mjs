// THE FILES A TURN CHANGED AS ONE OUTLINED CARD UNDER CODER'S ANSWER (owner, 2026-12-11, mockup 41de): a header in plain
// words with one Undo, a row per file with +N −M, and the total. FILESCARD_SHOT=<file> saves a picture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PUB = new URL("../public/", import.meta.url).pathname;
const w = (id, tool, p, kind, add, del) => [{ type: "bash", id, tool, command: p }, { type: "result", id, code: 0, change: { kind, add, del, lines: [] } }];

test("the code: one card, header words by new or changed files, one Undo, a total; floating, no box (2026-12-16)", () => {
  const js = read("public/coder.js"), css = read("public/coder.css");
  const src = js.slice(js.indexOf("function filesCardWords"), js.indexOf("function filesRowsHTML"));
  const words = new Function(src + "; return filesCardWords;")();
  const f = (k) => ({ kind: k });
  assert.equal(words([f("create"), f("create"), f("create")]), "Created 3 files");
  assert.equal(words([f("update"), f("delete")]), "Changed 2 files");
  assert.equal(words([f("create"), f("update"), f("update")]), "Created 1 file and changed 2 files");
  assert.equal(words([f("update")]), "Changed 1 file");
  const rows = js.slice(js.indexOf("function filesRowsHTML"), js.indexOf("function aiMetaHTML"));
  assert.equal(rows.split("data-files-undo").length, 2, "one Undo");
  assert.match(rows, /cd-sf-ftot">Total /);
  // (Floating since 2026-12-16, floatcards-1216: no box and no line under the header.)
  assert.doesNotMatch(css.match(/#gfApp \.cd-sf-files \{[^}]*\}/)[0], /border|background/);
  assert.doesNotMatch(css.match(/#gfApp \.cd-sf-fhead \{[^}]*\}/)[0], /border/);
  assert.match(css, /#gfApp \.cd-sf-fi \{ width: 22px;/);
  assert.doesNotMatch(css, /\.cd-sf-file \{[^}]*border/);
  assert.ok(!/Claude|Anthropic/.test(rows));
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

test("in the page: Created 1 file and changed 2 files, one Undo, a row each, Total +N −M", { skip: !chromium && "Playwright's Chromium is not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const at = Date.now();
    const events = [
      { type: "user", text: "Add a hello page", at: at - 60000 },
      ...w("a", "write", "public/hello.html", "create", 86, 0), ...w("b", "edit", "public/styles.css", "update", 12, 4), ...w("c", "edit", "launch.json", "update", 2, 1),
      { type: "done", text: "Added the hello page.", at: at - 30000 },
    ];
    const { page, st, errors } = await openPage(browser, { width: 1000, events, commits: [{ turn: 1, sha: "abc", edited: ["public/hello.html"], tracked: true }] });
    await page.waitForSelector("#gfApp .cd-sf-files");
    const t = (s) => page.$$eval(s, (a) => a.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    assert.equal(await page.locator("#gfApp .cd-sf-files").count(), 1);
    assert.deepEqual(await t("#gfApp .cd-sf-fhead"), ["Created 1 file and changed 2 filesUndo"]);
    assert.equal(await page.locator("#gfApp .cd-sf-files .cd-fbox-undo").count(), 1, "one Undo");
    assert.equal(await page.locator("#gfApp .cd-sf-file .cd-fbox-undo").count(), 0, "no Undo on a row");
    assert.deepEqual(await t("#gfApp .cd-sf-file"), ["hello.html+86⌄", "styles.css+12−4⌄", "launch.json+2−1⌄"], "each row has its open chevron");
    assert.equal((await t("#gfApp .cd-sf-ftot"))[0], "Total +100−5");
    const box = await page.locator("#gfApp .cd-sf-files").evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.borderRadius, s.backgroundColor]; });
    assert.deepEqual(box, ["0px", "0px", "rgba(0, 0, 0, 0)"], "floating, no box (floatcards-1216)");
    assert.equal(await page.locator("#gfApp .cd-sf-file").first().evaluate((el) => getComputedStyle(el).borderTopWidth), "0px");
    assert.equal(await page.locator("#gfApp .cd-sf-file .cd-add").first().evaluate((el) => getComputedStyle(el).color), "rgb(24, 122, 65)");
    assert.equal(await page.locator("#gfApp .cd-sf-file .cd-del").first().evaluate((el) => getComputedStyle(el).color), "rgb(196, 60, 60)");
    if (process.env.FILESCARD_SHOT) await page.locator("#gfApp .cd-sf-files").evaluate((el) => el.scrollIntoView({ block: "center" })), await page.screenshot({ path: process.env.FILESCARD_SHOT });
    await page.click("#gfApp .cd-sf-fhead .cd-fbox-undo");
    await page.waitForFunction(() => !document.querySelector("#gfApp .cd-sure"));
    await page.waitForTimeout(300);
    assert.deepEqual(st.rewound, { turn: 1, code: true, chat: false, undo: true });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
