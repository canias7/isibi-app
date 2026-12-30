// THE LOST-MESSAGES STRESS HARNESS (front-end audit, area 1, 2026-12-12). The page with the desktop app's Local mode faked,
// as in smooth-harness.mjs, but the runner lives in Node (exposed to the page), so it keeps going across a reload or an app
// restart, as the desktop app's runner does. Coder's server is faked too and keeps what local-save sends, so a reload shows
// what was saved. The runner emits numbered events on command; the checks compare the runner's log with what the page drew
// and what it saved. No model call: every event is made up here.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { slashTurn } from "../src/coder-routes.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
export const CHATS = ["local-a1", "local-b2"];

// The desktop app's bridge: every runner call goes to Node (window.__rc). A failing network is `fail` calls that throw.
const BRIDGE = `(() => {
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '/w/a', label: '/w/a', name: 'a', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => ({ ok: true }), stop: async (q) => { await window.__rc(JSON.stringify({ method: 'KILL', path: '/', chat: q && q.chat })); return { ok: true }; },
      call: async (q) => { const r = JSON.parse(await window.__rc(JSON.stringify({ method: q.method, path: q.path, chat: q.chat, body: q.body })));
        if (r.throw) throw new Error('network'); window.__seen = window.__seen || []; if (q.path.startsWith('/state') && r.body && Array.isArray(r.body.events)) window.__seen.push(...r.body.events.map((e) => e.n || e.text || e.type)); return r; } } };
})();`;

// THE PAGE-SIDE LOG: every redraw of a message node, layout shift, scroll jump (the chat moved without the person) and the
// turn timer's values, frame by frame.
export const PAGELOG = `(() => { const P = window.__log = { removed: 0, added: 0, shifts: 0, shiftSum: 0, jumps: [], timer: [], frames: 0 };
  const isMsg = (n) => n.nodeType === 1 && (n.matches('.cd-user, .cd-ai') || !!n.querySelector('.cd-user, .cd-ai'));
  const watch = () => new MutationObserver((ms) => { for (const m of ms) { for (const n of m.removedNodes) if (isMsg(n) && !n.isConnected) P.removed++; for (const n of m.addedNodes) if (isMsg(n)) P.added++; } }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { P.shifts++; P.shiftSum += e.value; } }).observe({ type: 'layout-shift', buffered: true }); } catch (er) {}
  let lastTop = -1, lastH = -1;
  const frame = () => { P.frames++; const log = document.querySelector('#cdLog'); const t = document.querySelector('.cd-sf-live:not(.cd-thinkline) [data-work-from]');
    if (t) { const v = Number(String(t.textContent).replace(/[^0-9]/g, '')); if (Number.isFinite(v)) P.timer.push(v); }
    if (log) { if (lastTop >= 0 && log.scrollHeight === lastH && Math.abs(log.scrollTop - lastTop) > 40) P.jumps.push(log.scrollTop - lastTop); lastTop = log.scrollTop; lastH = log.scrollHeight; }
    requestAnimationFrame(frame); }; requestAnimationFrame(frame); })();`;

const project0 = (id) => ({ id, name: id, repo: "", title: "Chat " + id, base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: "/w/" + id, mode: "default", turn: 1, at: Date.now(), status: "idle" });

/** The fake runner, one per chat, kept in Node. */
export function makeRunners() {
  const R = {};
  for (const id of CHATS) R[id] = { ev: [], log: [], running: false, started: 0, result: null, drafting: null, fail: 0, answers: [], queued: [], turns: [], stops: 0, slow: 0, delay: {} };
  return R;
}

export async function site(chromium, { W = 1280, H = 800, video = "", scale = 1 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: scale, ...(video ? { recordVideo: { dir: video, size: { width: W, height: H } } } : {}) });
  const R = makeRunners();
  const saved = Object.fromEntries(CHATS.map((id) => [id, []]));
  const saves = [];
  // (What a test may set: a chat's saved conversation, saves of a turn's end that fail, a slow answer to local-setup. 2026-12-13.)
  // (2026-12-13, the reliability fixes: `offline`, every call to Coder's server fails as with no network, the fetch itself
  // rejecting; `setupFail`, that many answers to local-setup are 503, `setupTries` counts them all; `open`, the chats whose
  // record says a turn has steps saved and no end yet, as the Worker's `turnOpen`; a runner's `stopResult`, what its turn
  // hands back once Stop reached it.)
  const knobs = { saveFail: 0, saveTries: 0, setupDelay: 0, messages: {}, offline: false, setupFail: 0, setupTries: 0, open: {}, turnAt: {} };
  // (The chat's record as the Worker keeps it: `turnOpen` while a turn has steps and no end, `localTurnAt` the runner's turn
  // its last save was for, so a finished turn the runner still holds is known as saved. 2026-12-13.)
  const project = (id) => ({ ...project0(id), ...(knobs.open[id] ? { turnOpen: knobs.open[id] } : {}), ...(knobs.turnAt[id] ? { localTurnAt: knobs.turnAt[id] } : {}) });
  let n = 0;
  const now = () => Date.now() + ++n / 1000; // (distinct times: two events never share one)
  const H0 = { ...Object.fromEntries(CHATS.map((id) => [id, [{ at: 1000, type: "user", text: "Hello " + id }, { at: 1001, type: "done", text: "Hi from " + id + "." }]])) };
  await ctx.exposeFunction("__rc", async (raw) => {
    const q = JSON.parse(raw), r = R[q.chat], path = String(q.path || "").split("?")[0];
    const ok = (body) => JSON.stringify({ status: 200, body });
    if (!r) return ok({ ok: true });
    if (q.method === "KILL") { r.running = false; r.drafting = null; return ok({ ok: true }); }
    if (r.fail > 0 && path === "/state") { r.fail--; return JSON.stringify({ throw: true }); }
    if (r.slow) await new Promise((res) => setTimeout(res, r.slow));
    if (r.delay[path]) await new Promise((res) => setTimeout(res, r.delay[path]));
    if (path === "/turn") {
      if (r.running) return JSON.stringify({ status: 409, body: { error: "busy" } });
      r.turns.push(q.body); r.running = true; r.result = null; r.started = Date.now(); r.ev = []; /* (`sec`, 2026-12-22: a security review still running after a turn, set by the test.) */ // (each turn's events start again, as container/server.mjs's)
      const u = { at: now(), type: "user", text: q.body.shown || q.body.text, n: "U" + r.turns.length }; r.ev.push(u); r.log.push(u);
      return ok({ ok: true });
    }
    if (path === "/state") {
      const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
      return ok({ running: r.running, started: r.started, events: r.ev.slice(since), next: r.ev.length, ...(r.running && r.drafting ? { drafting: r.drafting } : {}), ...(r.sec ? { secReviewing: true } : {}), ...(!r.running && r.result ? { result: { ...r.result, ...(r.sec ? { secReviewing: true } : {}) } } : {}) });
    }
    if (path === "/stop") { r.stops++; r.running = false; r.drafting = null; if (r.stopResult) r.result = r.stopResult; return ok({ ok: true }); }
    if (path === "/answer") { r.answers.push(q.body); { const e = { at: now(), type: "permanswer", pid: q.body.pid, choice: q.body.choice }; r.ev.push(e); r.log.push(e); } return ok({ ok: true }); }
    if (path === "/queue") { r.queued.push(q.body); return ok({ ok: true }); }
    if (path === "/bgstate") return ok({ ok: true, background: [], finished: [], untold: 0, late: [], running: false });
    if (path === "/git/changes") return ok({ ok: true, repo: true, branch: "main", files: [], add: 0, del: 0 });
    return ok({ ok: true });
  });
  await ctx.addInitScript(BRIDGE);
  await ctx.addInitScript(PAGELOG);
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      if (knobs.offline) return route.abort("internetdisconnected");
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const mm = /^\/api\/coder\/projects\/(local-[a-z0-9]+)(\/[a-z-]+)?$/.exec(u.pathname);
      if (mm && R[mm[1]]) {
        const id = mm[1], sub = mm[2] || "";
        if (m === "POST" && sub === "/local-save") {
          const b = JSON.parse(req.postData() || "{}");
          // (`knobs.saveFail`, 2026-12-13: that many saves of a turn's end are refused first, as a storage error is; `saveTries` counts them all.)
          if (!b.partial) { knobs.saveTries++; if (knobs.saveFail > 0) { knobs.saveFail--; return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Coder's storage is having trouble. Try again in a minute.", retry: true }) }); } }
          if (b.partial) knobs.open[id] = knobs.open[id] || Date.now(); else { delete knobs.open[id]; if (Number(b.turnAt) > 0) knobs.turnAt[id] = Number(b.turnAt); }
          saves.push({ id, ...b }); saved[id].push(...(b.events || [])); if (Array.isArray(b.messages)) knobs.messages[id] = b.messages; return j({ ok: true, project: project(id) });
        }
        if (sub === "/local-setup") { if (knobs.setupDelay) await new Promise((res) => setTimeout(res, knobs.setupDelay)); }
        if (sub === "/local-setup") { knobs.setupTries++; if (knobs.setupFail > 0) { knobs.setupFail--; return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Coder's storage is having trouble. Try again in a minute." }) }); } }
        if (sub === "/local-setup") return j({ ok: true, ...(u.searchParams.get("slash") ? { turn: slashTurn(u.searchParams.get("slash"), { local: true }) } : {}), toolsPage: { bash: "ask" }, rules: { allow: [], deny: ["Bash(rm -rf *)"] }, mode: "default" });
        if (!sub) return j({ project: project(id), events: [...H0[id], ...saved[id]], messages: knobs.messages[id] || [], queue: [] });
        return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      }
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: CHATS.map((id, k) => ({ id, title: "Chat " + id, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - k })) },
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
  const errors = [];
  ctx.on("page", (pg) => pg.on("pageerror", (e) => errors.push(String(e))));
  let p = await ctx.newPage();
  const open = async (pg, id) => {
    await pg.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await pg.click('.gf-item[data-chat="' + id + '"]');
    await pg.waitForFunction((x) => document.querySelector("#cdIn") && [...document.querySelectorAll(".cd-ai")].some((a) => a.textContent.includes("Hi from " + x)), id, { timeout: 15000 });
  };
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await open(p, CHATS[0]);
  await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  const api = {
    browser, ctx, R, saved, saves, errors, knobs,
    get p() { return p; },
    open: (id) => open(p, id),
    /** The runner emits events now. */
    push(id, evs) { const r = R[id]; for (const e of evs) { const x = { at: now(), ...e }; r.ev.push(x); r.log.push(x); } },
    text(id, k) { api.push(id, [{ type: "text", text: "Note T-" + k + ".", n: "T" + k }]); },
    step(id, k) { api.push(id, [{ type: "bash", id: "s" + k, command: "echo S-" + k, desc: "Step S-" + k, n: "S" + k }, { type: "result", id: "s" + k, code: 0, output: "S-" + k, n: "R" + k }]); },
    ask(id, pid) { api.push(id, [{ type: "permission", pid, id: "c-" + pid, tool: "bash", lines: ["rm -rf build-" + pid], desc: "Clean " + pid, n: "A" + pid }]); },
    finish(id, text) { const r = R[id]; if (text) api.push(id, [{ type: "done", text, n: "D" + r.turns.length }]); r.running = false; r.drafting = null; r.result = { messages: [{ role: "user", content: "x" }, { role: "assistant", content: text || "" }] }; },
    /** A new page in the same app (a reload, or the app started again): the runner goes on. */
    async reload(restart) {
      if (restart) { await p.close(); p = await ctx.newPage(); await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" }); }
      else await p.reload({ waitUntil: "domcontentloaded" });
    },
    /** What the page drew: the texts of Coder's numbered notes and answers, in order. */
    drawn: () => p.evaluate(() => [...document.querySelectorAll("#cdLog .cd-ai, #cdLog .cd-user")].map((a) => [...a.childNodes].filter((n) => !(n.classList && n.classList.contains("cd-uav"))).map((n) => n.textContent).join("").replace(/\s+/g, " ").trim())), // (without the letter in your picture, first in the message since 2026-12-30)
    /** The numbered events the server keeps for the chat, in order. */
    savedNs: (id) => saved[id].map((e) => e.n).filter(Boolean),
    runnerNs: (id) => R[id].log.map((e) => e.n).filter(Boolean),
    idle: (id) => p.waitForFunction(() => !document.querySelector("#cdStop, .cd-stop"), null, { timeout: 15000 }).catch(() => {}),
  };
  return api;
}

/** Each of `want` exactly once and in order in `got` (other entries allowed between). -> [] or the problems. */
export function onceInOrder(got, want) {
  const bad = [];
  let at = -1;
  for (const w of want) {
    const hits = got.map((g, k) => (g === w ? k : -1)).filter((k) => k >= 0);
    if (hits.length === 0) bad.push("missing " + w);
    else if (hits.length > 1) bad.push("twice " + w);
    else if (hits[0] < at) bad.push("out of order " + w);
    else at = hits[0];
  }
  return bad;
}
