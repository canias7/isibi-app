// SELF-PACED /loop WAKE-UPS, the five owner-approved gaps (2026-12-09): no-op wake-ups fold into one line, Ctrl+C while idle
// cancels a pending wake-up, the iteration text points at the monitor tool, /usage shows each loop's runs and tokens, and
// the wake-up turn reads "Coder resuming /loop wake-up: <reason>".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { loopTurn } from "../container/coder-loop.mjs";
import { LOCAL_CRON_DESCRIPTIONS } from "../container/coder-schedule.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");

function pageCron(now) {
  const from = PAGE.indexOf("  const LCRON = "), to = PAGE.indexOf("  // /resume (previous session) AFTER /clear");
  assert.ok(from > 0 && to > from);
  const clock = { t: now };
  const env = { S: { project: null, running: false }, LT: new Map(), LT_ENDING: new Map(), LT_SENDING: new Map(), sent: [], bg: [], notes: [] };
  const fn = new Function("env", "Date0", `
    const S = env.S, LT = env.LT, LT_ENDING = env.LT_ENDING, LT_SENDING = env.LT_SENDING, LT_LOOKING = new Map(), GLOOPY = false;
    const Date = class extends globalThis.Date { constructor(...a) { if (a.length) super(...a); else super(Date0.t); } static now() { return Date0.t; } };
    const ltOn = (id) => !!(S.project && S.project.id === id);
    const localSend = (text, o) => env.sent.push({ text, ...o });
    const ltBgTurn = async (id, o) => { env.bg.push({ id, ...o }); return true; };
    const note = (t) => env.notes.push(t);
    const esc = (s) => String(s); const draw = () => {};
    const setInterval = () => 1, clearInterval = () => {};
    ${PAGE.slice(from, to)}
    return { LCRON, LOOP_USE, lcApply, lcTick, lcEscWake, wakeFolds, wakeLabel, WAKE_LABEL };`);
  return { ...fn(env, clock), env, clock };
}

test("W1 the wake-up turn is labelled 'Coder resuming /loop wake-up' and the reason; the model still gets the prompt", () => {
  const t0 = Date.now(), P = pageCron(t0);
  P.env.S.project = { id: "c1", where: "local" };
  P.lcApply("c1", { wakeup: { at: t0 + 60000, prompt: "(Self-paced /loop iteration.) check CI", reason: "waiting on CI", noop: true, started: t0 }, usage: [{ in: 900, out: 100 }] }, "/loop check CI");
  P.clock.t = t0 + 61000; P.lcTick();
  assert.equal(P.env.sent.length, 1);
  assert.equal(P.env.sent[0].shown, "Coder resuming /loop wake-up: waiting on CI");
  assert.match(P.env.sent[0].text, /check CI$/);
  assert.equal(P.wakeLabel(""), "Coder resuming /loop wake-up");
});

test("W2 consecutive no-op wake-ups fold (two or more); a wake-up that did something, an error or a running one does not", () => {
  const P = pageCron(Date.now());
  const wake = (noop) => [{ type: "user", text: P.wakeLabel("idle tick") }, { type: "bash", id: "s", tool: "schedule", verb: "Scheduled a wake-up", ...(noop ? { noop: true } : {}) }, { type: "done", text: "Nothing new." }];
  const evs = [{ type: "user", text: "/loop check CI" }, { type: "done", text: "ok" }, ...wake(true), ...wake(true), ...wake(true), ...wake(false), ...wake(true), { type: "user", text: "hi" }, { type: "done", text: "yo" }];
  const f = P.wakeFolds(evs, false);
  assert.deepEqual([...f.entries()], [[2, { end: 11, n: 3 }]]);
  const tail = [...wake(true), ...wake(true), ...wake(true)];
  assert.equal(P.wakeFolds(tail, true).get(0).n, 2, "the running one is left out");
  assert.equal(P.wakeFolds(tail, false).get(0).n, 3);
  const err = [...wake(true), { type: "user", text: P.wakeLabel("x") }, { type: "bash", tool: "schedule", noop: true }, { type: "error", text: "boom" }];
  assert.equal(P.wakeFolds(err, false).size, 0);
  assert.match(PAGE, /checked ' \+ n \+ ' times · no change/);
});

test("W3 the runner marks a schedule_wakeup step noop only when it was a real no-op wake-up", () => {
  assert.match(AGENT, /c\.name === "schedule_wakeup" && c\.args && c\.args\.noop === true && c\.args\.stop !== true && !said\.startsWith\("Error"\) \? \{ noop: true \}/);
});

test("W4 Esc and Ctrl+C at an idle box cancel the pending wake-up; Ctrl+C with a selection copies", () => {
  const t0 = Date.now(), P = pageCron(t0);
  P.lcApply("c1", { wakeup: { at: t0 + 120000, prompt: "p", reason: "r", noop: false } }, "/loop p");
  assert.equal(P.lcEscWake("c1"), true);
  assert.deepEqual(P.env.notes, ["Pending wakeup cancelled"]);
  assert.equal(P.lcEscWake("c1"), false);
  assert.match(PAGE, /KEY\(e\) === 'c' && !e\.isComposing && !GLOOPY && S\.project && S\.project\.where === 'local' && !S\.running && !liveCardEl\(\) && input\.selectionStart === input\.selectionEnd && !\(window\.getSelection && String\(window\.getSelection\(\)\)\) && lcEscWake/);
  assert.match(LOCAL_CRON_DESCRIPTIONS.schedule_wakeup, /Ctrl\+C while Coder is idle/);
});

test("W5 the self-paced iteration points at the monitor tool instead of polling; a fixed interval does not", () => {
  assert.match(loopTurn("check CI").text, /you may start the monitor tool instead of polling/);
  assert.doesNotMatch(loopTurn("5m check CI").text, /monitor tool/);
});

test("W6 /usage: each loop's runs and tokens (first run, wake-ups, a fixed loop's fires), kept per chat", () => {
  const t0 = Date.now(), P = pageCron(t0);
  P.lcApply("c1", { wakeup: { at: t0 + 60000, prompt: "it", reason: "r", noop: true }, usage: [{ in: 1000, out: 200 }] }, "/loop check CI");
  P.clock.t = t0 + 61000; P.lcTick();
  P.lcApply("c1", { wakeup: { at: t0 + 200000, prompt: "it", reason: "r", noop: true }, usage: [{ in: 500, out: 50 }, { in: 300, out: 10 }] }, P.wakeLabel("r"));
  P.lcApply("c1", { cronAdds: [{ id: "a1b2c3d4", cron: "*/5 * * * *", prompt: "look at the deploy", recurring: true }], usage: [{ in: 100, out: 0 }] }, "/loop 5m look at the deploy");
  P.lcApply("c1", { usage: [{ in: 40, out: 2 }] }, "look at the deploy");
  P.lcApply("c1", { usage: [{ in: 9999, out: 1 }] }, "an ordinary message");
  const m = P.LOOP_USE.get("c1");
  assert.deepEqual([...m.entries()].map(([k, u]) => [k, u.runs, u.tokens]), [["/loop check CI", 2, 2060], ["/loop 5m look at the deploy", 2, 142]]);
  assert.match(PAGE, /\['\/usage', 'See how many times each loop ran and how much text it used', \['cost', 'stats'\]\]/);
});

test("W7 no 'Claude' or 'Anthropic' in the new page code", () => {
  for (const s of ["Coder resuming /loop wake-up", "See how many times each loop ran", "No loops have run in this chat yet", "All loops: "]) assert.ok(PAGE.includes(s));
  const bits = PAGE.slice(PAGE.indexOf("const LOOP_USE"), PAGE.indexOf("function lcTimer()")) + PAGE.slice(PAGE.indexOf("// /usage: THE LOOPS"), PAGE.indexOf("function contextCmd"));
  assert.doesNotMatch(bits, /Claude|Anthropic/);
});

// REAL CHROMIUM
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.WAKE_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop-front";
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
        if (path === '/turn') { last = q.body; ev = []; push({ type: 'user', text: q.body.shown || q.body.text }, { type: 'bash', id: 'w1', tool: 'schedule', verb: 'Scheduled a wake-up', command: 'Next wake-up in 2 minutes', noop: true }, { type: 'result', id: 'w1', code: 0, output: 'ok' }, { type: 'done', text: 'Nothing new on CI. Checking again in 2 minutes: waiting on CI.' }); return { status: 200, body: { ok: true } }; }
        if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
          if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
          return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length, result: { status: 'done', usage: [{ in: 12000, out: 345 }], wakeup: { at: Date.now() + 120000, prompt: '(Self-paced /loop iteration.) check CI', reason: 'waiting on CI', noop: true, started: Date.now() }, messages: [...(last.messages || []), { role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }] } } }; }
        return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-wake1", name: "shop-front", repo: "", title: "Watch CI", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
let sid = 0;
const WAKE = (reason, noop) => [{ type: "user", text: "Coder resuming /loop wake-up: " + reason }, { type: "bash", id: "s" + (++sid), tool: "schedule", verb: "Scheduled a wake-up", command: "Next wake-up in 5 minutes", ...(noop ? { noop: true } : {}) }, { type: "result", id: "s" + sid, code: 0, output: "ok" }, { type: "done", text: noop ? "Nothing new. Checking again in 5 minutes." : "CI finished: 2 tests failed in cart.test.js." }];
const HIST = [{ type: "user", text: "/loop check CI" }, { type: "done", text: "CI is still running. Checking again in 5 minutes: waiting on CI." }, ...WAKE("waiting on CI", true), ...WAKE("waiting on CI", true), ...WAKE("waiting on CI", true), ...WAKE("waiting on CI", true), ...WAKE("CI may be done", false)];

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-wake1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") { const sl = u.searchParams.get("slash") || ""; return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", ...(sl ? { turn: loopTurn(sl.replace(/^\/loop\s*/, ""), sl, { local: true }) } : {}) }); }
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-wake1", title: "Watch CI", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: HIST, messages: [{ role: "user", content: "/loop check CI" }, { role: "assistant", content: "ok" }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-wake1"]');
  await p.waitForSelector("#cdIn");
  return { p, errors };
}
const shot = async (p, name, sel) => { if (!SHOTS) return; const el = sel ? await p.$(sel) : null; await (el || p).screenshot({ path: join(SHOTS, name) }); };
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };

test("W8 browser: four no-op wake-ups show as one line; the one that found something shows in full", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector(".cd-wakefold");
    assert.equal(await p.$$eval(".cd-wakefold", (x) => x.length), 1);
    assert.equal((await p.textContent(".cd-wakefold")).replace("\u27f3", "").trim(), "Coder resuming /loop wake-up · checked 4 times · no change");
    const body = await p.textContent("body");
    assert.ok(body.includes("Coder resuming /loop wake-up: CI may be done"));
    assert.ok(body.includes("2 tests failed in cart.test.js"));
    assert.ok(!body.includes("Nothing new. Checking again in 5 minutes."));
    await shot(p, "wakeup-1209-fold.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("W9 browser: a self-paced /loop leaves a wake-up; Ctrl+C at the idle box cancels it; /usage shows the loop's runs and tokens", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "/loop check CI");
    await p.waitForSelector(".cd-loopline", { timeout: 15000 }).catch(async (e) => { console.log("DBG", (await p.textContent("#gfApp")).slice(-800), JSON.stringify(await p.evaluate(() => window.__calls.map((c) => c[1])))); throw e; });
    assert.match(await p.textContent(".cd-loopline"), /Loop is on · next at/);
    await shot(p, "wakeup-1209-loopline.png");
    await p.focus("#cdIn");
    await p.keyboard.press("Control+c");
    await p.waitForFunction(() => document.body.textContent.includes("Pending wakeup cancelled"), null, { timeout: 10000 }).catch(async (e) => { console.log("DBG2", (await p.textContent("#gfApp")).slice(-600)); throw e; });
    assert.equal(await p.$(".cd-loopline"), null);
    await sendText(p, "/usage");
    await p.waitForSelector(".cd-usage", { timeout: 8000 }).catch(async (e) => { console.log("DBG3", (await p.textContent("#gfApp")).slice(-700)); throw e; });
    const u = (await p.textContent(".cd-usage")).replace(/\s+/g, " ");
    assert.match(u, /^Usagecheck CIRan/);
    assert.match(u, /Ran 1 time · 12\.3k pieces of text used/);
    assert.match(u, /All loops: 1 run · 12\.3k pieces of text used/);
    await shot(p, "wakeup-1209-usage.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
