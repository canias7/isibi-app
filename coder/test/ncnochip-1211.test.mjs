// NO CHIP UNDER THE BOX ON THE NEW-CHAT PAGE (owner, 2026-12-11): while a repo or folder is being picked, the pick shows only
// in the picker above (its row ticked); the repo + branch line (ghLine) or folder chip under the box comes once the chat is made.
// (Since 2026-12-12 a FOLDER picked here does show under the box, #cdNlPickFolder, owner's live test; a repository still doesn't: livefix2-1212 LF5.)
//   NCN1 source: the new-chat page draws no #cdNlFolder chip; "This computer", the model menu and the mode menu stay.
//   NCN2 in Chromium: pick ana/shop, Start on main: no repo / branch chip under the box, the row is ticked; send: the chat shows the ghLine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("NCN1 the new-chat page has no repo / branch / folder chip under the box; the other controls stay", () => {
  const h = fn("newLocalHTML");
  assert.doesNotMatch(JS, /id="cdNlFolder"/);
  assert.doesNotMatch(h, /cd-nl-dot|L\.pickBranch/);
  assert.match(h, /id="cdNlEnv"/);
  assert.match(h, /'This computer'/);
  assert.match(h, /modelEffortHTML\(m\)/);
  assert.match(h, /localSwitchHTML\('cdNlPlan'/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const WT = "/Users/ana/.coder/worktrees/ana__shop/";
const BRIDGE = `(() => { window.__calls = []; let ev = [], n = 0;
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }),
    recent: async () => [], choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => null,
    clone: async (r, b) => { window.__calls.push(['clone', r, b]); n++; return { path: '${WT}w' + n, trusted: true, repo: r, branch: b || 'main', defaultBranch: 'main', worktree: true }; },
    branches: async (r) => { window.__calls.push(['branches', r]); return { branches: ['main', 'fix', 'feature/login'], defaultBranch: 'main' }; },
    dropWorktree: async (p) => { window.__calls.push(['drop', p]); return true; },
    claimWorktree: async (p, c) => { window.__calls.push(['claim', p, c]); return true; },
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; window.__calls.push(['turn']); return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { ev.push({ type: 'done', text: 'Hey!' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const PROJ = { id: "local-cw1", name: "w2", repo: "ana/shop", title: "", base: "main", branch: "main", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: WT + "w2", kind: "github", mode: "default", turn: 0, at: Date.now(), status: "idle" };

test("NCN2 in the page: a picked repo shows only in the picker; the chat on this computer is a folder chat, with no repository line", skip, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
    await ctx.addInitScript(BRIDGE);
    const errors = [], posted = [];
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname.startsWith("/api/")) {
        if (m === "POST" && u.pathname === "/api/coder/projects") { posted.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, project: PROJ }); }
        if (u.pathname === "/api/coder/projects/local-cw1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...PROJ, title: "HEY", turn: 1 } });
        if (u.pathname === "/api/coder/projects/local-cw1") return j({ project: PROJ, events: [], messages: [], queue: [] });
        if (/^\/api\/coder\/projects\/local-cw1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        if (u.pathname === "/api/coder/github") return j({ connected: true });
        if (u.pathname === "/api/coder/github/repos") return j({ repos: ["ana/shop", "ana/blog"].map((repo) => ({ repo, branch: "main" })) });
        if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
        return j({});
      }
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click("#cdSideNew");
    await p.waitForSelector('[data-clone="ana/shop"]');
    await p.click('[data-clone="ana/shop"]');
    await p.waitForSelector("#cdNlBr .cd-nl-br-row.is-on", { timeout: 15000 });
    await p.click("#cdNlBr .cd-nl-br-row.is-on");
    await p.waitForFunction(() => /ana\/shop/.test((document.querySelector("#cdNlGhPicked") || {}).textContent || ""), null, { timeout: 15000 });
    assert.equal(await p.$("#cdNlFolder"), null);
    assert.equal(await p.$(".cd-nl-row .cd-nl-dot"), null);
    assert.doesNotMatch(await p.textContent(".cd-nl-row"), /ana\/shop|main/);
    assert.equal(await p.$("#cdGhLine"), null);
    assert.ok(await p.$("#cdNlEnv")); assert.ok(await p.$("#cdModelEff")); assert.ok(await p.$("#cdNlPlan"));
    if (process.env.NCN_SHOT) await p.screenshot({ path: process.env.NCN_SHOT });
    await p.fill("#cdNlIn", "HEY");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => !document.querySelector("#cdNlForm"), null, { timeout: 15000 });
    assert.equal(await p.$("#cdGhLine"), null);
    if (process.env.NCN_SHOT2) await p.screenshot({ path: process.env.NCN_SHOT2 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
