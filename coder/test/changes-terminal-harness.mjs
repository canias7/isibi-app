// THE PAGE WITH A STAND-IN DESKTOP APP, for the Changes and Files panes, the terminal, Settings and sign-in (2026-12-22;
// docs/features/settings-accounts-updates.md). The real page's files, a made-up app (window.gofartherDesktop) and a made-up server.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
export let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
export const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const PUB = process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const INST = "a".repeat(32);
export const A = "/Users/ana/one", B = "/Users/ana/two";
const chat = (id, folder, title, k) => ({ id, name: folder.split("/").pop(), repo: "", title, base: "", branch: "", where: "local", computer: "vm", computerId: INST, folder, mode: "default", turn: 1, at: Date.now() - k * 1000, status: "idle" });
export const CHATS = [chat("local-one", A, "Chat one", 0), chat("local-two", B, "Chat two", 1), chat("local-three", A, "Chat three", 2)];
/** `desk`: JavaScript text of an object laid over the made-up app's `desk`; `api(method, path, body)`: an answer, or undefined. */
export async function site(browser, { desk = "{}", api = () => undefined, theme = "", size = { width: 1280, height: 800 }, desktop = true } = {}) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" + (theme ? "try { localStorage.setItem('gf_theme', '" + theme + "'); } catch (e) {}" : ""));
  if (desktop) await ctx.addInitScript(`(() => { const ok = async () => ({ ok: true }); window.__calls = [];
    const note = (k) => async (o) => { window.__calls.push([k, o]); return { ok: true }; };
    window.gofartherDesktop = { desk: Object.assign({ apps: async () => [], open: ok, focus: async () => true, filesList: async () => ({ files: [], cut: false }), fileRead: async () => ({ ok: true, binary: false, text: '', lines: 1 }), fileWrite: ok, reveal: ok, changes: async () => ({ ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneBounds: ok, onPreview: () => {}, onBrowser: () => {}, onTerm: (f) => { window.__term = f; return true; }, onTermDock: (f) => { window.__dock = f; }, termBuffer: async () => ({ ok: true, buffer: '' }), termPop: ok, termDock: ok, termStart: note('start'), termStop: note('stop'), termResize: ok, termInput: note('input') }, ${desk}),
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: '${A}', name: 'one', trusted: true }, { path: '${B}', name: 'two', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: ok, stop: ok,
      call: async (q) => { if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } }; if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } }; return { status: 200, body: { ok: true } }; } } }; })();`);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = null; try { body = req.postDataJSON(); } catch { body = null; }
      const x = await api(m, u.pathname, body); if (x !== undefined) return x && x.status ? j(x.body, x.status) : j(x);
      const c = CHATS.find((q) => u.pathname.startsWith("/api/coder/projects/" + q.id));
      if (c && u.pathname.endsWith("/local-setup")) return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (c && m === "GET" && u.pathname.endsWith(c.id)) return j({ project: c, events: [{ type: "user", text: "Hi", at: 1 }, { type: "done", text: "Hello from " + c.title, at: 2 }], messages: [], queue: [] });
      if (c) return j({ ok: true, project: c });
      return j({ "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] }, "GET /api/coder/projects": { projects: CHATS }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } }[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  const open = async (id) => { await p.click('.gf-item[data-chat="' + id + '"]'); await p.waitForFunction((i) => window.CoderView._state.project && window.CoderView._state.project.id === i && document.querySelector("#cdChgBtn"), id, { timeout: 15000 }); await p.waitForTimeout(150); };
  return { p, ctx, errors, open };
}
