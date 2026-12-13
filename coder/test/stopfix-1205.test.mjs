// WHAT THE SECOND RE-TEST IN THE DESKTOP APP FOUND, FIXED (2026-12-05; the report: live-retest2-1204.md). Each test is the
// thing the re-test saw, and fails on the code from before the fix. (The page, its stand-in server and the desktop app's
// bridge are the ones of retestfix-1204.test.mjs; the runner is the REAL local runner with a scripted model, behind a
// stand-in for the desktop app that ends it on Stop and answers "not running" for a chat with no runner, as local.js does.)
//
//  SF1 Stop pressed in the first seconds of a new chat's first message said "Stopped." and the turn ran all the same; the
//      next message got a red "busy"; after leaving and coming back the two messages were in the wrong order. Stop now
//      works from the moment the message is sent: while the runner is being started (its first start, or a new version of
//      the agent being fetched), while Coder's server is asked for the chat's setup, and while the turn is on its way.
//      Nothing of the stopped message runs, the next message is answered, and the saved chat keeps the order.
//  SF1d a runner that is still in a turn the page lost track of answers "busy": the turn is followed again and the message
//      waits for it, with no red line.
//  SF2 "starts about 3 min after its time" and "Next run 12:42 AM", and it started at 12:43:03: the delay and the next run
//      are the whole minute it really starts at, and the app's once-a-minute check is on the minute.
//  SF3 a scheduled run's chat showed in the sidebar seconds after the Schedule page said "Running": its row is there at once.
//  SF4 deleting a task asked to archive a chat that was removed earlier (a 404 in the console): only chats still there.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const SHOTS = process.env.STOPFIX_SHOTS || "";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const waitFor = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(40); } return false; };
/** A gate: what waits on it goes on when it is opened. */
const gate = () => { let open; const p = new Promise((ok) => { open = ok; }); return { wait: p, open, waiting: 0 }; };

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const authJs = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "11111111-2222-4333-8444-555555555555", FOLDER = "/Users/ana/shop";
const chatOf = (id, more = {}) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle", ...more });

const BRIDGE = `(() => {
  window.Notification = class { constructor() {} close() {} static requestPermission() { return Promise.resolve('granted'); } };
  window.Notification.permission = 'granted';
  const S = (op) => (o) => window.__sched({ op, o: o === undefined ? null : o });
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat, folder: o.folder }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }),
      onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) },
    scheduled: { list: S('list'), create: S('create'), edit: S('edit'), setEnabled: S('setEnabled'), remove: S('remove'), runNow: S('runNow'), started: S('started'), failed: S('failed'), needs: S('needs'), ended: S('ended'),
      ready: async () => true, onRun: (fn) => { window.__runFn = fn; return () => {}; } } };
})();`;

/** A stand-in runner for the tests about the page only (retestfix-1204's): each /turn is answered by `script(body, chat)`. */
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
      const evs = running ? c.cur.events.slice(0, -1) : c.cur.events;
      return { status: 200, body: { running, started: c.cur.at, events: evs.slice(since), next: evs.length, ...(running ? {} : { result: { status: "done", summary: "", messages: [], background: [] } }) } };
    }
    if (p === "/git/changes") return { status: 200, body: { ok: true, repo: false } };
    if (p === "/git/prstatus") return { status: 200, body: { ok: true, pr: null } };
    if (p === "/bgstate") return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
    return { status: 200, body: { ok: true } };
  };
  return { handler, turns, calls, held, chats };
}

/** Coder's server as the page sees it, and the page. `hold.setup`, `hold.make`: gates the chat's setup, a new chat's record wait on. */
async function site(browser, { runner, tasks = [], init = "", hold = {}, makeFails = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: SHOTS ? 2 : 1, userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  if (init) await ctx.addInitScript(init);
  const errors = [], asked = [], saved = [], sched = [], consoleErrors = [], notFound = [];
  const chats = new Map([
    ["local-shop1", { meta: chatOf("local-shop1"), events: [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }], messages: [] }],
    ["local-blog1", { meta: chatOf("local-blog1", { title: "Write the post", name: "blog", folder: "/Users/ana/blog" }), events: [{ at: 20, type: "user", text: "Write the post" }, { at: 21, type: "done", text: "Wrote it." }], messages: [] }],
  ]);
  const state = { tasks: tasks.slice(), made: 0, hold, makeFails };
  await ctx.exposeBinding("__runner", (_src, o) => runner(o));
  await ctx.exposeBinding("__sched", (_src, { op, o }) => {
    sched.push([op, o]);
    if (typeof state.onSched === "function") { const r = state.onSched(op, o); if (r !== undefined) return r; }
    if (op === "list") return JSON.parse(JSON.stringify(state.tasks));
    if (op === "remove") { const t = state.tasks.find((x) => x.name === o); state.tasks = state.tasks.filter((x) => x !== t); return { ok: true, chats: t ? (t.history || []).map((h) => h.chat).filter(Boolean) : [] }; }
    return true;
  });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, u.pathname + u.search, body]);
      const pm = /^\/api\/coder\/projects\/([^/]+)(?:\/(.*))?$/.exec(u.pathname);
      if (m === "POST" && u.pathname === "/api/coder/projects") {
        if (state.hold.make) { state.hold.make.waiting++; await state.hold.make.wait; }
        if (state.makeFails) return j({ error: "The chat could not be made." }, 500);
        const id = "local-run" + (++state.made); chats.set(id, { meta: chatOf(id, { title: "", turn: 0, folder: (body && body.folder) || FOLDER }), events: [], messages: [] }); return j({ ok: true, project: chats.get(id).meta });
      }
      // (A chat that is not there: Coder's server says so, and the browser writes it in the console.)
      if (pm && !chats.has(pm[1])) { notFound.push(m + " " + u.pathname); return j({ error: "No such chat." }, 404); }
      if (pm) {
        const c = chats.get(pm[1]);
        if (pm[2] === "local-setup") { if (state.hold.setup) { state.hold.setup.waiting++; await state.hold.setup.wait; } return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" }); }
        if (pm[2] === "local-save") {
          saved.push({ chat: pm[1], ...body });
          c.events = body.replace ? body.events : c.events.concat(body.events || []);
          if (body.partial === true) return j({ ok: true, project: c.meta });
          if (Array.isArray(body.messages)) c.messages = body.messages;
          c.meta = { ...c.meta, turn: c.meta.turn + 1, title: c.meta.title || String(body.title || "").slice(0, 80), at: Date.now(), ...(Number(body.turnAt) > 0 ? { localTurnAt: Number(body.turnAt) } : {}) };
          return j({ ok: true, project: c.meta });
        }
        if (pm[2] === "archive" && m === "POST") { c.meta = { ...c.meta, archived: body && body.archived ? Date.now() : undefined }; return j({ ok: true, project: c.meta }); }
        if (!pm[2] && m === "GET") return j({ ok: true, project: c.meta, events: c.events, messages: c.messages, queue: [] });
        return j({ ok: true, project: c.meta });
      }
      if (u.pathname === "/api/coder/pages") return j({ ok: true, pages: [], shared: [], types: [] });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname === "/api/coder/github/repos") return j({ error: "Connect GitHub first." }, 409);
      if (u.pathname === "/api/coder/gloopy") return j({ error: "Gloopy is paused.", paused: true }, 503);
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { cloudPaused: true, projects: [...chats.values()].filter((x) => x.meta.turn > 0).map((x) => ({ id: x.meta.id, title: x.meta.title, repo: "", where: "local", computer: x.meta.computer, computerId: CID, name: x.meta.name, folder: x.meta.folder, at: x.meta.at, ...(x.meta.archived ? { archived: x.meta.archived } : {}) })) },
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
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors, asked, saved, sched, chats, state, consoleErrors, notFound };
}
const openChat = async (p, id, text) => { await p.click(`.gf-item[data-chat="${id}"]`); await p.waitForFunction((t) => document.querySelector("#cdIn") && document.body.textContent.includes(t), text, { timeout: 15000 }); await sleep(250); };
const first = async (p) => { await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await p.waitForSelector("#cdIn"); };
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const idle = (p) => p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 20000 });
const shot = async (p, n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, n + ".png") }); };
const withBrowser = async (f) => { const browser = await chromium.launch(); try { await f(browser); } finally { await browser.close(); } };
const chatText = (p) => p.evaluate(() => (document.querySelector("#gfApp") || document.body).textContent);
const stoppedShown = (p) => p.evaluate(() => [...document.querySelectorAll("#gfApp *")].filter((x) => x.children.length === 0 && x.textContent.trim() === "Stopped.").length);
const redLines = (p) => p.evaluate(() => [...document.querySelectorAll("#gfApp .cd-error, #gfApp .cd-errline, #gfApp [role=alert]")].map((x) => x.textContent.trim()).filter(Boolean));

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sf1205-")));
  const home = join(top, "home"), proj = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj);
  writeFileSync(join(proj, "cart.js"), "export const total = (a, b) => a - b;\n");
  spawnSync("git", ["init", "-q", "-b", "trunk"], { cwd: proj });
  return { top, home, proj, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, done: () => rmSync(top, { recursive: true, force: true }) };
}

/**
 * THE DESKTOP APP AND THE REAL LOCAL RUNNER, with a scripted model: `answer(req, n)` is Coder's own nth request.
 * As desktop/local.js: `start` gives the chat a runner; `stop` ends it (here its turn is stopped and waited for); a call
 * for a chat with no runner is answered "not running"; a call that was on its way when the runner was ended gets the
 * runner's exit ("Coder stopped on this computer"). `hold.start`, `hold.turn`: gates a start, a turn on its way wait on.
 */
async function desk(c, answer) {
  const seen = [], log = [], hold = {};
  const sendModel = async (req) => {
    const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
    if (!own) return say("ok");
    seen.push(req);
    return answer(req, seen.length);
  };
  const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x); mkdirSync(d); return d; });
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: sendModel, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: "linux" });
  const alive = new Set(), turns = [];
  let life = 0;
  const runner = async (o) => {
    log.push([o.op, o.op === "call" ? o.method + " " + String(o.path).split("?")[0] : "", alive.has(o.chat)]);
    if (o.op === "start") {
      if (hold.start) { hold.start.waiting++; const was = life; await hold.start.wait; if (was !== life) throw new Error("Coder stopped on this computer (SIGTERM)."); }
      alive.add(o.chat);
      return { ok: true, folder: c.proj, shell: "bash" };
    }
    if (o.op === "stop") {
      const had = alive.delete(o.chat); life++;
      await r.call("POST", "/stop", {}).catch(() => null);
      await waitFor(async () => { const s = await r.call("GET", "/state?project=" + encodeURIComponent(o.chat) + "&since=0").catch(() => null); return !s || !s.body || s.body.running !== true; }, 15000);
      return { ok: true, stopped: had };
    }
    if (o.op !== "call") return { ok: true };
    if (!alive.has(o.chat)) return { status: 404, body: { error: "not running", notRunning: true } };
    const p0 = String(o.path).split("?")[0];
    if (p0 === "/turn" && hold.turn) {
      const was = life; hold.turn.waiting++; await hold.turn.wait;
      if (was !== life) return { status: 503, body: { error: "Coder stopped on this computer (SIGTERM)." } };
    }
    if (p0 === "/turn") turns.push({ chat: o.chat, ...o.body });
    const res = await r.call(o.method, o.path, o.body || undefined);
    return { status: res.status, body: res.body };
  };
  return { runner, seen, turns, log, hold, alive, end: async () => { try { await r.call("POST", "/stop", {}); } catch { /* ended */ } } };
}

// ── SF1: STOP IN THE FIRST SECONDS OF A MESSAGE ─────────────────────────────────────────────────────────────────────────────
// (Each window: the message is sent, Stop is pressed while the send waits there, then what it waited on goes on.)
const WINDOWS = [
  ["a", "the runner is still being started (its first start, or a new version of the agent being fetched)", "start"],
  ["b", "Coder's server is being asked for the chat's setup (the window of the re-test: Stop ended the runner, and the send started it again)", "setup"],
  ["c", "the turn is on its way to the runner", "turn"],
];
for (const [k, what, where] of WINDOWS) {
  test("SF1" + k + " Stop while " + what + ": nothing of the message runs, the chat says Stopped. once and keeps the message, the next message is answered with no 'busy', and the saved chat keeps the order they were sent in", skip, async () => {
    const c = computer();
    // (Coder's first step would write a file: it must never be asked for it. Asked, the second message is answered.)
    const D = await desk(c, (req) => (JSON.stringify(req.messages).includes("Just say ok") ? say("ok, second message answered.") : callTool("write", { path: "notes.txt", content: "changed\n" }, "w1")));
    const browser = await chromium.launch();
    try {
      const g = gate(), srv = {};
      if (where === "setup") srv.setup = g; else D.hold[where] = g;
      const { p, errors, saved, chats } = await site(browser, { runner: D.runner, hold: srv });
      await first(p);
      // (AN OPENED CHAT STARTS ITS RUNNER BY ITSELF, for its changes card, a moment after it opens: lprRefresh. With the start
      // held, that one is waited for first, so the message's own start comes after it. Before, the test counted on the
      // message getting there first; on a slow machine the chat's own start was already waiting, and "one waits" was two.)
      // (THE SAME RACE AT EVERY GATE, 2026-12-13. The test asked for exactly one request at the gate, but the page can reach
      // each gate from more than one place: the setup is asked for by the send, by a background turn and by a wake
      // (coder.js localSend, ltBgTurn, localWake), and a runner is started by the chat's changes card as well. A second one
      // that got there while the gate was closed made the count 2 for good, and the 20 s wait failed. What the test needs
      // is that THE SEND waits there: so what already waits is counted before the message is sent, and the send is there
      // once one more waits, however many others come.)
      if (where === "start") assert.ok(await waitFor(() => g.waiting >= 1, 20000), "the opened chat's own start waits (waiting: " + g.waiting + ")");
      const before = g.waiting;
      await send(p, "Run the tests once and write the notes file");
      await p.waitForSelector("#cdStop", { timeout: 15000 });
      assert.ok(await waitFor(() => g.waiting > before, 20000), "the send waits where the test holds it (waiting: " + g.waiting + ", before the send: " + before + "; " + JSON.stringify(D.log.slice(-8)) + ")");
      if (where === "turn") assert.equal(D.alive.has("local-shop1"), true);

      // STOP, in the first moments.
      await p.click("#cdStop");
      if (where === "turn") {
        // (The turn was handed over: the chat says "Stopped." only once the ended runner has answered for it, and a message
        // typed meanwhile waits.)
        assert.ok(await waitFor(() => !D.alive.has("local-shop1")), "Stop ended the runner");
        await sleep(300);
        assert.equal(await stoppedShown(p), 0, "not said before the runner has answered");
        assert.equal(await p.locator("#cdStop").count(), 1);
      }
      g.open(); delete srv.setup; delete D.hold[where];
      await p.waitForFunction(() => !document.querySelector("#cdStop") && [...document.querySelectorAll("#gfApp *")].some((x) => x.children.length === 0 && x.textContent.trim() === "Stopped."), null, { timeout: 20000 });
      await shot(p, "1" + k + "-stopped");
      // NOTHING OF IT RAN, and nothing of it starts later.
      await sleep(1500);
      assert.equal(D.turns.length, 0, "the turn never reached the runner: " + JSON.stringify(D.log.slice(-12)));
      assert.equal(D.seen.length, 0, "the model was never asked");
      assert.equal(existsSync(join(c.proj, "notes.txt")), false);
      assert.equal(await p.locator("#cdStop").count(), 0, "it is not running");
      assert.equal(await p.locator(".cd-pl.is-live, .cd-perm.is-live").count(), 0, "no card waits");
      const t1 = await chatText(p);
      assert.equal(await stoppedShown(p), 1, "Stopped. is said once");
      assert.ok(t1.indexOf("Run the tests once and write the notes file") > 0 && t1.indexOf("Run the tests once and write the notes file") < t1.lastIndexOf("Stopped."), "the message stays in the chat, above Stopped.");
      assert.deepEqual(await redLines(p), [], "no red line");

      // THE NEXT MESSAGE, right away: answered, never "busy".
      await send(p, "Just say ok, nothing else.");
      await p.waitForFunction(() => document.body.textContent.includes("ok, second message answered."), null, { timeout: 30000 });
      await idle(p);
      assert.doesNotMatch(await chatText(p), /busy/);
      assert.deepEqual(await redLines(p), []);
      assert.equal(D.turns.length, 1); assert.equal(D.turns[0].text, "Just say ok, nothing else.");
      assert.equal(existsSync(join(c.proj, "notes.txt")), false);

      // THE SAVED CHAT: both messages, in the order they were sent, each followed by its own end.
      assert.ok(await waitFor(() => saved.filter((s) => s.chat === "local-shop1" && !s.partial).length >= 2));
      const order = chats.get("local-shop1").events.filter((e) => e.type === "user" || e.type === "note" || e.type === "done" || e.type === "error").map((e) => e.type + ":" + String(e.text));
      assert.deepEqual(order, ["user:Fix the cart", "done:Fixed the cart total.", "user:Run the tests once and write the notes file", "note:Stopped.", "user:Just say ok, nothing else.", "done:ok, second message answered."]);
      // AFTER LEAVING AND COMING BACK: the same, and nothing waits.
      await openChat(p, "local-blog1", "Wrote it.");
      await openChat(p, "local-shop1", "ok, second message answered.");
      const t2 = await chatText(p);
      const at = ["Run the tests once and write the notes file", "Stopped.", "Just say ok, nothing else.", "ok, second message answered."].map((x) => t2.indexOf(x));
      assert.ok(at.every((x) => x >= 0) && at.every((x, i) => i === 0 || x > at[i - 1]), "shown in the order sent: " + at);
      assert.equal(await p.locator("#cdStop").count(), 0);
      assert.equal(await p.locator(".cd-pl.is-live, .cd-perm.is-live").count(), 0);
      await shot(p, "1" + k + "-back");
      assert.deepEqual(errors, []);
    } finally { await browser.close(); await D.end(); c.done(); }
  });
}

test("SF1d a runner still in a turn the page lost track of answers 'busy': the turn it is in is followed again and the message waits for it, then goes out; no red line, nothing lost", skip, () => withBrowser(async (browser) => {
  // (The runner holds a turn the page does not follow; the page's next message is refused as busy once.)
  let n = 0;
  const R = stubRunner(() => (++n === 1 ? [{ type: "status", text: "Still on the first one" }, { type: "done", text: "First one finished." }] : [{ type: "done", text: "Second one answered." }]));
  const lost = { op: "call", chat: "local-shop1", method: "POST", path: "/turn", body: { text: "The first one", messages: [] } };
  const runner = async (o) => {
    if (o.op === "call" && o.path === "/turn" && R.held.has(o.chat)) return { status: 409, body: { error: "busy" } };
    return R.handler(o);
  };
  const { p, errors, chats } = await site(browser, { runner });
  await first(p);
  await R.handler(lost); R.held.add("local-shop1");
  await send(p, "And then the second one");
  // FOLLOWED AGAIN: it is running, its steps show, and the message waits.
  await p.waitForSelector("#cdStop", { timeout: 15000 });
  await p.waitForFunction(() => document.body.textContent.includes("The first one"), null, { timeout: 15000 });
  assert.deepEqual(await redLines(p), [], "no red busy line");
  assert.doesNotMatch(await chatText(p), /busy/);
  assert.equal(R.turns.length, 1, "the message waits for the turn that is running");
  // THE FIRST ENDS: the message goes out and is answered.
  R.held.delete("local-shop1");
  await p.waitForFunction(() => document.body.textContent.includes("Second one answered."), null, { timeout: 20000 });
  await idle(p);
  assert.deepEqual(R.turns.map((t) => t.text), ["The first one", "And then the second one"]);
  assert.ok(await waitFor(() => chats.get("local-shop1").events.some((e) => e.type === "done" && e.text === "Second one answered.")));
  const kept = chats.get("local-shop1").events.filter((e) => e.type === "user" || e.type === "done").map((e) => e.text);
  assert.deepEqual(kept, ["Fix the cart", "Fixed the cart total.", "The first one", "First one finished.", "And then the second one", "Second one answered."]);
  assert.deepEqual(errors, []);
}));

// ── SF2: THE NEXT RUN IS THE MINUTE IT REALLY STARTS ────────────────────────────────────────────────────────────────────────
const at0040 = () => { const d = new Date(); d.setHours(0, 40, 0, 0); if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); };
// (The re-test's task: set for 12:40 AM, its own delay 2 min 35 s.)
const TASK = (more = {}) => ({ name: "livetest3-task", description: "say hello", prompt: "say hello", folder: FOLDER, schedule: { kind: "daily", time: "00:40" }, mode: "default", model: "", effort: "low", enabled: true, running: false, history: [], jitterMs: 155000, nextRunAt: at0040() + 155000, file: "/Users/ana/.coder/scheduled-tasks/livetest3-task/SKILL.md", ...more });
test("SF2 a task set for 12:40 AM with a delay of 2 min 35 s says 'starts about 3 min after its time' and 'Next run 12:43 AM' everywhere: the whole minute it really starts at", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const { p, errors } = await site(browser, { runner: R.handler, tasks: [TASK(), TASK({ name: "on-the-minute", jitterMs: 120000, nextRunAt: at0040() + 120000 }), TASK({ name: "short-delay", jitterMs: 20000, nextRunAt: at0040() + 20000 })] });
  await first(p);
  await p.click("#cdSideSchedule");
  await p.waitForSelector('[data-lsc-pick="livetest3-task"]');
  assert.match(await p.textContent('[data-lsc-pick="livetest3-task"]'), /Every day at 12:40 AM.*starts about 3 min after its time/);
  const right = await p.textContent(".cd-sc-right");
  assert.match(right, /Next run (Today|Tomorrow) 12:43 AM/, "the minute it starts, not 12:42");
  assert.doesNotMatch(right, /12:42 AM/);
  assert.match(right, /Every day at 12:40 AM: it starts about 3 min after its time\./);
  assert.match(right, /The app looks at the schedule once a minute/);
  await shot(p, "2-next-run");
  // (A delay of whole minutes is not counted up; one of under a minute starts at the next minute.)
  // (The panel is drawn again after the click: wait until it shows the task picked, not the one before. On a slow
  // computer reading it at once read the old panel: the CI failure of 2026-12-09.)
  const picked = async (name) => { await p.click('[data-lsc-pick="' + name + '"]'); await p.waitForFunction((n) => (document.querySelector(".cd-sc-right")?.textContent || "").startsWith(n), name, { timeout: 10000 }); };
  await picked("on-the-minute");
  assert.match(await p.textContent(".cd-sc-right"), /Next run (Today|Tomorrow) 12:42 AM.*it starts about 2 min after its time/s);
  await picked("short-delay");
  assert.match(await p.textContent(".cd-sc-right"), /Next run (Today|Tomorrow) 12:41 AM.*it starts about 1 min after its time/s);
  assert.deepEqual(errors, []);
}));

test("SF2b the desktop app starts the run at that minute: its check is on the whole minute, so a run starts at the first whole minute at or after its time plus its delay, the time the page shows", async () => {
  const { makeScheduled, jitterMs, TICK_PAD_MS = 25 } = require("../desktop/scheduled.js");
  const pageShows = (t) => Math.ceil(t.nextRunAt / 60000) * 60000; // (coder.js lscNext)
  const top = mkdtempSync(join(tmpdir(), "sf2b-"));
  try {
    // 1. With the checks on the minute, the run starts at the minute the page shows (the clock is the test's).
    const d0 = new Date(2026, 11, 5, 0, 30, 0, 0).getTime();
    let now = d0; const runs = [];
    const s = makeScheduled({ dataFile: join(top, "tasks.json"), home: top, isTrusted: () => true, deliver: (run) => { runs.push({ ...run, startedAt: now }); return true; }, notify: () => {}, now: () => now });
    const t = s.create({ name: "livetest3-task", prompt: "say hello", folder: top, schedule: { kind: "daily", time: "00:40" } }).task;
    const set = new Date(2026, 11, 5, 0, 40, 0, 0).getTime(), j = jitterMs("livetest3-task");
    assert.equal(t.nextRunAt, set + j);
    for (now = d0 + 60000; runs.length === 0 && now < set + 10 * 60000; now += 60000) { now += TICK_PAD_MS; s.tick(); now -= TICK_PAD_MS; }
    assert.equal(runs.length, 1);
    assert.equal(runs[0].startedAt - TICK_PAD_MS, pageShows(t), "it starts at the minute the page shows");
    assert.ok(runs[0].startedAt >= set + j, "never before its time plus its delay");
    assert.equal(Math.ceil(j / 60000) * 60000, pageShows(t) - set, "and the delay the page says is that long");

    // 2. The checks ARE on the whole mark of the clock, whenever the app was opened (here a check every 300 ms, so it is
    // quick; the app's is every minute). Each check asks the time first: seen through `now`.
    const at = []; let seeing = false;
    const s3 = makeScheduled({ dataFile: join(top, "tasks3.json"), home: top, isTrusted: () => true, deliver: () => true, notify: () => {}, now: () => { const v = Date.now(); if (seeing) at.push(v); return v; } });
    s3.create({ name: "any", prompt: "hi", folder: top, schedule: { kind: "daily", time: "09:00" } });
    // (THE TEST'S OWN CLOCK, 2026-12-13. This used the machine's clock: real 300 ms timers, each check to land within
    // 150 ms of its mark. On a busy machine a timer is late by more than that and the test failed by chance. Now the
    // clock and the timers are the test's (node:test's mock timers), moved on 5 ms at a time: the same checks, exact.)
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2026, 11, 5, 10, 0, 0, 0).getTime() + 200 }); // (opened 200 ms after a mark: checks a fixed time apart from here would all be off it)
    try {
      s3.start(300);
      seeing = true;
      for (let k = 0; k < 260; k++) mock.timers.tick(5);
      s3.stop(); seeing = false;
      // (Each check reads the time a few times in a row; the first of each is when it ran.)
      const checks = at.filter((v, k) => k === 0 || v - at[k - 1] > 100);
      assert.equal(checks.length, 4, "it checked at every mark in 1.3 s: " + checks.length);
      assert.deepEqual(checks.map((v) => v % 300), checks.map(() => TICK_PAD_MS), "each check right after a whole mark of the clock");
      const n = at.length; seeing = true;
      mock.timers.tick(450);
      assert.equal(at.length, n, "stopped: no more checks");
    } finally { mock.timers.reset(); }
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── SF3: THE RUN'S ROW IS IN THE SIDEBAR AT ONCE ────────────────────────────────────────────────────────────────────────────
const RUN1 = { id: "r1", name: "nightly-tests", prompt: "Run npm test and fix what fails.", folder: FOLDER, mode: "default", model: "", effort: "low", catchUp: false, via: "schedule" };
test("SF3 a scheduled run is in the sidebar the moment it starts, with its working dot, before Coder's server has made its chat; the chat's own row then takes its place; a run that could not start leaves no row", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const g = gate();
  const { p, errors, state, sched } = await site(browser, { runner: R.handler, hold: { make: g } });
  await first(p);
  R.held.add("local-run1");
  await p.evaluate((x) => { window.__runFn(x); }, RUN1);
  // AT ONCE: Coder's server has not answered yet.
  await p.waitForSelector(".gf-item.is-starting", { timeout: 15000 });
  assert.ok(await waitFor(() => g.waiting === 1));
  assert.equal(state.made, 0, "the chat is not made yet");
  assert.match(await p.textContent(".gf-item.is-starting"), /nightly-tests/);
  assert.equal(await p.locator(".gf-item.is-starting .gf-dot").count(), 1, "with the working dot");
  assert.equal(await p.locator(".gf-item.is-starting").first().evaluate((el) => el === el.parentElement.firstElementChild), true, "first in Recents");
  await shot(p, "3a-starting-row");
  // (It opens nothing until its chat is there: the chat on screen stays.)
  await p.click(".gf-item.is-starting");
  await p.mouse.move(700, 400);
  await sleep(200);
  assert.match(await chatText(p), /Fixed the cart total\./);
  // THE CHAT IS MADE: its own row, in the same place, still working.
  g.open(); delete state.hold.make;
  await p.waitForSelector('.gf-item[data-chat="local-run1"]', { timeout: 10000 });
  assert.equal(await p.locator(".gf-item.is-starting").count(), 0, "one row, not two");
  await p.waitForSelector('.gf-item[data-chat="local-run1"] .gf-dot', { timeout: 10000 });
  assert.match(await p.textContent('.gf-item[data-chat="local-run1"]'), /nightly-tests/);
  R.held.delete("local-run1");
  await p.waitForFunction(() => !document.querySelector('.gf-item[data-chat="local-run1"] .gf-dot'), null, { timeout: 15000 });
  // A RUN THAT COULD NOT START: its row goes.
  // (Its failure is held back until the row has been seen: the server's "no" used to come at once, and on a slow machine the
  // row could come and go between two looks at the page.)
  const g2 = gate();
  state.makeFails = true; state.hold.make = g2;
  await p.evaluate((x) => { window.__runFn(x); }, { ...RUN1, id: "r2", name: "weekly-report" });
  await p.waitForSelector(".gf-item.is-starting", { timeout: 15000 });
  assert.match(await p.textContent(".gf-item.is-starting"), /weekly-report/);
  g2.open(); delete state.hold.make;
  assert.ok(await waitFor(() => sched.some((x) => x[0] === "failed" && x[1] && x[1].id === "r2")), "the app is told it failed");
  await p.waitForFunction(() => !document.querySelector(".gf-item.is-starting"), null, { timeout: 10000 });
  assert.equal(await p.locator(".gf-item", { hasText: "weekly-report" }).count(), 0);
  assert.deepEqual(errors, []);
}));

// ── SF4: DELETING A TASK ARCHIVES ONLY THE CHATS THAT ARE STILL THERE ───────────────────────────────────────────────────────
test("SF4 deleting a task whose run's chat was removed earlier asks to archive only the chats that are still there: no 404, nothing in the console, and the archived chat leaves Recents at once", skip, () => withBrowser(async (browser) => {
  const R = stubRunner();
  const hist = (chat, k) => ({ id: "h" + k, at: Date.now() - k * 3600000, status: "started", chat, scheduledFor: Date.now() - k * 3600000, via: "schedule" });
  const { p, errors, asked, consoleErrors, notFound, chats } = await site(browser, { runner: R.handler, tasks: [TASK({ history: [hist("local-gone9", 1), hist("local-blog1", 2)] })] });
  await first(p);
  await p.click("#cdSideSchedule");
  await p.waitForSelector('[data-lsc-pick="livetest3-task"]');
  await p.click("[data-lsc-del]");
  await p.click(".cd-sure-yes");
  await p.waitForFunction(() => !document.querySelector('[data-lsc-pick="livetest3-task"]'), null, { timeout: 10000 });
  assert.ok(await waitFor(() => !!chats.get("local-blog1").meta.archived), "the chat that is there is archived");
  const archives = asked.filter((a) => a[0] === "POST" && /\/archive$/.test(a[1])).map((a) => a[1]);
  assert.deepEqual(archives, ["/api/coder/projects/local-blog1/archive"], "and only that one is asked for");
  assert.deepEqual(notFound, [], "no 404");
  assert.deepEqual(consoleErrors.filter((x) => /404/.test(x)), [], "nothing about a 404 in the console");
  assert.equal(await p.locator('.gf-item[data-chat="local-blog1"]:not(.is-archived)').count(), 0, "it left Recents at once");
  assert.deepEqual(errors, []);
}));
