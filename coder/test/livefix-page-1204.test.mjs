// WHAT THE LIVE TEST OF THE DESKTOP APP FOUND ON THE PAGE'S SIDE, FIXED (2026-12-04; the report: live-test-1204.md).
// Each test is the thing the live test saw, and fails on the code from before the fix.
//
//  LP1 "Keep planning" on a plan card went quiet: the turn ended with no further word. Now Coder stays in Plan and goes on
//      (it asks what to change), the card says so, and the switch stays on Plan. Approving a plan leaves Plan for Manual,
//      on the switch AND in the runner (Coder's own step left for Accept edits, which a local chat's switch does not have).
//      On the REAL local runner, with a scripted model.
//  LP2 the Plan switch went back to Manual a few seconds after each turn. It keeps its state for the chat: after the turn,
//      after leaving and coming back, after the page is loaded again.
//  LP3 the schedule form listed five modes and had no effort: Manual or Plan, what each means for a run nobody watches, an
//      effort picker, sent with the task and with its run; a task saved with another mode keeps it.
//  LP4 a scheduled run pulled the screen to its new chat: it starts in the background, in the sidebar with its working dot.
//  LP5 a deleted page left "1 running task" (Watching page) and its pill in the chat, also after a restart.
//  LP6 the "Looping every minute" line was gone after leaving the chat and coming back, though the loop still ran.
//  LP7 leftover words: the Tools page (Auto, the repository's rules, SendUserFile, "Notify your phone"), Settings ("2 hours"),
//      the Trust window (the short text).
//  LP8 console noise: the page card's preview refused by the browser (CORS), GitHub's repositories asked while GitHub is not
//      connected, Gloopy asked while signed out or paused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { PLAN_KEPT } from "../container/coder-plan.mjs";
import { LOCAL_OFF_TOOLS } from "../container/coder-agent.mjs";
import * as ROUTES_M from "../src/coder-routes.mjs";
import { localLoop } from "../container/coder-loop.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, TOOL_ROWS } from "../container/coder-toolchoices.mjs";
import { isAppPath, pageWrapperHtml } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const PAGE_JS = readFileSync(join(here, "..", "public", "coder.js"), "utf8");
const SHOTS = process.env.LIVEFIX_SHOTS || "";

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
async function site(browser, { runner, events = null, pages = [], tasks = [], storage = null, signedIn = true, scale = 1 } = {}) {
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
      if (u.pathname === "/api/coder/gloopy") return j({ error: "Gloopy is paused.", paused: true }, 503);
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { cloudPaused: true, projects: [...chats.values()].filter((x) => x.meta.turn > 0).map((x) => ({ id: x.meta.id, title: x.meta.title, repo: "", where: "local", computer: x.meta.computer, computerId: CID, name: x.meta.name, folder: x.meta.folder, at: x.meta.at })) },
        "GET /api/coder/settings": { prefs: {} },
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
const shot = async (p, n, sel) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const file = join(SHOTS, "page-" + n + ".png"); if (sel) await p.locator(sel).first().screenshot({ path: file }); else await p.screenshot({ path: file }); };
const withBrowser = async (f) => { const browser = await chromium.launch(); try { await f(browser); } finally { await browser.close(); } };
const SCALE = SHOTS ? 2 : 1;

// ── LP1: KEEP PLANNING GOES ON; APPROVING LEAVES PLAN FOR MANUAL, ON THE SWITCH AND IN THE RUNNER ─────────────────────────────
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lp1204-")));
  const home = join(top, "home"), proj = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj);
  writeFileSync(join(proj, "cart.js"), "export const total = (a, b) => a - b;\n");
  spawnSync("git", ["init", "-q", "-b", "trunk"], { cwd: proj });
  return { top, home, proj, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, done: () => rmSync(top, { recursive: true, force: true }) };
}
test("LP1 Keep planning: Coder is told the plan was not approved and goes on in Plan (it asks what to change), the card says so and the switch stays on Plan; approving leaves Plan for Manual, and the next file Coder writes asks first", skip, async () => {
  const c = computer();
  const seen = [];
  let n = 0;
  const planFile = (req) => (/create your plan at (\S+) using the write tool/.exec(JSON.stringify(req.messages).replace(/\\\\/g, "\\")) || [])[1] || "";
  // The model: writes its plan and shows it; told to keep planning, it asks what to change. Next message: it shows the plan
  // again; approved, it writes a file (which Manual asks about), then answers.
  const steps = [
    (req) => callTool("write", { path: planFile(req), content: "# Fix the cart total\n\n1. Add, do not subtract, in cart.js\n2. Run the tests\n" }, "w1"),
    () => callTool("exit_plan_mode", {}, "p1"),
    () => say("Okay, I will keep planning. What would you like me to change in the plan?"),
    () => callTool("exit_plan_mode", {}, "p2"),
    () => callTool("write", { path: "notes.txt", content: "fixed\n" }, "w2"),
    () => say("Done: the plan is carried out."),
  ];
  const sendModel = async (req) => {
    const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
    if (!own) return say("ok");
    seen.push(req);
    return steps[Math.min(n++, steps.length - 1)](req);
  };
  const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x); mkdirSync(d); return d; });
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: sendModel, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: "linux" });
  const modes = [], turnBodies = [];
  const runner = async (o) => {
    if (o.op !== "call") return { ok: true };
    if (o.chat !== "local-shop1") return { status: 200, body: { running: false, events: [], background: [] } };
    if (String(o.path).split("?")[0] === "/mode") modes.push(o.body && o.body.mode);
    if (String(o.path).split("?")[0] === "/turn") turnBodies.push(o.body);
    const res = await r.call(o.method, o.path, o.body || undefined);
    return { status: res.status, body: res.body };
  };
  const browser = await chromium.launch();
  try {
    const { p, errors, saved } = await site(browser, { runner, scale: SCALE });
    await first(p);

    await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
    assert.equal(await planOn(p), true);
    await send(p, "Plan the fix for the cart total");
    // The plan card, with the plan from Coder's plan file.
    await p.waitForSelector(".cd-plan.is-live", { timeout: 20000 });
    assert.equal(turnBodies[0].mode, "plan");
    assert.match(await p.textContent(".cd-plan.is-live"), /Fix the cart total/);
    assert.deepEqual(await p.$$eval(".cd-plan.is-live .cd-perm-opt span", (els) => els.map((e) => e.textContent)), ["Yes, and use Auto", "Yes, and use Manual", "No, keep planning"]);
    await shot(p, "1a-plan-card");

    // KEEP PLANNING, no note: the card says Plan is still on, Coder is told so and goes on: it asks what to change.
    await p.click(".cd-plan.is-live [data-perm-choice=no]");
    await p.waitForFunction(() => document.body.textContent.includes("What would you like me to change in the plan?"), null, { timeout: 20000 });
    const told = seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content)).at(-1);
    assert.equal(told, PLAN_KEPT, "Coder was told the plan was not approved, and to keep planning or ask");
    assert.match(PLAN_KEPT, /still in plan mode/); assert.match(PLAN_KEPT, /asking the owner, in words, what they want changed/);
    // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
    await p.waitForFunction(() => !document.querySelector(".cd-plan"), null, { timeout: 10000 });
    await idle(p);
    await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial));
    // (The quirk of the live test: a few seconds after the turn the switch was back on Manual.)
    await sleep(1500);
    assert.equal(await planOn(p), true, "the switch is still on Plan after the turn");
    assert.equal(existsSync(join(c.proj, "notes.txt")), false, "nothing was changed");
    await shot(p, "1b-kept-planning");

    // The next message goes in Plan too; Coder shows the plan again; APPROVE: Plan is off, Manual on the switch.
    await send(p, "The plan is fine as it is");
    await p.waitForSelector(".cd-plan.is-live", { timeout: 20000 });
    assert.equal(turnBodies[1].mode, "plan", "the next turn is still sent in Plan");
    await p.click(".cd-plan.is-live [data-perm-choice=acceptEdits]");
    // AND IN THE RUNNER: the file Coder writes next asks first, as Manual does (in Accept edits it was written unasked).
    await p.waitForFunction(() => [...document.querySelectorAll("[data-perm-pid]")].some((b) => !b.closest(".cd-plan") && !b.disabled), null, { timeout: 20000 });
    assert.equal(existsSync(join(c.proj, "notes.txt")), false, "not written before the owner said yes");
    assert.deepEqual(modes, ["default"], "the runner was given the chat's mode, Manual, with the approval");
    assert.equal(await planOn(p), false);
    assert.match(await p.textContent("#cdPlanSw span"), /Manual/); // ("Yes, and use Manual", Manual back, the owner 2026-12-15)
    // (2026-12-12, permmodal-1212: an answered plan leaves no card in the chat.)
    await p.waitForFunction(() => !document.querySelector(".cd-plan"), null, { timeout: 10000 });
    await shot(p, "2a-approved-manual");
    await p.click("[data-perm-pid][data-perm-choice=yes]:not([disabled])");
    await p.waitForFunction(() => document.body.textContent.includes("Done: the plan is carried out."), null, { timeout: 20000 });
    assert.equal(readFileSync(join(c.proj, "notes.txt"), "utf8"), "fixed\n");
    await idle(p);
    await sleep(800);
    assert.equal(await planOn(p), false, "Manual after the turn");
    await send(p, "thanks");
    assert.ok(await waitFor(() => turnBodies.length === 3));
    assert.equal(turnBodies[2].mode, "default", "and the next turn is sent in Manual");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); try { await r.call("POST", "/stop", {}); } catch { /* ended */ } c.done(); }
});

// ── LP2: THE SWITCH KEEPS ITS STATE FOR THE CHAT ───────────────────────────────────────────────────────────────────────────
test("LP2 the Plan switch stays on for its chat: after the turn ends, after leaving the chat and coming back, after the page is loaded again; another chat is not touched; switching it off lasts too", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, saved } = await site(browser, { runner: R.handler });
  await first(p);
  await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
  await send(p, "plan the next step");
  await p.waitForFunction(() => document.body.textContent.includes("All done here."));
  await idle(p);
  assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial)));
  await sleep(1200);
  assert.equal(R.turns[0].mode, "plan");
  assert.equal(await planOn(p), true, "still Plan after the turn was saved and the chat read again");
  // Another chat is Manual; back here it is Plan.
  await openChat(p, "local-blog1", "Wrote it.");
  assert.equal(await planOn(p), false, "the other chat was never in Plan");
  await openChat(p, "local-shop1", "All done here.");
  assert.equal(await planOn(p), true, "Plan again on coming back");
  // The page loaded again (the app restarted).
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])");
  await openChat(p, "local-shop1", "All done here.");
  assert.equal(await planOn(p), true, "Plan after a restart");
  await send(p, "and now?");
  assert.ok(await waitFor(() => R.turns.length === 2));
  assert.equal(R.turns[1].mode, "plan");
  await idle(p);
  // Off: it stays off.
  await sleep(600);
  await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
  assert.equal(await planOn(p), false);
  await openChat(p, "local-blog1", "Wrote it.");
  await openChat(p, "local-shop1", "All done here.");
  assert.equal(await planOn(p), false);
  await send(p, "go on");
  assert.ok(await waitFor(() => R.turns.length === 3));
  assert.equal(R.turns[2].mode, "default");
  assert.deepEqual(errors, []);
}));

// ── LP3: THE SCHEDULE FORM ────────────────────────────────────────────────────────────────────────────────────────────────
const OLD_TASK = { name: "nightly-tests", description: "Run the tests", prompt: "Run npm test and fix what fails.", folder: FOLDER, schedule: { kind: "daily", time: "09:00" }, mode: "acceptEdits", model: "", enabled: true, history: [], nextRunAt: Date.now() + 3600000, file: "/Users/ana/.coder/scheduled-tasks/nightly-tests/SKILL.md" };
test("LP3 the schedule form offers Manual, Plan or Auto (not five modes; the owner 2026-12-15), says what a run nobody watches does and where to change what asks, and has an effort picker that is saved with the task; a task saved with another mode keeps it", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, sched } = await site(browser, { runner: R.handler, tasks: [OLD_TASK], scale: SCALE });
  await first(p);
  await p.click("#cdSideSchedule");
  await p.waitForSelector(".cd-lsc-box [data-lsc-pick]");
  await p.click("#cdLscNew");
  await p.waitForSelector("#cdLscMode");
  const opts = (sel) => p.$$eval(sel + " option", (els) => els.map((e) => e.textContent));
  assert.deepEqual(await opts("#cdLscMode"), ["Manual", "Plan", "Auto"], "a local chat's three modes (Manual back, the owner 2026-12-15), no Accept edits or Bypass permissions");
  assert.deepEqual(await opts("#cdLscEffort"), ["Low effort", "Medium effort", "High effort", "Extra high effort"], "the efforts a chat has under its box");
  // (A new task starts in Auto, like a new chat, the owner 2026-12-15; Manual says what a run nobody watches does.)
  assert.equal(await p.inputValue("#cdLscMode"), "auto");
  assert.match(await p.textContent("#cdLscModeHint"), /Auto: Coder works on its own, following the Auto list on your Permissions page; the safety checker stops risky actions\. A row set to Ask still waits for you: not answered in 5 minutes, the run stops and History says “Needs your answer”/);
  await p.selectOption("#cdLscMode", "default");
  const hint = await p.textContent("#cdLscModeHint");
  assert.match(hint, /A card not answered in 5 minutes stops the run, and History says “Needs your answer”/);
  assert.match(hint, /pick Auto, or set what it needs to Always allow \(Settings, then Permissions\)/);
  await p.fill("#cdLscName", "morning-check"); await p.fill("#cdLscDesc", "Look at the build"); await p.fill("#cdLscPrompt", "Check the build and say what failed.");
  await p.selectOption("#cdLscFolder", FOLDER);
  await p.selectOption("#cdLscEffort", "high");
  await shot(p, "3a-schedule-form", ".cd-sc-form");
  await p.selectOption("#cdLscMode", "plan");
  assert.match(await p.textContent("#cdLscModeHint"), /Plan: Coder only looks and writes a plan, then waits for you to approve it/);
  assert.equal(await p.inputValue("#cdLscPrompt"), "Check the build and say what failed.", "what was typed stays when the mode changes");
  await p.selectOption("#cdLscMode", "default");
  await p.click("[data-lsc-fgo]");
  assert.ok(await waitFor(() => sched.some((x) => x[0] === "create")));
  const made = sched.find((x) => x[0] === "create")[1];
  assert.deepEqual([made.name, made.mode, made.effort, made.model], ["morning-check", "default", "high", ""]);
  await p.waitForFunction(() => /High effort/.test((document.querySelector(".cd-sc-right") || {}).textContent || ""));
  assert.match(await p.textContent(".cd-sc-right"), /Manual · Default · Grok 4\.7 · High effort/);
  // A task saved earlier in Accept edits: the form shows it as saved earlier, and saving keeps it.
  await p.click('[data-lsc-pick="nightly-tests"]'); await p.click("[data-lsc-edit]");
  await p.waitForSelector("#cdLscMode");
  assert.deepEqual(await opts("#cdLscMode"), ["Manual", "Plan", "Auto", "Accept edits (saved earlier)"]);
  assert.equal(await p.inputValue("#cdLscMode"), "acceptEdits");
  assert.match(await p.textContent("#cdLscModeHint"), /Accept edits was saved with this task earlier and its runs still use it/);
  await shot(p, "3b-schedule-form-old-task", ".cd-sc-form");
  await p.click("[data-lsc-fgo]");
  assert.ok(await waitFor(() => sched.some((x) => x[0] === "edit")));
  assert.equal(sched.find((x) => x[0] === "edit")[1].mode, "acceptEdits");
  assert.deepEqual(errors, []);
}));

test("LP3b the desktop app keeps a task's effort and hands it to the page with each run; an edit that names none keeps it; a task from before has none", () => {
  const { makeScheduled, EFFORTS } = require("../desktop/scheduled.js");
  const top = mkdtempSync(join(tmpdir(), "lp3b-"));
  try {
    const runs = [];
    const s = makeScheduled({ dataFile: join(top, "tasks.json"), home: top, isTrusted: () => true, deliver: (run) => { runs.push(run); return true; }, notify: () => {} });
    assert.deepEqual(EFFORTS, ["low", "medium", "high", "xhigh"]);
    const made = s.create({ name: "Morning check", description: "d", prompt: "Check the build.", folder: top, schedule: { kind: "manual" }, mode: "default", model: "", effort: "high" });
    assert.equal(made.task.effort, "high");
    s.runNow("morning-check");
    assert.deepEqual([runs[0].mode, runs[0].effort, runs[0].prompt], ["default", "high", "Check the build."]);
    assert.equal(s.edit("morning-check", { description: "d2", folder: top, schedule: { kind: "manual" }, mode: "plan", model: "" }).task.effort, "high", "an edit with no effort keeps it");
    assert.equal(s.edit("morning-check", { folder: top, schedule: { kind: "manual" }, effort: "nonsense" }).task.effort, "high");
    assert.equal(s.edit("morning-check", { folder: top, schedule: { kind: "manual" }, effort: "low" }).task.effort, "low");
    // Read again from disk, as after a restart.
    const again = makeScheduled({ dataFile: join(top, "tasks.json"), home: top, isTrusted: () => true, deliver: () => true, notify: () => {} });
    assert.equal(again.get("morning-check").effort, "low");
    assert.equal(s.create({ name: "plain", description: "d", prompt: "x", folder: top, schedule: { kind: "manual" } }).task.effort, "");
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── LP4: A SCHEDULED RUN STARTS IN THE BACKGROUND ─────────────────────────────────────────────────────────────────────────────
const RUN1 = { id: "r1", name: "nightly-tests", prompt: "Run npm test and fix what fails.", folder: FOLDER, mode: "default", model: "", effort: "high", catchUp: false, via: "schedule" };
const fire = (p, run) => p.evaluate((x) => { window.__runFn(x); }, run);
test("LP4 a scheduled run does not take the screen: you stay on the Schedule page (and then in your chat), the run's chat is in the sidebar with its working dot, its turn carries the task's mode and effort, and you are notified when it ends", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, sched } = await site(browser, { runner: R.handler, tasks: [OLD_TASK], scale: SCALE });
  await first(p);
  await p.click("#cdSideSchedule");
  await p.waitForSelector(".cd-lsc-box [data-lsc-pick]");
  R.held.add("local-run1");
  await fire(p, RUN1);
  assert.ok(await waitFor(() => R.turns.length === 1), "the run's turn started");
  const t = R.turns[0];
  assert.deepEqual([t.chat, t.text, t.mode, t.effort], ["local-run1", RUN1.prompt, "default", "high"]);
  assert.ok(sched.some((x) => x[0] === "started" && x[1].id === "r1" && x[1].chat === "local-run1"));
  // THE SCREEN IS WHERE IT WAS: the Schedule page is still open, and the chat under it is still the owner's.
  await p.waitForSelector('.gf-item[data-chat="local-run1"] .gf-dot');
  assert.equal(await p.locator(".cd-lsc-box").count(), 1, "the Schedule page was not closed");
  assert.equal(await p.evaluate(() => window.CoderView._state.project.id), "local-shop1");
  assert.match(await p.textContent('.gf-item[data-chat="local-run1"]'), /nightly-tests/);
  await shot(p, "7a-scheduled-run-in-background");
  // Back in the owner's own chat, the run still works in the sidebar; nothing of it is in this chat.
  await p.click(".cd-page-back"); await first(p);
  assert.equal(await p.locator("#cdStop").count(), 0, "the chat on screen is not the one that works");
  assert.equal(await p.evaluate(() => document.body.textContent.includes("Run npm test and fix what fails.")), false);
  assert.equal(await p.locator('.gf-item[data-chat="local-run1"] .gf-dot').count(), 1);
  await shot(p, "7b-scheduled-run-sidebar-dot");
  // The owner's own message goes while the task's run works: neither waits for the other.
  await send(p, "hello");
  assert.ok(await waitFor(() => R.turns.length === 2));
  assert.equal(R.turns[1].chat, "local-shop1");
  await idle(p);
  // It ends: the task is told, the dot goes, and a notification says so.
  R.held.delete("local-run1");
  assert.ok(await waitFor(() => sched.some((x) => x[0] === "ended" && x[1].chat === "local-run1")));
  await p.waitForFunction(() => !document.querySelector('.gf-item[data-chat="local-run1"] .gf-dot'));
  assert.ok(await waitFor(async () => (await p.evaluate(() => window.__notes)).some((n) => /^Coder finished · /.test(n.title))), "the end is notified");
  assert.equal(await p.evaluate(() => window.CoderView._state.project.id), "local-shop1", "still where the owner was");
  // Opened from the sidebar, the run's chat shows what it did.
  await openChat(p, "local-run1", "All done here.");
  assert.match(await p.textContent("#cdPlanSw span"), /Manual/); // (a Manual task's chat opens in Manual, 2026-12-15)
  // A Plan task's chat is in Plan, and its switch can leave it; an older task's Accept edits still goes as saved.
  await fire(p, { ...RUN1, id: "r2", mode: "plan", effort: "" });
  assert.ok(await waitFor(() => R.turns.some((x) => x.chat === "local-run2")));
  assert.equal(R.turns.find((x) => x.chat === "local-run2").mode, "plan");
  await fire(p, { ...RUN1, id: "r3", mode: "acceptEdits" });
  assert.ok(await waitFor(() => R.turns.some((x) => x.chat === "local-run3")));
  assert.equal(R.turns.find((x) => x.chat === "local-run3").mode, "acceptEdits");
  assert.ok(await waitFor(() => sched.filter((x) => x[0] === "ended").length >= 3));
  await openChat(p, "local-run2", "All done here.");
  assert.equal(await planOn(p), true);
  await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
  assert.equal(await planOn(p), false, "the Plan switch of a Plan task's chat can be turned off");
  assert.equal(sched.some((x) => x[0] === "failed"), false);
  assert.deepEqual(errors, []);
}));

// ── LP5: A DELETED PAGE ───────────────────────────────────────────────────────────────────────────────────────────────────
const PAGE_EVENTS = [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "page", id: "pg1", title: "LIVETEST hi", artifact: true, pageLink: LINK, version: 1 }, { at: 12, type: "done", text: "Fixed the cart total." }];
const PAGE1 = { id: "pg1", title: "LIVETEST hi", link: LINK, updated: Date.now(), at: Date.now() };
test("LP5 a page deleted on the Pages page is no longer watched by its chat and its pill goes: at once, and after the page is loaded again; the page's card in the chat says it was deleted", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, state } = await site(browser, { runner: R.handler, events: PAGE_EVENTS, pages: [PAGE1], scale: SCALE });
  await first(p);
  // While the page exists: its card, and the chat watches it (no pill under the box since 2026-12-11).
  await p.waitForSelector(".cd-pagecard [data-page-win]");
  assert.equal(await p.locator(".cd-pagepill").count(), 0);
  assert.match(await p.textContent(".cd-bglink"), /^1 running task$/);
  assert.equal(await p.locator(".cd-pagecard [data-page-win]").count(), 1);
  // Deleted on the Pages page.
  await p.click("#cdSidePages");
  await p.waitForSelector('[data-pg="pg1"]');
  await p.click('[data-pg-more="pg1"]'); await p.click('[data-pg-del="pg1"]');
  await p.click(".cd-sure-yes");
  await p.waitForFunction(() => !document.querySelector('[data-pg="pg1"]'));
  assert.deepEqual(state.pages, []);
  await shot(p, "4a-pages-after-delete");
  await p.click(".cd-page-back"); await first(p);
  const gone = async (why) => {
    assert.equal(await p.locator(".cd-pagepill").count(), 0, why + ": no pill");
    assert.equal(await p.locator(".cd-bglink").count(), 0, why + ": no running task");
    assert.match(await p.textContent(".cd-pagecard"), /LIVETEST hi.*Deleted · its link no longer works/, why);
    assert.equal(await p.locator(".cd-pagecard button, .cd-pagecard iframe").count(), 0, why + ": nothing to open");
  };
  await gone("back in the chat");
  await shot(p, "4b-chat-after-delete");
  // After a restart.
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])");
  await first(p);
  await p.waitForFunction(() => /Deleted/.test((document.querySelector(".cd-pagecard") || {}).textContent || ""));
  await gone("after the page is loaded again");
  assert.deepEqual(errors, []);
}));

// ── LP6: THE LOOP'S LINE ──────────────────────────────────────────────────────────────────────────────────────────────────
// (Since 2026-12-07, local-cron-1207: /loop goes through cron_create as the reference's does; the open app keeps the task and
// fires it. The runner here answers cron_create's result as the real one does: cronAdds.)
test("LP6 a running loop shows whenever its chat is open: the line over the box says what loops, how often and how to stop it, also after leaving and coming back; it is in the running tasks; /loop off removes both", skip, () => withBrowser(async (browser) => {
  const R = stubRunner((body) => [{ type: "done", text: "tick" }], (body) => (/Call cron_create once/.test(String(body.text || "")) ? { cronAdds: [{ id: "a1b2c3d4", cron: "* * * * *", prompt: "say tick", recurring: true, durable: false, at: Date.now(), next: Date.now() + 60000, expires: Date.now() + 30 * 86400000 }] } : {}));
  const { p, errors } = await site(browser, { runner: R.handler, scale: SCALE });
  await first(p);
  await send(p, "/loop 1m say tick");
  assert.ok(await waitFor(() => R.turns.length === 1), "the /loop turn ran at once");
  assert.match(R.turns[0].text, /Call cron_create once with cron "\* \* \* \* \*", recurring true/);
  assert.equal(R.turns[0].shown, "/loop 1m say tick");
  await idle(p);
  await p.waitForSelector(".cd-loopline");
  const line = async () => (await p.textContent(".cd-loopline")).replace(/\s+/g, " ");
  assert.match(await line(), /Looping every minute · next round \d{1,2}:\d\d.*: \/loop 1m say tick/);
  assert.match(await line(), /Type \/loop off to stop it/);
  // Left and come back: the line is there.
  await openChat(p, "local-blog1", "Wrote it.");
  assert.equal(await p.locator(".cd-loopline").count(), 0, "the other chat has no loop");
  await openChat(p, "local-shop1", "tick");
  assert.match(await line(), /Looping every minute/);
  assert.match(await p.textContent(".cd-bglink"), /^1 running task$/);
  await shot(p, "5a-loop-line");
  await p.click(".cd-bglink");
  await p.waitForSelector(".cd-bgp-card");
  assert.match(await p.textContent(".cd-bgp-card"), /say tick.*Scheduled.*every minute · next run/);
  await shot(p, "5b-loop-in-tasks");
  await p.click(".cd-bgp-x");
  await send(p, "/loop off");
  await p.waitForFunction(() => !document.querySelector(".cd-loopline"));
  assert.equal(await p.locator(".cd-bglink").count(), 0);
  assert.deepEqual(errors, []);
}));

// ── LP6b: A LOCAL CHAT'S SCHEDULED TASKS IN /tasks (local-cron-1207) ─────────────────────────────────────────────────────────
// What cron_create and schedule_wakeup scheduled shows in /tasks, each with its next run and a Stop that asks first; Esc on an
// empty box cancels a pending wake-up ("Pending wakeup cancelled"). LOCAL_CRON_SHOT=1 saves docs/screens/local-cron-1207.png.
test("LP6b a local chat's scheduled tasks and its loop wake-up are in /tasks with their next run; Stop asks and cancels one; Esc on an empty box cancels the wake-up", skip, () => withBrowser(async (browser) => {
  const one = new Date(Date.now() + 3 * 3600000);
  const R = stubRunner((body) => [{ type: "done", text: "Scheduled both." }], (body) => (/remind me/.test(String(body.text || "")) ? { cronAdds: [
    { id: "7c1e9a42", cron: "7 * * * *", prompt: "Check whether the nightly build passed", recurring: true, durable: false, expires: Date.now() + 30 * 86400000 },
    { id: "3f0b5d18", cron: one.getMinutes() + " " + one.getHours() + " " + one.getDate() + " " + (one.getMonth() + 1) + " *", prompt: "Push the release branch", recurring: false, durable: false },
  ], wakeup: { at: Date.now() + 25 * 60000, prompt: "(Self-paced /loop iteration.) check CI", reason: "waiting on CI", started: Date.now() } } : {}));
  const { p, errors } = await site(browser, { runner: R.handler, scale: process.env.LOCAL_CRON_SHOT ? 2 : SCALE });
  await first(p);
  await send(p, "remind me in 3 hours to push the release branch, and check the nightly build every hour");
  assert.ok(await waitFor(() => R.turns.length === 1));
  assert.deepEqual(R.turns[0].schedule.crons, [], "the chat's tasks go with the turn");
  await idle(p);
  await p.waitForFunction(() => /3 running tasks/.test((document.querySelector(".cd-bglink") || {}).textContent || ""));
  await p.click(".cd-bglink");
  await p.waitForSelector(".cd-bgp-card");
  const cards = async () => (await p.locator(".cd-bgp-card").allTextContents()).map((t) => t.replace(/\s+/g, " "));
  const c = await cards();
  assert.ok(c.some((t) => /Check whether the nightly build passed.*Scheduled.*every hour at :07 · next run \d{1,2}:\d\d/.test(t)), c.join(" | "));
  assert.ok(c.some((t) => /Push the release branch.*Scheduled.*once · next run \d{1,2}:\d\d/.test(t)), c.join(" | "));
  assert.ok(c.some((t) => /\(wake\)|waiting on CI.*Loop wake-up.*wakes \d{1,2}:\d\d/.test(t)), c.join(" | "));
  if (process.env.LOCAL_CRON_SHOT) await p.locator(".cd-bgp").screenshot({ path: fileURLToPath(new URL("../../docs/screens/local-cron-1207.png", import.meta.url)) });
  await shot(p, "6b-local-crons-in-tasks", ".cd-bgp");
  // Stop asks first, then cancels the one-shot; the next turn no longer carries it.
  await p.click('[data-bg-x="cron:3f0b5d18"]');
  await p.click('[data-bg-xyes="cron:3f0b5d18"]');
  await p.waitForFunction(() => document.body.textContent.includes("Cancelled job 3f0b5d18."));
  await p.waitForFunction(() => !document.querySelector('[data-bg-x="cron:3f0b5d18"]'));
  await p.click(".cd-bgp-x");
  // Esc on an empty box: the pending wake-up is cancelled.
  await p.focus("#cdIn");
  await p.press("#cdIn", "Escape");
  await p.waitForFunction(() => document.body.textContent.includes("Pending wakeup cancelled"));
  await send(p, "thanks");
  assert.ok(await waitFor(() => R.turns.length === 2));
  assert.deepEqual(R.turns[1].schedule.crons.map((x) => x.id), ["7c1e9a42"]);
  assert.equal(R.turns[1].schedule.wake, null);
  assert.deepEqual(errors, []);
}));

// ── LP7: LEFTOVER WORDS ───────────────────────────────────────────────────────────────────────────────────────────────────
test("LP7 words: the Tools page names no mode for its rules and speaks of your Permission rules and has no row for a tool a local chat lacks; Settings gives no 2-hour limit in the desktop app; the Trust window and the Schedule form's trust question say the same full text", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors } = await site(browser, { runner: R.handler, scale: SCALE });
  await first(p);
  // The Tools page.
  await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
  await p.waitForSelector(".cd-tools .cd-tl-row");
  const tools = await p.textContent(".cd-tools");
  // (The Permissions page of 2026-12-15, the owner: a Manual|Auto control picks the list being edited, and each list says
  // what its choices do. The old "Each tool does what this page says" box went with it.)
  assert.match(tools, /Only picks which list you’re editing\. Each chat’s own Manual, Plan or Auto menu decides how that chat behaves\./);
  assert.match(tools, /Your Manual list\. Always allow: runs with no card\. Ask: Coder asks you first\. Never: Coder can’t use it\./);
  assert.doesNotMatch(tools, /repository/);
  assert.doesNotMatch(tools, /SendUserFile|your phone/);
  assert.match(tools, /PushNotification!?.*Send you a notification/);
  await shot(p, "6a-tools-page");
  await p.click(".cd-set-back"); await first(p);
  // Settings.
  await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSetStop", { timeout: 20000 });
  const set = await p.evaluate(() => document.querySelector("#cdSetStop").closest(".cd-sure-box, .cd-settings, body").textContent);
  assert.doesNotMatch(set, /2 hours|Longest one may run/);
  assert.match(set, /has no time limit on this computer/);
  assert.equal(await p.locator("#cdSetBg").count(), 0);
  await shot(p, "6b-settings");
  // The Trust window, for a folder with no settings of its own (the live test's folder).
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])");
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
  await p.evaluate(() => { window.__choose = "/Users/ana/blog"; });
  await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdTrustWrap #cdTrustYes:not([disabled])", { timeout: 10000 });
  const trust = await p.textContent("#cdTrustWrap .cd-sure-text");
  assert.match(trust, /^Coder will read, change and run files in this folder on this computer\./);
  assert.match(trust, /its hooks run once you trust it/);
  assert.match(trust, /its allow rules and extra folders stay off until you tick “Trust this folder’s settings” on the Permission rules page/);
  await shot(p, "6c-trust-window");
  await p.click("#cdTrustNo");
  // The same text where the Schedule form asks.
  await p.click("#cdSideSchedule"); await p.click("#cdLscNew"); await p.waitForSelector("[data-lsc-choose]");
  await p.click("[data-lsc-choose]");
  await p.waitForSelector(".cd-sure-yes");
  const asked = await p.evaluate(() => [...document.querySelectorAll(".cd-sure-text")].map((e) => e.textContent).find((t) => /Users\/ana\/blog/.test(t)));
  assert.equal(asked, "/Users/ana/blog: " + trust, "one text, in both places");
  assert.deepEqual(errors, []);
}));
test("LP7b the Tools page's rows: SendUserFile is not offered (a local chat has no such tool) but keeps its value; the notification row says what it does here", () => {
  const row = (id) => TOOL_ROWS.find((r) => r.id === id);
  assert.equal(SHOWN_TOOL_ROWS.some((r) => r.id === "senduserfile"), false);
  assert.equal(row("senduserfile").hidden, true); assert.equal(row("senduserfile").def, "allow");
  assert.ok(LOCAL_OFF_TOOLS.includes("send_user_file") && !LOCAL_OFF_TOOLS.includes("notify"));
  assert.equal(SHOWN_TOOL_ROWS.some((r) => r.id === "pushnotification"), true, "notify is a tool a local chat has");
  assert.doesNotMatch(JSON.stringify(row("pushnotification")), /phone/);
  assert.doesNotMatch(PAGE_JS, /In Auto, each tool does what this page says/);
  // One copy of the short trust text is left nowhere on the page.
  assert.equal(PAGE_JS.split("Coder will read, change and run files in this folder on this computer.").length - 1, 1);
});

// ── LP8: CONSOLE NOISE ────────────────────────────────────────────────────────────────────────────────────────────────────
test("LP8 no console noise: the page card's small preview loads (it was refused by the browser at every redraw), GitHub's repositories are not asked while GitHub is not connected, and Gloopy is not asked again once it is known to be paused", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, asked, consoleErrors, failed, corsRefused } = await site(browser, { runner: R.handler, events: PAGE_EVENTS, pages: [PAGE1], scale: SCALE });
  await first(p);
  // The preview: Coder's own wrapper page, which asks Coder what the link shows and frames the page.
  const thumb = p.frameLocator(".cd-pagecard-thumb iframe");
  await thumb.frameLocator("#pvFrame").locator("#hi").waitFor({ timeout: 15000 });
  assert.equal(await p.getAttribute(".cd-pagecard-thumb iframe", "sandbox"), null);
  // (A turn redraws the chat many times.)
  await send(p, "hello");
  await p.waitForFunction(() => document.body.textContent.includes("All done here."));
  await idle(p);
  await shot(p, "8a-page-card-preview", ".cd-pagecard");
  // New chat, with GitHub not connected.
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
  await sleep(300);
  assert.equal(asked.filter((x) => x[1].startsWith("/api/coder/github/repos")).length, 0, "GitHub's repositories were not asked");
  // Gloopy's mark: asked once at the start; told it is paused, never again.
  const briefs = () => asked.filter((x) => x[1] === "/api/coder/gloopy?brief=1").length;
  const b0 = briefs();
  assert.ok(b0 <= 1);
  for (let k = 0; k < 3; k++) await p.evaluate(() => window.GloopyView.attention());
  assert.equal(briefs(), b0, "not asked again once paused");
  assert.deepEqual(consoleErrors.filter((t) => /CORS|page-link|409|github/i.test(t)), [], "nothing red in the console");
  // (A preview still loading when the chat redraws is cancelled by the browser, net::ERR_ABORTED: that is no refusal. Seen
  // on the deploy's slower runner, 2026-12-05.)
  assert.deepEqual(failed.filter((t) => /page-link|github/.test(t) && !/ERR_ABORTED/.test(t)), []);
  assert.deepEqual(corsRefused, [], "no request from a frame with no origin");
  assert.ok(asked.filter((x) => x[1].startsWith("/api/coder/page-link/")).length <= 3, "the preview is not loaded anew at every redraw of a working chat");
  assert.deepEqual(errors, []);
}));
test("LP8b signed out, Gloopy is not asked at all; and Coder's server answers the mark's question with a plain no while Gloopy is paused, not an error", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, asked } = await site(browser, { runner: R.handler, signedIn: false });
  await p.waitForFunction(() => !!(window.GloopyView && window.GloopyView.attention));
  for (let k = 0; k < 2; k++) await p.evaluate(() => window.GloopyView.attention());
  await sleep(200);
  assert.equal(asked.filter((x) => x[1].startsWith("/api/coder/gloopy")).length, 0);
}));
test("LP8c Coder's server answers the mark's question with a plain no while Gloopy is paused, not an error; Gloopy itself still says it is paused", async () => {
  const m = new Map();
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket };
  const go = async (p) => { const r = await ROUTES_M.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "user-1234567890abcdef", email: "me@x.y" }), container: () => ({ fetch: async () => { throw new Error("no machine"); } }), cloudPaused: true }); return { status: r.status, data: await r.json().catch(() => null) }; };
  const brief = await go("gloopy?brief=1");
  assert.deepEqual([brief.status, brief.data], [200, { ok: true, paused: true, gloopy: null }]);
  const whole = await go("gloopy");
  assert.equal(whole.status, 503); assert.equal(whole.data.paused, true);
});
