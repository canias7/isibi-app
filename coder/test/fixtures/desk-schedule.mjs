// THE DESKTOP APP'S SCHEDULE PAGE IN A REAL BROWSER (2026-12-27): the real page, the desktop app's real list of tasks (desktop/scheduled.js,
// on real files), and Coder's server made up here or, with `rig`, the real one (alerts-rig.mjs). The chat's runner is a stand-in. No network, no AI.
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../../src/coder-page.mjs";
const require = createRequire(import.meta.url), S = require("../../desktop/scheduled.js");
const PUB = new URL("../../public/", import.meta.url).pathname, TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, ready: Promise.resolve() };";
const CID = "0123456789abcdef0123456789abcdef";
let browser = null; export const done = async () => { if (browser) await browser.close(); browser = null; };
const launch = async () => { let pw; try { pw = require("playwright"); } catch { pw = createRequire(new URL("../../desktop/package.json", import.meta.url))("playwright"); } browser = browser || await pw.chromium.launch(); return browser; };

/** What preload.js gives the page, each call going to `__sc`. `can`: null for an app from before. */
const BRIDGE = (can, home) => `(() => { const c = (k) => (...a) => window.__sc(k, a).then((r) => { if (r && r.__threw) throw new Error(r.__threw); return r; }); let run = null, changed = null; window.__fire = (r) => run && run(r); window.__changed = () => changed && changed();
  window.gofartherDesktop = {
    scheduled: { ...(${JSON.stringify(can)} ? { can: ${JSON.stringify(can)}, connectors: c('connectors') } : {}), cardWaitMs: 1500, list: c('list'), create: c('create'), edit: c('edit'), setEnabled: c('setEnabled'), remove: c('remove'), runNow: c('runNow'), started: c('started'), failed: c('failed'), needs: c('needs'), ended: c('ended'), ready: c('ready'), isGit: c('isGit'), allow: c('allow'), revoke: c('revoke'), onRun: (f) => { run = f; }, onChanged: (f) => { changed = f; } },
    local: { info: async () => ({ computer: 'Mac', computerId: '${CID}', platform: 'darwin', signedIn: true, home: ${JSON.stringify(home)} }), recent: c('recent'), choose: c('choose'), trust: c('trust'), forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: c('start'), stop: async () => ({ ok: true }), onWake: () => {}, call: c('call') } };
  window.__said = []; window.Notification = class { constructor(t, o) { window.__said.push([t, (o && o.body) || '']); } close() {} }; window.Notification.permission = 'granted'; window.Notification.requestPermission = async () => 'granted';
})();`;

/**
 * `tasks`: made before the page opens (scheduled.js create). `cloud`: cloud chats on. `can`: what the app says it keeps. `near`: a folder's own
 * connectors, by its name. `answer(k, b, u)`: Coder's server, "GET /schedules"; or `rig`. Answers { p, sc, sent, calls, folder(name), end }.
 */
export async function desk({ tasks = [], cloud = true, can = ["connectors", "notify", "title"], near = {}, connectors = [], answer = null, rig = null, chats = [], timers = [], at = "/schedule", size = [1280, 800], dark = false, runner = null, prefs = {}, look = 0 } = {}) {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), "dsk-"))), home = path.join(top, "home"), at0 = (n) => path.join(home, n), trusted = new Set(), calls = [], sent = [], made = [];
  for (const n of ["Documents/shop", "Documents/website", "Projects/notes-app", "Desktop/new-place"]) mkdirSync(at0(n), { recursive: true }); for (const n of ["Documents/shop", "Documents/website", "Projects/notes-app"]) trusted.add(at0(n)); spawnSync("git", ["init", "-q"], { cwd: at0("Documents/shop") });
  let p = null; const x = { top, home, folder: at0, trusted, calls, sent, made, picks: null, now: () => Date.now() };
  const sc = x.sc = S.makeScheduled({ dataFile: path.join(top, "t.json"), home: path.join(home, ".coder"), now: () => x.now(), isTrusted: (f) => trusted.has(f), deliver: (r) => { if (!p) return false; p.evaluate((q) => window.__fire(q), r).catch(() => {}); return true; }, notify: () => {}, changed: () => { if (p) p.evaluate(() => window.__changed()).catch(() => {}); } });
  for (const t of tasks) { const r = sc.create({ prompt: "Do it.", folder: at0("Documents/shop"), mode: "auto", schedule: { kind: "daily", time: "09:00" }, ...t }); if (r.error) throw new Error(r.error); if (t.off) sc.setEnabled(r.task.name, false); }
  const DO = {
    list: () => sc.list(), create: (o) => sc.create(o), edit: (o) => sc.edit(o.name, o), setEnabled: (o) => sc.setEnabled(o.name, o.on), remove: (n) => sc.remove(n), runNow: (n) => sc.runNow(n), started: (o) => sc.started(o.id, o.chat), failed: (o) => sc.failed(o.id, o.why), needs: (o) => sc.needs(o.id, o.why), ended: (o) => sc.ended(o.chat, o.skipped, o.stopped), ready: () => true, isGit: (f) => S.isGitFolder(f), allow: (o) => sc.allow(o.name, o.rule), revoke: (o) => sc.revoke(o.name, o.rule),
    connectors: (o) => (trusted.has(o.folder) ? near[path.basename(o.folder)] || near["*"] || [] : []), recent: () => [...new Set([...trusted, at0("Desktop/new-place")])].map((f) => ({ path: f, label: f, name: path.basename(f), trusted: trusted.has(f) })), choose: () => x.picks, trust: (f) => { trusted.add(f); return true; }, start: () => ({ ok: true }),
    call: (o) => { const q = String(o.path).split("?")[0], r = runner && runner(o, q); if (r) return r; if (o.method === "POST" && q === "/state") return { status: 200, body: { ok: true, onlyConnectors: Array.isArray(o.body.onlyConnectors), tellWhen: true } }; if (q === "/state") return { status: 200, body: { running: false, events: [{ type: "done", text: "Done." }], next: 1, result: { status: "done", messages: [] } } }; return { status: 200, body: { ok: true, background: [], finished: [], late: [], running: false } }; },
  };
  const b = await launch(), ctx = await b.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, serviceWorkers: "block", userAgent: "Mozilla/5.0 GoFartherDesktop/1.0", colorScheme: dark ? "dark" : "light" }), errors = x.errors = [];
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark")); if (look) await ctx.addInitScript("window.__lscLookMs = " + look);
  await ctx.exposeFunction("__sc", async (k, a) => { calls.push([k, ...a]); try { return JSON.parse(JSON.stringify((await DO[k](...a)) ?? null)); } catch (e) { return { __threw: String((e && e.message) || e) }; } }); await ctx.addInitScript(BRIDGE(can, home));
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
  await ctx.route("https://gofarther.test/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method(); if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (v, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(v) }), k = u.pathname.replace(/^\/api\/coder/, ""); let body = null; try { body = JSON.parse(q.postData() || "null"); } catch { /* none */ } if (m !== "GET") sent.push([m + " " + k, body]);
      if (rig && /^\/(schedules|connectors|github)/.test(k)) { const r = await rig.go(k.slice(1) + u.search, { method: m, ...(body ? { body } : {}) }); return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text() }); }
      const a = answer && answer(m + " " + k, body, u); if (a) return j(a.body || a, a.status || 200);
      if (k === "/projects" && m === "POST") { const c = { id: "local-run" + (made.length + 1), name: path.basename(body.folder || ""), repo: "", title: "", base: "", branch: "", where: "local", computer: "Mac", computerId: CID, folder: body.folder, mode: "default", turn: 0, at: Date.now(), status: "idle" }; made.push(c); return j({ ok: true, project: c }); }
      if (k === "/projects") return j({ ok: true, projects: [...chats, ...made], ...(cloud ? { cloud: true } : { cloudPaused: true }) }); const c = [...chats, ...made].find((y) => k.startsWith("/projects/" + y.id));
      if (k.endsWith("/local-setup")) return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" }); if (k.endsWith("/local-save")) return j({ ok: true, project: { ...c, turn: 1 } }); if (c) return j({ ok: true, project: c, events: [], messages: [], queue: [] });
      return j({ "/github": { connected: true, login: "ana" }, "/github/repos": { repos: [{ repo: "ana/shop" }] }, "/connectors": { connectors }, "/settings": { prefs }, "/chat-timers": { ok: true, chats: timers }, "/permissions": { rules: { allow: [] } }, "/schedules": { ok: true, cloud, triggers: [], alerts: [], alerts_ready: cloud, trigger_max: 50, alert_connectors: [{ id: "github", name: "GitHub", ok: true }, ...connectors.map((y) => ({ ...y, ok: true }))], environments: [], devices: { count: 1 } } }[k] || { ok: true });
    }
    const f = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname); if (!f.startsWith(PUB) || !existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: "" }); return route.fulfill({ contentType: TYPES[path.extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  p = x.p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdSideNew:not([disabled])"); if (at === "/schedule") { await p.click("#cdSideSchedule"); await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); }
  x.new = async () => { await p.click("#mtsNew"); await p.waitForSelector(".mts-form[data-ready]"); }; x.open = async (n) => { await p.locator('[data-id="loc:' + n + '"]').first().click(); await p.waitForSelector(".mts-open"); };
  x.last = (k) => { const l = calls.filter((c) => c[0] === k); return l.length ? l[l.length - 1][1] : null; }; x.end = async () => { await ctx.close(); rmSync(top, { recursive: true, force: true }); };
  return x;
}
