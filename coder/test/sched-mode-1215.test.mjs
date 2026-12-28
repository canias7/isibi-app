// A NEW SCHEDULED TASK'S MODE ON ITS CARD (the owner, 2026-12-15): when Coder creates a scheduled task from a chat it may set
// the task's mode to Manual, Plan or Auto (never Bypass); the approval card shows it ("mode: Auto") and the owner can change it
// before clicking Create. No mode is Manual, as before. The agent's side, the runner's /answer and the page; Grok is scripted
// (no paid call). The page harness is edit-card-1207.test.mjs's, with a create_scheduled_task card. Screenshot:
// SCHED_MODE_SHOT=<file>.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, applyToolChoices } from "../container/coder-toolchoices.mjs";

const A = await import("../container/coder-agent.mjs");
const ST = await import("../container/coder-schedtasks.mjs");
const SV = await import("../container/server.mjs");
const ROOT = "/work/shop";
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const LOAD = call("tool_search", { query: "select:create_scheduled_task", max_results: 5 }, "ts");

async function job(args, answer, { choices = {} } = {}) {
  const events = [], sent = [];
  let n = 0;
  const steps = [say("", [LOAD]), say("", [call("create_scheduled_task", args, "c1")]), say("Made it.")];
  const r = await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: (e) => events.push(e),
    here: () => ROOT, root: ROOT, chatId: "shop-sm", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => answer,
    chats: { sched: async (op, a) => { sent.push([op, a]); return { ok: true, text: "Created the scheduled task " + a.taskId + "." }; } },
  }, { text: "go", mode: "default", messages: [], rules: applyToolChoices({}, choices, { starting: true }) });
  return { r, events, sent, card: events.find((e) => e.type === "permission" && e.tool === "create_scheduled_task") };
}
const TASK = { taskId: "daily-review", prompt: "Review yesterday's commits.", cronExpression: "0 9 * * 1-5" };

const ASKS = { choices: { createscheduledtask: "ask" } };
test("SM1 set to Ask before (the row is off the page and starts on Allow since 2026-12-28): the card shows the mode Coder set, Manual when none; the owner's pick on the card is the task's mode", async () => {
  let j = await job({ ...TASK, mode: "auto" }, { choice: "yes"  }, ASKS);
  assert.equal(j.card.schedMode, "auto");
  assert.match(j.card.what, / · mode: Auto$/);
  assert.deepEqual(j.sent, [["create", { ...TASK, mode: "auto" }]], "a Yes with no pick keeps Coder's mode");
  j = await job({ ...TASK, mode: "auto" }, { choice: "yes", schedMode: "plan"  }, ASKS);
  assert.deepEqual(j.sent, [["create", { ...TASK, mode: "plan" }]], "the owner changed it to Plan on the card");
  assert.deepEqual(j.events.filter((e) => e.type === "permanswer").map((e) => [e.choice, e.schedMode]), [["yes", "plan"]]);
  j = await job({ ...TASK, mode: "plan" }, { choice: "yes", schedMode: "default"  }, ASKS);
  assert.deepEqual(j.sent, [["create", { ...TASK, mode: "manual" }]], "Manual on the card");
  j = await job(TASK, { choice: "yes"  }, ASKS);
  assert.equal(j.card.schedMode, "default"); assert.match(j.card.what, / · mode: Manual$/);
  assert.deepEqual(j.sent, [["create", TASK]], "no mode: the desktop app keeps Manual, as before");
  // (A pick that is not one of the three is ignored; a No creates nothing.)
  j = await job({ ...TASK, mode: "auto" }, { choice: "yes", schedMode: "bypassPermissions"  }, ASKS);
  assert.deepEqual(j.sent, [["create", { ...TASK, mode: "auto" }]]);
  j = await job({ ...TASK, mode: "auto" }, { choice: "no", schedMode: "plan"  }, ASKS);
  assert.deepEqual(j.sent, []);
});

test("SM2 never Bypass: the call is refused before any card and before the desktop app", async () => {
  const j = await job({ ...TASK, mode: "bypassPermissions" }, { choice: "yes" });
  assert.equal(j.card, undefined, "refused by its definition, before the card (TI1, 2026-12-22)");
  assert.deepEqual(j.sent, []);
  const res = j.events.find((e) => e.type === "result" && e.id === "c1");
  assert.match(res.output, /InputValidationError: [\s\S]*Invalid option: expected one of \\?"manual\\?"\|\\?"plan\\?"\|\\?"auto\\?"/);
  assert.equal(ST.schedTaskMode("constructor"), null); assert.equal(ST.schedTaskMode("acceptEdits"), null);
  assert.equal(ST.schedTaskMode(undefined), "default"); assert.equal(ST.schedTaskMode("MANUAL"), "default");
});

test("SM3 by itself, as it starts: no card, Coder's mode goes as it set it; but with nobody asked a task is never freer than its chat", async () => {
  for (const choices of [{}, { createscheduledtask: "allow" }]) {
    let j = await job({ ...TASK, mode: "plan" }, null, { choices }); assert.equal(j.card, undefined); assert.deepEqual(j.sent, [["create", { ...TASK, mode: "plan" }]]);
    j = await job({ ...TASK, mode: "auto" }, null, { choices }); assert.equal(j.card, undefined); assert.deepEqual(j.sent, [["create", { ...TASK, mode: "manual" }]], "an Auto task made from a Manual chat starts in Manual");
    assert.match(String(j.events.find((e) => e.type === "result" && e.id === "c1").output), /Manual/);
  }
});

test("SM4 the runner's /answer keeps the card's pick only with a Yes, and only Manual, Plan or Auto", () => {
  const src = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(src, /\(choice === "yes" \|\| choice === "always"\) && \["default", "plan", "auto"\]\.includes\(body\.schedMode\) \? \{ schedMode: body\.schedMode \} : \{\}/);
  assert.ok(SV);
});

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop-front";
// (The stand-in runner: "edit" asks about a file edit and waits for the answer; anything else is answered at once.)
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, kind = '', stage = 0, ans = {}, done = false, n = 0, turn = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (done) return;
    if (kind === 'edit') {
      if (stage === 0) { push({ type: 'permission', pid: 'p' + turn, tool: 'create_scheduled_task', what: 'Create the scheduled task “daily-review”, on 0 9 * * 1-5: Review yesterday’s commits. · mode: Auto', schedMode: 'auto', why: 'Your Permissions page asks before this.' }); stage = 1; }
      else if (ans['p' + turn]) { const a = ans['p' + turn]; push({ type: 'permanswer', pid: 'p' + turn, choice: a.choice, comment: a.comment || '' }); if (a.choice === 'acceptEdits') push({ type: 'mode', mode: 'acceptEdits', by: 'card' }); push({ type: 'done', text: 'Answered ' + a.choice + '.' }); done = true; }
    } else { push({ type: 'done', text: 'Done here.' }); done = true; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; kind = /schedule/.test(String(q.body.text || '')) ? 'edit' : 'other'; stage = 0; ans = {}; done = false; ev = []; turn++; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: Object.assign({ running: !done, events: ev.slice(since), next: ev.length }, done ? { result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }] } } : {}) }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-ed1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-ed1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-ed1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Looked." }], queue: [] },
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
  await p.click('.gf-item[data-chat="local-ed1"]');
  await p.waitForSelector("#cdPlanSw");
  return { p, errors };
}
const segs = (p) => p.evaluate(() => document.querySelector("#cdPlanSw span").textContent.trim() + "|" + document.querySelector("#cdPlanSw").dataset.cur);
const curIs = (p, want) => p.waitForFunction((w) => { const s = document.querySelector("#cdPlanSw"); return !!s && s.dataset.cur === w; }, want, { timeout: 15000 });
const turnModes = (p) => p.evaluate(() => window.__calls.filter((c) => c[0] === "POST" && c[1] === "/turn").map((c) => c[2].mode));
const answers = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/answer").map((c) => [c[2].choice, c[2].schedMode || ""]));
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const turnsDone = (p, k) => p.waitForFunction((k) => window.__calls.filter((c) => c[1] === "/turn").length === k && !document.querySelector(".cd-pl.is-live") && /Answered|Done here/.test(document.body.textContent), k, { timeout: 15000 });

test("SM5 browser: the card shows mode: Manual, Plan, Auto with Auto picked; the owner picks Plan and clicks Create; the answer carries Plan", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "schedule a daily review");
    const card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    const modes = await card.locator("[data-sched-mode]").evaluateAll((b) => b.map((x) => x.textContent + (x.getAttribute("aria-checked") === "true" ? "*" : "")));
    assert.deepEqual(modes, ["Manual", "Plan", "Auto*"]);
    assert.match(await card.locator(".cd-pl-smode").textContent(), /^mode:/);
    assert.doesNotMatch(await card.locator(".cd-pl-t").textContent(), /mode: Auto/, "the mode is the buttons, not repeated in the line");
    assert.equal((await card.locator(".cd-pl-t").textContent()).trim(), "Create the scheduled task daily-review");
    assert.deepEqual(await card.locator(".cd-pl-d span").allTextContents(), ["Weekdays at 9:00 AM", "Review yesterday’s commits.", "Your Permissions page asks before this."]);
    const opts = await card.locator("[data-perm-choice]").evaluateAll((b) => b.map((x) => x.dataset.permChoice + "=" + x.textContent.trim()));
    assert.equal(opts[0], "yes=Create↵");
    if (process.env.SCHED_MODE_SHOT) await card.screenshot({ path: process.env.SCHED_MODE_SHOT });
    await card.locator('[data-sched-mode="plan"]').click();
    assert.equal(await card.locator('[data-sched-mode="plan"]').getAttribute("aria-checked"), "true");
    if (process.env.SCHED_MODE_SHOT) await card.screenshot({ path: process.env.SCHED_MODE_SHOT.replace(/\.png$/, "-plan.png") });
    await card.locator('[data-perm-choice="yes"]').click();
    await turnsDone(p, 1);
    assert.deepEqual(await answers(p), [["yes", "plan"]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SM6 browser: Create with nothing changed sends Coder's mode; No sends none", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "schedule a daily review");
    let card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    await card.focus();
    await p.keyboard.press("Enter");
    await turnsDone(p, 1);
    assert.deepEqual(await answers(p), [["yes", "auto"]]);
    await sendText(p, "schedule another");
    card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    await card.locator('[data-sched-mode="default"]').click();
    await card.locator('[data-perm-choice="no"]').click();
    const tell = p.locator(".cd-pl-tell");
    if (await tell.count()) await p.keyboard.press("Escape");
    await turnsDone(p, 2);
    assert.deepEqual((await answers(p))[1], ["no", ""]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
