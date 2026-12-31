// THE PLAN CARD AS THE REFERENCE APP'S APPROVAL PROMPT (the owner, 2026-12-08). From its docs (permission-modes, "Review and
// approve a plan"; settings, showClearContextOnPlanAccept) and its changelog:
//  E1 three choices: "Yes, and use Auto" (approve, the chat to Auto), "Yes, manually approve edits" (approve, Manual) and "No,
//     keep planning"; the status line names the mode chosen. Auto switched off in Settings: no Auto choice.
//  E2 showClearContextOnPlanAccept (off by default; a Settings switch, and ~/.coder or the folder's .coder settings.json): a
//     first choice "Yes, clear context (planning used N%) and use Auto" approves, clears the planning conversation and starts
//     a new one from the plan alone ("Implement the following plan:").
//  E3 keys: the mode key approves into Auto ("pressing Shift+Tab there approves the plan"); Esc keeps planning; Ctrl+G opens
//     the plan file in the editor (/plan open's runner call).
//  E4 a helper's plan card: two choices, "Yes, and switch to Auto for this session" and "No".
//  E5 a turn cut off in Plan and taken up after the chat left Plan stops with a notice; it is not carried out in another mode.
// The screenshot of the new card: EXITPLAN_SHOT=<file> writes it.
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
const planOn = (p) => p.getAttribute("#cdPlanSw", "data-cur").then((v) => v === "plan");
const withBrowser = async (f) => { const browser = await chromium.launch(); try { await f(browser); } finally { await browser.close(); } };


// ── THE TESTS' OWN ───────────────────────────────────────────────────────────────────────────────────────────────────────
import * as AGENT from "../container/coder-agent.mjs";
import { planClearSetting } from "../container/coder-plan-file.mjs";
const SHOT = process.env.EXITPLAN_SHOT || "";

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
async function planChat(browser, { prefs = {}, files = null, after = ["Implementing the plan now."] } = {}) {
  const c = computer();
  if (files) for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(c.top, f)), { recursive: true }); writeFileSync(join(c.top, f), t); }
  const seen = [];
  let n = 0;
  const steps = [(req) => callTool("write", { path: planFile(req), content: PLAN }, "w1"), () => callTool("exit_plan_mode", {}, "p1"), ...after.map((t) => () => say(t))];
  const sendModel = async (req) => {
    const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
    if (!own) return say("ok");
    seen.push(req);
    return steps[Math.min(n++, steps.length - 1)](req);
  };
  const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x); mkdirSync(d); return d; });
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: sendModel, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: "linux" });
  const modes = [], turnBodies = [], calls = [];
  // (EACH TEST'S CHAT IS ITS OWN TO THE RUNNER, 2026-12-22: the page's chat is always local-shop1, and the runner module keeps
  // every chat's last turn for the whole process, so on a busy machine a test's page took up the turn of the test before it,
  // its message waited in that turn's line, and the plan card never came. And the clean-up's /stop named no chat, so it was
  // refused ("bad project") and one late test failed every test after it.)
  const cid = "local-shop1x" + ++chatNo, own = (x) => JSON.parse(JSON.stringify(x).replaceAll("local-shop1", cid));
  const end = async () => {
    for (let i = 0; i < 100; i++) {
      const g = await r.call("GET", "/state?project=" + cid + "&since=0").catch(() => null);
      if (!g || !g.body || g.body.running !== true) return;
      await r.call("POST", "/stop", { project: cid }).catch(() => null);
      await new Promise((ok) => setTimeout(ok, 100));
    }
  };
  const runner = async (o) => {
    if (o.op !== "call") return { ok: true };
    if (o.chat !== "local-shop1") return { status: 200, body: { running: false, events: [], background: [] } };
    const p0 = String(o.path).split("?")[0];
    calls.push([p0, o.body]);
    if (p0 === "/mode") modes.push(o.body && o.body.mode);
    if (p0 === "/turn") turnBodies.push(o.body);
    const res = await r.call(o.method, own(o.path), o.body ? own(o.body) : undefined);
    if (p0 === "/plan") calls.push(["/plan:answer", res.body]);
    return { status: res.status, body: res.body };
  };
  // (A PLAN CARD THAT NEVER CAME LEFT THE RUNNER RUNNING, 2026-12-13. When the wait below gave up (a busy machine), this
  // threw before the test had anything to clean up: the runner, still in its turn, kept the test file alive for ever, and
  // the whole test run with it. Now what was started here is ended here when the set-up fails. The wait is 45 s, not 20.)
  let s = null;
  try {
    s = await site(browser, { runner, scale: SHOT ? 2 : 1, prefs });
    await first(s.p);
    await s.p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
    await send(s.p, "Plan the fix for the cart total");
    await s.p.waitForSelector(".gf-askc.is-plan.is-live", { timeout: PLAN_WAIT_MS });
  } catch (e) {
    if (s) await s.ctx.close().catch(() => {});
    await end();
    c.done();
    throw e;
  }
  return { ...s, c, r, end, seen, modes, turnBodies, calls };
}
let chatNo = 0;
const PLAN_WAIT_MS = Number(process.env.EXITPLAN_WAIT_MS) || 45000;
const choices = (p) => p.$$eval(".gf-askc.is-plan.is-live .gf-askc-b button", (els) => els.map((e) => e.textContent));
const modeShown = (p) => p.textContent("#cdPlanSw span");

// (E3 first: the runner module keeps the first runner's data folder for the plan file in this one test process, so
// /plan open from a later test's runner would look in its own empty folder. One runner per process in the app.)
test("E3 the plan card's keys: the mode key approves into Auto, Esc keeps planning, Ctrl+G opens the plan file in the editor", skip, async () => {
  await withBrowser(async (browser) => {
    const t = await planChat(browser);
    try {
      await t.p.keyboard.press("Control+g");
      assert.ok(await waitFor(() => t.calls.some(([p, b]) => p === "/plan" && b && b.open === true)), "/plan open was asked of the runner");
      assert.ok(await waitFor(() => t.calls.some(([p, b]) => p === "/plan:answer" && b && b.opened === true)), JSON.stringify(t.calls.filter(([p]) => p.startsWith("/plan"))));
      assert.equal(await t.p.locator(".gf-askc.is-plan.is-live").count(), 1, "the card still waits");
      await t.p.keyboard.press("Control+Shift+M");
      await t.p.waitForFunction(() => document.body.textContent.includes("Implementing the plan now."), null, { timeout: 20000 });
      await idle(t.p);
      // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
      await t.p.waitForFunction(() => !document.querySelector(".gf-askc.is-plan"), null, { timeout: 10000 });
      assert.match(await modeShown(t.p), /Auto/, "the key approved the plan, it did not only cycle the switch");
    } finally { await t.ctx.close(); await t.end(); t.c.done(); }
  });
  await withBrowser(async (browser) => {
    const t = await planChat(browser, { after: ["What should I change?"] });
    try {
      await t.p.focus(".gf-askc.is-plan.is-live");
      await t.p.keyboard.press("Escape");
      await t.p.waitForFunction(() => document.body.textContent.includes("What should I change?"), null, { timeout: 20000 });
      // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
      await t.p.waitForFunction(() => !document.querySelector(".gf-askc.is-plan"), null, { timeout: 10000 });
      assert.equal(await planOn(t.p), true);
    } finally { await t.ctx.close(); await t.end(); t.c.done(); }
  });
});

// (MANUAL IS BACK, the owner 2026-12-15: a local chat's plan continues in Auto or in Manual. From 2026-12-11 to then the card
// had one Yes, "Yes, and use Auto", which went as 'default', the mode then called Auto.)
test("E1 the plan card's choices (Manual back, 2026-12-15): Yes, and use Auto; Yes, and use Manual (sent as 'default'); No", skip, async () => {
  await withBrowser(async (browser) => {
    const t = await planChat(browser);
    try {
      assert.deepEqual(await choices(t.p), ["No, keep planning", "Yes, and use Auto", "Yes, and use Manual"]);
      assert.match(await t.p.textContent(".gf-askc.is-plan.is-live .gf-askc-keys"), /Shift\+M approves it with Auto, Esc keeps planning, Ctrl\+G opens it in your editor/);
      if (SHOT) { mkdirSync(dirname(SHOT), { recursive: true }); await t.p.locator(".gf-askc.is-plan.is-live").screenshot({ path: SHOT }); }
      await t.p.click(".gf-askc.is-plan.is-live [data-perm-choice=acceptEdits]");
      await t.p.waitForFunction(() => document.body.textContent.includes("Implementing the plan now."), null, { timeout: 20000 });
      await idle(t.p);
      assert.deepEqual(t.modes, ["default"]);
      // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
      await t.p.waitForFunction(() => !document.querySelector(".gf-askc.is-plan"), null, { timeout: 10000 });
      assert.match(await modeShown(t.p), /Manual/);
      await send(t.p, "thanks");
      assert.ok(await waitFor(() => t.turnBodies.length === 2));
      assert.equal(t.turnBodies[1].mode, "default", "the next turn follows the Tools page");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); await t.end(); t.c.done(); }
  });
});

test("E1b with auto mode off in Settings the card has no Auto: Yes, and use Manual, and No", skip, async () => {
  await withBrowser(async (browser) => {
    const t = await planChat(browser, { prefs: { autoOff: true } });
    try {
      assert.deepEqual(await choices(t.p), ["No, keep planning", "Yes, and use Manual"]);
    } finally { await t.ctx.close(); await t.end(); t.c.done(); }
  });
});

test("E2 showClearContextOnPlanAccept: off by default; on (Settings, or a .coder settings.json), a first choice clears the planning conversation and starts again from the plan alone", skip, async () => {
  await withBrowser(async (browser) => {
    const t = await planChat(browser, { prefs: { showClearContextOnPlanAccept: true }, after: ["Implementing from the plan."] });
    try {
      const cs = await choices(t.p);
      // (Both clear-context choices now, Auto and Manual, each before its plain Yes: Manual back, 2026-12-15. The No is first since 2026-12-31.)
      assert.equal(cs.length, 5);
      assert.match(cs[1], /^Yes, clear context \(planning used \d+%\) and use Auto$/);
      assert.match(cs[3], /^Yes, clear context \(planning used \d+%\) and use Manual$/);
      await t.p.click(".gf-askc.is-plan.is-live [data-perm-choice=clearManual]");
      assert.ok(await waitFor(() => t.turnBodies.length === 2, 20000), "a new turn started");
      const b = t.turnBodies[1];
      assert.ok(String(b.text).startsWith("Implement the following plan:\n\n# Fix the cart total"), b.text);
      assert.deepEqual(b.messages, [], "the planning conversation is cleared");
      assert.equal(b.cleared, true);
      assert.equal(b.mode, "default");
      assert.ok(t.calls.some(([p, body]) => p === "/rewind" && body && body.clear === true));
      await t.p.waitForFunction(() => document.body.textContent.includes("Implementing from the plan."), null, { timeout: 20000 });
      // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
      await t.p.waitForFunction(() => !document.querySelector(".gf-askc.is-plan"), null, { timeout: 10000 });
      assert.match(await t.p.textContent("body"), /Started a new conversation with empty context/);
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); await t.end(); t.c.done(); }
  });
  // (A settings file on the computer turns it on too, over the Settings switch's off.)
  await withBrowser(async (browser) => {
    const t = await planChat(browser, { files: { "home/.coder/settings.json": JSON.stringify({ showClearContextOnPlanAccept: true }) } });
    try { assert.match((await choices(t.p))[1], /^Yes, clear context/); await t.p.click(".gf-askc.is-plan.is-live [data-perm-choice=acceptEdits]"); await idle(t.p); } finally { await t.ctx.close(); await t.end(); t.c.done(); }
  });
});

test("E2b planClearSetting reads ~/.claude, ~/.coder and the folder's .claude and .coder settings files, a later file over an earlier", () => {
  const files = {};
  const read = (f) => { if (!(f in files)) throw new Error("none"); return files[f]; };
  assert.equal(planClearSetting({ home: "/h", folder: "/p", read }), null);
  files["/h/.coder/settings.json"] = JSON.stringify({ showClearContextOnPlanAccept: true });
  assert.equal(planClearSetting({ home: "/h", folder: "/p", read }), true);
  files["/p/.coder/settings.json"] = JSON.stringify({ showClearContextOnPlanAccept: false });
  assert.equal(planClearSetting({ home: "/h", folder: "/p", read }), false);
  files["/p/.claude/settings.local.json"] = "{not json";
  files["/p/.coder/settings.local.json"] = JSON.stringify({ showClearContextOnPlanAccept: true });
  assert.equal(planClearSetting({ home: "/h", folder: "/p", read }), true);
  // (The Worker's setting: off by default, a true or false only.)
  assert.equal(ROUTES_M.prefsOf({}).showClearContextOnPlanAccept, false);
  assert.equal(ROUTES_M.prefsChange({}, { showClearContextOnPlanAccept: true }).prefs.showClearContextOnPlanAccept, true);
  assert.ok(ROUTES_M.prefsChange({}, { showClearContextOnPlanAccept: "yes" }).error);
});

test("E4 a helper's plan card: two choices, \"Yes, and switch to Auto for this session\" and \"No\"; no clear-context choice", skip, async () => {
  const stub = stubRunner(() => [{ type: "permission", pid: "p1helper", tool: "plan", plan: "# Helper plan\n\n1. Read", agent: "Plan", clearSetting: true }, { type: "done", text: "ok" }]);
  stub.held.add("local-shop1");
  await withBrowser(async (browser) => {
    const { p, ctx } = await site(browser, { runner: stub.handler, prefs: { showClearContextOnPlanAccept: true } });
    try {
      await first(p);
      await send(p, "go");
      await p.waitForSelector(".gf-askc.is-plan.is-live", { timeout: 15000 });
      assert.deepEqual(await choices(p), ["No", "Yes, and switch to Auto for this session"]);
      assert.equal(await p.locator(".gf-askc.is-plan.is-live .gf-askc-keys").count(), 0);
      // (2026-12-24: it does what it says. It sent the other choice, and the chat went to Manual.)
      await p.locator(".gf-askc.is-plan.is-live button", { hasText: "Yes, and switch to Auto for this session" }).click();
      await p.waitForFunction(() => window.CoderView._state.project.mode === "auto");
      for (let i = 0; i < 50 && !stub.calls.some((c) => c[1] === "/answer"); i++) await p.waitForTimeout(100);
      assert.equal(stub.calls.find((c) => c[1] === "/answer")[3].choice, "auto");
    } finally { await ctx.close(); }
    // (Auto switched off in Settings: Manual is what is offered.)
    const off = await site(browser, { runner: stub.handler, prefs: { autoOff: true } });
    try {
      await first(off.p); await send(off.p, "go"); await off.p.waitForSelector(".gf-askc.is-plan.is-live", { timeout: 15000 });
      assert.deepEqual(await choices(off.p), ["No", "Yes, and switch to Manual for this session"]);
    } finally { await off.ctx.close(); }
  });
});

test("E5 a turn cut off while in Plan, taken up after the chat left Plan, stops with a notice and is not carried out", async () => {
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const say2 = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const run = async (steps, opts, ask) => {
    const events = [], ran = [];
    let n = 0;
    const r = await AGENT.runCoder({ send: async () => steps[Math.min(n++, steps.length - 1)], exec: async (x) => { ran.push(x.command); return { code: 0, output: "ran\n" }; }, emit: (e) => events.push(e), ask, here: () => "/work/shop", root: "/work/shop", chatId: "shop-ep1" }, { text: "go", messages: [], ...opts });
    return { r, events, ran };
  };
  const first0 = await run([say2("Let me install.", [call("bash", { command: "npm install left-pad" }, "b1")])], { mode: "plan" }, async () => ({ choice: "park" }));
  assert.deepEqual([first0.r.status, first0.r.parked.mode], ["parked", "plan"]);
  const NO = async () => { throw new Error("no card"); };
  const back = await run([say2("Done.")], { text: "", messages: first0.r.messages, takeUp: { ...first0.r.parked, answer: { choice: "yes" } }, mode: "auto" }, NO);
  assert.deepEqual(back.ran, [], "nothing ran in Auto");
  assert.ok(back.events.some((e) => e.type === "note" && e.text === AGENT.PLAN_CUT_NOTE));
  assert.doesNotMatch(AGENT.PLAN_CUT_NOTE, /Claude|Anthropic/);
  // (Taken up still in Plan: it goes on as before.)
  const same = await run([say2("Done.")], { text: "", messages: first0.r.messages, takeUp: { ...first0.r.parked, answer: { choice: "yes" } }, mode: "plan" }, NO);
  assert.deepEqual(same.ran, ["npm install left-pad"]);
});

test("E6 no user-visible words name the reference app", () => {
  for (const w of ["Yes, and use Auto", "Yes, clear context (planning used ", "Yes, and switch to Auto for this session", "approves it with Auto", "Implement the following plan:"]) assert.ok(PAGE_JS.includes(w), w);
  const shown = PAGE_JS.split("\n").filter((l) => /Yes, clear context|Offer to clear context|approves it with Auto|Yes, and use Auto/.test(l));
  for (const l of shown) assert.doesNotMatch(l.replace(/\/\/.*$/, "").replace(/the reference app/g, ""), /Claude|Anthropic/);
});
