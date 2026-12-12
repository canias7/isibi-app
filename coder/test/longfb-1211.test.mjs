// LONG NO-WORDS (owner-approved 2026-12-11, mockups 33c-long-a/b): the No field is a textarea that grows to about 6 lines then
// scrolls; Enter sends, Shift+Enter a new line, Esc a plain No. A long "Denied." clamps to 3 lines with Show more / Show less.
//   LONGFB_SHOT=<file> saves a screenshot of a long denied ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop-front";
// (The stand-in runner: the first turn asks to create notes.txt; the owner says No with words; the step comes back not run;
// then Coder asks to create hello.txt, which waits.)
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, stage = 0, ans = {}, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const card = (pid, id, name) => ({ type: 'permission', pid, id, tool: 'write', path: '${FOLDER}/' + name, change: { kind: 'create', lines: ['+hello'], add: 1, del: 0 }, why: '' });
  const step = () => {
    if (stage === 0) { push({ type: 'text', text: 'I will create notes.txt with that line.' }, { type: 'bash', id: 'w1', tool: 'write', verb: 'Write', command: 'notes.txt' }, card('p1', 'w1', 'notes.txt')); stage = 1; }
    else if (stage === 1 && ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice, comment: ans.p1.comment || '' }, { type: 'result', id: 'w1', code: -1, ran: false, output: 'Not run: you said no.' }, { type: 'bash', id: 'w2', tool: 'write', verb: 'Write', command: 'hello.txt' }, card('p2', 'w2', 'hello.txt')); stage = 2; }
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
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; ev = []; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: true, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-ed1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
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
        "GET /api/coder/projects": { projects: [{ id: "local-ed1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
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
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };

const LONG = "Don't create notes.txt. Instead make a folder called docs, put a file called hello.txt inside it with the line hello, then also add a short README.md at the top that explains what the docs folder is for and links to hello.txt. Keep everything lowercase and don't touch any other files in the project.\nAnd one more line.";

async function openTell(s) {
  await sendText(s.p, "Create notes.txt with the line hello.");
  await s.p.locator('.cd-pl.is-live[data-perm="p1"]').waitFor({ timeout: 15000 });
  await s.p.click('.cd-pl.is-live [data-perm-choice="no"]');
  const t = s.p.locator("[data-perm-tell]");
  await t.waitFor({ timeout: 5000 });
  return t;
}
const answers = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/answer").map((c) => [c[2].choice, c[2].comment || ""]));

test("LF1 the No field: a textarea, grows then caps and scrolls; Shift+Enter a new line; Enter sends with the newline", skip, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser); const { p, errors } = s;
    const t = await openTell(s);
    assert.equal(await t.evaluate((el) => el.tagName), "TEXTAREA");
    assert.match(await t.getAttribute("placeholder"), /Esc to just say No/);
    assert.equal(await p.locator(".cd-pl-tellhint").innerText(), "Enter to send · Shift+Enter for a new line");
    const h0 = (await t.boundingBox()).height;
    await t.click();
    await p.keyboard.type("first line");
    await p.keyboard.press("Shift+Enter");
    await p.keyboard.type("second line");
    assert.equal(await t.inputValue(), "first line\nsecond line");
    const h1 = (await t.boundingBox()).height;
    assert.ok(h1 > h0 + 10, "grows: " + h0 + " -> " + h1);
    await t.fill(Array.from({ length: 14 }, (_, i) => "line " + i).join("\n"));
    await t.dispatchEvent("input");
    // (2026-12-12, permmodal-1212: the card is drawn at 1.3x in its window; the box's own height is measured unscaled.)
    const h2 = (await t.boundingBox()).height / (await t.evaluate((el) => { const b = el.closest(".cd-permmodal-box"); return b ? Number(getComputedStyle(b).zoom) || 1 : 1; }));
    assert.ok(h2 <= 146 && h2 >= 130, "caps near 6 lines: " + h2);
    assert.ok(await t.evaluate((el) => el.scrollHeight > el.clientHeight), "scrolls inside");
    await t.fill("a\nb");
    await t.press("Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"), null, { timeout: 5000 });
    assert.deepEqual(await answers(p), [["no", "a\nb"]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF2 Esc in the No field just says No", skip, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser); const { p } = s;
    const t = await openTell(s);
    await t.fill("never mind");
    await t.press("Escape");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"), null, { timeout: 5000 });
    assert.deepEqual(await answers(p), [["no", ""]]);
  } finally { await browser.close(); }
});

test("LF3 a long Denied clamps to 3 lines with Show more / Show less, keeps newlines", { skip: "2026-12-12 permmodal-1212: asks are one window at a time over a blocked app, and leave no card once answered" }, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser); const { p, errors } = s;
    const t = await openTell(s);
    await t.fill(LONG);
    await t.press("Enter");
    await p.waitForSelector('.cd-pl.is-done[data-perm="p1"] .cd-pl-denied');
    const d = p.locator('.cd-pl[data-perm="p1"] .cd-pl-denied');
    const dt = d.locator(".cd-pl-dt");
    const lh = 22;
    assert.ok(Math.abs((await dt.boundingBox()).height - 3 * lh) <= 2, "3 lines: " + (await dt.boundingBox()).height);
    const more = d.locator("[data-deny-more]");
    assert.equal(await more.innerText(), "Show more");
    assert.equal(await more.evaluate((el) => getComputedStyle(el).color), "rgb(10, 108, 116)");
    assert.match(await more.evaluate((el) => getComputedStyle(el).textDecorationLine), /underline/);
    // Wrapped lines line up under the text, not under the ✕.
    const [x, tb] = await Promise.all([d.locator(".cd-pl-x").boundingBox(), dt.boundingBox()]);
    assert.ok(tb.x > x.x + x.width, "text starts right of the ✕");
    if (process.env.LONGFB_SHOT) await p.screenshot({ path: process.env.LONGFB_SHOT });
    await more.click();
    const open = p.locator('.cd-pl[data-perm="p1"] .cd-pl-dt');
    assert.ok((await open.boundingBox()).height > 4 * lh, "expanded");
    assert.match(await open.innerText(), /project\.\nAnd one more line\./);
    assert.equal(await p.locator('.cd-pl[data-perm="p1"] [data-deny-more]').innerText(), "Show less");
    await p.click('.cd-pl[data-perm="p1"] [data-deny-more]');
    assert.ok(Math.abs((await p.locator('.cd-pl[data-perm="p1"] .cd-pl-dt').boundingBox()).height - 3 * lh) <= 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF4 the live count N/2000 in the field's top-right corner, red at 2000", skip, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser); const { p, errors } = s;
    const t = await openTell(s);
    const c = p.locator(".cd-pl-count");
    assert.equal(await c.innerText(), "0/2000");
    // (Read once the page's styles have loaded: before them, the computed value is empty.)
    await p.waitForFunction(() => { const el = document.querySelector(".cd-pl-count"); return !!el && getComputedStyle(el).fontSize === "12px"; }, null, { timeout: 15000 }).catch(() => {});
    assert.equal(await c.evaluate((el) => getComputedStyle(el).color), "rgb(153, 153, 153)");
    assert.equal(await c.evaluate((el) => getComputedStyle(el).fontSize), "12px");
    await t.click(); await p.keyboard.type("hello");
    assert.equal(await c.innerText(), "5/2000");
    const [tb, cb] = await Promise.all([t.boundingBox(), c.boundingBox()]);
    assert.ok(cb.x + cb.width <= tb.x + tb.width && cb.y >= tb.y && cb.y < tb.y + 24, "top-right inside the field");
    assert.ok(parseFloat(await t.evaluate((el) => getComputedStyle(el).paddingRight)) >= cb.width + 8, "text never runs under it");
    await t.evaluate((el) => { el.value = "x".repeat(2000); el.dispatchEvent(new Event("input", { bubbles: true })); });
    assert.equal(await c.innerText(), "2000/2000");
    assert.equal(await c.evaluate((el) => getComputedStyle(el).color), "rgb(207, 34, 46)");
    assert.equal(await t.getAttribute("maxlength"), "2000");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
