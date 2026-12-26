// CODER'S PAGE IN A BROWSER with a stubbed desktop app and server, for the hunt-9-*.test.mjs files (as local-cmds-1203.test.mjs).
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { slashTurn } from "../src/coder-routes.mjs";
const require = createRequire(import.meta.url);
export let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
export const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.HUNT9_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
export const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, "hunt-9-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const BRIDGE = `(() => { window.__calls = []; let ev = [], last = null, q = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body]);
      if (o.path === '/turn') { last = o.body; ev = [{ type: 'user', text: o.body.shown || o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path === '/queue') { q.push(o.body); return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { const since = Number((/since=([0-9]+)/.exec(o.path) || [])[1]) || 0;
        if (window.__hold) { for (const x of q.splice(0)) ev.push({ type: 'user', text: x.text, queued: true, qid: x.qid }); return { status: 200, body: { running: true, events: ev.slice(since), next: ev.length } }; }
        for (const x of q.splice(0)) ev.push({ type: 'user', text: x.text, queued: true, qid: x.qid });
        ev.push({ type: 'done', text: 'Done here.' });
        return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length, result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.text }, ...ev.filter((x) => x.queued).map((x) => ({ role: 'user', content: x.text })), { role: 'assistant', content: 'ok' }], ...(last.goal ? { goal: { state: 'active', turns: 1, tokens: 9, reason: 'not yet' } } : {}) } } }; }
      if (o.path.startsWith('/checkpoints')) return { status: 200, body: { ok: true, checkpoints: window.__cps || [] } };
      if (o.path === '/memory' && o.method === 'GET') return { status: 200, body: { ok: true, files: [{ key: 'user', scope: 'User', label: '~/.coder/CODER.md', path: '/Users/ana/.coder/CODER.md', exists: true, text: 'Be brief.' }, { key: 'project', scope: 'Project', label: 'CODER.md', path: '/Users/ana/projects/shop/CODER.md', exists: false, text: '' }, { key: 'auto:MEMORY.md', scope: 'Auto memory', label: 'MEMORY.md', path: '/Users/ana/.coder/projects/-Users-ana-projects-shop/memory/MEMORY.md', exists: true, text: '- uses pnpm' }] } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/projects/shop", mode: "default", turn: 2, at: Date.now(), status: "idle" };

export async function site(browser, { width = 1280, bridge = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE); if (bridge) await ctx.addInitScript(bridge);
  const errors = [], api = [];
  let meta = { ...LOCALP };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") { const b = JSON.parse(req.postData() || "{}"); if (b.cleared) meta = { ...meta, goal: null }; return j({ ok: true, project: meta }); }
      if (u.pathname === P + "/local-setup") { const tn = u.searchParams.get("slash") ? slashTurn(u.searchParams.get("slash"), { local: true }) : null; return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", ...(u.searchParams.has("loop") ? { loop: localLoop(u.searchParams.get("loop")) } : {}), ...(tn ? { turn: { label: tn.label, text: tn.text } } : {}) }); }
      if (u.pathname === P + "/btw" && m === "POST") return j({ ok: true, answer: "It was cart.js.", thread: [{ q: JSON.parse(req.postData()).question, a: "It was cart.js." }] });
      if (u.pathname === P + "/goal" && m === "POST") { const b = JSON.parse(req.postData() || "{}"); meta = { ...meta, goal: b.clear ? null : { condition: b.condition, at: Date.now(), turns: 0 } }; return j({ ok: true, project: meta, ...(b.clear ? { cleared: "x" } : {}) }); }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        [ "GET " + P ]: { project: meta, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total in cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }], queue: [] },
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
  await p.click('.gf-item[data-chat="local-shop1"]');
  await p.waitForSelector("#cdIn");
  return { p, errors, api };
}
export const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
export const turns = (p) => p.evaluate(() => window.__calls.filter((c) => c[2] === "/turn").map((c) => c[3]));
export const idle = (p) => p.waitForFunction(() => !document.querySelector(".cd-stop"));
