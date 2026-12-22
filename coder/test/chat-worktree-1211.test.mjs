// EACH GITHUB CHAT ITS OWN WORKTREE (owner, 2026-12-11): the wiring around desktop/folders.js clone (its own tests are in
// desktop/test/chat-worktree-1211.test.mjs).
//   CWP1 a chat's worktree under ~/.coder/worktrees/<owner>__<repo>/<id> is a GitHub chat (chat-kind.mjs and the page alike).
//   CWP2 the branch step inside the repository card (the owner's design brD); the repo row opens it again; no chip under the box.
//   CWP3 the app's calls: branches, dropWorktree, claimWorktree, worktreeState, removeWorktree; the sweep at start.
//   CWP4 removing a chat removes its worktree and names what would be lost; local.js notes the chat's worktree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { clonedRepoOf, chatKind, addProblem } from "../container/chat-kind.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const LOCAL = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");

test("CWP1 a chat's own worktree is a GitHub chat; nothing else under .coder counts", () => {
  assert.equal(clonedRepoOf("/Users/ana/.coder/worktrees/ana__shop/2026-12-11-ab12cd34"), "ana/shop");
  assert.equal(clonedRepoOf("C:\\Users\\ana\\.coder\\worktrees\\ana__shop\\2026-12-11-ab12cd34"), "ana/shop");
  assert.equal(clonedRepoOf("/Users/ana/.coder/repos/ana__shop"), "ana/shop");
  for (const p of ["/Users/ana/.coder/worktrees/ana__shop", "/Users/ana/.coder/worktrees/ana__shop/..", "/Users/ana/.coder/repos/ana__shop/sub", "/Users/ana/shop"]) assert.equal(clonedRepoOf(p), "", p);
  assert.equal(chatKind("", "/Users/ana/.coder/worktrees/ana__shop/x1"), "github");
  assert.equal(addProblem("github", "/Users/ana/.coder/worktrees/ana__blog/x2"), "");
  // (The page reads folders the same way.)
  const f = PAGE.slice(PAGE.indexOf("  function copyRepoOf(x) {"), PAGE.indexOf("  const NL_CARET = "));
  const copyRepoOf = new Function(f + "; return copyRepoOf;")();
  assert.equal(copyRepoOf("/Users/ana/.coder/worktrees/ana__shop/x1"), "ana/shop");
  assert.equal(copyRepoOf("/Users/ana/.coder/repos/ana__shop/sub"), "");
  assert.match(PAGE, /const clonedRepoOf = \(x\) => copyRepoOf\(x\);/);
});

test("CWP2 the branch step inside the repository card; no chip under the box; the repo row opens it again", () => {
  assert.match(PAGE, /: S\.nlBr \? nlBranchStepHTML\(\)/);
  assert.match(PAGE, /<span class="cd-nl-br-sub">· pick a branch<\/span>/);
  // (No "Start on …" button since 2026-12-12's live test: the default branch's own row, first and highlighted.)
  assert.doesNotMatch(PAGE, /'>Start on ' \+ esc\(b\.def\) \+ '<\/button>'/);
  assert.match(PAGE, /placeholder="Search branches"/);
  assert.match(PAGE, /DESKTOP_LOCAL\.branches\(repo, await authPair\(\)\)/);
  assert.match(PAGE, /nlBranchStep\(b\.getAttribute\('data-clone'\)\)/);
  assert.doesNotMatch(PAGE, /id="cdNlFolder"/); // (no chip under the box while picking, owner 2026-12-11; the repo row opens the step again)
  assert.match(PAGE, /DESKTOP_LOCAL\.clone\(repo, branch \|\| '', await authPair\(\)\)/);
  // (Owner, 2026-12-12: a branch pick only remembers; the copy is made once, on send, so there is none to drop.)
  assert.doesNotMatch(PAGE.slice(PAGE.indexOf("function nlPickGh("), PAGE.indexOf("function newLocalHTML(")), /DESKTOP_LOCAL\.clone/);
  assert.match(PAGE, /DESKTOP_LOCAL\.claimWorktree\(p, S\.project\.id\)/);
  assert.match(readFileSync(new URL("../public/coder.css", import.meta.url), "utf8"), /#gfApp \.cd-nl-br-row\.is-on/);
});

test("CWP3 the app's calls and the sweep as it starts", () => {
  for (const ch of ["branches", "dropWorktree", "claimWorktree", "worktreeState", "removeWorktree"]) {
    assert.match(MAIN, new RegExp('ipcMain\\.handle\\("local:' + ch + '", allowed\\('), ch);
    assert.match(PRELOAD, new RegExp(ch + ': \\(.*ipcRenderer\\.invoke\\("local:' + ch + '"'), ch);
  }
  assert.match(MAIN, /fold\(\)\.sweepLoose\(envList\(\)\.paths\(\)\)/);
  assert.match(MAIN, /local:branches", allowed\(\(r, a\) => fold\(\)\.branches\(String\(r \|\| ""\), \{ auth: \(repo\) => loc\(\)\.gitToken\(/);
});

test("CWP4 removing a chat removes its worktree and says what would be lost; local.js notes the chat's worktree", () => {
  const rm = PAGE.slice(PAGE.indexOf("  async function removeChat(id) {"), PAGE.indexOf("  // EACH CHAT ITS OWN MESSAGE BOX"));
  assert.match(rm, /DESKTOP_LOCAL\.worktreeState\(x\.id\)/);
  assert.match(rm, /Changes not committed will be lost: /);
  assert.match(rm, / not on GitHub stay on ' \+ \(st\.inside \? 'their branches' : 'the branch ' \+ wt\.branch\)/);
  assert.match(rm, /if \(ghOwn\) await Promise\.resolve\(\)\.then\(\(\) => DESKTOP_LOCAL\.removeWorktree\(id\)\)/);
  assert.match(LOCAL, /folders\.worktreeInfo\(folder\)/);
  assert.match(LOCAL, /envs\.noteWorktree\(chat, \{ path: own\.path, root: own\.root, branch: "coder\/"/);
});

// ── CWP5 IN CHROMIUM: pick a repository, the branch control shows main; pick fix: a new worktree, the old one dropped; send ──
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
const PROJ = { id: "local-cw1", name: "w2", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: WT + "w2", kind: "github", mode: "default", turn: 0, at: Date.now(), status: "idle" };

test("CWP5 in the page: the branch step in the card, Start on main, the summary opens it again, Enter picks; one worktree, made on send; the chat claims it", skip, async () => {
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
    await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
    const p = await ctx.newPage();
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click("#cdSideNew");
    await p.waitForSelector('[data-clone="ana/shop"]');
    await p.click('[data-clone="ana/shop"]');
    await p.waitForSelector("#cdNlBr .cd-nl-br-row.is-on", { timeout: 15000 });
    assert.equal(!!(await p.$("#cdNlBr .cd-nl-br-start")), false);
    assert.match(await p.textContent("#cdNlBr .cd-nl-br-row.is-on"), /main\s*default/);
    if (process.env.CW_SHOT) await p.screenshot({ path: process.env.CW_SHOT });
    // (Start on main.)
    await p.click("#cdNlBr .cd-nl-br-row.is-on");
    // (Owner, 2026-12-12: a pick clones nothing; the card closes and the summary shows. The summary opens the step again.)
    await p.waitForSelector("#cdNlGhPicked", { timeout: 15000 });
    assert.match(await p.textContent("#cdNlGhPicked"), /ana\/shop·main/);
    await p.click("#cdNlGhPicked");
    await p.waitForSelector("#cdNlBrQ");
    await p.fill("#cdNlBrQ", "fi");
    await p.press("#cdNlBrQ", "Enter");
    await p.waitForFunction(() => /fix/.test((document.querySelector("#cdNlGhPicked") || {}).textContent || ""), null, { timeout: 15000 });
    if (process.env.CW_SHOT2) await p.screenshot({ path: process.env.CW_SHOT2 });
    assert.deepEqual((await p.evaluate(() => window.__calls)).filter((c) => c[0] === "clone"), []);
    await p.fill("#cdNlIn", "HEY");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "claim"), null, { timeout: 15000 });
    const calls = await p.evaluate(() => window.__calls);
    assert.deepEqual(calls.filter((c) => c[0] === "clone"), [["clone", "ana/shop", "fix"]]);
    assert.deepEqual(calls.find((c) => c[0] === "claim"), ["claim", WT + "w1", "local-cw1"]);
    assert.equal(posted[0].folder, WT + "w1"); assert.equal(posted[0].kind, "github");
    assert.equal(!!(await p.$("#cdNlErr")), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
