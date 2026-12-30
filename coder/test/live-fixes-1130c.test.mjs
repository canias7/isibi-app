// THE SECOND LIVE RETEST OF 2026-11-30 (docs/screens/live-1130c-*.png): its failures, each reproduced here, then fixed. No paid
// call; the page runs in Chromium against a stubbed API.
// 1. Finished section: the list survives a turn's end and a machine that forgot it (the Worker keeps it with the chat); a
//    finished row wins over a stale running one; the panel's clocks tick.
// 2. Nothing running but some finished: the blue link reads "N finished tasks" until the next message.
// 3. Open in chat: the page window lives outside the chat's root, so a redraw while the reply runs no longer removes it.
// 4. The site card's Always allow line names the Permission rules page.
// 5. (Note only) `sleep 45 && echo done` is blocked as Claude Code blocks it: "Blocked: sleep 45 followed by: echo done".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { finishedMerge, finishedListOf } from "../src/coder-routes.mjs";
import { sleepBlocked } from "../container/coder-bashcheck.mjs";
import { screensDir } from "./shots.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const T = Date.UTC(2026, 10, 30, 12, 0, 0);

test("LC1 the Worker keeps the finished list with the chat: a machine that forgot it still answers it; new rows merge in, newest first", () => {
  const saved = [{ id: "job3", desc: "sleep 30 && echo hi", command: "sleep 30 && echo hi", at: T, ended: "completed", endedAt: T + 30_000 }];
  // The machine slept and started again: it has none. Before, the panel then showed "No background tasks".
  assert.deepEqual(finishedMerge([], saved).map((b) => b.id), ["job3"]);
  const merged = finishedMerge([{ id: "job4", desc: "ls", command: "ls", at: T + 40_000, ended: "failed", endedAt: T + 41_000 }, { id: "job3", desc: "x", at: T, ended: "completed", endedAt: T + 30_000 }], saved);
  assert.deepEqual(merged.map((b) => [b.id, b.ended]), [["job4", "failed"], ["job3", "completed"]]);
  assert.equal(finishedMerge(Array.from({ length: 60 }, (_, i) => ({ id: "job" + i, ended: "completed", endedAt: T + i })), []).length, 50);
  assert.equal(finishedListOf(saved)[0].endedAt, T + 30_000, "endedAt reaches the page");
  assert.match(routes, /const finished = finishedMerge\([^\n]*finishedMerge\(st\.finished, now\.finished\)\)/);
  assert.match(routes, /saved = \{ \.\.\.now, background, finished, lateCards, /);
  assert.match(routes, /finished: finishedListOf\(meta\.finished\), untold: 0/, "a parked chat answers its saved list too");
});

test("LC2 the page keeps the finished list across a turn's end and asks for it again; it no longer wipes it", () => {
  assert.doesNotMatch(page, /S\.background = undefined; S\.bgFinished = undefined; startBgWatch\(\); \}/);
  assert.match(page, /else if \(!S\.running\) \{ S\.background = undefined; startBgWatch\(\); bgFinishedNow\(\); \}/);
  assert.match(page, /S\.bgSentAt = Date\.now\(\);/, "a message sent hides the finished link");
});

test("LC4 Always allow on a site card names the Permission rules page", () => {
  assert.match(page, /saved as <code>Browser\(domain:' \+ esc\(e\.site \|\| ''\) \+ '\)<\/code> on the Permission rules page'/);
  assert.doesNotMatch(page, /\)<\/code> on the Tools page'/);
});

test("LC5 a sleep of 25 s or more then a command is blocked with Claude Code's own words (Coder matches, not stricter)", () => {
  assert.match(sleepBlocked("sleep 45 && echo done"), /^Blocked: sleep 45 followed by: echo done\./);
  assert.equal(sleepBlocked("sleep 20 && echo done"), "", "under 25 s with a command after it runs");
  assert.equal(sleepBlocked("sleep 5"), "", "a bare sleep under 25 s runs, as in Claude Code 2.1.336 (2026-12-04)");
  assert.equal(sleepBlocked("sleep 1"), "");
});

// ── IN CHROMIUM (stubbed API; no model calls) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const skip = !chromium && "playwright not installed";
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)
const ORIGIN = "https://gofarther.test";
const LINK = ORIGIN + "/page/" + "H".repeat(22);
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
async function openCoder(browser, { project: extra = {}, events, bg } = {}) {
  const now = Date.now();
  const project = { id: "c1", title: "Background check", repo: "ana/shop", base: "main", branch: "coder/c1", status: "done", mode: "acceptEdits", turn: 1, at: now, ...extra };
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    "GET /api/coder/projects/c1": { project, events: events || [{ type: "user", text: "Run sleep 30 && echo hi in the background", at: now - 90_000 }, { type: "done", text: "It finished: hi.", at: now - 5000 }], queue: [] },
    "GET /api/coder/projects/c1/background": bg || { ok: true, background: [], finished: project.finished || [], untold: 0, running: false, project },
    "GET /api/coder/gloopy": { gloopy: { id: "g1" }, browser: false, cards: [], logins: [] },
    "GET /api/coder/connectors": { ok: true, connectors: [], catalog: [], callback: "", later: [] },
    "GET /api/coder/settings": { prefs: {} },
  };
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); });
  await p.route(ORIGIN + "/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><h1>Hello 1130c</h1>" });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await p.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await p.addInitScript(() => localStorage.setItem("gf_last_place", "coder")); // (somebody who was in Coder last)
  await p.goto(ORIGIN + "/#c1", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#gfApp #cdIn", { timeout: 15000 });
  return { page: p, errors };
}

// (Since 2026-12-15 the link reads "0 running tasks" then, and the finished one is under Show: Finished. bgwin-1215.)
test("LC2b in Chromium: nothing running, one finished: the blue link reads \"0 running tasks\" and Show: Finished lists it", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const now = Date.now();
    const finished = [{ id: "job3", desc: "sleep 30 && echo hi", command: "sleep 30 && echo hi", at: now - 60_000, ended: "completed", endedAt: now - 20_000 }];
    const { page: p, errors } = await openCoder(browser, { project: { finished } });
    await p.waitForSelector("#gfApp .cd-bglink", { timeout: 15000 });
    assert.equal((await p.textContent("#gfApp .cd-bglink")).trim(), "0 running tasks");
    assert.equal(await p.$$eval("#gfApp .cd-bgline", (l) => l.length), 1, "the link only, nothing else");
    mkdirSync(SHOTS, { recursive: true });
    await p.screenshot({ path: path.join(SHOTS, "live-1130c-fix-finished-link.png") });
    await p.click("#gfApp .cd-bglink");
    await p.waitForSelector("#gfApp .cd-bgp");
    await p.waitForTimeout(300);
    await p.click("#gfApp [data-bg-kind=commands]");
    await p.click("#gfApp [data-bg-showmenu]");
    await p.click('#gfApp [data-bg-show="finished"]');
    await p.waitForSelector("#gfApp .cd-bgw-list .cd-bgp-card");
    assert.match(await p.textContent('#gfApp [data-bg-kind="commands"]'), /Commands1/);
    assert.match(await p.textContent("#gfApp .cd-bgw-list"), /Completed/);
    await p.screenshot({ path: path.join(SHOTS, "live-1130c-fix-finished-panel.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LC1b in Chromium: a running row the machine reports finished moves to Finished; a running clock ticks with the panel open", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const now = Date.now();
    const running = { id: "job5", desc: "sleep 300", command: "sleep 300", at: now - 50_000, deadline: 0 };
    const stale = { id: "job3", desc: "sleep 30 && echo hi", command: "sleep 30 && echo hi", at: now - 60_000, deadline: 0 };
    const fin = [{ id: "job3", desc: "sleep 30 && echo hi", command: "sleep 30 && echo hi", at: now - 60_000, ended: "completed", endedAt: now - 20_000 }];
    const { page: p } = await openCoder(browser, { project: { background: [running, stale], finished: fin }, bg: { ok: true, background: [running, stale], finished: fin, untold: 0, running: false } });
    await p.waitForSelector("#gfApp .cd-bglink", { timeout: 15000 });
    assert.equal((await p.textContent("#gfApp .cd-bglink")).trim(), "1 running task", "job3 is finished, not running");
    await p.click("#gfApp .cd-bglink");
    await p.waitForSelector("#gfApp .cd-bgp-when[data-bg-at]");
    const a = await p.textContent("#gfApp .cd-bgp-when[data-bg-at]");
    await p.waitForTimeout(2200);
    const b = await p.textContent("#gfApp .cd-bgp-when[data-bg-at]");
    assert.notEqual(a, b, "the clock moved: " + a + " → " + b);
  } finally { await browser.close(); }
});

test("LC3 in Chromium: Open in chat's window is outside the chat's root, so a redraw (as while a reply runs) keeps it", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const now = Date.now();
    const events = [{ type: "user", text: "Publish a tiny page", at: now - 23_000 }, { type: "page", id: "art_1", title: "Hello 1130c", version: 1, artifact: true, pageLink: LINK }, { type: "done", text: "Published.", at: now - 1000 }];
    const { page: p, errors } = await openCoder(browser, { events });
    await p.waitForSelector("#gfApp [data-page-win]", { timeout: 15000 });
    await p.click("#gfApp [data-page-win]");
    await p.waitForSelector("#cdPageWin .cd-pwin-frame");
    assert.equal(await p.$("#gfApp #cdPageWin"), null, "not inside the root a redraw replaces");
    // A redraw of the chat's root, as every streamed step makes while the reply runs.
    await p.evaluate(() => { const r = document.getElementById("gfApp"); r.innerHTML = r.innerHTML; });
    assert.ok(await p.isVisible("#cdPageWin"), "still open after the redraw");
    assert.equal(await p.getAttribute("#cdPageWin .cd-pwin-frame", "src"), LINK, "the card's own link, no fetch");
    assert.equal(await p.evaluate(([s_, a_]) => ((w) => getComputedStyle(w).position)(document.querySelector(s_), a_), ["#cdPageWin", null]), "fixed", "its styles still apply");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LC3b the window's styles follow it out of the root", () => {
  assert.match(css, /\.cd-pwin-host \.cd-pwin, #gfGloopyApp \.cd-pwin \{ position: fixed/);
  assert.match(page, /app\.id = 'cdPageWinHost'/);
});
