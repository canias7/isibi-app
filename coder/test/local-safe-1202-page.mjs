// SCREENSHOTS AND AN IN-BROWSER CHECK of Scheduled on this computer (2026-12-02), the desktop bridge stubbed.
// `node test/local-safe-1202-page.mjs <out-dir>` writes the screenshots; local-safe-1202.test.mjs SC9 runs its check.
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/projects/shop";
const DAY = 86400000;
const BRIDGE = `(() => {
  const F = [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop', trusted: true }];
  window.__calls = []; window.__sched = []; let ev = [];
  const now = Date.now(), at = (d, h) => { const x = new Date(now - d * ${DAY}); x.setHours(h, 0, 0, 0); return x.getTime(); };
  const T = [{ name: 'daily-code-review', description: 'Review yesterday’s commits', prompt: 'Only review today’s commits. If it’s after 5pm, skip the review and post a summary of what was missed.', folder: '${FOLDER}', schedule: { kind: 'weekdays', time: '09:00' }, cron: '0 9 * * 1-5', mode: 'acceptEdits', model: '', enabled: true, createdAt: at(9, 8), nextRunAt: at(-1, 9) + 134000, running: false, file: '/Users/ana/.coder/scheduled-tasks/daily-code-review/SKILL.md', ended: '',
    history: [{ at: at(0, 23), status: 'started', scheduledFor: at(0, 9), via: 'schedule', catchUp: true, chat: 'local-r3' }, { at: at(2, 9), status: 'skipped', why: 'Your computer was asleep or the app was closed', scheduledFor: at(1, 9), via: 'schedule' }, { at: at(2, 9), status: 'started', scheduledFor: at(2, 9), via: 'schedule', chat: 'local-r2' }, { at: at(3, 11), status: 'skipped', why: 'The previous run was still in progress', scheduledFor: at(3, 11), via: 'run' }, { at: at(3, 10), status: 'started', scheduledFor: at(3, 10), via: 'run', chat: 'local-r1' }] },
    { name: 'dependency-audit', description: 'Check for outdated packages', prompt: 'Run npm outdated and summarize.', folder: '${FOLDER}', schedule: { kind: 'weekly', time: '16:00', day: 5 }, cron: '0 16 * * 5', mode: 'default', model: '', enabled: false, createdAt: at(20, 8), nextRunAt: null, running: false, file: '/Users/ana/.coder/scheduled-tasks/dependency-audit/SKILL.md', ended: '', history: [] }];
  let runFn = null;
  window.__fire = (run) => runFn && runFn(run);
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; }, stop: async () => ({ ok: true }),
      call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push(['call', p, o.body && o.body.mode, o.body && o.body.text]);
        if (p === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
        if (p === '/state') { ev.push({ type: 'done', text: 'Reviewed.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        return { status: 200, body: { ok: true } }; } },
    scheduled: {
      list: async () => JSON.parse(JSON.stringify(T)),
      create: async (o) => { window.__sched.push(['create', o]); if (o.schedule.kind === 'custom' && /\\*\\/30/.test(o.schedule.cron)) return { error: 'A task can run at most once an hour.' }; const t = { ...T[1], ...o, name: o.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), enabled: true, history: [], nextRunAt: now + 3600000 }; T.push(t); return { ok: true, task: t }; },
      edit: async (o) => ({ ok: true, task: T[0] }), setEnabled: async (o) => { window.__sched.push(['enabled', o]); return { ok: true }; }, remove: async () => ({ ok: true, chats: [] }),
      runNow: async (n) => { window.__sched.push(['run', n]); return { ok: true }; },
      started: async (o) => { window.__sched.push(['started', o]); return true; }, failed: async (o) => { window.__sched.push(['failed', o]); return true; }, ended: async (o) => { window.__sched.push(['ended', o]); return true; },
      ready: async () => { window.__sched.push(['ready']); return true; }, onRun: (fn) => { runFn = fn; return () => {}; } } };
})();`;
const LOCAL = { id: "local-run1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 0, at: Date.now(), status: "idle" };

export async function site(browser, { width = 1280, height = 860 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], made = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { made.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, project: LOCAL }); }
      if (u.pathname.endsWith("/local-setup")) return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, turn: 1 } });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [] },
        "GET /api/coder/projects/local-run1": { project: LOCAL, events: [], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/schedules": { ok: true, tasks: [], chats: [], max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors, made };
}
export async function openLocal(p) {
  await p.click("#cdSideSchedule");
  await p.waitForSelector("#cdLscOpen");
  await p.click("#cdLscOpen");
  await p.waitForSelector("[data-lsc-pick]");
}

if (import.meta.url === "file://" + process.argv[1]) {
  const out = process.argv[2];
  mkdirSync(out, { recursive: true });
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdSideSchedule"); await p.waitForSelector("#cdLscOpen");
    await p.click("#cdScNew"); await p.waitForSelector("[data-sc-local]");
    await p.screenshot({ path: path.join(out, "1-schedule-new-menu.png") });
    await p.keyboard.press("Escape").catch(() => {});
    await p.click("#cdLscOpen"); await p.waitForSelector("[data-lsc-pick]");
    await p.screenshot({ path: path.join(out, "2-local-tasks.png") });
    await p.click("#cdLscNew"); await p.waitForSelector("#cdLscName");
    await p.fill("#cdLscName", "Nightly tests"); await p.fill("#cdLscDesc", "Run the test suite");
    await p.fill("#cdLscPrompt", "Run npm test and tell me what failed.");
    await p.selectOption("#cdLscFolder", "/Users/ana/projects/shop");
    await p.selectOption("#cdLscKind", "weekly");
    await p.screenshot({ path: path.join(out, "3-new-local-task.png") });
    await p.selectOption("#cdLscKind", "custom");
    await p.fill("#cdLscCron", "*/30 * * * *");
    await p.click("[data-lsc-fgo]"); await p.waitForSelector(".cd-sc-form .cd-list-err");
    await p.screenshot({ path: path.join(out, "4-custom-too-often.png") });
    await p.click("[data-lsc-fx]");
    await p.click('[data-lsc-pick="dependency-audit"]');
    await p.screenshot({ path: path.join(out, "5-paused-task.png") });
    // A due run from the app: a new local chat in the folder, with the task's mode.
    await p.evaluate(() => window.__fire({ id: "r1", name: "daily-code-review", prompt: "Only review today's commits.", folder: "/Users/ana/projects/shop", mode: "acceptEdits", model: "", catchUp: true, via: "schedule" }));
    await p.waitForFunction(() => document.body.textContent.includes("Reviewed."), null, { timeout: 10000 });
    await p.screenshot({ path: path.join(out, "6-run-started-chat.png") });
    const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ph.close();
    const m = await site(browser, { width: 390, height: 844 });
    await m.p.click("#cdMenu").catch(() => {});
    await openLocal(m.p).catch(async () => {});
    await m.p.screenshot({ path: path.join(out, "7-phone-local-tasks.png") });
    console.log(JSON.stringify({ errors: [...errors, ...m.errors], calls: await p.evaluate(() => ({ c: window.__calls, s: window.__sched })) }, null, 1));
  } finally { await browser.close(); }
}
