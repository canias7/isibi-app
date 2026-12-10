// GITHUB IN LOCAL CHATS (2026-12-10, the owner's approved plan A-E; picker1 the same day: one folder menu, the GitHub
// repositories then Open folder… and No folder, no Folder | GitHub switch), the chat header's kind (folder or GitHub owner/repo), the card's "N changes not on GitHub yet"
// with Push and Pull request, "GitHub has newer changes" with Pull (fast-forward only, never over local work), "Up to date
// with GitHub", and the AI's own git push / gh pr create always asked about first, Auto too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync, statSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import * as G from "../container/local-git.mjs";
const require = createRequire(import.meta.url);
const { PATHS } = require("../desktop/local.js");

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const LOCAL_SRC = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "init.defaultBranch=main", ...args], { cwd, stdio: "pipe" }).toString();

test("GF1 githubRepoOf: owner/repo from github.com addresses only", () => {
  assert.equal(G.githubRepoOf("https://github.com/ana/shop.git"), "ana/shop");
  assert.equal(G.githubRepoOf("https://github.com/ana/shop"), "ana/shop");
  assert.equal(G.githubRepoOf("https://x-access-token:abc@github.com/ana/my.app.git\n"), "ana/my.app");
  assert.equal(G.githubRepoOf("git@github.com:ana/shop.git"), "ana/shop");
  assert.equal(G.githubRepoOf("ssh://git@github.com/ana/shop.git"), "ana/shop");
  for (const bad of ["", "/tmp/origin.git", "https://gitlab.com/ana/shop.git", "https://github.com.evil.dev/ana/shop", "https://github.com/ana", null]) assert.equal(G.githubRepoOf(bad), "", String(bad));
});

test("GF2 the AI's push and pull request always ask: aiPushWhy, wired before the checker for local chats, Auto too", () => {
  for (const c of ["git push", "git push -u origin HEAD", "cd x && git -C sub push origin main", "git -c a=b push", "gh pr create --title x", "npm test; gh  pr create"]) assert.ok(G.aiPushWhy(c), c);
  for (const c of ["git status", "git log --grep push", "git stash push -m x", "gh pr view 3", "echo pushed", "npm run push-docs"]) assert.equal(G.aiPushWhy(c), "", c);
  const at = AGENT.indexOf("if (ask && ask.allow.every((a) => ownerSaid(convo, a))) ask = null;");
  const wire = AGENT.indexOf("if (!ask && onLocal && !c.rerun) { const pw = aiPushWhy(command);");
  const checker = AGENT.indexOf("let wantsCheck = !c.rerun && !!checker");
  assert.ok(at > 0 && wire > at && checker > wire, "after the owner's-words skip (so it can't be skipped), before the checker (so Auto asks)");
  assert.match(AGENT, /import \{ aiPushWhy[^}]*\} from "\.\/local-git\.mjs";/);
  // (An ask goes to the card in every mode, and its card has no "don't ask again": `once` holds for every ask.)
  assert.match(AGENT, /const once = !!\(rmWhy \|\| ask \|\|/);
});

test("GF3 the paths: the runner and the desktop app allow /git/push and /git/pull", () => {
  assert.deepEqual(G.GIT_PATHS, ["/git/changes", "/git/diff", "/git/push", "/git/pull"]);
  for (const p of G.GIT_PATHS) assert.ok(PATHS.has(p), p);
  assert.match(LOCAL_SRC, /\.\.\.GIT_PATHS\]/);
});

// ── Real git: a bare "GitHub" and the person's clone. The runner sees a github.com origin (its get-url answered so); every
// other git command runs for real against the bare repository. ───────────────────────────────────────────────────────────
function setup() {
  const d = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-gf-")));
  const origin = path.join(d, "origin.git"), work = path.join(d, "work"), other = path.join(d, "other");
  git(d, "init", "--bare", origin);
  git(d, "clone", origin, work);
  writeFileSync(path.join(work, "a.txt"), "1\n"); git(work, "add", "."); git(work, "commit", "-m", "one"); git(work, "push", "-u", "origin", "HEAD:main");
  git(work, "remote", "set-head", "origin", "main");
  git(d, "clone", origin, other);
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
  const runFor = (cwd) => { const real = G.runIn(cwd, env); return (cmd, args, o) => (cmd === "git" && args[0] === "remote" && args[1] === "get-url" ? Promise.resolve({ code: 0, out: "https://github.com/ana/shop.git\n", err: "" }) : real(cmd, args, o)); };
  const call = (cwd, p, body) => G.localGit(p, body || null, { cwd, run: runFor(cwd) }).then((r) => r.body);
  return { d, origin, work, other, call };
}

test("GF4 clean, then changes not on GitHub (uncommitted + unpushed), Push sends them, then up to date", async () => {
  const { d, origin, work, call } = setup();
  try {
    let c = await call(work, "/git/changes");
    assert.deepEqual(c.gh, { repo: "ana/shop", upstream: "origin/main", ahead: 0, behind: 0, dirty: 0 });
    writeFileSync(path.join(work, "b.txt"), "new\n"); git(work, "add", "b.txt"); git(work, "commit", "-m", "two");
    writeFileSync(path.join(work, "a.txt"), "edited\n");
    c = await call(work, "/git/changes");
    assert.equal(c.gh.ahead, 1); assert.equal(c.gh.dirty, 1);
    const r = await call(work, "/git/push", {});
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.branch, "main"); assert.equal(r.url, undefined);
    assert.equal(git(origin, "log", "-1", "--format=%s", "main").trim(), "Changes from Coder");
    c = await call(work, "/git/changes");
    assert.deepEqual([c.gh.ahead, c.gh.behind, c.gh.dirty, c.files.length], [0, 0, 0, 0]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("GF5 Pull request on the default branch: a branch of its own, pushed, and GitHub's compare page", async () => {
  const { d, origin, work, call } = setup();
  try {
    writeFileSync(path.join(work, "a.txt"), "pr\n");
    const r = await call(work, "/git/push", { pr: true });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match(r.branch, /^coder\/\d{8}-\d{6}$/);
    assert.equal(r.url, "https://github.com/ana/shop/compare/main..." + encodeURIComponent(r.branch) + "?expand=1");
    assert.match(git(origin, "branch", "--list", r.branch), /coder\//);
    assert.equal(git(origin, "rev-parse", "main").trim(), git(work, "rev-parse", "HEAD~1").trim(), "main untouched");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("GF6 GitHub has newer changes: seen after a fetch, Pull fast-forwards; never over local work", async () => {
  const { d, work, other, call } = setup();
  try {
    writeFileSync(path.join(other, "a.txt"), "theirs\n"); git(other, "commit", "-am", "theirs"); git(other, "push", "origin", "HEAD:main");
    let c = await call(work, "/git/changes", { fetch: true });
    assert.equal(c.gh.behind, 1);
    // A local edit to the same file: nothing is pulled, the edit stays.
    writeFileSync(path.join(work, "a.txt"), "mine\n");
    let r = await call(work, "/git/pull");
    assert.equal(r.ok, false); assert.match(r.error, /touch files you changed here/);
    assert.equal(readFileSync(path.join(work, "a.txt"), "utf8"), "mine\n");
    git(work, "checkout", "--", "a.txt");
    r = await call(work, "/git/pull");
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(readFileSync(path.join(work, "a.txt"), "utf8"), "theirs\n");
    c = await call(work, "/git/changes");
    assert.equal(c.gh.behind, 0);
    // Both sides with new commits: said plainly, nothing changed.
    writeFileSync(path.join(other, "c.txt"), "x\n"); git(other, "add", "."); git(other, "commit", "-m", "c"); git(other, "push", "origin", "HEAD:main");
    writeFileSync(path.join(work, "d.txt"), "y\n"); git(work, "add", "."); git(work, "commit", "-m", "d");
    const head = git(work, "rev-parse", "HEAD").trim();
    r = await call(work, "/git/pull");
    assert.equal(r.ok, false); assert.match(r.error, /both have new commits/);
    assert.equal(git(work, "rev-parse", "HEAD").trim(), head);
    // And a push now: GitHub's newer changes first.
    r = await call(work, "/git/push", {});
    assert.equal(r.ok, false); assert.match(r.error, /Pull them first/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("GF7 a folder whose origin isn't GitHub: no GitHub line, and Push refuses", async () => {
  const { d, work } = setup();
  try {
    const c = (await G.localGit("/git/changes", null, { cwd: work })).body;
    assert.equal(c.repo, true); assert.equal(c.gh, undefined);
    const r = (await G.localGit("/git/push", {}, { cwd: work })).body;
    assert.equal(r.ok, false); assert.match(r.error, /no GitHub repository/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("GF8 the page: no reference app's names in the new words", () => {
  const a = PAGE.indexOf("  // WHAT TO WORK ON (2026-12-10"), b = PAGE.indexOf("  async function nlOpenRepos");
  const c = PAGE.indexOf("  // GITHUB ON THE CARD (2026-12-10"), e = PAGE.indexOf("  function lprDiffLines");
  assert.ok(a > 0 && c > 0);
  assert.doesNotMatch(PAGE.slice(a, b) + PAGE.slice(c, e), /Claude|Anthropic|\.claude/);
});

// ── In Chromium ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SCR = "/Users/ana/.coder/repos/ana__shop";
const BRIDGE = `(() => { window.__calls = []; let ev = [];
  window.__gh = { repo: 'ana/shop', upstream: 'origin/main', ahead: 1, behind: 0, dirty: 1 };
  const copy = { path: '${SCR}', label: '~/.coder/repos/ana__shop', name: 'ana__shop', trusted: true };
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
    recent: async () => [copy], choose: async () => null, trust: async () => true, forget: async () => true,
    scratch: async () => null,
    clone: async (r) => { window.__calls.push(['clone', r]); return { ...copy, repo: r }; },
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push([p, o.body, o.path]);
      if (p === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (p === '/state') { ev.push({ type: 'text', text: 'Done.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (p === '/git/changes') { const g = window.__gh; return { status: 200, body: { ok: true, repo: true, branch: 'main', add: g.dirty ? 2 : 0, del: 0, files: g.dirty ? [{ path: 'a.txt', add: 2, del: 0 }] : [], gh: g } }; }
      if (p === '/git/pr') { window.__gh = { ...window.__gh, ahead: 0, dirty: 0 }; return { status: 200, body: { ok: true, repo: 'ana/shop', branch: 'coder/local-1', number: 12, url: 'https://github.com/ana/shop/pull/12' } }; }
      if (p === '/git/push') { window.__gh = { ...window.__gh, ahead: 0, dirty: 0 }; return { status: 200, body: o.body && o.body.pr ? { ok: true, repo: 'ana/shop', branch: 'coder/20261210-120000', url: 'https://github.com/ana/shop/compare/main...coder%2F20261210-120000?expand=1' } : { ok: true, repo: 'ana/shop', branch: 'main' } }; }
      if (p === '/git/pull') { window.__gh = { ...window.__gh, behind: 0 }; return { status: 200, body: { ok: true } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-gf1", name: "ana__shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SCR, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { connected = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: process.env.GF_SHOTS ? 2 : 1 });
  await ctx.addInitScript(BRIDGE);
  const errors = [], st = { made: false, turn: 0, events: [] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname.startsWith("/api/")) {
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (u.pathname === "/api/coder/projects/local-gf1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); st.turn++; st.events.push(...(b.events || [])); return j({ ok: true, project: { ...LOCAL, title: "Fix", turn: st.turn } }); }
      if (u.pathname === "/api/coder/projects/local-gf1") return j({ project: { ...LOCAL, title: "Fix", turn: st.turn }, events: st.events, messages: [], queue: [] });
      if (/^\/api\/coder\/projects\/local-gf1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      if (u.pathname === "/api/coder/projects") return j({ projects: st.made ? [{ id: "local-gf1", title: "Fix", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] });
      if (u.pathname === "/api/coder/github") return j(connected ? { connected: true, login: "ana" } : { connected: false });
      if (u.pathname === "/api/coder/github/repos") return j({ repos: REPOS.map((repo) => ({ repo, branch: "main" })) });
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
  await p.waitForSelector("#cdNlForm");
  return { p, ctx, errors };
}
const REPOS = ["ana/shop", "ana/blog", "ana/api", "ana/web", "ana/docs", "ana/cli", "ana/infra", "ana/mobile", "ana/notes"];
const SHOTS = process.env.GF_SHOTS || "";
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name) }); };

test("GF9 browser: what to work on: the repositories as rows with a search box, then one Select folder to work in", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    assert.equal(await p.$("[data-nl-side]"), null, "no Folder | GitHub switch");
    assert.equal(await p.$("#cdNlCard"), null, "no Choose a folder to work in");
    assert.equal(await p.$("#cdNlAddRepo"), null, "+ Repository only once a repository is picked: a GitHub chat");
    await p.waitForSelector("#cdNlRepoQ");
    assert.equal(await p.textContent(".cd-nl-ptitle"), "What do you want to work on?");
    assert.deepEqual(await p.$$eval("[data-clone]", (b) => b.map((x) => x.dataset.clone)), REPOS);
    assert.deepEqual(await p.$$eval(".cd-nl-pbtns button", (l) => l.map((b) => b.textContent)), ["Select folder to work in"]);
    assert.equal(await p.$("#cdNlNoFolder"), null, "no No folder button (owner, 2026-12-10)");
    await shot(p, "picker1-connected.png");
    await p.fill("#cdNlRepoQ", "bl");
    await p.waitForFunction(() => document.querySelectorAll("[data-clone]").length === 1);
    assert.equal(await p.$eval("#cdNlRepoQ", (x) => x === document.activeElement), true, "typing keeps the box");
    await p.fill("#cdNlRepoQ", "");
    await p.click('[data-clone="ana/shop"]');
    await p.waitForFunction(() => document.querySelector('[data-clone="ana/shop"]').getAttribute("aria-pressed") === "true");
    assert.match(await p.textContent("#cdNlFolder"), /ana\/shop/);
    assert.ok(await p.$("#cdNlAddRepo"), "+ Repository in a GitHub chat");
    await shot(p, "picker1-chosen.png");
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => /nlSide/.test(k)).length), 0, "nothing remembered");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GF10 browser: not connected, Connect GitHub takes the list's place", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { connected: false });
    await p.waitForSelector("#cdNlGhConnect");
    assert.equal(await p.$("[data-clone]"), null);
    assert.ok(await p.$("#cdNlOpenFolder"));
    await shot(p, "picker1-not-connected.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GF11 browser: the header shows GitHub owner/repo; the card's Push, Create PR (asked first; 2026-12-10) and Pull", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, ctx, errors } = await site(browser);
    const opened = [];
    await p.exposeFunction("__opened", (u) => opened.push(u));
    await p.evaluate(() => { window.open = (u) => { window.__opened(u); return null; }; });
    await p.waitForSelector('[data-clone="ana/shop"]');
    await p.click('[data-clone="ana/shop"]');
    await p.waitForFunction(() => /ana\/shop/.test(document.querySelector("#cdNlFolder").textContent));
    await p.fill("#cdNlIn", "Fix the thing"); await p.press("#cdNlIn", "Enter");
    await p.waitForSelector('.cd-repo-bar[data-kind="github"]', { timeout: 15000 });
    assert.equal(await p.$("#cdNlPick"), null, "the list goes once the chat starts");
    assert.equal((await p.textContent(".cd-repo-bar")).trim(), "ana/shop");
    await p.waitForSelector("#cdLprGh", { timeout: 15000 });
    assert.ok((await p.evaluate(() => window.__calls.filter((c) => c[0] === "/git/changes").map((c) => c[1]))).every((x) => x && x.fetch === true));
    assert.equal((await p.textContent("#cdGhAhead")).trim(), "2 changes not on GitHub yet");
    await shot(p, "3-changes-card.png");
    await p.click('#cdLprGh [data-lpr="push"]');
    await p.waitForSelector("#cdGhClean", { timeout: 10000 });
    assert.equal((await p.textContent("#cdGhClean")).trim(), "Up to date with GitHub");
    assert.match(await p.textContent("#cdGhNote"), /Pushed main to GitHub/);
    // CREATE PR (back 2026-12-10, gh-auto-1210): asked first; No sends nothing; Yes runs the runner's /git/pr (a draft).
    await p.evaluate(() => { window.__gh = { ...window.__gh, ahead: 1 }; });
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.waitForSelector('#cdLprGh [data-lpr="pr"]', { timeout: 10000 });
    assert.equal((await p.textContent('#cdLprGh [data-lpr="pr"]')).trim(), "Create PR");
    await p.click('#cdLprGh [data-lpr="pr"]');
    await p.waitForSelector(".cd-sure-box");
    assert.match(await p.textContent(".cd-sure-box"), /Create a draft pull request\?/);
    await shot(p, "gh-auto-1210-create-pr-ask.png");
    await p.click(".cd-sure-no");
    assert.equal(await p.evaluate(() => window.__calls.some((c) => c[0] === "/git/pr")), false, "No sends nothing");
    await p.click('#cdLprGh [data-lpr="pr"]');
    await p.click(".cd-sure-yes");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/git/pr"));
    await p.waitForSelector("#cdLprPr", { timeout: 10000 });
    assert.match(await p.textContent("#cdGhNote"), /Draft pull request #12 opened/);
    assert.match(await p.textContent("#cdLprPr"), /Pull request #12/);
    assert.equal(await p.getAttribute("#cdLprAf", "aria-checked"), "false", "Auto-fix is off until turned on");
    await shot(p, "gh-auto-1210-pr-row.png");
    assert.deepEqual(opened, ["https://github.com/ana/shop/pull/12"]);
    // GitHub newer: Pull.
    await p.evaluate(() => { window.__gh = { ...window.__gh, ahead: 0, dirty: 0, behind: 2 }; });
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.waitForSelector("#cdGhBehind", { timeout: 10000 });
    assert.equal((await p.textContent("#cdGhBehind")).trim(), "GitHub has newer changes");
    await shot(p, "4-newer.png");
    await p.click('#cdLprGh [data-lpr="pull"]');
    await p.waitForSelector("#cdGhClean", { timeout: 10000 });
    assert.ok(await p.evaluate(() => window.__calls.some((c) => c[0] === "/git/pull")));
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
