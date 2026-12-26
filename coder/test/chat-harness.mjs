// THE CHAT, END TO END, FOR THE TESTS OF THE CHAT ITSELF (2026-12-22, the feature tests; used by chat-queue-1222.test.mjs and chat-features-1222.test.mjs):
// the page in the pre-installed browser, a stand-in for Coder's server, and the REAL local runner of each chat with a scripted
// model, behind a stand-in for the desktop app that starts a runner per chat and ends it on Stop, as desktop/local.js does.
// No model, no network, no account. Not a test by itself.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
export let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }

export const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
let callN = 0;
export const callTool = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "c" + (++callN), type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const waitFor = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(40); } return false; };
/** A gate: what waits on it goes on when it is opened. */
export const gate = () => { let open; const p = new Promise((ok) => { open = ok; }); return { wait: p, open, waiting: 0 }; };
/** The person's newest message in a model request: the last user message that is not one of the app's own notes. */
export const lastUser = (req) => {
  const text = (m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""));
  const mine = (req.messages || []).filter((m) => m && m.role === "user").map(text).filter((t) => !/^\s*(\[?\{?"?type"?:"text","text":")?<system-reminder>/.test(t));
  return mine.length ? mine[mine.length - 1] : "";
};

const PUB = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const authJs = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', userId: () => 'u-ana', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
export const CID = "11111111-2222-4333-8444-555555555555";

/** A computer of the person's: a home and two project folders, one a git repository. */
export function computer() {
  // (`native`: on Windows the temp folder can come under its short name, and the app knows folders by their full one.)
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "chat1222-")));
  const home = join(top, "home"), proj = join(top, "shop"), blog = join(top, "blog");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj); mkdirSync(blog);
  writeFileSync(join(proj, "cart.js"), "export const total = (a, b) => a - b;\n");
  writeFileSync(join(blog, "post.md"), "# Hello\n");
  spawnSync("git", ["init", "-q", "-b", "trunk"], { cwd: proj });
  return { top, home, proj, blog, env: { ...(process.platform === "win32" ? { ...process.env, USERPROFILE: home } : { PATH: process.env.PATH, SHELL: "/bin/bash" }), HOME: home, USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, done: () => rmSync(top, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }) };
}

/** The desktop app and a real runner for each chat. `answer(req, n, chat)`: the model's nth answer in that chat. */
export async function desk(c, answer) {
  const seen = [], turns = [], log = [], runners = new Map(), alive = new Set(), hold = {};
  let k = 0;
  const make = async (chat, folder) => {
    const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x + (++k)); mkdirSync(d); return d; });
    let n = 0;
    const send = async (req) => {
      const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
      if (!own && !(answer.all)) return say("ok");
      seen.push({ chat, req });
      return answer(req, ++n, chat);
    };
    return RUN.makeLocalRunner({ folder, chat, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: process.platform === "win32" ? "win32" : "linux" });
  };
  const runner = async (o) => {
    log.push([o.op, o.op === "call" ? o.method + " " + String(o.path).split("?")[0] : "", o.chat]);
    if (o.op === "start") {
      if (hold.startFails) throw new Error(hold.startFails);
      if (!runners.has(o.chat)) runners.set(o.chat, make(o.chat, o.folder || c.proj));
      await runners.get(o.chat); alive.add(o.chat);
      return { ok: true, folder: o.folder || c.proj, shell: "bash" };
    }
    if (o.op === "stop") {
      const had = alive.delete(o.chat), r = await runners.get(o.chat);
      if (r) { await r.call("POST", "/stop", {}).catch(() => null); await waitFor(async () => { const s = await r.call("GET", "/state?project=" + encodeURIComponent(o.chat) + "&since=0").catch(() => null); return !s || !s.body || s.body.running !== true; }, 15000); }
      return { ok: true, stopped: had };
    }
    if (o.op !== "call") return { ok: true };
    if (!alive.has(o.chat)) return { status: 404, body: { error: "not running", notRunning: true } };
    const p0 = String(o.path).split("?")[0];
    if (p0 === "/turn") { if (hold.turn) { hold.turn.waiting++; await hold.turn.wait; } turns.push({ chat: o.chat, ...o.body }); }
    if (hold.queue && p0 === "/queue") { hold.queue.waiting++; await hold.queue.wait; }
    const r = await runners.get(o.chat), res = await r.call(o.method, o.path, o.body || undefined);
    return { status: res.status, body: res.body };
  };
  return { runner, seen, turns, log, alive, hold, runners, end: async () => { for (const r of runners.values()) await Promise.resolve(r).then((x) => x.close()).catch(() => {}); } };
}

// (`one`: the desktop app's new layout, off by default, one-view.js.)
const bridge = (c, one = false) => `(() => {
  window.__copied = [];
  try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { if (window.__noClip) throw new Error('no'); window.__copied.push(t); }, readText: async () => '' } }); } catch (e) {}
  window.Notification = class { constructor() {} close() {} static requestPermission() { return Promise.resolve('granted'); } };
  window.Notification.permission = 'granted';
  window.gofartherDesktop = {
    ${one ? "one: { voice: async () => ({ on: false }), onVoice: () => {}, place: async () => ({ place: 'coder' }), go: async (to) => ({ place: to }), onPlace: () => {}, onQuiet: () => {}, squares: async () => {}, setLook: async () => {} }," : ''}
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: ${JSON.stringify(c.proj)}, label: '~/shop', name: 'shop', trusted: true }, { path: ${JSON.stringify(c.blog)}, label: '~/blog', name: 'blog', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat, folder: o.folder }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }),
      onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) } };
})();`;

/** Coder's server as the page sees it, and the page. `state.fail(method, path)` -> a status to answer instead (or 0 for no network). */
export async function site(browser, c, D, { W = 1280, H = 820, dark = false, chats: more = [], mode = "auto", hash = "/", one = false, SHOP = "local-shop1", BLOG = "local-blog1", onCtx = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: dark ? "dark" : "light", serviceWorkers: "block", acceptDownloads: true, userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch { /* none */ } });
  await ctx.addInitScript(bridge(c, one));
  // (`onCtx`: a test's own additions to the stand-in for the desktop app, before the page opens.)
  if (onCtx) await onCtx(ctx, c, D);
  const errors = [], asked = [], saved = [], consoleErrors = [];
  const chatOf = (id, m = {}) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: c.proj, mode, localModeSet: true, turn: 1, at: Date.now(), status: "idle", ...m });
  const chats = new Map([
    [SHOP, { meta: chatOf(SHOP), events: [{ at: Date.now() - 600000, type: "user", text: "Fix the cart" }, { at: Date.now() - 590000, type: "done", text: "Fixed the cart total." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed the cart total." }] }],
    [BLOG, { meta: chatOf(BLOG, { title: "Write the post", name: "blog", folder: c.blog, at: Date.now() - 60000 }), events: [{ at: Date.now() - 900000, type: "user", text: "Write the post" }, { at: Date.now() - 890000, type: "done", text: "Wrote it." }], messages: [] }],
    ...more.map((x) => [x.meta.id, { events: [], messages: [], ...x, meta: chatOf(x.meta.id, x.meta) }]),
  ]);
  const state = { made: 0, fail: null, slashTurn: null, btw: null, onApi: null };
  await ctx.exposeBinding("__runner", (_src, o) => D.runner(o));
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, u.pathname + u.search, body]);
      const f = state.fail && state.fail(m, u.pathname);
      if (f === 0) return route.abort("internetdisconnected");
      if (f) return j({ error: "The stand-in server said no." }, f);
      if (state.onApi) { const r = await state.onApi(m, u, body); if (r) return j(r.body, r.status || 200); }
      const pm = /^\/api\/coder\/projects\/([^/]+)(?:\/(.*))?$/.exec(u.pathname);
      if (m === "POST" && u.pathname === "/api/coder/projects") { const id = "local-run" + (++state.made); chats.set(id, { meta: chatOf(id, { title: "", turn: 0, folder: (body && body.folder) || c.proj, mode: (body && body.mode) || mode }), events: [], messages: [] }); return j({ ok: true, project: chats.get(id).meta }); }
      if (pm && !chats.has(pm[1])) return j({ error: "No such chat." }, 404);
      if (pm) {
        const x = chats.get(pm[1]);
        if (pm[2] === "local-setup") { const sl = u.searchParams.get("slash"); return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: x.meta.mode, ...(sl ? { turn: state.slashTurn ? state.slashTurn(sl) : { label: sl, text: "SLASH TURN " + sl } } : {}) }); }
        if (pm[2] === "local-save") {
          saved.push({ chat: pm[1], ...body });
          x.events = body.replace ? body.events : x.events.concat(body.events || []);
          if (body.partial === true) return j({ ok: true, project: x.meta });
          if (Array.isArray(body.messages)) x.messages = body.messages;
          x.meta = { ...x.meta, turn: x.meta.turn + 1, title: x.meta.title || String(body.title || "").slice(0, 80), at: Date.now(), ...(Number(body.turnAt) > 0 ? { localTurnAt: Number(body.turnAt) } : {}) };
          return j({ ok: true, project: x.meta });
        }
        if (pm[2] === "archive" && m === "POST") { x.meta = { ...x.meta, archived: body && body.archived ? Date.now() : undefined }; return j({ ok: true, project: x.meta }); }
        if (pm[2] === "btw") return j(state.btw ? state.btw(body) : { ok: true, answer: "Aside: 42.", question: body && body.question });
        // (What the real Worker says for the routes only a cloud chat has.)
        if (["queue", "message", "files"].includes(pm[2])) return j({ error: "This chat runs on Ana’s MacBook.", local: true }, 409);
        if (!pm[2] && m === "POST") { if (body && typeof body.title === "string") x.meta = { ...x.meta, title: body.title.slice(0, 80) }; if (body && typeof body.pinned === "boolean") x.meta = { ...x.meta, pinned: body.pinned }; if (body && body.mode) x.meta = { ...x.meta, mode: body.mode }; return j({ ok: true, project: x.meta }); }
        if (!pm[2] && m === "DELETE") { chats.delete(pm[1]); return j({ ok: true }); }
        if (!pm[2] && m === "GET") return j({ ok: true, project: x.meta, events: x.events, messages: x.messages, queue: [] });
        return j({ ok: true, project: x.meta });
      }
      if (u.pathname === "/api/coder/pages") return j({ ok: true, pages: [], shared: [], types: [] });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname === "/api/coder/github/repos") return j({ error: "Connect GitHub first." }, 409);
      if (u.pathname === "/api/coder/gloopy") return j({ error: "Mate is paused.", paused: true }, 503);
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { cloudPaused: true, projects: [...chats.values()].filter((x) => x.meta.turn > 0).map((x) => ({ id: x.meta.id, title: x.meta.title, repo: "", where: "local", computer: x.meta.computer, computerId: CID, name: x.meta.name, folder: x.meta.folder, at: x.meta.at, ...(x.meta.pinned ? { pinned: x.meta.pinned } : {}), ...(x.meta.archived ? { archived: x.meta.archived } : {}) })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/feedback": { ok: true, drafts: [] },
        "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || u.pathname === "/pane" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  p.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
  await p.goto("https://gofarther.test" + hash, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached", timeout: 20000 });
  return { ctx, p, errors, asked, saved, chats, state, consoleErrors };
}

/** Opens a chat: "shop" and "blog" are the two every test has. */
export const openChat = async (p, id, text) => { if (id === "shop" || id === "blog") await p.waitForSelector(`.gf-item[data-chat^="local-${id}"]`, { state: "attached", timeout: 20000 }); if (id === "shop" || id === "blog") id = await p.evaluate((b) => (document.querySelector('.gf-item[data-chat^="local-' + b + '"]') || { dataset: {} }).dataset.chat, id); await p.click(`.gf-item[data-chat="${id}"]`); await p.waitForFunction((t) => document.querySelector("#cdIn") && document.querySelector("#cdLog") && document.querySelector("#cdLog").textContent.includes(t), text, { timeout: 15000 }); await sleep(250); };
export const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
export const running = (p) => p.waitForFunction(() => !!document.querySelector("#cdStop, .cd-stop"), null, { timeout: 20000 });
export const idle = (p) => p.waitForFunction(() => !document.querySelector("#cdStop, .cd-stop"), null, { timeout: 30000 });
export const chatText = (p) => p.evaluate(() => (document.querySelector("#cdLog") || document.body).innerText);
/** The waiting messages as the chat shows them: [label, words]. */
export const waiting = (p) => p.evaluate(() => [...document.querySelectorAll("#cdLog .cd-queued")].map((x) => [x.querySelector(".cd-queued-label").firstChild.textContent.trim(), x.querySelector(".cd-bubble").textContent]));
/** The person's own messages in the chat (not the waiting ones). */
export const mine = (p) => p.evaluate(() => [...document.querySelectorAll("#cdLog .cd-user:not(.cd-queued) .cd-bubble")].map((x) => x.textContent.trim()));
export const seesText = (p, t, ms = 15000) => p.waitForFunction((x) => document.body.innerText.includes(x), t, { timeout: ms });
export const redLine = (p) => p.evaluate(() => [...document.querySelectorAll("#gfApp .cd-errbar, #gfApp .cd-error, #gfApp .cd-errline, #gfApp .cd-err")].map((x) => x.textContent.trim()).filter(Boolean).join(" | "));

let testN = 0;
/** One browser, one computer, one desktop app with `answer` as the model; everything ended after `f`. The two chats' ids are new
 * each time (`SHOP`, `BLOG`): the runner's module keeps what it knows of a chat by its id for as long as this process lives. */
export async function withChat(answer, f, opts = {}) {
  const k = ++testN, SHOP = "local-shop" + k, BLOG = "local-blog" + k;
  const c = computer(), D = await desk(c, answer), browser = await chromium.launch();
  let s = null, failed = true;
  try { s = await site(browser, c, D, { SHOP, BLOG, ...opts }); await f({ c, D, browser, SHOP, BLOG, ...s }); failed = false; }
  catch (e) {
    // (What the page and the tools last said, with the failure: a run on another machine can't be looked at.)
    const last = D.seen.length ? (D.seen[D.seen.length - 1].req.messages || []).filter((m) => m.role === "tool").slice(-3).map((m) => String(typeof m.content === "string" ? m.content : JSON.stringify(m.content)).slice(0, 300)) : [];
    const page = s ? await s.p.evaluate(() => (document.querySelector("#cdLog") || document.body).innerText.slice(-500) + " | " + [...document.querySelectorAll("#gfApp .cd-errbar, #gfApp .cd-error, #gfApp .cd-errline, #gfApp .cd-err")].map((x) => x.textContent.trim()).join(" | ")).catch(() => "") : "";
    console.log("LAST: " + JSON.stringify({ turns: D.turns.length, asked: D.seen.length, tools: last, page }));
    throw e;
  } finally { await browser.close(); await D.end(); try { c.done(); } catch (e) { if (!failed && process.platform !== "win32") throw e; } } // (Windows can hold a temp folder a little longer)
}
