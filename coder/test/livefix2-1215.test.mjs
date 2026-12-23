// LIVE FIXES 2 (2026-12-15), four flaws found testing the desktop app:
//   LF1  ultrathink shows in a rainbow in the new-chat screen's box too (it was plain there); its first turn runs at Extra high
//   LF2  /btw answers with what it already knows (the reference: no tools, "simply answer the question with the information
//        you have"); "What is the capital of France?" had got "Not in the conversation."
//   LF3  a scheduled task made from a chat reads as the Schedule page's own choices ("Weekdays at 9:00 AM"), on its card and on
//        the page; "Custom: <cron>" only for one they can't say; the card's instructions are cut at a word, with "…"
//   LF4  /btw's Fork to a helper: the chat shows only "/subtask <your question>", the helper still gets the whole note
// No model call: the agent runs on a scripted model; the page runs in Chromium with the desktop bridge stubbed.
//
//   LF2_SHOTS=<folder> node --test test/livefix2-1215.test.mjs   saves the screenshots (1280x800, scale 1)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import * as A from "../container/coder-agent.mjs";
import * as ST from "../container/coder-schedtasks.mjs";
import * as SUM from "../src/coder-summary.mjs";
import { CODER_MODELS } from "../container/coder-model.mjs";

const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const PAGE = src("../public/coder.js");
const cut = (a, b) => { const i = PAGE.indexOf(a), j = PAGE.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return PAGE.slice(i, j); };

// ── LF1 ultrathink in the new-chat box ──
test("LF1a the new-chat box has the rainbow layer, painted by the same code as a chat's box", () => {
  assert.match(PAGE, /'<div class="cd-in-hl cd-in-ut" aria-hidden="true" hidden><\/div>' \+\n\s*'<textarea id="cdNlIn"/);
  assert.match(PAGE, /const i = S\.root\.querySelector\('#cdNlIn'\); if \(i\) utBind\(i, i\.parentNode\.querySelector\('\.cd-in-ut'\)\);/);
  assert.match(PAGE, /\n        utBind\(input, ut\);\n/, "a chat's box uses it too");
  assert.match(cut("  function utBind(", "  function composerHTML() {"), /ut\.style\.font = cs\.font; ut\.style\.padding = cs\.padding; ut\.style\.letterSpacing = cs\.letterSpacing; ut\.style\.textAlign = cs\.textAlign;/);
});

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const MODEL = (CODER_MODELS.find((m) => (m.efforts || []).includes("xhigh")) || CODER_MODELS[0]).id;
test("LF1b a first message with ultrathink (as the new-chat screen sends it: an ordinary turn) runs at Extra high", async () => {
  const seen = [];
  await A.runCoder({
    send: async (req) => { seen.push(req); return say("ok"); },
    exec: async () => ({ code: 0, output: "ok\n" }), emit: () => {}, sleep: async () => {}, here: () => "/work/shop", root: "/work/shop", home: "/home/dev", chatId: "shop-lf1",
    where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p), ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false,
  }, { text: "ultrathink about the cache", mode: "auto", messages: [], model: MODEL, effort: "low" });
  assert.equal(seen[0].effort, "xhigh");
});

// ── LF2 /btw ──
test("LF2 /btw's instructions: no tools, one reply, the information it has (the conversation and its own general knowledge); never 'only from the conversation'", () => {
  for (const s of [SUM.BTW_SYSTEM, SUM.BTW_HELPER_SYSTEM]) {
    assert.match(s, /You have no tools: you cannot read files, run commands, search or take any action now, and there is no follow-up turn\./);
    assert.match(s, /your own general knowledge for anything that is not about/);
    assert.match(s, /Never say you will look, check or try something\. If you don't know the answer, say so\./);
    assert.doesNotMatch(s, /Answer only from|not in the (conversation|transcript), say so/);
    assert.doesNotMatch(s, /Claude|Anthropic/);
  }
  assert.match(SUM.BTW_SYSTEM, /never talk about being interrupted/);
  assert.match(SUM.BTW_HELPER_SYSTEM, /helper agents did/);
  const req = SUM.btwRequest([{ role: "user", content: "fix the cart" }], [], "what is the capital of France?");
  assert.equal(req.messages[0].content, SUM.BTW_SYSTEM);
  assert.equal(req.tools, undefined);
  assert.equal(req.messages.at(-1).content, "/btw what is the capital of France?");
});

// ── LF3 scheduled tasks in the page's words ──
test("LF3a the card's line keeps the instructions whole up to a word, with …", () => {
  const long = "Review the repository every weekday morning: check open pull requests, run the test suite, and summarize the results and its significant findings";
  const w = ST.SCHED_TASK_ASK_WHAT.create_scheduled_task({ taskId: "daily-review", cronExpression: "0 10 * * 1-5", prompt: long });
  assert.match(w, /: Review the repository every weekday morning: check open pull requests, run the test suite, and summarize the results… · mode: Manual$/);
  assert.equal(ST.clipWords("short one", 120), "short one");
  assert.equal(ST.clipWords("a".repeat(200), 120), "a".repeat(119) + "…", "one long word is cut where the room ends");
  assert.equal(ST.clipWords("word ".repeat(40), 30), "word word word word word word…");
});

// (The page's own functions, run as they are.)
const LSC = new Function("scAt", "SC_EVENTS", "return (() => { const LSC_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; " +
  cut("  const lscTime = (hm) =>", "\n", 0) + "\n" + cut("  function lscCronKind(cron) {", "  // WHEN A RUN REALLY STARTS") + " return { lscCronKind, lscWhen }; })();")((ms) => "AT " + ms, []);
test("LF3b a cron the Schedule page's choices can say reads as that choice; anything else stays Custom", () => {
  const t = (hm) => { const [h, m] = hm.split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
  const W = (cron) => LSC.lscWhen({ kind: "custom", cron });
  assert.equal(W("0 9 * * 1-5"), "Weekdays at " + t("09:00"));
  assert.equal(W("0 10 * * 1,2,3,4,5"), "Weekdays at " + t("10:00"));
  assert.equal(W("30 7 * * *"), "Every day at " + t("07:30"));
  assert.equal(W("0 * * * *"), "Every hour");
  assert.equal(W("15 * * * *"), "Every hour at :15");
  assert.equal(W("0 16 * * 5"), "Every Friday at " + t("16:00"));
  assert.equal(W("0 8 * * 7"), "Every Sunday at " + t("08:00"), "7 is Sunday too");
  for (const c of ["*/30 * * * *", "0 9 1 * *", "0 9 * 6 *", "0 9,17 * * *", "0 9 * * 1-3", "0 25 * * *", "61 * * * *", "0 9 * *"]) assert.equal(W(c), "Custom: " + c + " (your local time)", c);
  assert.equal(LSC.lscWhen({ kind: "weekdays", time: "09:00" }), W("0 9 * * 1-5"), "the same words as a task made on the page");
});

// ── LF4 /btw's fork: what the chat shows ──
test("LF4a the fork's bubble is '/subtask <question>'; the queued fork and the one sent from another screen keep it", () => {
  const f = cut("  async function btwFork() {", "  function btwHTML() {");
  assert.match(f, /const task = btwForkTask\(b\), text = '\/subtask ' \+ task;\n\s*const shown = '\/subtask ' \+ String\(b\.q \|\| ''\)\.trim\(\);/);
  assert.match(f, /localSend\(text, \{ typed: true, shown \}\);/);
  assert.match(PAGE, /if \(!\(opts && typeof opts\.shown === 'string' && opts\.shown\) && btwShownOf\(text\)\) opts = \{ \.\.\.\(opts \|\| \{\}\), shown: btwShownOf\(text\) \};/);
  assert.match(PAGE, /ltBgTurn\(id, \{ text: got\.text, typed: true, items: got\.items, nobody: got\.items\.every\(\(q\) => q\.nobody === true\), \.\.\.\(btwShownOf\(got\.text\) \? \{ shown: btwShownOf\(got\.text\) \} : \{\}\) \}\)/);
});

test("LF4b the agent: the chat's message is what was shown; the fork gets the whole note", async () => {
  const events = [], seen = [];
  const full = "/subtask what is the capital of France?\n\n(This continues a side question asked with /btw. Its answer, given without tools, was:\nParis.\nContinue from here with full tool access.)";
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); return say("ok"); },
    exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }),
    emit: (e) => events.push(e), sleep: async () => {}, here: () => "/work/shop", root: "/work/shop", home: "/home/dev", chatId: "shop-lf4",
    where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p), ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false,
  }, { text: full, shown: "/subtask what is the capital of France?", mode: "auto", messages: [] });
  assert.deepEqual(events.filter((e) => e.type === "user").map((e) => e.text), ["/subtask what is the capital of France?"]);
  assert.ok(seen.some((r) => JSON.stringify(r.messages).includes("Continue from here with full tool access.")), "the model and its fork get the note");
});

// ── The page in Chromium ──
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LF2_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop";
const LONG = "Review the commits pushed since yesterday on every branch, run the whole test suite, and write a short summary of what changed and its significant risks for the owner.";
const CARD_WHAT = ST.SCHED_TASK_ASK_WHAT.create_scheduled_task({ taskId: "daily-review", cronExpression: "0 10 * * 1-5", prompt: LONG, mode: "auto" });
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }];
  window.__calls = []; let ev = [], n = 0, waiting = null;
  const now = Date.now(), H = 3600000;
  const T = [
    { name: 'made-here', description: 'Made on the page', prompt: 'Check the build.', folder: '${SHOP}', schedule: { kind: 'weekdays', time: '09:00' }, cron: '0 9 * * 1-5', mode: 'default', model: '', effort: '', enabled: true, createdAt: now - 48 * H, nextRunAt: now + 20 * H, running: false, history: [], allowed: [] },
    { name: 'made-from-chat', description: 'Made by Coder in a chat', prompt: 'Review yesterday’s commits.', folder: '${SHOP}', schedule: { kind: 'custom', cron: '0 9 * * 1-5' }, cron: '0 9 * * 1-5', mode: 'default', model: '', effort: '', enabled: true, createdAt: now - 24 * H, nextRunAt: now + 20 * H, running: false, history: [], allowed: [], byChat: true },
    { name: 'every-half-hour', description: 'Made by Coder in a chat', prompt: 'Run the tests.', folder: '${SHOP}', schedule: { kind: 'custom', cron: '*/30 * * * *' }, cron: '*/30 * * * *', mode: 'default', model: '', effort: '', enabled: true, createdAt: now - 12 * H, nextRunAt: now + H / 2, running: false, history: [], allowed: [], byChat: true },
  ];
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => (window.__choose ? { ...F[0] } : null), trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push(['call', p, o.body]);
      if (p === '/turn') { n++; ev = [{ type: 'user', text: o.body.shown || o.body.text }];
        if (/schedule/.test(o.body.text || '')) { ev.push({ type: 'permission', pid: 'p' + n, tool: 'create_scheduled_task', what: ${JSON.stringify(CARD_WHAT)}, schedMode: 'auto', why: 'Your Permissions page asks before this.' }); waiting = 'p' + n; }
        else ev.push({ type: 'done', text: 'Answer ' + n + '.' });
        return { status: 200, body: { ok: true } }; }
      if (p === '/answer') { waiting = null; ev.push({ type: 'permanswer', pid: o.body.pid, choice: o.body.choice }, { type: 'done', text: 'Made it.' }); return { status: 200, body: { ok: true } }; }
      if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (p === '/state') { const run = !!waiting, since = Number((/since=([0-9]+)/.exec(o.path) || [])[1]) || 0; return { status: 200, body: Object.assign({ running: run, events: ev.slice(since), next: ev.length }, run ? {} : { result: { status: 'done', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Answer.' }] } }) }; }
      return { status: 200, body: { ok: true } }; } },
    scheduled: { list: async () => JSON.parse(JSON.stringify(T)), create: async () => ({ ok: true }), edit: async () => ({ ok: true, task: T[0] }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }),
      runNow: async () => ({ ok: true }), started: async () => true, failed: async () => true, ended: async () => true, ready: async () => true, onRun: () => () => {}, onChanged: () => () => {} } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Shop chat", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 1, colorScheme: "light" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], btw = [];
  const st = { made: false, turn: 0 };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { st.turn++; return j({ ok: true, project: { ...LOCAL, turn: st.turn } }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/projects/local-shop1/btw") {
        if (m === "POST") { const q = JSON.parse(req.postData() || "{}").question; btw.push(q); return j({ ok: true, answer: "Paris.", thread: [{ q, a: "Paris.", at: Date.now() }] }); }
        return j({ ok: true, thread: [] });
      }
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }] },
        "GET /api/coder/projects": { projects: st.made ? [{ ...LOCAL, turn: st.turn }] : [] },
        "GET /api/coder/projects/local-shop1": { project: { ...LOCAL, turn: st.turn }, events: [], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/schedules": { ok: true, tasks: [], chats: [], max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  return { p, errors, btw };
}
async function chat(browser, first = "look at the app") {
  const s = await site(browser);
  await s.p.evaluate(() => { window.__choose = true; });
  await s.p.click("#cdNlOpenFolder");
  await s.p.waitForSelector("#cdNlOpenFolder.is-on");
  await s.p.fill("#cdNlIn", first);
  await s.p.press("#cdNlIn", "Enter");
  await s.p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
  await s.p.waitForSelector("#cdIn");
  return s;
}
const turns = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn").map((c) => c[2]));

test("LF1c browser: the new-chat box draws ultrathink in a rainbow over its own letters, and sends it as typed", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlIn");
    await p.keyboard.type("please ultrathink about the cache");
    await p.waitForSelector("#cdNlForm .cd-in-ut:not([hidden]) .cd-ut");
    assert.equal(await p.textContent("#cdNlForm .cd-in-ut .cd-ut"), "ultrathink");
    const geo = await p.evaluate(() => { const l = document.querySelector("#cdNlForm .cd-in-ut"), i = document.querySelector("#cdNlIn"), a = l.getBoundingClientRect(), b = i.getBoundingClientRect(), ls = getComputedStyle(l), is = getComputedStyle(i), w = l.querySelector(".cd-ut").getBoundingClientRect(); return { at: [Math.round(a.left - b.left), Math.round(a.top - b.top), Math.round(a.width - i.clientWidth)], font: [ls.fontSize, ls.lineHeight, ls.paddingTop] + "|" + [is.fontSize, is.lineHeight, is.paddingTop], word: [Math.round(w.left - b.left), Math.round(w.top - b.top)] }; });
    assert.deepEqual(geo.at, [0, 0, 0], "the layer sits on the box");
    const [lf, bf] = geo.font.split("|"); assert.equal(lf, bf, "the layer has the box's own font and padding");
    // (The word sits where the box's own letters are: measured against the same text laid out by the box's font.)
    const want = await p.evaluate(() => { const i = document.querySelector("#cdNlIn"), cs = getComputedStyle(i), c = document.createElement("canvas").getContext("2d"); c.font = cs.font; return Math.round(c.measureText("please ").width + parseFloat(cs.paddingLeft)); });
    await shot(p, "1-newchat-ultrathink");
    assert.ok(Math.abs(geo.word[0] - want) <= 1, "word at " + geo.word[0] + ", letters at " + want);
    await p.fill("#cdNlIn", 'what does "ultrathink" do');
    await p.dispatchEvent("#cdNlIn", "input");
    await p.waitForSelector("#cdNlForm .cd-in-ut[hidden]", { state: "attached" });
    await p.fill("#cdNlIn", "ultrathink about the cache");
    await p.dispatchEvent("#cdNlIn", "input");
    await p.evaluate(() => { window.__choose = true; });
    await p.click("#cdNlOpenFolder");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
    assert.equal((await turns(p))[0].text, "ultrathink about the cache", "sent as typed; the runner raises the turn (LF1b)");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF3c browser: the create card says 'Weekdays at 10:00 AM' and the instructions cut at a word; the Schedule page names a chat-made task as the page's own", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.fill("#cdIn", "schedule a review every weekday at 10");
    await p.press("#cdIn", "Enter");
    const card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    const d = await card.locator(".cd-pl-d span").allTextContents();
    assert.equal(d[0], "Weekdays at 10:00 AM");
    assert.equal(d[1], "Review the commits pushed since yesterday on every branch, run the whole test suite, and write a short summary of what…");
    assert.doesNotMatch(d.join(" "), /Cron|0 10 \* \* 1-5/);
    // (The card shows as a window in the middle; it fades in.)
    if (SHOTS) { await p.waitForTimeout(600); await shot(p, "3a-create-card"); }
    await card.locator('[data-perm-choice="yes"]').click();
    await p.waitForFunction(() => document.body.textContent.includes("Made it."));
    await p.click("#cdSideSchedule");
    await p.waitForSelector("[data-lsc-pick]");
    const when = (n) => p.locator('[data-lsc-pick="' + n + '"] .cd-sc-when').textContent();
    assert.equal(await when("made-from-chat"), await when("made-here"));
    assert.equal(await when("made-from-chat"), "Weekdays at 9:00 AM");
    assert.equal(await when("every-half-hour"), "Custom: */30 * * * * (your local time)");
    await p.click('[data-lsc-pick="made-from-chat"]');
    await p.waitForFunction(() => /Repeats\s*Weekdays at 9:00 AM/.test(document.body.innerText));
    await shot(p, "3b-schedule-page");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF4c browser: /btw answers, Fork to a helper shows '/subtask <question>' as your message; the helper gets the whole note", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, btw } = await chat(browser);
    await p.fill("#cdIn", "/btw what is the capital of France?");
    await p.press("#cdIn", "Enter");
    const box = p.locator(".cd-btw[data-btw-box]");
    await box.locator(".cd-btw-a", { hasText: "Paris." }).waitFor({ timeout: 10000 });
    assert.deepEqual(btw, ["what is the capital of France?"]);
    await box.locator("[data-btw-fork]").click();
    await p.waitForFunction(() => window.__calls.filter((c) => c[1] === "/turn").length === 2);
    const t = (await turns(p))[1];
    assert.equal(t.shown, "/subtask what is the capital of France?");
    assert.match(t.text, /^\/subtask what is the capital of France\?\n\n\(This continues a side question asked with \/btw\. Its answer, given without tools, was:\nParis\.\nContinue from here with full tool access\.\)$/);
    await p.waitForFunction(() => document.body.textContent.includes("Answer 2."));
    const bubbles = await p.locator(".cd-user").allInnerTexts();
    assert.ok(bubbles.some((x) => x.split("\n")[0].trim() === "/subtask what is the capital of France?"), JSON.stringify(bubbles));
    assert.ok(!bubbles.some((x) => /This continues a side question/.test(x)), "the note is not shown as yours");
    await shot(p, "4-btw-fork-bubble");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
