import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// An answered question card as one line (the owner, 2026-12-11, mockup 35c): tag, question, → answer, a green check and
// "Show", which opens the full card in a popup (✕, Esc or the backdrop closes it). QLINE_SHOTS=<folder> saves screenshots.
const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.QLINE_SHOTS || "";
const at = Date.now();
const Q = { type: "question", pid: "pq1", text: "Which color?", header: "Color", options: [{ label: "Blue" }, { label: "Green" }], questions: [{ text: "Which color?", header: "Color", options: [{ label: "Blue", description: "Calm" }, { label: "Green", description: "Fresh" }] }, { text: "Which sizes?", header: "Size", multi: true, options: [{ label: "Small", description: "" }, { label: "Large", description: "" }] }], at };
async function openPage(browser, cards) {
  const ORIGIN = "https://gofarther.test";
  const project = () => ({ id: "c1", title: "Colors", repo: "isibi/app", base: "main", branch: "x", status: "idle", mode: "default", turn: 1, at });
  const api = (method, p) => {
    if (p === "/api/coder/projects/c1/state") return [200, { running: false, events: [], next: 1, project: { ...project(), now: Date.now() } }];
    return [200, {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Pick colors.", at }, ...cards, { type: "result", text: "Done: Blue.", at }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block", deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".cd-qline", { timeout: 15000 });
  return { page, errors, ctx };
}
const shot = async (page, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + ".png") }); };

test("QL1 answered: one line per question with tag, question, answer, check and Show; no full card in the chat; Show opens the popup and ✕, Esc and the backdrop close it", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openPage(browser, [Q, { type: "permanswer", pid: "pq1", choice: "answers", picks: [{ options: [0] }, { options: [1], other: "Huge" }], at }]);
    const lines = page.locator(".cd-qline");
    assert.equal(await lines.count(), 2);
    assert.match(await lines.nth(0).innerText(), /Color\s*Which color\?\s*→\s*Blue\s*✓/);
    assert.match(await lines.nth(1).innerText(), /Size\s*Which sizes\?\s*→\s*Large, Huge\s*✓\s*Show/);
    assert.equal(await page.locator("#gfApp .cd-ask").count(), 0, "no full card in the chat");
    assert.equal(await page.locator(".cd-qline-show").count(), 1);
    const before = await page.locator(".cd-qlines").boundingBox();
    await shot(page, "qline-1");
    await page.click(".cd-qline-show");
    await page.waitForSelector(".cd-qpop .cd-ask");
    assert.equal(await page.locator(".cd-qpop .cd-ask-one").count(), 2, "both questions in the popup");
    assert.equal(await page.locator(".cd-qpop input:checked").count(), 3);
    assert.deepEqual(await page.locator(".cd-qlines").boundingBox(), before, "the chat never moves");
    await shot(page, "qline-2");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".cd-qpop", { state: "detached" });
    await page.click(".cd-qline-show"); await page.waitForSelector(".cd-qpop");
    await page.mouse.click(5, 5);
    await page.waitForSelector(".cd-qpop", { state: "detached" });
    await page.click(".cd-qline-show"); await page.waitForSelector(".cd-qpop");
    await page.click(".cd-qpop [data-x]");
    await page.waitForSelector(".cd-qpop", { state: "detached" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("QL2 skipped: grey Declined (the word since 2026-12-14, denyrow-1214; it read Skipped), no check", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page } = await openPage(browser, [Q, { type: "permanswer", pid: "pq1", choice: "skip", at }]);
    assert.equal(await page.locator(".cd-qline-a.is-none").first().innerText(), "Declined");
    assert.equal(await page.locator(".cd-qline-ok").count(), 0);
  } finally { await browser.close(); }
});
