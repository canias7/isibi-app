// A REPLAYED LOCAL TURN FOR THE SMOOTHNESS CHECKS (2026-12-12): the page with the desktop app's Local mode faked, as in
// live-turn-1212.test.mjs, but the runner's /state also hands out Coder's words as they stream (`drafting`), the way
// container/server.mjs does while Grok writes. No model call: every event is replayed. Used by smooth-1212.test.mjs and by
// the before/after videos. `window.__next()` lets the next chunk in; `window.__draftTo(text)` sets the words so far.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
// (`skew`: the runner's clock runs this many ms ahead of the page's, as a real computer's can.)
const bridge = (skew) => `(() => { window.__calls = [];
  let ev = [], last = null, chunks = [], at = 0, draft = null;
  const SK = ${Number(skew) || 0};
  const mk = (xs) => xs.map((x) => Object.assign({ at: Date.now() + SK }, x));
  const TURN = [
    [{ type: 'bash', id: 'c1', command: 'cat tour-data.csv', desc: 'Read the CSV' }],
    [{ type: 'result', id: 'c1', code: 0, output: 'city,date\\nLisbon,2026-03-01' }, { type: 'tokens', out: 40 },
     { type: 'bash', id: 'w1', tool: 'write', verb: 'Wrote', command: 'summary.md', path: 'summary.md' }],
    [{ type: 'result', id: 'w1', code: 0, output: 'Wrote 3 lines', change: { kind: 'create', add: 3, del: 0, lines: ['+Lisbon'] } }, { type: 'tokens', out: 120 }],
    [{ type: 'done', text: window.__answer || '' }]];
  window.__next = () => { if (at < chunks.length) { const c = chunks[at++]; if (c.some((x) => x.type === 'done')) draft = null; ev.push(...mk(c)); } };
  window.__draftTo = (t) => { draft = t ? { at: Date.now() + SK, text: t } : null; };
  window.__turnOver = () => at >= chunks.length;
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path]);
      if (path === '/turn') { last = q.body; at = 0; chunks = TURN; draft = null; await new Promise((ok) => setTimeout(ok, window.__turnDelay || 0)); ev = ev.concat(mk([{ type: 'user', text: q.body.text }])); window.__next(); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', files: [], add: 0, del: 0 } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        const running = !!last && at < chunks.length;
        return { status: 200, body: { running, events: ev.slice(since), next: ev.length, ...(running && draft ? { drafting: draft } : {}) } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
// (A chat with some history, so the chat scrolls.)
const HISTORY = Array.from({ length: 8 }, (_, k) => [{ type: "user", text: "Question " + (k + 1) + ": what does cart.js do on line " + (k * 10 + 4) + "?" }, { type: "done", text: "Line " + (k * 10 + 4) + " adds the item's price to the total.\n\nIt also rounds to two places, so the cart never shows a long decimal. The next line saves the cart." }]).flat();

export const ANSWER = "summary.md is written, one line per data row.\n\n" + Array.from({ length: 6 }, (_, k) => "Row " + (k + 1) + " came from the CSV as it was, with its city, its date and its venue kept in that order, so the file reads the same way the data does.").join("\n\n");

export async function site(chromium, { W = 1280, H = 800, video = "", skew = 0 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: video ? 1 : 2, ...(video ? { recordVideo: { dir: video, size: { width: W, height: H } } } : {}) });
  await ctx.addInitScript(`window.__answer = ${JSON.stringify(ANSWER)};`);
  await ctx.addInitScript(bridge(skew));
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: HISTORY, messages: [], queue: [] },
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
  if (W < 700) { await p.waitForSelector("#cdSideNew", { state: "attached", timeout: 15000 }); await p.waitForSelector('.gf-item[data-chat="local-hk1"]', { state: "attached", timeout: 5000 }).catch(() => {}); await p.evaluate(() => { const a = document.querySelector('.gf-item[data-chat="local-hk1"]'); if (a) a.click(); }); }
  else { await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 }); await p.click('.gf-item[data-chat="local-hk1"]'); }
  await p.waitForSelector("#cdIn");
  await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  return { browser, ctx, p, errors };
}

// THE PROBE: watches the chat for every frame of the turn. Counts message nodes taken out of the chat (a redraw of the whole
// chat takes them all out), the timer's values, the chat's scroll and the time a sent message took to show.
export const PROBE = `(() => { const P = window.__probe = { removed: 0, timer: [], scroll: [], draft: [], sentAt: 0, shownAt: 0, userNodes: new Set() };
  const isMsg = (n) => n.nodeType === 1 && (n.matches('.cd-user, .cd-ai') || !!n.querySelector('.cd-user, .cd-ai'));
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.removedNodes) if (isMsg(n) && !n.isConnected) P.removed++; }).observe(document.body, { childList: true, subtree: true });
  const frame = () => { const log = document.querySelector('#cdLog'); const t = document.querySelector('.cd-sf-live [data-work-from]');
    if (t) P.timer.push(Number(t.textContent.replace(/s$/, '')));
    if (log) P.scroll.push({ top: log.scrollTop, gap: log.scrollHeight - log.scrollTop - log.clientHeight });
    const d = document.querySelector('#cdDraft'); P.draft.push(d ? d.textContent.length : -1);
    if (P.sentAt && !P.shownAt) { const u = [...document.querySelectorAll('.cd-log .cd-user')].pop(); if (u && /Read tour-data/.test(u.textContent)) P.shownAt = performance.now(); }
    requestAnimationFrame(frame); }; requestAnimationFrame(frame); })();`;

// The turn, played at a real pace: steps, then Coder's answer streamed a few words at a time, then done.
export async function playTurn(p, { pace = 1 } = {}) {
  await p.evaluate(() => { window.__probe.sentAt = performance.now(); });
  await p.fill("#cdIn", "Read tour-data.csv and create summary.md with one line per row.");
  await p.press("#cdIn", "Enter");
  const wait = (ms) => p.waitForTimeout(ms * pace);
  await wait(1500); await p.evaluate(() => window.__next());
  await wait(1500); await p.evaluate(() => window.__next());
  await wait(800);
  const words = ANSWER.split(/(?<=\s)/);
  for (let k = 3; k <= words.length; k += 3) { await p.evaluate((t) => window.__draftTo(t), words.slice(0, k).join("")); await wait(90); }
  await p.evaluate((t) => window.__draftTo(t), ANSWER);
  await wait(700);
  await p.evaluate(() => window.__next());
  await wait(1500);
}
