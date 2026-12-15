// A LOCAL CHAT'S FILE-EDIT CARD (the owner, 2026-12-07: "Lets just do yes and no and tell coder what to do differently, if
// they want it to allow for the session then they can leave it in always allow"): only "Yes" and "No, and tell Coder what to
// do differently" (Esc), whose words go back to the model. The Tools page decides whether a card comes at all: Always allow,
// no card; Never, refused; Ask, this card. Grok is stubbed: no paid call.
//   EDIT_CARD_SHOT=<file> saves the card (deviceScaleFactor 2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, applyToolChoices } from "../container/coder-toolchoices.mjs";

const A = await import("../container/coder-agent.mjs");
const ROOT = "/work/shop";
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

async function job(steps, { mode = "default", answers = [], rules = null } = {}) {
  const events = [], seen = [], cards = [];
  let n = 0, k = 0;
  const r = await A.runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: (e) => events.push(e),
    here: () => ROOT, root: ROOT, where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answers[k++] || null; },
  }, { text: "go", mode, rules });
  const told = (id) => { for (const q of seen) for (const m of q.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { r, events, cards, told };
}

test("EC2 Tools page: Always allow gives no card; Never refuses without a card", async () => {
  const allow = await job([say("", [call("write", { path: "a.md", content: "x\n" }, "w1")]), say("Done.")], { rules: applyToolChoices({ allow: [], ask: [], deny: [] }, { write: "allow" }) });
  assert.equal(allow.cards.length, 0);
  const never = await job([say("", [call("write", { path: "a.md", content: "x\n" }, "w1")]), say("Done.")], { rules: applyToolChoices({ allow: [], ask: [], deny: [] }, { write: "deny" }) });
  assert.equal(never.cards.length, 0);
  assert.match(never.told("w1"), /denied|not allowed|Never/i);
});

test("EC3 No with words: the words go back to the model with the refusal", async () => {
  const a = await job([say("", [call("write", { path: "a.md", content: "x\n" }, "w1")]), say("ok")], { answers: [{ choice: "no", comment: "put it in notes.md instead" }] });
  assert.equal(a.cards.length, 1);
  assert.equal(a.r.mode, "default");
  assert.match(a.told("w1"), /put it in notes\.md instead/);
});

// ── In the browser ──────────────────────────────────────────────────────────────────────────────────────────────────────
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
      if (stage === 0) { push({ type: 'permission', pid: 'p' + turn, tool: 'edit', path: '${FOLDER}/cart.js', change: { kind: 'update', lines: ['-  return total;', '+  return total + tax;'] }, why: 'Do you want to make this edit to ${FOLDER}/cart.js?', toEdits: true }); stage = 1; }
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
      if (path === '/turn') { last = q.body; kind = /edit/.test(String(q.body.text || '')) ? 'edit' : 'other'; stage = 0; ans = {}; done = false; ev = []; turn++; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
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
const answers = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/answer").map((c) => [c[2].choice, c[2].comment || ""]));
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const turnsDone = (p, k) => p.waitForFunction((k) => window.__calls.filter((c) => c[1] === "/turn").length === k && !document.querySelector(".cd-pl.is-live") && /Answered|Done here/.test(document.body.textContent), k, { timeout: 15000 });

test("EC4 browser: the card has only Yes and \"No, and tell Coder what to do differently\"; Enter is Yes; the chat stays in Auto", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "edit the cart");
    const card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    const opts = await card.locator("[data-perm-choice]").evaluateAll((b) => b.map((x) => x.dataset.permChoice + "=" + x.textContent.trim()));
    assert.deepEqual(opts, ["yes=Yes↵", "no=No, and tell Coder what to do differentlyesc"]);
    if (process.env.EDIT_CARD_SHOT) await card.screenshot({ path: process.env.EDIT_CARD_SHOT });
    await card.focus();
    await p.keyboard.press("Shift+Tab");
    assert.deepEqual(await answers(p), [], "Shift+Tab answers nothing");
    await card.focus();
    await p.keyboard.press("Enter");
    await turnsDone(p, 1);
    assert.deepEqual(await answers(p), [["yes", ""]]);
    // (A new chat starts in Auto, the owner 2026-12-15; before, "Auto" was the name of the 'default' mode.)
    await curIs(p, "auto");
    assert.equal(await segs(p), "Auto|auto");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("EC5 browser: Esc opens \"tell Coder what to do differently\"; Enter sends No with the words; Esc there sends a plain No", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "edit the cart");
    const card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    await card.focus();
    await p.keyboard.press("Escape");
    const tell = p.locator("[data-perm-tell]");
    await tell.waitFor({ timeout: 5000 });
    await p.waitForFunction(() => document.activeElement && document.activeElement.dataset.permTell === "p1", null, { timeout: 5000 });
    await tell.fill("use tax.js instead");
    await p.keyboard.press("Enter");
    await turnsDone(p, 1);
    assert.deepEqual(await answers(p), [["no", "use tax.js instead"]]);
    await curIs(p, "auto");
    await sendText(p, "edit it again");
    await p.locator(".cd-pl.is-live").waitFor({ timeout: 15000 });
    await p.click('.cd-pl.is-live [data-perm-choice="no"]');
    await p.locator("[data-perm-tell]").waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
    await turnsDone(p, 2);
    assert.deepEqual((await answers(p))[1], ["no", ""]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("EC6 the page: a local edit card has no allow-all-edits or don't-ask-again option; no vendor names", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(js.includes("if (typeof isEditCard === 'function' && isEditCard(e)) return [['yes', 'Yes'], ...(e.claudeDir === true ? [['claudeDir', 'Yes, and allow Coder to edit its own settings for this session']] : []), ['no', 'No, and tell Coder what to do differently']];"));
  assert.ok(!/Claude|Anthropic/.test(js));
});
