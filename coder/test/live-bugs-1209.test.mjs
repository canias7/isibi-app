// TWO BUGS FROM THE LIVE TEST OF 2026-12-09 (desktop app, local chat, Grok):
//  L1 the plan card's "Yes, and use Auto" said "Approved · Auto", but the switch went back to Manual and the plan's first edit
//     asked. Cause: the page, on Coder's "left Plan" step, always put a local chat to Manual (or a scheduled task's mode) and told
//     the runner so, which was right only for "Yes, manually approve edits". Now Auto stays Auto; the other Yes stays Manual.
//  L2 while an edit waited for its card, the chat showed the card, a second "Edit app.py · waiting for you" row and a line
//     "Edited app.py 36s ›". Now only the card while it waits; after Yes, one "Edited cart.js +1 −1" row.
// The real local runner, the real page in Chromium; the model is scripted (no paid call). LIVEBUGS_SHOT=<file> saves the
// waiting state (deviceScaleFactor 2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";


import * as ROUTES_M from "../src/coder-routes.mjs";
import { localLoop } from "../container/coder-loop.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";
import { isAppPath, pageWrapperHtml } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const PAGE_JS = readFileSync(join(here, "..", "public", "coder.js"), "utf8");


const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const waitFor = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(40); } return false; };

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const authJs = (signedIn = true) => "window.Auth = { isSignedIn: () => " + signedIn + ", accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "11111111-2222-4333-8444-555555555555", FOLDER = "/Users/ana/shop";
const LINK = "https://gofarther.test/page/AbCdEfGhIjKlMnOpQrStUv";
const chatOf = (id, more = {}) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle", ...more });

// The desktop app's bridge: every call to a chat's runner, and every call to the scheduler, goes to the test (window.__runner,
// window.__sched). Notifications are kept in window.__notes.
const BRIDGE = `(() => {
  window.__notes = [];
  window.Notification = class { constructor(title, o) { window.__notes.push({ title, body: (o && o.body) || '' }); } close() {} static requestPermission() { return Promise.resolve('granted'); } };
  window.Notification.permission = 'granted';
  const S = (op) => (o) => window.__sched({ op, o: o === undefined ? null : o });
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }],
      choose: async () => (window.__choose ? { path: window.__choose, label: window.__choose, name: window.__choose.split('/').pop(), trusted: false } : null), trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat, folder: o.folder }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }),
      onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) },
    scheduled: { list: S('list'), create: S('create'), edit: S('edit'), setEnabled: S('setEnabled'), remove: S('remove'), runNow: S('runNow'), started: S('started'), failed: S('failed'), needs: S('needs'), ended: S('ended'),
      ready: async () => true, onRun: (fn) => { window.__runFn = fn; return () => {}; } } };
})();`;

/**
 * A stand-in runner for the tests that are about the page only: each /turn is recorded and answered by `script(body, chat)`
 * (its steps); while `held` has the chat, the turn stays running.
 */
function stubRunner(script = () => [{ type: "done", text: "All done here." }], resultOf = () => ({})) {
  const chats = new Map(), turns = [], calls = [], held = new Set();
  const handler = async (o) => {
    if (o.op !== "call") { calls.push([o.op, o.chat]); return { ok: true, stopped: true }; }
    const [p, qs] = String(o.path || "").split("?"), q = new URLSearchParams(qs || "");
    calls.push([o.method, p, o.chat, o.body]);
    const c = chats.get(o.chat) || chats.set(o.chat, { cur: null }).get(o.chat);
    if (p === "/turn") {
      turns.push({ chat: o.chat, ...o.body });
      const at = Date.now();
      c.cur = { at, events: [{ type: "user", text: o.body.shown || o.body.text }, ...script(o.body, o.chat)].map((e, k) => ({ at: at + k, ...e })), more: resultOf(o.body, o.chat) || {} };
      return { status: 200, body: { ok: true } };
    }
    if (p === "/state") {
      if (!c.cur) return { status: 200, body: { running: false, events: [], next: 0, background: [] } };
      const since = Number(q.get("since")) || 0, running = held.has(o.chat);
      // (While it is held, its last step, the answer, is not out yet.)
      const evs = running ? c.cur.events.slice(0, -1) : c.cur.events;
      return { status: 200, body: { running, started: c.cur.at, events: evs.slice(since), next: evs.length, ...(running ? {} : { result: { status: "done", summary: "", messages: [], background: [], ...c.cur.more } }) } };
    }
    if (p === "/git/changes") return { status: 200, body: { ok: true, repo: false } };
    if (p === "/git/prstatus") return { status: 200, body: { ok: true, pr: null } };
    if (p === "/bgstate") return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
    return { status: 200, body: { ok: true } };
  };
  return { handler, turns, calls, held };
}

/**
 * Coder's server as the page sees it, and the page. `runner`: who answers a chat's runner. `events`: the saved steps of the
 * first chat. `pages`: the account's pages. `tasks`: the scheduled tasks. `signedIn`, `github`, `paused`: the account.
 */
async function site(browser, { runner, prefs = {}, events = null, pages = [], tasks = [], storage = null, signedIn = true, scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: scale, userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  if (storage) await ctx.addInitScript("try { for (const [k, v] of Object.entries(" + JSON.stringify(storage) + ")) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch (e) {}");
  const errors = [], asked = [], saved = [], sched = [], consoleErrors = [], failed = [], corsRefused = [];
  const chats = new Map([
    ["local-shop1", { meta: chatOf("local-shop1"), events: events || [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }], messages: [] }],
    ["local-blog1", { meta: chatOf("local-blog1", { title: "Write the post", name: "blog", folder: "/Users/ana/blog" }), events: [{ at: 20, type: "user", text: "Write the post" }, { at: 21, type: "done", text: "Wrote it." }], messages: [] }],
  ]);
  const state = { pages: pages.slice(), tasks: tasks.slice(), made: 0 };
  await ctx.exposeBinding("__runner", (_src, o) => runner(o));
  await ctx.exposeBinding("__sched", (_src, { op, o }) => {
    sched.push([op, o]);
    if (op === "list") return JSON.parse(JSON.stringify(state.tasks));
    if (op === "create" || op === "edit") {
      const old = state.tasks.find((t) => t.name === o.name);
      const t = { ...(old || { enabled: true, history: [], nextRunAt: Date.now() + 3600000, file: "/Users/ana/.coder/scheduled-tasks/" + o.name + "/SKILL.md" }), ...o };
      state.tasks = [...state.tasks.filter((x) => x.name !== o.name), t];
      return { ok: true, task: t };
    }
    if (op === "remove") return { ok: true, chats: [] };
    return true;
  });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs(signedIn) });
    // A page's own link: Coder's wrapper, as the Worker serves it, and the published page inside it.
    if (/^\/page\/[A-Za-z0-9]{22}$/.test(u.pathname)) return route.fulfill({ contentType: "text/html", body: pageWrapperHtml() });
    if (/^\/page\/[A-Za-z0-9]{22}\/content$/.test(u.pathname)) return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>hi</title><h1 id=hi>hi</h1>" });
    if (u.pathname.startsWith("/api/")) {
      // (Coder's server gives no cross-origin permission for these, so the browser refuses a frame that has no origin of its
      // own: the CORS error of the live test. The test's stand-in server would not be checked that way, so it refuses here.)
      if (req.headers().origin === "null") { corsRefused.push(u.pathname); return route.abort("accessdenied"); }
      const j =(b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, u.pathname + u.search, body]);
      const pm = /^\/api\/coder\/projects\/([^/]+)(?:\/(.*))?$/.exec(u.pathname);
      if (m === "POST" && u.pathname === "/api/coder/projects") { const id = "local-run" + (++state.made); chats.set(id, { meta: chatOf(id, { title: "", turn: 0, folder: (body && body.folder) || FOLDER }), events: [], messages: [] }); return j({ ok: true, project: chats.get(id).meta }); }
      if (pm && chats.has(pm[1])) {
        const c = chats.get(pm[1]);
        if (pm[2] === "local-setup") { const lp = u.searchParams.get("loop"), sl = u.searchParams.get("slash"), tn = sl ? ROUTES_M.slashTurn(sl, { local: true }) : null; return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", ...(lp !== null ? { loop: localLoop(lp) } : {}), ...(tn ? { turn: { label: tn.label, text: tn.text } } : {}) }); }
        if (pm[2] === "local-save") {
          saved.push({ chat: pm[1], ...body });
          c.events = body.replace ? body.events : c.events.concat(body.events || []);
          if (body.partial === true) return j({ ok: true, project: c.meta });
          if (Array.isArray(body.messages)) c.messages = body.messages;
          c.meta = { ...c.meta, turn: c.meta.turn + 1, title: c.meta.title || String(body.title || "").slice(0, 80), at: Date.now() };
          return j({ ok: true, project: c.meta });
        }
        if (!pm[2] && m === "GET") return j({ ok: true, project: c.meta, events: c.events, messages: c.messages, queue: [] });
        return j({ ok: true, project: c.meta });
      }
      if (u.pathname === "/api/coder/pages") {
        if (m === "POST" && body && body.remove) state.pages = state.pages.filter((x) => x.id !== body.remove);
        return j({ ok: true, pages: state.pages, shared: [], types: [] });
      }
      if (/^\/api\/coder\/page-link\//.test(u.pathname)) return j({ ok: true, title: "LIVETEST hi", link: LINK, role: "owner", public: false, content: "/page/AbCdEfGhIjKlMnOpQrStUv/content", viewer: { signedIn: true, name: "ana", initial: "A" }, caps: {}, device: [] });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname === "/api/coder/github/repos") return j({ error: "Connect GitHub first." }, 409);
      if (u.pathname === "/api/coder/gloopy") return j({ error: "Mate is paused.", paused: true }, 503);
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { cloudPaused: true, projects: [...chats.values()].filter((x) => x.meta.turn > 0).map((x) => ({ id: x.meta.id, title: x.meta.title, repo: "", where: "local", computer: x.meta.computer, computerId: CID, name: x.meta.name, folder: x.meta.folder, at: x.meta.at })) },
        "GET /api/coder/settings": { prefs },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const watch = (p) => {
    // (Not the page's: the test's own "no service workers" switch reaches into every frame, and a published page's frame,
    // sandboxed on purpose, refuses it.)
    p.on("pageerror", (e) => { if (!/Service worker is disabled because the context is sandboxed/.test(String(e))) errors.push(String(e)); });
    p.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
    p.on("requestfailed", (r) => { if (r.url().startsWith("https://gofarther.test/")) failed.push(r.url() + " " + ((r.failure() || {}).errorText || "")); });
  };
  ctx.on("page", watch);
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  if (signedIn) await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors, asked, saved, sched, chats, state, consoleErrors, failed, corsRefused };
}
const openChat = async (p, id, text) => { await p.click(`.gf-item[data-chat="${id}"]`); await p.waitForFunction((t) => document.querySelector("#cdIn") && document.body.textContent.includes(t), text, { timeout: 15000 }); await sleep(250); };
const first = async (p) => { await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await p.waitForSelector("#cdIn"); };
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const idle = (p) => p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 15000 });
const planOn = (p) => p.getAttribute("#cdPlanSw", "data-cur").then((v) => String(v === "plan")).then((v) => v === "true");
const withBrowser = async (f) => { const browser = await chromium.launch(); try { await f(browser); } finally { await browser.close(); } };


// ── THE TESTS' OWN ───────────────────────────────────────────────────────────────────────────────────────────────────────
import * as AGENT from "../container/coder-agent.mjs";
import { planClearSetting } from "../container/coder-plan-file.mjs";
const SHOT = process.env.LIVEBUGS_SHOT || "";

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ep1208-")));
  const home = join(top, "home"), proj = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj);
  writeFileSync(join(proj, "cart.js"), "export const total = (a, b) => a - b;\n");
  spawnSync("git", ["init", "-q", "-b", "trunk"], { cwd: proj });
  return { top, home, proj, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", VISUAL: "true", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, done: () => rmSync(top, { recursive: true, force: true }) };
}
const planFile = (req) => (/create your plan at (\S+) using the write tool/.exec(JSON.stringify(req.messages).replace(/\\\\/g, "\\")) || [])[1] || "";
const PLAN = "# Fix the cart total\n\n1. Add, do not subtract, in cart.js\n2. Run the tests\n";
/** The real local runner with a scripted model that writes its plan and asks for approval; later steps say `after`. */
async function planChat(browser, { prefs = {}, files = null, after = ["Implementing the plan now."], noPlan = false, scale = 0, manual = false } = {}) {
  const c = computer();
  if (files) for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(c.top, f)), { recursive: true }); writeFileSync(join(c.top, f), t); }
  const seen = [];
  let n = 0;
  const steps = [...(noPlan ? [] : [(req) => callTool("write", { path: planFile(req), content: PLAN }, "w1"), () => callTool("exit_plan_mode", {}, "p1")]), ...after.map((t) => (typeof t === "function" ? t : () => say(t)))];
  const sendModel = async (req) => {
    const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
    if (!own) return say("ok");
    seen.push(req);
    return steps[Math.min(n++, steps.length - 1)](req);
  };
  const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x); mkdirSync(d); return d; });
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: sendModel, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: "linux" });
  const modes = [], turnBodies = [], calls = [];
  const runner = async (o) => {
    if (o.op !== "call") return { ok: true };
    if (o.chat !== "local-shop1") return { status: 200, body: { running: false, events: [], background: [] } };
    const p0 = String(o.path).split("?")[0];
    calls.push([p0, o.body]);
    if (p0 === "/mode") modes.push(o.body && o.body.mode);
    if (p0 === "/turn") turnBodies.push(o.body);
    const res = await r.call(o.method, o.path, o.body || undefined);
    if (p0 === "/plan") calls.push(["/plan:answer", res.body]);
    return { status: res.status, body: res.body };
  };
  const s = await site(browser, { runner, scale: scale || 1, prefs });
  await first(s.p);
  // (manual: the chat is put in Manual first, 2026-12-15: a chat starts in Auto, where an edit does not ask.)
  if (manual) { await s.p.evaluate(() => { document.querySelector('#cdPlanSw').click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="default"]'); if (r) r.click(); }); await s.p.waitForFunction(() => document.querySelector('#cdPlanSw').dataset.cur === 'default'); }
  if (!noPlan) await s.p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
  await send(s.p, noPlan ? "Fix the cart total" : "Plan the fix for the cart total");
  if (!noPlan) await s.p.waitForSelector(".cd-plan.is-live", { timeout: 60000 });
  return { ...s, c, r, seen, modes, turnBodies, calls };
}
const choices = (p) => p.$$eval(".cd-plan.is-live .cd-perm-opt span", (els) => els.map((e) => e.textContent));
const modeShown = (p) => p.textContent("#cdPlanSw span");

const READ = () => callTool("read", { file_path: "cart.js" }, "r1");
const EDIT = () => callTool("edit", { file_path: "cart.js", old_string: "a - b", new_string: "a + b" }, "e1");
// (A slow first step after the approval, as a real model's is: the page's mode word reaches the runner before the edit.)
const SLOW_READ = async () => { await sleep(1500); return READ(); };

test("L1 (Manual back, 2026-12-15) \"Yes, and use Manual\": the switch shows Manual and the plan's edit follows the Permissions page's Manual list (Ask: a card)", skip, async () => {
  await withBrowser(async (browser) => {
    const t = await planChat(browser, { after: [SLOW_READ, EDIT, "Implementing the plan now."] });
    try {
      assert.deepEqual(await choices(t.p), ["Yes, and use Auto", "Yes, and use Manual", "No, keep planning"]);
      await t.p.click(".cd-plan.is-live [data-perm-choice=acceptEdits]");
      await t.p.waitForSelector(".cd-perm.is-live:not(.cd-plan)", { timeout: 60000 });
      assert.match(await modeShown(t.p), /Manual/);
      assert.match(await t.p.textContent(".cd-perm.is-live:not(.cd-plan)"), /Do you want to make this edit/);
      await t.p.click(".cd-perm.is-live:not(.cd-plan) [data-perm-choice=yes]");
      await t.p.waitForFunction(() => document.body.textContent.includes("Implementing the plan now."), null, { timeout: 60000 });
      await idle(t.p);
      // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
      await t.p.waitForFunction(() => !document.querySelector(".cd-plan"), null, { timeout: 10000 });
      assert.ok(!t.modes.includes("auto"), "never the checker mode: " + JSON.stringify(t.modes));
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); try { await t.r.call("POST", "/stop", {}); } catch { /* ended */ } t.c.done(); }
  });
});

test("L2 an edit waiting for its card: only the card, no \"waiting for you\" row, no \"Edited\" line; after Yes one Edited row", skip, async () => {
  await withBrowser(async (browser) => {
    const t = await planChat(browser, { noPlan: true, manual: true, scale: SHOT ? 2 : 1, after: [READ, EDIT, "Fixed the total."] });
    try {
      await t.p.waitForSelector(".cd-perm.is-live:not(.cd-plan)", { timeout: 60000 });
      await sleep(600);
      assert.equal(await t.p.locator(".cd-st-wait").count(), 0, "no second waiting row");
      assert.equal(await t.p.locator(".cd-boot-step").count(), 0, "no running line under the card");
      const chat = await t.p.textContent("#cdChat, main");
      assert.doesNotMatch(chat, /Edited cart\.js/);
      if (SHOT) { mkdirSync(dirname(SHOT), { recursive: true }); await t.p.screenshot({ path: SHOT }); }
      await t.p.click(".cd-perm.is-live:not(.cd-plan) [data-perm-choice=yes]");
      await t.p.waitForFunction(() => document.body.innerText.includes("Fixed the total."), null, { timeout: 60000 });
      await idle(t.p);
      // (Finished steps fold into one line since 2026-12-11, mockup 40c: "Edited 1 file", its row "Edited cart.js".)
      const nSum = await t.p.locator(".tl-done").count();
      for (let k = 0; k < nSum; k++) await t.p.locator(".tl-done").nth(k).click();
      const rows = await t.p.$$eval(".tl-rh", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()).filter((x) => /cart\.js/.test(x) && /^Edit/.test(x)));
      assert.equal(rows.length, 1, JSON.stringify(rows));
      assert.match(rows[0], /^Edited a file\s?cart\.js$/);
      assert.equal(readFileSync(join(t.c.proj, "cart.js"), "utf8"), "export const total = (a, b) => a + b;\n");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); try { await t.r.call("POST", "/stop", {}); } catch { /* ended */ } t.c.done(); }
  });
});

test("L3 the page's code: a plan left for Auto keeps Auto; a waiting step's own row and line are not drawn", () => {
  assert.match(PAGE_JS, /const want = e\.mode === 'auto' && !S\.autoOff \? 'auto' : schedModeOf\(run\.p\) \|\| 'default';/);
  assert.match(PAGE_JS, /if \(stateOf\(e, i\) === 'wait'\) \{ if \(!GLOOPY && waitingIds\.has\(e\.id\)\) return;/);
  assert.ok(!/Claude|Anthropic/.test(PAGE_JS.split("\n").filter((l) => /live test 2026-12-09|Live test, 2026-12-09/.test(l)).join("\n")));
});
