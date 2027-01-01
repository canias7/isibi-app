// THE "BACKGROUND" WINDOW (owner, 2026-12-15, from his drawing, filter option B). The link above the message box is always
// there in a chat ("0 running tasks" too) and opens a window titled "Background": the kinds on the left, only what really
// runs: Helpers (forks among them, as the reference lists forks with its sub-agents), Workflows, Commands, Monitors,
// Connectors (a connector's task reads "Connector task"); the chat's scheduled prompts, /loop,
// /goal and watched pages are parked, not in the window or its count), each with its count, the picked kind's cards on the right,
// and "Show: Running ▾" at the top right with Running, Finished and All, kept in this browser. An empty kind says so in one
// quiet line with a lighter one about the kind. Only this chat. On a phone the left side is the kinds' icons alone (2026-12-30).
import { test } from "node:test";
import assert from "node:assert/strict";
import { openChat } from "./fixtures/phone-open.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { screensDir } from "./shots.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8").replace(/, #gfGloopyApp [^{,]+(?= \{)/g, "");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/** The page's bgHTML, run on its own (`st`: the page's state). */
function bgHTMLWith(list, st = {}) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  // eslint-disable-next-line no-new-func
  return new Function("S", "esc", "bgOutHTML", "call", "draw", "BG_OUT_POLL_MS", "GLOOPY", "note", "const wfLatest = () => ({ view: new Map() });\n" + "const UI_X = '<svg></svg>', GLS = () => false;\n" + page.match(/^  const sinceClock = .*$/m)[0] + "\n" + page.slice(start, end) + "\nreturn bgHTML();")({ background: list, ...st }, esc, () => "", async () => ({}), () => {}, 3000, false, () => {});
}
const P = { id: "p1" };
const LIST = () => [
  { id: "h1", helper: "agent", agentType: "Explore", desc: "Find where login redirects", at: Date.now() - 72000 },
  { id: "f1", helper: "agent", agentType: "fork", desc: "Side question", at: Date.now() },
  { id: "job1", desc: "npm run dev", at: Date.now() },
  { id: "job2", desc: "tail -f log", monitor: true, at: Date.now() },
  { id: "m1", helper: "mcp", desc: "Export the sheet", at: Date.now() },
  { id: "job3", desc: "npm test", ended: "completed" },
];
const SCHED = { chat: "p1", crons: [{ id: "c1", prompt: "check the deploy", humanSchedule: "Every 5 minutes", nextFireAt: Date.now() + 60000 }], wake: null, watches: [{ id: "pg1", title: "Launch plan" }] };
const counts = (html) => Object.fromEntries([...html.matchAll(/data-bg-kind="(\w+)"[^>]*><span class="cd-bgw-ki" aria-hidden="true"><svg [\s\S]*?<\/svg><\/span><span class="cd-bgw-kname">[\w ]+<\/span><span class="cd-bgw-n( some)?">(\d+)</g)].map((m) => [m[1], Number(m[3])]));

test("BW1 the link is always there in a chat: 0 running tasks, 1 running task, N running tasks; none outside a chat", () => {
  assert.equal(bgHTMLWith([], { project: P }), '<div class="cd-bgline"><button type="button" class="cd-bglink" data-bg-panel="1">0 running tasks</button></div>');
  assert.match(bgHTMLWith([{ id: "h1", helper: "agent", at: 1 }], { project: P }), />1 running task</);
  assert.match(bgHTMLWith(LIST(), { project: P, chatSched: SCHED }), />5 running tasks</, "five running rows; the ended command, the cron and the watched page not");
  assert.match(bgHTMLWith([{ id: "job3", desc: "npm test", ended: "completed" }], { project: P }), />0 running tasks</, "finished ones are not counted");
  assert.equal(bgHTMLWith([]), "", "no chat open: no link");
  assert.equal(bgHTMLWith([], { project: P, chatSched: { ...SCHED, chat: "other" } }).includes(">0 running tasks<"), true, "another chat's are not counted");
});

test("BW2 the window: titled Background, no subtitle, the five kinds in order with their counts; it opens on the first kind with something running", () => {
  const html = bgHTMLWith(LIST(), { project: P, chatSched: SCHED, bgPanel: {} });
  assert.match(html, /role="dialog" aria-modal="true" aria-label="Background">/);
  assert.match(html, /<div class="cd-bgp-top"><h2 class="cd-bgp-title">Background<\/h2><button type="button" class="mks-r" data-bg-close="1" aria-label="Close"><svg[\s\S]*?<\/button><\/div><div class="cd-bgw-body">/, "the title, then the X; no subtitle");
  assert.deepEqual([...html.matchAll(/cd-bgw-kname">([\w ]+)</g)].map((m) => m[1]), ["Helpers", "Helper teams", "Commands", "Watching", "Connectors"]);
  assert.deepEqual(counts(html), { helpers: 2, workflows: 0, commands: 1, monitors: 1, connectors: 1 }, "the fork counts with the helpers");
  assert.doesNotMatch(html, /check the deploy|Launch plan|data-bg-kind="(scheduled|pages)"/, "scheduled prompts and watched pages are parked, not here");
  assert.match(html, /cd-bgw-kind on" data-bg-kind="helpers" aria-pressed="true"/);
  assert.match(html, /data-bg-kind="workflows"[^>]*>[\s\S]*?<span class="cd-bgw-kname">Helper teams<\/span><span class="cd-bgw-n">0</, "a 0 count is pale");
  assert.match(html, /data-bg-kind="helpers"[^>]*>[\s\S]*?<span class="cd-bgw-kname">Helpers<\/span><span class="cd-bgw-n some">2</, "a count above 0 is dark and bold");
  assert.match(html, /Find where login redirects[\s\S]*cd-bgp-type">Explore<[\s\S]*Side question[\s\S]*cd-bgp-type">Fork</, "a helper names its type, a fork says Fork");
  assert.doesNotMatch(html, /npm run dev/, "only the picked kind's cards");
  assert.doesNotMatch(html, /Running \d|Finished \d|data-bg-sec/, "no Running or Finished headings");
  // (Nothing running: Helpers.)
  assert.match(bgHTMLWith([], { project: P, bgPanel: {} }), /cd-bgw-kind on" data-bg-kind="helpers"/);
  assert.match(bgHTMLWith([{ id: "job1", desc: "dev", at: 1 }], { project: P, bgPanel: {} }), /cd-bgw-kind on" data-bg-kind="commands"/);
});

test("BW3 Show: Running, Finished or All; the counts follow it; finished helpers kept from earlier go under Finished", () => {
  const earlier = [{ id: "earlier-1", desc: "Fix the redirect", prompt: "fix it", status: "done" }];
  const st = { project: P, chatSched: SCHED, bgPanel: {}, bgEarlier: earlier, bgEarlierFor: "p1" };
  let html = bgHTMLWith(LIST(), { ...st, bgShow: "running" });
  assert.match(html, /data-bg-showmenu="1" aria-haspopup="menu" aria-expanded="false">Show: <b>Running<\/b>/);
  assert.doesNotMatch(html, /Fix the redirect/);
  html = bgHTMLWith(LIST(), { ...st, bgShow: "finished" });
  assert.match(html, /Show: <b>Finished<\/b>/);
  assert.deepEqual(counts(html), { helpers: 1, workflows: 0, commands: 1, monitors: 0, connectors: 0 });
  assert.match(html, /Fix the redirect[\s\S]*data-bg-etr="earlier-1">View transcript<\/button> <button type="button" class="cd-bgp-link" data-bg-emsg="earlier-1">Message/);
  assert.doesNotMatch(html, /Find where login redirects/);
  html = bgHTMLWith(LIST(), { ...st, bgShow: "all" });
  assert.equal(counts(html).helpers, 3, "two running (a helper and a fork) and one finished");
  assert.match(html, /Find where login redirects[\s\S]*Fix the redirect/, "running first");
  // (The menu: Running, Finished, All; the picked one bold on a light row, no tick marks.)
  html = bgHTMLWith(LIST(), { ...st, bgShow: "finished", bgMenu: true });
  assert.match(html, /<div class="cd-bgw-menu" role="menu" aria-label="Show"><button type="button" role="menuitemradio" aria-checked="false" class="cd-bgw-mi" data-bg-show="running">Running<\/button><button type="button" role="menuitemradio" aria-checked="true" class="cd-bgw-mi on" data-bg-show="finished">Finished<\/button><button type="button" role="menuitemradio" aria-checked="false" class="cd-bgw-mi" data-bg-show="all">All<\/button><\/div>/);
  assert.doesNotMatch(html, /&#10003;|✓|type="checkbox"/);
  assert.match(css, /\.cd-bgw-mi\.on \{ background: var\(--mks-top\); font-weight: 600; \}/);
});

test("BW4 an empty kind: a quiet line for the Show choice, and a lighter one saying what the kind is", () => {
  const st = { project: P, bgPanel: {}, bgKind: "monitors" };
  assert.match(bgHTMLWith([], { ...st, bgShow: "running" }), /<div class="cd-bgw-empty"><div class="cd-bgw-empty-t">Nothing is being watched in this chat<\/div><div class="cd-bgw-empty-h">Something is watched here, like a log/);
  assert.match(bgHTMLWith([], { ...st, bgShow: "finished" }), /Nothing was watched earlier in this chat/);
  assert.match(bgHTMLWith([], { ...st, bgKind: "helpers" }), /No helpers or forks running in this chat<\/div><div class="cd-bgw-empty-h">Helpers do a part of the work for this chat[^<]*A fork of this chat/);
  assert.match(bgHTMLWith([], { ...st, bgKind: "helpers", bgShow: "finished" }), /No finished helpers or forks in this chat/);
  assert.match(bgHTMLWith([], { ...st, bgShow: "all" }), /Nothing in Watching in this chat/);
  assert.match(bgHTMLWith([], { ...st, bgKind: "connectors" }), /No connector tasks running in this chat/);
});

test("BW5 every row has its kind: forks under Helpers, workflows with their agents, commands, monitors, connectors; scheduled and pages parked", () => {
  const sched = { ...SCHED, pausedPages: { pg1: true } };
  const one = (kind, list = LIST(), st = {}) => bgHTMLWith(list, { project: P, chatSched: sched, bgPanel: {}, bgKind: kind, bgShow: "all", ...st });
  assert.match(one("helpers"), /Side question[\s\S]*cd-bgp-type">Fork</);
  assert.doesNotMatch(one("helpers"), /data-bg-kind="forks"/, "no Forks kind");
  assert.match(one("commands"), /npm run dev[\s\S]*npm test/);
  assert.match(one("monitors"), /tail -f log[\s\S]*cd-bgp-type">Watching</);
  assert.match(one("connectors"), /Export the sheet[\s\S]*cd-bgp-type">Connector task</);
  // (Parked, not deleted: the row builder and its Stop stay in the page. They are listed on the Schedule page now.)
  assert.match(page, /function chatTimerGroups\(server, names, now\)/);
  assert.doesNotMatch(one("helpers", [], { project: { ...P, goal: { condition: "tests pass", at: 1 } } }), /tests pass|check the deploy/);
  assert.match(page, /\/\/ \(PARKED 2026-12-15[^\n]*\n  const schedRows = \(\) => \{/);
  assert.match(page, /async function stopSched\(rowId\)/);
  // (A workflow and the agents inside it.)
  assert.match(page, /agents: Array\.isArray\(v\.agents\) \? v\.agents\.filter\(\(a\) => a && a\.label\)/);
  assert.match(page, /'<\/div>' \+ bgWfAgentsHTML\(b\) \+ '<button/);
  // (Stop all on Helpers and Workflows from two running helpers or workflows.)
  assert.match(one("helpers"), /data-bg-stopall="1">Stop all</);
  assert.doesNotMatch(one("commands"), /data-bg-stopall/);
});

test("BW6 the style: the wide window, the two columns, the counts' greys, the phone's icons; dark sheet made", () => {
  // (One set of rules for Coder's and a Mate's, in the small windows' colours, which are dark by themselves.)
  assert.match(css, /\.cd-bgp \{[^}]*width: 760px;[^}]*border-radius: 28px; background: var\(--mks-bx\)/);
  assert.match(css, /\.cd-bgw-body \{[^}]*grid-template-columns: 208px minmax\(0, 1fr\)/);
  assert.match(css, /\.cd-bgw-n \{[^}]*color: var\(--mks-d\)/);
  assert.match(css, /\.cd-bgw-n\.some \{ color: inherit; font-weight: 600; \}/);
  assert.match(css, /@media \(max-width: 760px\) \{[^@]*\.cd-bgw-body \{ grid-template-columns: 62px minmax\(0, 1fr\); \}[^@]*\.cd-bgw-kind \{[^}]*width: 46px; height: 46px/);
  assert.match(css, /\.cd-bgp-card \.cd-bgp-link \+ \.cd-bgp-link \{ margin-left: 14px; \}/, "View transcript and Message apart");
  const mine = css.split("\n").filter((l) => /\.cd-bg[pw](-| \{)/.test(l)); assert.ok(mine.length > 30);
  for (const l of mine) { assert.ok(l.replace(/^\s*(@media [^{]*\{ )?/, "").startsWith(":is(#gfApp, #gfGloopyApp)"), "one rule for both: " + l); assert.doesNotMatch(l.replace(/#gfApp|#gfGloopyApp|#000000\w\w/g, ""), /#[0-9a-f]{3,8}\b|rgba?\(/i, "no colour of its own, so no blue: " + l); }
  // (Remembered in this browser, read and written inside try.)
  assert.match(page, /try \{ v = localStorage\.getItem\('gf_bg_show'\) \|\| ''; \} catch \(e\) \{ v = ''; \}/);
  assert.match(page, /try \{ localStorage\.setItem\('gf_bg_show', v\); \} catch \(e\)/);
});

// ── THE PAGE IN A BROWSER ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.BGWIN_SHOTS ? process.env.BGWIN_SHOTS.replace(/\/?$/, "/") : screensDir();

test("BW7 in Chromium: 0 running tasks, the window, the Show menu by keyboard and remembered, an empty kind, Stop, Esc, dark, phone", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const busy = { background: [{ id: "h1", helper: "agent", agentType: "Explore", agentId: "a1", desc: "Find where login redirects", at: at - 72000 }, { id: "h2", helper: "agent", agentType: "fork", agentId: "a2", desc: "Check the cookie domain", at: at - 30000 }, { id: "job1", desc: "npm run dev", command: "npm run dev", at: at - 370000 }], finished: [{ id: "job2", desc: "tail -f server.log", monitor: true, ended: "completed", endedAt: at - 60000 }] };
  const earlier = [{ id: "earlier-1", name: "", type: "general-purpose", desc: "Fix the redirect", prompt: "Fix the login redirect", status: "done", endedAt: at - 240000 }];
  const sched = { ok: true, crons: [{ id: "c-7", prompt: "check the deploy and tell me if it failed", humanSchedule: "Every 10 minutes", nextFireAt: at + 300000 }], wake: { at: at + 240000, reason: "keep checking the CI run" }, triggers: [] };
  const posts = [];
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const browser = await chromium.launch();
  const errors = [];
  async function open(ctx, withBusy) {
    const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, ...(withBusy ? busy : {}) };
    const api = (m, p) => ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Fix the login redirect", at }, { type: "text", text: "On it. I started a helper to find where login redirects.", at }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
      "GET /api/coder/schedules": withBusy ? sched : { ok: true, crons: [], triggers: [] },
      "GET /api/coder/projects/c1/background": withBusy ? { ok: true, ...busy, earlier, project } : { ok: true, background: [], finished: [], earlier: [], project },
      "POST /api/coder/projects/c1/background": { ok: true, background: busy.background.filter((b) => b.id !== "h1"), untold: 1, project },
    }[m + " " + p] || {});
    const pg = await ctx.newPage();
    pg.on("pageerror", (e) => errors.push(String(e)));
    await pg.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { if (m !== "GET") posts.push(m + " " + u.pathname + " " + (route.request().postData() || "")); return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await openChat(pg, "c1");
    await pg.waitForSelector("#cdIn", { timeout: 15000 });
    await pg.waitForSelector(".cd-bglink", { timeout: 15000 });
    return pg;
  }
  const kindsText = (pg) => pg.$$eval(".cd-bgw-kind", (l) => l.map((b) => b.querySelector(".cd-bgw-kname").textContent + " " + b.querySelector(".cd-bgw-n").textContent));
  try {
    mkdirSync(SHOTS, { recursive: true });
    const shot = (pg, n) => pg.screenshot({ path: path.join(SHOTS, "bgwin-1215-" + n + ".png") });
    // 1. Nothing running: "0 running tasks", and the window opens on Helpers with its quiet line.
    let ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "light" });
    let pg = await open(ctx, false);
    assert.equal((await pg.textContent(".cd-bglink")).trim(), "0 running tasks");
    await shot(pg, "1-zero");
    await pg.click(".cd-bglink");
    await pg.waitForSelector(".cd-bgw-win");
    assert.equal((await pg.textContent(".cd-bgp-title")).trim(), "Background");
    assert.equal(await pg.getAttribute(".cd-bgw-kind.on", "data-bg-kind"), "helpers");
    assert.equal(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.bgKind), "helpers", "the picked kind has the keyboard");
    assert.equal((await pg.textContent(".cd-bgw-empty-t")).trim(), "No helpers or forks running in this chat");
    await pg.keyboard.press("Escape");
    assert.equal(await pg.locator(".cd-bgp").count(), 0, "Esc closes it");
    await ctx.close();

    // 2. Running work: the count, the window on Helpers, the Show menu.
    ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "light" });
    pg = await open(ctx, true);
    await pg.waitForFunction(() => /3 running tasks/.test(document.querySelector(".cd-bglink").textContent), null, { timeout: 15000 });
    await pg.click(".cd-bglink");
    await pg.waitForSelector(".cd-bgw-win .cd-bgp-card");
    assert.deepEqual(await kindsText(pg), ["Helpers 2", "Helper teams 0", "Commands 1", "Watching 0", "Connectors 0"]);
    assert.doesNotMatch(await pg.textContent(".cd-bgp"), /check the deploy|keep checking the CI run/, "the chat's scheduled prompts are parked");
    assert.equal(await pg.getAttribute(".cd-bgw-kind.on", "data-bg-kind"), "helpers");
    assert.match(await pg.textContent(".cd-bgw-list"), /Find where login redirects/);
    assert.equal(await pg.locator(".cd-bgw-list .cd-bgp-stop").count(), 2);
    assert.deepEqual(await pg.evaluate(() => [...document.querySelectorAll(".cd-bgw-ki, .cd-bgw-h")].map((e) => getComputedStyle(e).display).filter((d) => d !== "none")), [], "a computer shows the kinds' names, not their icons");
    assert.equal(await pg.locator(".cd-bgw-list .cd-bgp-icon svg").count(), 2, "each card has its kind's icon");
    assert.match((await pg.textContent(".cd-bgw-list")).replace(/\s+/g, " "), /Find where login redirectsExplore.*Check the cookie domainFork/, "a helper names its type, a fork says Fork");
    // The menu by keyboard: Enter opens it on the picked one, ArrowDown, Enter picks Finished.
    await pg.focus("[data-bg-showmenu]");
    await pg.keyboard.press("Enter");
    await pg.waitForSelector(".cd-bgw-menu");
    assert.equal(await pg.evaluate(() => document.activeElement.dataset.bgShow), "running");
    assert.deepEqual(await pg.$$eval(".cd-bgw-mi", (l) => l.map((b) => b.textContent + (b.classList.contains("on") ? "*" : ""))), ["Running*", "Finished", "All"]);
    await shot(pg, "2-window-helpers-menu");
    await pg.keyboard.press("Escape");
    assert.equal(await pg.locator(".cd-bgw-menu").count(), 0, "Esc closes the menu");
    assert.equal(await pg.locator(".cd-bgw-win").count(), 1, "and not the window");
    assert.equal(await pg.evaluate(() => document.activeElement.dataset.bgShowmenu), "1");
    await pg.keyboard.press("Enter");
    await pg.waitForSelector(".cd-bgw-menu");
    await pg.keyboard.press("ArrowDown");
    assert.equal(await pg.evaluate(() => document.activeElement.dataset.bgShow), "finished");
    await pg.keyboard.press("Enter");
    await pg.waitForFunction(() => /Finished/.test(document.querySelector("[data-bg-showmenu]").textContent) && !document.querySelector(".cd-bgw-menu"));
    assert.equal(await pg.evaluate(() => localStorage.getItem("gf_bg_show")), "finished", "remembered in this browser");
    assert.match(await pg.textContent(".cd-bgw-list"), /Fix the redirect[\s\S]*View transcript[\s\S]*Message/);
    assert.doesNotMatch(await pg.textContent(".cd-bgw-list"), /Find where login redirects/);
    assert.deepEqual(await kindsText(pg), ["Helpers 1", "Helper teams 0", "Commands 0", "Watching 1", "Connectors 0"]);
    // Message and View transcript have a proper gap.
    const gap = await pg.evaluate(() => { const a = document.querySelector('[data-bg-etr="earlier-1"]').getBoundingClientRect(), b = document.querySelector('[data-bg-emsg="earlier-1"]').getBoundingClientRect(); return b.left - a.right; });
    assert.ok(gap >= 14, "gap " + gap);
    // Kept after a reload.
    await pg.reload({ waitUntil: "domcontentloaded" });
    await pg.waitForSelector(".cd-bglink", { timeout: 15000 });
    await pg.click(".cd-bglink");
    await pg.waitForSelector(".cd-bgw-win");
    // (While something runs the window opens on what runs, 2026-12-30: with Finished it opened on an empty list. The pick itself is kept.)
    assert.match(await pg.textContent("[data-bg-showmenu]"), /Show: Running/); assert.equal(await pg.evaluate(() => localStorage.getItem("gf_bg_show")), "finished");
    // All, by mouse.
    await pg.click("[data-bg-showmenu]");
    await pg.click('[data-bg-show="all"]');
    await pg.waitForFunction(() => /Helpers3/.test(document.querySelector('[data-bg-kind="helpers"]').textContent));
    // An empty kind, by keyboard: Tab to a kind, Enter.
    await pg.click("[data-bg-showmenu]");
    await pg.click('[data-bg-show="running"]');
    await pg.focus('[data-bg-kind="monitors"]');
    await pg.keyboard.press("Enter");
    await pg.waitForSelector(".cd-bgw-empty");
    assert.equal((await pg.textContent(".cd-bgw-empty-t")).trim(), "Nothing is being watched in this chat");
    assert.match(await pg.textContent(".cd-bgw-empty-h"), /watched here, like a log/);
    await shot(pg, "3-empty-kind");
    // Stop still works, from Helpers.
    await pg.click('[data-bg-kind="helpers"]');
    await pg.click('.cd-bgw-list [data-bg-stop="h1"]');
    await pg.waitForFunction(() => /^(0 running tasks|1 running task|2 running tasks)$/.test(document.querySelector(".cd-bglink").textContent));
    assert.ok(posts.some((p) => p.startsWith("POST /api/coder/projects/c1/background") && p.includes('"id":"h1"')), posts.join("\n"));
    // A transcript and back keeps the kind.
    await pg.click("[data-bg-showmenu]");
    await pg.click('[data-bg-show="finished"]');
    await pg.click('[data-bg-etr="earlier-1"]');
    await pg.waitForSelector(".hc-win .hc-t");
    await pg.click("[data-bg-back]");
    await pg.waitForSelector(".cd-bgw-win");
    assert.equal(await pg.getAttribute(".cd-bgw-kind.on", "data-bg-kind"), "helpers");
    // Dark.
    await pg.click("[data-bg-showmenu]");
    await pg.click('[data-bg-show="running"]');
    await pg.evaluate(() => window.gfTheme.set("dark"));
    await pg.click("[data-bg-showmenu]");
    const dark = await pg.evaluate(() => [getComputedStyle(document.querySelector(".cd-bgp")).backgroundColor, getComputedStyle(document.querySelector(".cd-bgw-menu")).backgroundColor]);
    assert.notEqual(dark[0], "rgb(251, 251, 251)", "the window is dark");
    assert.notEqual(dark[1], "rgb(255, 255, 255)", "the menu is dark");
    await shot(pg, "4-dark");
    await pg.evaluate(() => window.gfTheme.set("light"));
    await pg.keyboard.press("Escape");
    await pg.keyboard.press("Escape");
    assert.equal(await pg.locator(".cd-bgp").count(), 0);
    await ctx.close();

    // 3. The phone: a sheet from the bottom, the same window with only the kinds' icons on the left (2026-12-30).
    ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "light", hasTouch: true });
    pg = await open(ctx, true);
    await pg.waitForFunction(() => /3 running tasks/.test(document.querySelector(".cd-bglink").textContent), null, { timeout: 15000 });
    await pg.click(".cd-bglink");
    await pg.waitForSelector(".cd-bgw-win .cd-bgp-card");
    await pg.waitForTimeout(400);
    const look = () => pg.evaluate(() => {
      const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
      return { win: r(".cd-bgw-win"), nav: r(".cd-bgw-nav"), list: r(".cd-bgw-list"), stop: r(".cd-bgp-stop"), show: r("[data-bg-showmenu]"), title: r(".cd-bgw-h"), name: document.querySelector(".cd-bgw-h").textContent,
        over: [...document.querySelectorAll(".cd-bgw-list, .cd-bgw-nav")].map((e) => e.scrollWidth - e.clientWidth),
        kinds: [...document.querySelectorAll(".cd-bgw-kind")].map((k) => { const b = k.getBoundingClientRect(), n = k.querySelector(".cd-bgw-n"), i = k.querySelector("svg").getBoundingClientRect(); return { w: b.width, h: b.height, icon: i.width, name: k.querySelector(".cd-bgw-kname").getBoundingClientRect().width, dot: getComputedStyle(n).display === "none" ? "" : n.textContent }; }) };
    });
    let lay = await look();
    assert.equal(Math.round(lay.win.b), 760); assert.equal(lay.win.x, 0); assert.equal(lay.win.w, 375);
    assert.ok(lay.nav.w <= 64 && lay.list.x >= lay.nav.r - 1 && Math.abs(lay.list.y - lay.nav.y) < 2, "the icons on the left, the cards beside them: " + JSON.stringify(lay));
    assert.deepEqual(lay.kinds.map((k) => k.dot), ["2", "", "1", "", ""], "a count only where something runs");
    for (const k of lay.kinds) assert.ok(k.w >= 44 && k.h >= 44 && k.icon >= 20 && k.name <= 1, "an icon a finger can press, its name for screen readers only: " + JSON.stringify(k));
    assert.equal(lay.name, "Helpers"); assert.ok(lay.title.r < lay.show.x, "the picked kind's name stands before Show");
    assert.deepEqual(lay.over, [0, 0], "nothing runs out at the side"); assert.ok(lay.stop.w >= 32);
    await pg.click('[data-bg-kind="commands"]');
    await pg.waitForFunction(() => document.querySelector(".cd-bgw-h").textContent === "Commands");
    assert.match(await pg.textContent(".cd-bgw-list"), /npm run dev/);
    assert.equal(await pg.getAttribute('[data-bg-kind="commands"]', "aria-pressed"), "true");
    await shot(pg, "5-phone");
    await ctx.close();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
