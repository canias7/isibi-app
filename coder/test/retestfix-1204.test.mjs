// WHAT THE RE-TEST IN THE DESKTOP APP FOUND, FIXED (2026-12-04; the report: live-retest-1204.md). Each test is the thing
// the re-test saw, and fails on the code from before the fix. (The page, its stand-in server and the desktop app's bridge
// are the ones of livefix-page-1204.test.mjs.)
//
//  RT1 Stop pressed while an Allow / Deny card waits: the card kept its buttons and "Waiting for your approval" once the
//      next turn ran, and clicking Allow did nothing. Every card a turn leaves waiting is closed when the turn ends: it says
//      "Stopped" and has no buttons, in the open chat, while the next turn runs, after leaving and coming back, and in the
//      saved chat. On the REAL local runner with a scripted model; then question cards, plan cards and a runner that died.
//  RT2 approving a plan renamed a chat the owner had named by hand, and the sidebar kept the owner's name. Claude Code:
//      "Accepting a plan also gives the session a generated title based on the plan, unless you've already named the
//      session." A name given by hand stays; a chat with no name of its own is named after its plan, header and sidebar alike.
//  RT3 a task set for 11:08 PM said "Every day at 11:08 PM" and "Next run 11:11 PM": the delay is Claude Code's ("a small
//      delay of a few minutes after the scheduled time ... the same task always starts at the same offset"), and the page
//      now says it wherever it names the time.
//  RT4 the open Schedule page kept "No runs yet" and "in 4 min" during a run: it follows the run as it starts and ends.
//  RT5 an empty Description gave "Write a description." with nothing saying it was needed: it is optional, filled in from
//      the instructions (as Claude Code's dialog fills it in).
//  RT6 a 404 in the console on the link of a deleted page at each start: its preview is not asked for.
import * as UI from "./fixtures/sched-ui.mjs";
import { test, after } from "node:test";
// (A turn left waiting by a failed test must not hold the whole run open: the deploy of 2026-12-12 hung here for 17
// minutes. Once every test is done, anything still open gets 10 seconds, then the file ends. The timer does not keep it open.)
after(() => { setTimeout(() => process.exit(), 10000).unref(); });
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
const SHOTS = process.env.RETESTFIX_SHOTS || "";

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
function stubRunner(script = () => [{ type: "done", text: "All done here." }]) {
  const chats = new Map(), turns = [], calls = [], held = new Set();
  const handler = async (o) => {
    if (o.op !== "call") { calls.push([o.op, o.chat]); return { ok: true, stopped: true }; }
    const [p, qs] = String(o.path || "").split("?"), q = new URLSearchParams(qs || "");
    calls.push([o.method, p, o.chat, o.body]);
    const c = chats.get(o.chat) || chats.set(o.chat, { cur: null }).get(o.chat);
    if (p === "/turn") {
      turns.push({ chat: o.chat, ...o.body });
      const at = Date.now();
      c.cur = { at, events: [{ type: "user", text: o.body.shown || o.body.text }, ...script(o.body, o.chat)].map((e, k) => ({ at: at + k, ...e })) };
      return { status: 200, body: { ok: true } };
    }
    if (p === "/state") {
      if (!c.cur) return { status: 200, body: { running: false, events: [], next: 0, background: [] } };
      const since = Number(q.get("since")) || 0, running = held.has(o.chat);
      // (While it is held, its last step, the answer, is not out yet.)
      const evs = running ? c.cur.events.slice(0, -1) : c.cur.events;
      return { status: 200, body: { running, started: c.cur.at, events: evs.slice(since), next: evs.length, ...(running ? {} : { result: { status: "done", summary: "", messages: [], background: [] } }) } };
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
async function site(browser, { runner, events = null, pages = [], tasks = [], storage = null, signedIn = true, scale = 1, init = "", pagesDelay = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: scale, userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  if (init) await ctx.addInitScript(init);
  if (storage) await ctx.addInitScript("try { for (const [k, v] of Object.entries(" + JSON.stringify(storage) + ")) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch (e) {}");
  const errors = [], asked = [], saved = [], sched = [], consoleErrors = [], failed = [], corsRefused = [], linkAsked = [];
  const chats = new Map([
    ["local-shop1", { meta: chatOf("local-shop1"), events: events || [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }], messages: [] }],
    ["local-blog1", { meta: chatOf("local-blog1", { title: "Write the post", name: "blog", folder: "/Users/ana/blog" }), events: [{ at: 20, type: "user", text: "Write the post" }, { at: 21, type: "done", text: "Wrote it." }], messages: [] }],
  ]);
  const state = { pages: pages.slice(), tasks: tasks.slice(), made: 0 };
  await ctx.exposeBinding("__runner", (_src, o) => runner(o));
  await ctx.exposeBinding("__sched", (_src, { op, o }) => {
    sched.push([op, o]);
    if (typeof state.onSched === "function") { const r = state.onSched(op, o); if (r !== undefined) return r; }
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
        if (pm[2] === "local-setup") { const lp = u.searchParams.get("loop"); return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", ...(lp !== null ? { loop: localLoop(lp) } : {}) }); }
        if (pm[2] === "local-save") {
          saved.push({ chat: pm[1], ...body });
          c.events = body.replace ? body.events : c.events.concat(body.events || []);
          if (body.partial === true) return j({ ok: true, project: c.meta });
          if (Array.isArray(body.messages)) c.messages = body.messages;
          const planTitle = c.meta.titleCustom === true ? "" : String(body.planTitle || "").trim().slice(0, 80);
          c.meta = { ...c.meta, turn: c.meta.turn + 1, title: planTitle || c.meta.title || String(body.title || "").slice(0, 80), at: Date.now() };
          return j({ ok: true, project: c.meta });
        }
        if (!pm[2] && m === "POST" && body && typeof body.title === "string") { c.meta = { ...c.meta, title: body.title.trim().slice(0, 80), titleCustom: true }; return j({ ok: true, project: c.meta }); }
        if (!pm[2] && m === "GET") return j({ ok: true, project: c.meta, events: c.events, messages: c.messages, queue: [] });
        return j({ ok: true, project: c.meta });
      }
      if (u.pathname === "/api/coder/pages") {
        if (pagesDelay) await sleep(pagesDelay);
        if (m === "POST" && body && body.remove) state.pages = state.pages.filter((x) => x.id !== body.remove);
        return j({ ok: true, pages: state.pages, shared: [], types: [] });
      }
      if (/^\/api\/coder\/page-link\//.test(u.pathname)) { linkAsked.push(u.pathname); if (state.pages.every((x) => !u.pathname.endsWith(String(x.link || "").split("/").pop()))) return j({ error: "No such page." }, 404); }
      if (/^\/api\/coder\/page-link\//.test(u.pathname)) return j({ ok: true, title: "LIVETEST hi", link: LINK, role: "owner", public: false, content: "/page/AbCdEfGhIjKlMnOpQrStUv/content", viewer: { signedIn: true, name: "ana", initial: "A" }, caps: {}, device: [] });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname === "/api/coder/github/repos") return j({ error: "Connect GitHub first." }, 409);
      if (u.pathname === "/api/coder/gloopy") return j({ error: "Mate is paused.", paused: true }, 503);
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
  return { ctx, p, errors, asked, saved, sched, chats, state, consoleErrors, failed, corsRefused, linkAsked };
}
const openChat = async (p, id, text) => { await p.click(`.gf-item[data-chat="${id}"]`); await p.waitForFunction((t) => document.querySelector("#cdIn") && document.body.textContent.includes(t), text, { timeout: 15000 }); await sleep(250); };
const first = async (p) => { await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await p.waitForSelector("#cdIn"); };
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const idle = (p) => p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 15000 });
// (Plan from the mode menu, and wait until the switch says Plan: the menu is drawn after the click.)
const planPick = async (p) => { if (await planOn(p)) return; await p.click("#cdPlanSw", { timeout: 10000 }); await p.click('[data-mdd="cdPlanSw"][data-sw="plan"]', { timeout: 10000 }); await p.waitForFunction(() => document.querySelector("#cdPlanSw").dataset.cur === "plan", null, { timeout: 10000 }); };
const planOn = (p) => p.getAttribute("#cdPlanSw", "data-cur").then((v) => String(v === "plan")).then((v) => v === "true");
const shot = async (p, n, sel) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const file = join(SHOTS, n + ".png"); if (sel) await p.locator(sel).first().screenshot({ path: file }); else await p.screenshot({ path: file }); };
const withBrowser = async (f) => { const browser = await chromium.launch(); try { await f(browser); } finally { await browser.close(); } };
const SCALE = SHOTS ? 2 : 1;

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "rt1204-")));
  const home = join(top, "home"), proj = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj);
  writeFileSync(join(proj, "cart.js"), "export const total = (a, b) => a - b;\n");
  spawnSync("git", ["init", "-q", "-b", "trunk"], { cwd: proj });
  return { top, home, proj, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, done: () => rmSync(top, { recursive: true, force: true }) };
}

/** The real local runner in a folder, with a scripted model: `steps[n](req)` answers Coder's own nth request. */
async function realRunner(c, steps) {
  const seen = [], turnBodies = [], log = [];
  let n = 0;
  const sendModel = async (req) => {
    const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
    if (!own) return say("ok");
    seen.push(req);
    return steps[Math.min(n++, steps.length - 1)](req);
  };
  const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x); mkdirSync(d); return d; });
  const make = () => RUN.makeLocalRunner({ folder: c.proj, send: sendModel, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: "linux" });
  const r = await make();
  const runner = async (o) => {
    // (Stop: the desktop app ends the chat's runner, its whole process, so nothing of the turn is left when it answers.
    // Here the runner lives in the test's own process: the turn is stopped and waited for.)
    if (o.op === "stop") {
      await r.call("POST", "/stop", {}).catch(() => null);
      await waitFor(async () => { const s = await r.call("GET", "/state?project=" + encodeURIComponent(o.chat) + "&since=0").catch(() => null); return !s || !s.body || s.body.running !== true; }, 15000);
      return { ok: true, stopped: true };
    }
    if (o.op !== "call") return { ok: true };
    if (String(o.path).split("?")[0] === "/turn") turnBodies.push({ chat: o.chat, ...o.body });
    log.push([o.method, String(o.path).slice(0, 30)]);
    const res = await r.call(o.method, o.path, o.body || undefined);
    return { status: res.status, body: res.body };
  };
  return { log, runner, seen, turnBodies, end: async () => { try { await r.call("POST", "/stop", {}); } catch { /* ended */ } } };
}
const planFile = (req) => (/create your plan at (\S+) using the write tool/.exec(JSON.stringify(req.messages).replace(/\\\\/g, "\\")) || [])[1] || "";
const liveCards = (p) => p.evaluate(() => ({ live: document.querySelectorAll(".gf-askc.is-live, .cd-perm.is-live, .cd-ask.is-live, .cd-secret.is-live").length, buttons: document.querySelectorAll("[data-perm-choice], [data-ask-go], [data-ask-skip]").length, waiting: /Waiting for your approval|Needs your input/.test(document.querySelector("#gfApp").textContent) }));
const NONE_LIVE = { live: 0, buttons: 0, waiting: false };

// ── RT1: A CARD LEFT WAITING BY A TURN THAT ENDED ───────────────────────────────────────────────────────────────────────────
test("RT1 Stop while an ask waits (2026-12-15, the ask waits in the chat): the ask closes at once and nothing of it stays in the chat, while the next turn runs, after leaving and coming back; its Stop is saved; the file was not written", { skip: !chromium && "playwright not installed", timeout: 180000 }, async () => {
  const c = computer();
  const steps = [
    () => callTool("write", { path: "notes.txt", content: "changed\n" }, "w1"),
    // (After the No with words, Coder is still thinking when the owner presses Stop; the next message is answered.)
    async (req) => { const next = JSON.stringify(req.messages).includes("What did you change?"); await sleep(next ? 2500 : 8000); return say(next ? "Second answer: nothing was changed." : "never said"); },
  ];
  const R = await realRunner(c, steps);
  const browser = await chromium.launch();
  try {
    const { p, errors, saved, chats } = await site(browser, { runner: R.runner, scale: SCALE });
    await first(p);
    // (The chat is put in Manual first: since 2026-12-15 a chat starts in Auto, where the write would not ask.)
    await p.click("#cdPlanSw"); await p.click('[data-mdd="cdPlanSw"][data-sw="default"]');
    await p.waitForFunction(() => document.querySelector("#cdPlanSw").dataset.cur === "default");
    await send(p, "Write the notes file");
    await p.waitForSelector(".gf-askc.is-live [data-perm-choice=yes]", { timeout: 20000 });
    assert.match(await p.textContent(".gf-askc.is-live"), /notes\.txt\?/);
    const pid = await p.getAttribute(".gf-askc.is-live", "data-perm");
    await shot(p, "1a-card-waiting");

    // (2026-12-15, inlinecard-1215: the ask waits above the box and covers nothing, Stop included; here No is said first, then Stop.)
    assert.equal(await p.evaluate(() => { const b = document.querySelector("#cdStop").getBoundingClientRect(); const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!(t && t.closest(".gf-askc")); }), false, "nothing covers Stop");
    // ("Add a note instead" opens the field. A No WITH words, sent with Enter: Coder then goes on
    // thinking (the model is asked again), so the turn is still running when Stop is pressed. A No with nothing said
    // (Escape there) ends the turn by itself, as Claude Code's deny with "interrupt" does (closeRound in coder-agent.mjs), so
    // Stop then raced the turn's own end: on a busy machine it was gone before the press, or the press met a turn already
    // over and no "Stopped." came (deploy runs 49057077522 and 49069097859). Escape's own No is askcard's and dupesc-1125's.)
    await p.click(".gf-askc [data-ask-add]", { timeout: 10000 });
    await p.waitForSelector(".gf-askc [data-ask-note]", { timeout: 10000 });
    await p.fill(".gf-askc [data-ask-note]", "Leave the notes alone", { timeout: 10000 });
    await p.press(".gf-askc [data-ask-note]", "Enter", { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector(".cd-permin, .gf-askc.is-live"), null, { timeout: 10000 });
    // STOP.
    await p.click("#cdStop", { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector("#cdStop") && [...document.querySelectorAll(".cd-localnote, .cd-note, #gfApp *")].some((x) => [...x.childNodes].some((n) => n.nodeType === 3 && n.data.trim() === "Stopped.")), null, { timeout: 20000 });
    assert.deepEqual(await liveCards(p), NONE_LIVE, "no live card, no buttons, nothing waits");
    assert.equal(await p.locator('.cd-permin, .gf-askc[data-perm="' + pid + '"]').count(), 0, "the window closed; nothing stays in the chat");
    assert.equal(await p.evaluate(() => document.documentElement.classList.contains("cd-has-permmodal")), false);
    assert.equal(existsSync(join(c.proj, "notes.txt")), false, "nothing was written");
    await shot(p, "1b-after-stop");
    // IN THE SAVED CHAT: the card's answer is saved with the turn.
    assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial)));
    const kept = chats.get("local-shop1").events;
    assert.ok(kept.some((e) => e.type === "permission" && e.pid === pid), "the card is saved");
    { const got = kept.filter((e) => e.type === "permanswer" && e.pid === pid).map((e) => e.choice); assert.equal(got.length, 1, "and so is its answer, once"); assert.ok(["stop", "no"].includes(got[0]), "saved as stopped, or as the No if the runner took it before the Stop landed: " + got[0]); }

    // WHILE THE NEXT TURN RUNS (the re-test: the old card had its buttons again, and Allow did nothing).
    await send(p, "What did you change?");
    await p.waitForSelector("#cdStop", { timeout: 20000 });
    // (Looked at again and again while the turn runs, until its answer is there.)
    let looked = 0;
    const answered = () => p.evaluate(() => document.body.textContent.includes("Second answer: nothing was changed."));
    for (const end = Date.now() + 30000; Date.now() < end && !(await answered()); await sleep(120)) {
      if (!(await p.locator("#cdStop").count())) continue;
      assert.deepEqual(await liveCards(p), NONE_LIVE, "the stopped card is not live while the next turn runs");
      if (!looked++) { assert.equal(await p.locator('.cd-pl[data-perm="' + pid + '"]').count(), 0); await shot(p, "1c-next-turn-runs"); }
    }
    if (!looked) console.log("DBG", JSON.stringify(R.log.slice(-25)), (await p.textContent("#gfApp")).slice(-400));
    assert.ok(looked > 0, "the card was looked at while the next turn ran");
    assert.equal(await answered(), true, "the next turn answered: " + (await p.textContent("#gfApp")).slice(-300));
    await idle(p);
    assert.ok(await waitFor(() => saved.filter((s) => s.chat === "local-shop1" && !s.partial).length === 2));

    // AFTER LEAVING AND COMING BACK: from the saved chat.
    await openChat(p, "local-blog1", "Wrote it.");
    await openChat(p, "local-shop1", "Second answer: nothing was changed.");
    assert.deepEqual(await liveCards(p), NONE_LIVE);
    assert.equal(await p.locator('.cd-pl[data-perm="' + pid + '"]').count(), 0, "nothing of the ask after coming back");
    assert.equal(existsSync(join(c.proj, "notes.txt")), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await R.end(); c.done(); }
});

test("RT1b a question and a plan left waiting by Stop: the question says Stopped, the plan's window closes and leaves nothing; so does an ask whose runner died; and an ask saved with no answer before a later message is closed and draws nothing", { skip: !chromium && "playwright not installed", timeout: 180000 }, () => withBrowser(async (browser) => {
  let turn = 0, dead = false;
  const R = stubRunner(() => (++turn === 1
    ? [{ type: "question", pid: "q1", text: "Which colour?", options: ["Red", "Blue"] }, { type: "permission", pid: "p1", tool: "plan", plan: "# Paint the cart\n\n1. Paint it" }, { type: "done", text: "never said" }]
    : turn === 2 ? [{ type: "permission", pid: "b1", tool: "bash", lines: ["rm -rf build"], what: "rm -rf build" }, { type: "done", text: "never said" }]
    : [{ type: "done", text: "Third answer." }]));
  const runner = async (o) => (dead && o.op === "call" && String(o.path).startsWith("/state") ? { status: 404, body: { error: "Coder ran out of memory on this computer", notRunning: true } } : R.handler(o));
  // (A chat saved before this fix: a card with no answer, then a later message and its answer.)
  const OLD = [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "permission", pid: "old1", tool: "bash", lines: ["npm test"], what: "npm test" }, { at: 12, type: "note", text: "Stopped." }, { at: 13, type: "user", text: "go on" }, { at: 14, type: "done", text: "Fixed the cart total." }];
  const { p, errors, saved, chats } = await site(browser, { runner, events: OLD, scale: SCALE });
  await first(p);
  assert.equal(await p.locator('.cd-pl[data-perm="old1"]').count(), 0, "the old ask, closed, draws nothing (2026-12-12)");

  R.held.add("local-shop1");
  await send(p, "Paint the cart");
  await p.waitForSelector(".cd-ask.is-live"); await p.waitForSelector(".gf-askc.is-plan.is-live");
  assert.equal((await liveCards(p)).live, 2);
  // (The old card is not live while this turn runs: its buttons were back in the re-test.)
  assert.equal(await p.locator('[data-perm-pid="old1"]').count(), 0);
  // (The plan is a window over the app, so Stop cannot be pressed under it: the owner says No to the plan, then Stops.)
  await p.click('.gf-askc.is-plan [data-perm-choice=no]', { timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector(".cd-permin, .gf-askc.is-live"), null, { timeout: 10000 });
  await p.click("#cdStop", { timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 15000 });
  assert.deepEqual(await liveCards(p), NONE_LIVE);
  assert.match(await p.textContent(".cd-qline"), /Stopped/, "the question card, one line (2026-12-11)");
  assert.equal(await p.locator(".gf-askc.is-plan, .cd-permin").count(), 0, "the plan's window closed and left nothing (2026-12-12)");
  assert.equal(await p.locator(".cd-ask input:not([disabled])").count(), 0, "its choices cannot be changed");
  await shot(p, "1d-question-and-plan-stopped");
  assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial)));
  const stops = () => chats.get("local-shop1").events.filter((e) => e.type === "permanswer").map((e) => e.pid + ":" + e.choice).sort();
  assert.deepEqual(stops(), ["old1:stop", "p1:stop", "q1:stop"], "saved, the old chat's card too (the No was sent but the turn was stopped before the runner took it, so the plan is saved as stopped)");

  // THE RUNNER DIES while a card waits.
  await send(p, "Clean the build");
  await p.waitForSelector('.gf-askc.is-live[data-perm="b1"]');
  dead = true;
  await p.waitForFunction(() => !document.querySelector("#cdStop") && /Coder ran out of memory on this computer/.test(document.body.textContent), null, { timeout: 15000 });
  assert.deepEqual(await liveCards(p), NONE_LIVE);
  assert.equal(await p.locator('.gf-askc[data-perm="b1"], .cd-permin').count(), 0, "the ask's window closed with the runner");
  dead = false; R.held.delete("local-shop1");
  assert.ok(await waitFor(() => stops().includes("b1:stop")));
  // And the next turn, and coming back, leave them all closed.
  await send(p, "thanks");
  await p.waitForFunction(() => document.body.textContent.includes("Third answer."), null, { timeout: 15000 });
  await idle(p);
  await openChat(p, "local-blog1", "Wrote it."); await openChat(p, "local-shop1", "Third answer.");
  assert.deepEqual(await liveCards(p), NONE_LIVE);
  assert.equal(await p.locator(".cd-pl, .cd-permin, .gf-askc").count(), 0, "no ask comes back");
  assert.deepEqual(errors, []);
}));

// ── RT2: A NAME GIVEN BY HAND STAYS ─────────────────────────────────────────────────────────────────────────────────────────
const headerName = (p) => p.getAttribute(".cd-title-bar", "data-tip"); // (the full name: the bar shows 30 characters since 2026-12-11)
const sideName = (p, id) => p.textContent('.gf-item[data-chat="' + id + '"] .gf-item-t');
test("RT1c a connector's form that a helper showed is closed by Stop too, and has no buttons while the next turn runs (2026-12-30)", { skip: !chromium && "playwright not installed", timeout: 180000 }, () => withBrowser(async (browser) => {
  let turn = 0;
  const R = stubRunner(() => (++turn === 1 ? [{ type: "elicit", pid: "e1", agent: "mail", connector: "Mail", tool: "Mail: send", mode: "form", message: "Which account?", requestedSchema: { type: "object", properties: { acc: { type: "string" } } }, order: ["acc"] }, { type: "done", text: "never said" }] : [{ type: "text", text: "Looking." }, { type: "done", text: "Second answer." }]));
  // (And one left behind by a turn whose machine died: nothing in the chat says that it stopped.)
  const OLD = [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "elicit", pid: "e0", agent: "mail", connector: "Mail", tool: "Mail: send", mode: "form", message: "Which one?", requestedSchema: { type: "object", properties: { acc: { type: "string" } } }, order: ["acc"] }, { at: 12, type: "error", text: "The machine went away." }, { at: 13, type: "user", text: "go on" }, { at: 14, type: "text", text: "Fixed the cart total." }];
  const { p, errors, saved, chats } = await site(browser, { runner: R.handler, events: OLD, scale: SCALE });
  await first(p); R.held.add("local-shop1");
  await send(p, "Send the mails"); await p.waitForSelector(".cd-elicit.is-live"); assert.equal(await p.locator(".cd-elicit.is-live").count(), 1, "only this turn's"); assert.match(await p.textContent(".cd-elicit.is-live"), /for the helper “mail”/);
  await p.click("#cdStop", { timeout: 10000 }); await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 15000 });
  assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial)));
  assert.deepEqual(chats.get("local-shop1").events.filter((e) => e.type === "permanswer").map((e) => e.pid + ":" + e.choice).filter((x) => x !== "e0:stop"), ["e1:stop"]);
  await send(p, "go on"); await p.waitForFunction(() => document.body.textContent.includes("Looking."), null, { timeout: 15000 });
  assert.equal(await p.locator(".cd-elicit.is-live, [data-el-accept]").count(), 0, "not open again");
  assert.deepEqual(errors, []);
}));

test("RT2 approving a plan does not rename a chat the owner named by hand: no 'Renamed chat' step, and header and sidebar keep the owner's name; a chat with no name of its own is named after its plan, header and sidebar alike", skip, async () => {
  const c = computer();
  const plan = "# Add a discount argument to total()\n\n1. Add the argument\n2. Run the tests\n";
  const steps = [
    (req) => callTool("write", { path: planFile(req), content: plan }, "w1"),
    () => callTool("exit_plan_mode", {}, "p1"),
    () => say("Approved: I will start on it."),
    (req) => callTool("write", { path: planFile(req), content: plan }, "w2"),
    () => callTool("exit_plan_mode", {}, "p2"),
    () => say("Approved here too."),
  ];
  const R = await realRunner(c, steps);
  const browser = await chromium.launch();
  try {
    const { p, errors, saved, chats } = await site(browser, { runner: R.runner, scale: SCALE });
    await first(p);
    // THE OWNER NAMES THE CHAT, in the title's menu.
    await p.click("#cdTitleBar");
    await p.fill("#cdTitleIn", "LIVETEST2"); await p.press("#cdTitleIn", "Enter");
    await p.waitForFunction(() => (document.querySelector(".cd-title-bar") || {}).textContent === "LIVETEST2");
    assert.equal(await sideName(p, "local-shop1"), "LIVETEST2");
    await planPick(p);
    await send(p, "Plan a discount argument");
    await p.waitForSelector(".gf-askc.is-plan.is-live", { timeout: 20000 });
    assert.equal(R.turnBodies[0].customTitle, "LIVETEST2", "Coder is told the chat has a name of the owner's");
    await p.click(".gf-askc.is-plan.is-live [data-perm-choice=acceptEdits]");
    await p.waitForFunction(() => document.body.textContent.includes("Approved: I will start on it."), null, { timeout: 20000 });
    await idle(p);
    assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial)));
    await sleep(500);
    assert.equal(await p.locator(".cd-renamed").count(), 0, "the chat does not say it was renamed");
    assert.equal(await headerName(p), "LIVETEST2", "the header keeps the owner's name");
    assert.equal(await sideName(p, "local-shop1"), "LIVETEST2", "and so does the sidebar");
    assert.equal(chats.get("local-shop1").meta.title, "LIVETEST2");
    assert.equal(chats.get("local-shop1").events.some((e) => e.type === "renamed"), false, "nor does the saved chat");
    await shot(p, "2a-named-by-hand-kept");

    // A CHAT WITH NO NAME OF ITS OWN: named after its plan, in the header and the sidebar alike.
    await openChat(p, "local-blog1", "Wrote it.");
    await planPick(p);
    await send(p, "Plan a discount argument");
    await p.waitForSelector(".gf-askc.is-plan.is-live", { timeout: 20000 });
    assert.equal(R.turnBodies.at(-1).customTitle, undefined);
    await p.click(".gf-askc.is-plan.is-live [data-perm-choice=acceptEdits]");
    await p.waitForFunction(() => document.body.textContent.includes("Approved here too."), null, { timeout: 20000 });
    await idle(p);
    assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-blog1" && !s.partial)));
    await sleep(500);
    assert.match(await p.textContent(".cd-renamed"), /now named “Add a discount argument to total\(\)”, after its approved plan/);
    assert.equal(await headerName(p), "Add a discount argument to total()");
    assert.equal(await sideName(p, "local-blog1"), "Add a discount argument to total()", "header and sidebar show the same name");
    assert.equal(await sideName(p, "local-shop1"), "LIVETEST2");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await R.end(); c.done(); }
});

test("RT2b /rename marks the chat as named by hand too, and a 'renamed after its plan' step from an agent that was not told is dropped", skip, () => withBrowser(async (browser) => {
  const R = stubRunner(() => [{ type: "renamed", text: "The plan's title", by: "plan" }, { type: "done", text: "Carried out." }]);
  const { p, errors, saved } = await site(browser, { runner: R.handler });
  await first(p);
  await send(p, "/rename My own name");
  await p.waitForFunction(() => (document.querySelector(".cd-title-bar") || {}).textContent === "My own name");
  await send(p, "do the plan");
  await p.waitForFunction(() => document.body.textContent.includes("Carried out."));
  await idle(p);
  assert.ok(await waitFor(() => saved.some((s) => s.chat === "local-shop1" && !s.partial)));
  assert.equal(R.turns[0].customTitle, "My own name");
  assert.equal(await p.locator(".cd-renamed").count(), 0);
  assert.equal(await headerName(p), "My own name");
  assert.equal(await sideName(p, "local-shop1"), "My own name");
  assert.equal(saved.some((s) => s.planTitle), false, "no plan title is sent to be saved over it");
  assert.deepEqual(errors, []);
}));

// ── RT3: THE DELAY, SAID ON THE PAGE ────────────────────────────────────────────────────────────────────────────────────────
const at2308 = () => { const d = new Date(); d.setHours(23, 8, 0, 0); if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); };
const TASK = (more = {}) => ({ name: "nightly-tests", description: "Run the tests", prompt: "Run npm test and fix what fails.", folder: FOLDER, schedule: { kind: "daily", time: "23:08" }, cron: "8 23 * * *", mode: "default", model: "", effort: "low", enabled: true, running: false, history: [], jitterMs: 187000, nextRunAt: at2308() + 187000, file: "/Users/ana/.coder/scheduled-tasks/nightly-tests/SKILL.md", ...more });
test("RT3 the Schedule page says a task starts a few minutes after its time, by how much for this task and why, next to both the time it is set for and its next run; the form says it too", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors } = await site(browser, { runner: R.handler, tasks: [TASK(), TASK({ name: "by-hand", schedule: { kind: "manual" }, cron: "", nextRunAt: null, jitterMs: 61000 })], scale: SCALE });
  await first(p);
  await UI.schedule(p); await UI.openTask(p, "nightly-tests");
  // (2026-12-05: the delay of 3 min 7 s is counted up to the whole minute the run really starts at, 11:12 PM. stopfix-1205.test.mjs SF2.)
  const right = await p.textContent(".mts-open");
  assert.match(right, /Next: (today|tomorrow) at 11:12 PM/); assert.match(right, /Every day at 11:08 PM/); assert.match(right, /starts about 4 min after its time, so that tasks don’t all start at the same moment/);
  await shot(p, "3a-schedule-delay-said");
  // A Manual task has no time, so no delay to explain.
  await UI.openTask(p, "by-hand"); assert.doesNotMatch(await p.textContent(".mts-open"), /after its time/);
  assert.deepEqual(errors, []);
}));

test("RT3b the desktop app's delay is what the page says: a task's next run is its time plus its own fixed delay of under five minutes, the same every day, and it does not start before then", () => {
  const { makeScheduled, jitterMs, JITTER_MAX_MS } = require("../desktop/scheduled.js");
  const top = mkdtempSync(join(tmpdir(), "rt3b-"));
  try {
    const d0 = new Date(2026, 11, 4, 22, 0, 0, 0).getTime();
    let now = d0; const runs = [];
    const s = makeScheduled({ dataFile: join(top, "tasks.json"), home: top, isTrusted: () => true, deliver: (run) => { runs.push({ ...run, startedAt: now }); return true; }, notify: () => {}, now: () => now });
    const t = s.create({ name: "livetest-task", prompt: "say hi", folder: top, schedule: { kind: "daily", time: "23:08" } }).task;
    const j = jitterMs("livetest-task"), set = new Date(2026, 11, 4, 23, 8, 0, 0).getTime();
    assert.ok(j >= 0 && j < JITTER_MAX_MS && JITTER_MAX_MS === 5 * 60000);
    assert.equal(t.jitterMs, j, "the page is given the task's delay");
    assert.equal(t.nextRunAt, set + j, "next run: its time plus its delay");
    assert.equal(t.description, "say hi", "(RT5) a task made with no description takes it from its instructions");
    // The app looks once a minute: nothing before its time plus its delay, then one run, within the minute after.
    for (now = d0; now < set + j; now += 60000) s.tick();
    assert.equal(runs.length, 0, "not before");
    s.tick();
    assert.equal(runs.length, 1); assert.equal(runs[0].scheduledFor, set); assert.ok(runs[0].startedAt - (set + j) < 60000);
    s.ended && s.started(runs[0].id, "c1"); s.ended("c1");
    assert.equal(s.get("livetest-task").nextRunAt, set + 24 * 3600000 + j, "the same delay the next day");
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── RT4: THE OPEN SCHEDULE PAGE FOLLOWS A RUN ───────────────────────────────────────────────────────────────────────────────
// (Not time-of-day flaky, 2026-12-09: the page counts to the whole minute the run starts at and rounds, so "in 4 min" needs the test
// to start in the first 25 s of a minute: later in a minute it waits for the next one (at most 35 s).)
const rt4Start = async () => { while (Date.now() % 60000 > 25000) await new Promise((ok) => setTimeout(ok, 500)); return Math.floor(Date.now() / 60000) * 60000; };
const RUN1 = { id: "r1", name: "nightly-tests", prompt: "Run npm test and fix what fails.", folder: FOLDER, mode: "default", model: "", effort: "low", catchUp: false, via: "schedule" };
test("RT4 the open Schedule page follows a run without being opened again: 'Running now' in the History when it starts, the finished run and the new next run when it ends; a change it was not told of shows within its regular look; what is being typed in the form is not touched", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, state } = await site(browser, { runner: R.handler, tasks: [TASK({ nextRunAt: (await rt4Start()) + 4 * 60000 })], scale: SCALE, init: "window.__lscLookMs = 400;" }); // (2026-12-05: counted up to the whole minute it starts at, so between 3.5 and 4.5 min from now)
  // The desktop app's scheduler, as far as the page sees it: a run that starts is in the History and "running"; ended, it is not.
  const task = () => state.tasks.find((t) => t.name === "nightly-tests");
  state.onSched = (op, o) => {
    if (op === "started") { Object.assign(task(), { running: true, history: [{ id: o.id, at: Date.now(), status: "started", chat: o.chat, scheduledFor: Date.now(), via: "schedule" }], nextRunAt: Date.now() + 24 * 3600000 }); return true; }
    if (op === "ended") { task().running = false; return true; }
    return undefined;
  };
  await first(p);
  await UI.schedule(p); await UI.openTask(p, "nightly-tests");
  assert.match(await p.textContent(".cds-recents"), /It has not run yet/); const next = await p.textContent(".cds-next"); assert.match(next, /^Next: /);
  // THE RUN STARTS (the app hands it to the page). The page stays open and is not touched by the test.
  R.held.add("local-run1");
  await p.evaluate((x) => { window.__runFn(x); }, RUN1);
  await p.waitForFunction(() => /Running now/.test((document.querySelector(".cds-recents") || {}).textContent || ""), null, { timeout: 10000 });
  assert.doesNotMatch(await p.textContent(".cds-recents"), /It has not run yet/); assert.notEqual(await p.textContent(".cds-next"), next);
  assert.equal(await p.isDisabled("[data-run]"), true); assert.match(await p.textContent("[data-run]"), /Running…/);
  assert.equal(await p.locator(".cds-recents [data-chat=local-run1]").count(), 1, "with its chat to open");
  await shot(p, "4a-schedule-running-now");
  // IT ENDS.
  R.held.delete("local-run1");
  await p.waitForFunction(() => { const h = (document.querySelector(".cds-recents") || {}).textContent || ""; return !/Running now/.test(h) && /Done/.test(h); }, null, { timeout: 10000 });
  assert.equal(await p.isDisabled("[data-run]"), false); assert.match(await p.textContent(".cds-next"), /^Next: tomorrow/);
  await shot(p, "4b-schedule-run-ended");
  // SOMETHING IT WAS NOT TOLD OF (a run the app skipped): shown by its regular look.
  task().history = [{ at: Date.now(), status: "skipped", why: "Your computer was asleep or the app was closed", scheduledFor: Date.now(), via: "schedule" }, ...task().history];
  await p.waitForFunction(() => /Your computer was asleep[^]*Skipped/.test((document.querySelector(".cds-recents") || {}).textContent || ""), null, { timeout: 5000 });
  // THE FORM IS LEFT ALONE while the page looks: what is typed stays, and so does the cursor's box.
  await p.click("[data-edit]"); await p.waitForSelector(".mts-form[data-ready]");
  await p.fill("#cdsWords", "Run npm test, then"); await p.focus("#cdsWords");
  task().description = "changed elsewhere";
  await sleep(1300);
  assert.equal(await p.inputValue("#cdsWords"), "Run npm test, then");
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), "cdsWords");
  // Closed, the page stops looking.
  await UI.shut(p); await p.click(".cd-page-back"); await first(p);
  const n = (await p.evaluate(() => 0), state.tasks.length); await sleep(900);
  assert.equal(n, 1);
  assert.deepEqual(errors, []);
}));

// ── RT5: THE DESCRIPTION IS OPTIONAL ────────────────────────────────────────────────────────────────────────────────────────
test("RT5 the new-task form says Description is optional; left empty, the task is made and its description is the first line of the instructions; one that is typed is kept", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors, sched } = await site(browser, { runner: R.handler, tasks: [], scale: SCALE });
  await first(p);
  await UI.schedule(p); await UI.newTask(p);
  assert.match(await p.textContent('label[for="cdsDesc"]'), /^Description \(optional\)$/);
  const put = async (name, words, desc) => { await p.fill("#cdsName", name); if (desc) await p.fill("#cdsDesc", desc); await p.fill("#cdsWords", words); await UI.folder(p, "shop"); };
  await put("morning-check", "\n  Check the build   and say what failed.\nThen open an issue for each failure.");
  await shot(p, "5a-description-optional", ".mts-form"); await UI.go(p); await UI.saved(p);
  assert.equal(sched.find((x) => x[0] === "create")[1].description, "Check the build and say what failed.");
  // A description that is typed is kept as typed.
  await UI.newTask(p); await put("evening-check", "Check the build.", "My own words"); await UI.go(p); await UI.saved(p);
  assert.equal(sched.filter((x) => x[0] === "create")[1][1].description, "My own words");
  // The other fields are still needed, and say so.
  await UI.newTask(p); await p.fill("#cdsName", "no-instructions"); await UI.folder(p, "shop"); await UI.go(p);
  assert.match(await p.innerText(".mts-form .gls-err"), /Say what it should do/);
  assert.deepEqual(errors, []);
}));

// ── RT6: A DELETED PAGE'S LINK IS NOT ASKED FOR ─────────────────────────────────────────────────────────────────────────────
const PAGE_EVENTS = [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "page", id: "pg1", title: "LIVETEST hi", artifact: true, pageLink: LINK, version: 1 }, { at: 12, type: "done", text: "Fixed the cart total." }];
const PAGE1 = { id: "pg1", title: "LIVETEST hi", link: LINK, updated: Date.now(), at: Date.now() };
test("RT6 a chat with the card of a page that was deleted does not ask for that page's link when the app starts (a 404 in the console each time); a page that is still there keeps its small preview", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  // The page is gone from the account before the app starts.
  // (The list of pages comes a moment after the chat, as in the app: the card is drawn before the page is known to be gone.)
  const A = await site(browser, { runner: R.handler, events: PAGE_EVENTS, pages: [], pagesDelay: 1500 });
  await first(A.p);
  await A.p.waitForFunction(() => /Deleted · its link no longer works/.test((document.querySelector(".cd-pagecard") || {}).textContent || ""), null, { timeout: 15000 });
  await sleep(600);
  assert.equal(A.asked.some((x) => x[1].startsWith("/api/coder/pages")), true);
  assert.deepEqual(A.linkAsked, [], "the deleted page's link was never asked for");
  assert.deepEqual(A.consoleErrors.filter((t) => /404|page-link/.test(t)), []);
  assert.equal(await A.p.locator(".cd-pagecard iframe").count(), 0);
  assert.deepEqual(A.errors, []);
  await A.ctx.close();
  // A page that is still there: its preview loads as before.
  const B = await site(browser, { runner: R.handler, events: PAGE_EVENTS, pages: [PAGE1] });
  await first(B.p);
  await B.p.frameLocator(".cd-pagecard-thumb iframe").frameLocator("#pvFrame").locator("#hi").waitFor({ timeout: 15000 });
  assert.equal(B.linkAsked.length >= 1, true);
  assert.deepEqual(B.errors, []);
}));
