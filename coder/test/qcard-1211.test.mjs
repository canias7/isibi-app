// THE QUESTION CARD RESTYLED (owner, 2026-12-11, mockups 41bq and 41cn): option rows with a bold title and a grey
// description, Other's own box with an N/2000 count, no "Type my own answer" link, no always-on "Notes:" field: an "Add
// notes" box (same style, its own count) shows under the picked option only and still goes with the answer. Both boxes
// grow with their words. QCARD_SHOTS=<folder> saves the card unpicked and picked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.QCARD_SHOTS || "";
const at = Date.now();
const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

test("QC1 source: no link, no Notes field, boxes with counts, the card's look", () => {
  assert.doesNotMatch(ui, /Type my own answer<\/button>/);
  assert.doesNotMatch(ui, /<span>Notes:<\/span>/);
  assert.match(ui, /const ASK_BOX_MAX = 2000;/);
  assert.match(ui, /placeholder="Type your own answer"[^\n]*<span class="cd-ask-cnt">' \+ askCnt\(a\.other\)/);
  assert.match(ui, /class="cd-ask-box cd-ask-nbox"><textarea class="cd-ask-note"/);
  assert.match(css, /\.cd-ask\{border:1px solid #e3e0db;border-radius:12px;/);
  assert.match(css, /\.cd-ask-row\{[^}]*border-bottom:1px solid #eeebe6/);
  assert.match(css, /\.cd-ask-t small\{font-size:13px;color:#666/);
  assert.match(css, /\.cd-ask-cnt\{position:absolute;right:10px;top:11px/);
  assert.match(css, /\.cd-ask-in,\.cd-ask-box \.cd-ask-note\{[^}]*resize:none;overflow:hidden/);
  assert.doesNotMatch(css, /\.cd-ask-own/);
});

async function openPage(browser, cards, { dark = false, scale = 0 } = {}) {
  const ORIGIN = "https://gofarther.test";
  const st = { answers: [], out: [] };
  const project = () => ({ id: "c1", title: "Login fix", repo: "isibi/app", base: "main", branch: "fix/login-redirect", status: "running", mode: "default", turn: 1, at });
  const api = (method, p, body) => {
    if (method === "POST" && /\/answer$/.test(p)) { const a = JSON.parse(body || "{}"); st.answers.push(a); st.out.push({ type: "permanswer", pid: a.pid, choice: a.choice, ...(a.comment ? { comment: a.comment } : {}), at: Date.now() }); return [200, { ok: true }]; }
    if (p === "/api/coder/projects/c1/state") { const ev = st.out.splice(0); return [200, { running: true, events: ev, next: 1, project: { ...project(), now: Date.now() } }]; }
    if (p === "/api/coder/projects/c1/env") return [200, { envId: "e1", name: "Work", isDefault: false, script: "", vars: [], secrets: [], network: { mode: "trusted", hosts: [], defaults: true }, repos: ["isibi/app"] }];
    return [200, {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Fix the login redirect and open a pull request.", at }, ...cards], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", deviceScaleFactor: scale || (SHOTS ? 2 : 1) });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname, route.request().postData()); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".cd-pl.is-live, .cd-ask.is-live", { timeout: 15000 });
  return { page, st, errors, ctx };
}

const Q = { type: "question", pid: "pq", questions: [{ header: "Colours", text: "Which colour scheme for the bakery site?", options: [
  { label: "Warm cream and cocoa", description: "Soft ivory background, cocoa brown type, a little caramel accent. Calm and traditional." },
  { label: "Blush and berry", description: "Pale pink background, deep berry headings, a warm gold accent. Soft and celebratory." },
  { label: "Sage and linen", description: "Off-white linen background, sage green accents, charcoal type. Fresh and quiet." },
  { label: "Midnight and butter", description: "Deep navy background, butter-yellow highlights, cream type. Bold and evening-bakery." }] }], at };

test("QC2 in the browser: Add notes only under the picked option, it moves, grows, counts, and goes with the answer; no link", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, st, errors, ctx } = await openPage(browser, [Q]);
    const card = page.locator(".cd-ask.is-live");
    await card.waitFor();
    assert.equal(await card.locator("[data-ask-own]").count(), 0);
    assert.equal(await card.locator(".cd-ask-note").count(), 0, "no notes box before a pick");
    assert.equal(await card.locator(".cd-ask-notes").count(), 0);
    assert.equal(await card.locator(".cd-ask-other .cd-ask-cnt").innerText(), "0/2000");
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.setViewportSize({ width: 1100, height: 1500 }); await card.screenshot({ path: path.join(SHOTS, "qcard-unpicked.png") }); }
    await card.locator('input[value="2"]').check();
    assert.equal(await card.locator(".cd-ask-note").count(), 1);
    assert.equal(await card.locator('.cd-ask-row:has(input[value="2"]) .cd-ask-note').count(), 1, "under the picked option");
    await card.locator('input[value="0"]').check();
    assert.equal(await card.locator(".cd-ask-note").count(), 1);
    assert.equal(await card.locator('.cd-ask-row:has(input[value="0"]) .cd-ask-note').count(), 1, "it moves with the pick");
    const note = card.locator(".cd-ask-note");
    const h0 = await note.evaluate((x) => x.offsetHeight);
    await note.fill("Use this one, but make the sage a bit darker on the buttons so they stand out more, keep the linen background very light, and put the charcoal type on the menu prices too.");
    assert.ok((await note.evaluate((x) => x.offsetHeight)) > h0, "the box grows with its words");
    assert.equal(await note.evaluate((x) => x.scrollHeight <= x.clientHeight + 2), true, "no scroll inside");
    assert.match(await card.locator(".cd-ask-nbox .cd-ask-cnt").innerText(), /^\d+\/2000$/);
    if (SHOTS) await card.screenshot({ path: path.join(SHOTS, "qcard-picked.png") });
    await card.locator(".cd-ask-go").click();
    for (let t = 0; t < 50 && !st.answers.length; t++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(st.answers.length, 1);
    assert.equal(st.answers[0].choice, "answers");
    assert.deepEqual(st.answers[0].answers[0].options, [0]);
    assert.match(st.answers[0].answers[0].notes, /^Use this one/);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

// TICK BOXES ON A QUESTION WITH SEVERAL ANSWERS (owner, 2026-12-15: "the questions dont need switches lol, it was for the
// settings"): the answers you pick are choices, not settings, so the card keeps plain tick boxes (no switch).
// QTICK_SHOT=<file> saves the card (light, scale 2).
test("QC4 in the browser: a question with several answers shows tick boxes, not switches, and sends the picks", { skip: !chromium && "playwright not installed" }, async () => {
  const M = { type: "question", pid: "pm", questions: [{ header: "Pages", text: "Which pages should the bakery site have?", multi: true, options: [
    { label: "Menu", description: "Breads, cakes and pastries with prices." },
    { label: "Order online", description: "Pick up times and a simple basket." },
    { label: "Our story", description: "The bakers, the shop and how it started." },
    { label: "Visit us", description: "Address, map and opening hours." }] }], at };
  const browser = await chromium.launch();
  try {
    const { page, st, errors, ctx } = await openPage(browser, [M], { scale: process.env.QTICK_SHOT ? 2 : 0 });
    const card = page.locator(".cd-ask.is-live");
    await card.waitFor();
    assert.equal(await card.locator('input[type="checkbox"]').count(), 5, "four options and Other");
    assert.equal(await card.locator("input.cd-switch, input[role=switch]").count(), 0, "no switches on a question card");
    assert.equal(await card.locator('input[type="checkbox"]').first().evaluate((x) => getComputedStyle(x).appearance), "auto", "the browser's own tick box");
    await card.locator('input[value="0"]').check();
    await card.locator('input[value="3"]').check();
    if (process.env.QTICK_SHOT) { mkdirSync(path.dirname(process.env.QTICK_SHOT), { recursive: true }); await page.setViewportSize({ width: 1100, height: 1300 }); await card.screenshot({ path: process.env.QTICK_SHOT }); }
    await card.locator(".cd-ask-go").click();
    for (let t = 0; t < 50 && !st.answers.length; t++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(st.answers.length, 1);
    assert.deepEqual(st.answers[0].answers[0].options, [0, 3]);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
