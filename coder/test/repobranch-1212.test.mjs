// THE NEW-CHAT REPOSITORY AND BRANCH PICK (owner, 2026-12-12): a repository click clones nothing and makes no chat; the same
// card shows its branches (default first, a search, back); a branch click closes the card and shows "owner/repo · branch";
// only sending clones that branch ("Cloning owner/repo…" as the first step) and makes the chat; the footer shows repo · branch.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("RB1 source: a branch pick only remembers; the send clones the picked branch", () => {
  assert.doesNotMatch(fn("nlBrPick"), /DESKTOP_LOCAL\.clone/);
  assert.doesNotMatch(fn("nlPickGh"), /clone\(/);
  assert.match(fn("nlSend"), /DESKTOP_LOCAL\.clone\(gh\.repo, gh\.branch && gh\.branch !== gh\.def \? gh\.branch : ''/);
  assert.ok(JS.includes("<span class=\"cd-sf-sh\">Cloning ' + esc(S.nlPending.cloning) + '</span> '"));
});

test("RB2 desktop: the branch handed to clone is the one the chat's copy starts from", async () => {
  const { makeFolders } = require("../desktop/folders.js");
  const made = [], tmp = (n) => { const d = realpathSync.native(mkdtempSync(join(tmpdir(), "rb-" + n + "-"))); made.push(d); return d; };
  const ENV = { ...process.env, GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@x.y", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@x.y", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" };
  const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  try {
    const bare = tmp("bare"), seed = tmp("seed"), home = tmp("home");
    git(bare, "init", "-q", "--bare", "-b", "main");
    git(seed, "init", "-q", "-b", "main"); writeFileSync(join(seed, "a.txt"), "main\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "m"); git(seed, "push", "-q", bare, "main");
    git(seed, "switch", "-q", "-c", "dev"); writeFileSync(join(seed, "a.txt"), "dev\n"); git(seed, "commit", "-qam", "d"); git(seed, "push", "-q", bare, "dev");
    const run = (args, cwd, extra) => new Promise((res, rej) => { try { res(execFileSync("git", args, { cwd, env: { ...ENV, ...(extra || {}) }, stdio: ["ignore", "pipe", "pipe"] }).toString()); } catch (e) { rej(e); } });
    const f = makeFolders({ file: join(home, "app", "f.json"), home, git: run, remote: () => bare });
    const b = await f.branches("ana/shop");
    assert.deepEqual(b.branches, ["main", "dev"]); assert.equal(b.defaultBranch, "main");
    const r = await f.clone("ana/shop", "dev");
    assert.equal(r.branch, "dev"); assert.equal(readFileSync(join(r.path, "a.txt"), "utf8"), "dev\n");
    const d = await f.clone("ana/shop", "");
    assert.equal(d.branch, "main"); assert.equal(readFileSync(join(d.path, "a.txt"), "utf8"), "main\n");
  } finally { for (const d of made) rmSync(d, { recursive: true, force: true }); }
});

// ── In Chromium ──
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.REPOBRANCH_SHOT || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const WT = "/home/ana/.coder/worktrees/ana__shop/2026-12-12-abcd";
const DESK = "window.__clones = []; window.__cloneGo = null; window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '" + CID + "', platform: 'linux', signedIn: true }), recent: async () => [], " +
  "branches: async () => ({ branches: ['main', 'dev', 'feature/login', 'fix-typo'], defaultBranch: 'main' }), " +
  "clone: (r, br) => { window.__clones.push([r, br]); return new Promise((res) => { window.__cloneGo = () => res({ path: '" + WT + "', repo: r, branch: br || 'main', worktree: true }); }); }, " +
  "choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '" + CID + "' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), " +
  "call: async (o) => ({ status: 200, body: o && /changes/.test(o.path) ? { repo: true, gh: 'ana/shop', branch: 'dev', files: [] } : { ok: true } }), claimWorktree: async () => true } };";

test("RB3 browser: pick a repository, then a branch, then send", skip, async () => {
  const browser = await chromium.launch();
  const reqs = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light" });
    await ctx.addInitScript(DESK);
    let proj = null;
    await ctx.route("https://gofarther.test/**", async (route) => {
      const rq = route.request(), u = new URL(rq.url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        reqs.push(rq.method() + " " + u.pathname);
        const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
        if (u.pathname === "/api/coder/github") return j({ ok: true, connected: true, login: "ana" });
        if (u.pathname === "/api/coder/github/repos") return j({ repos: [{ repo: "ana/shop" }, { repo: "ana/blog" }] });
        if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
        if (u.pathname === "/api/coder/projects" && rq.method() === "POST") { const b = JSON.parse(rq.postData() || "{}"); proj = { id: "p1", where: "local", kind: b.kind, folder: b.folder, computer: "vm", computerId: CID, title: "" }; return j({ project: proj }); }
        if (u.pathname === "/api/coder/projects/p1") return j({ project: proj, events: [] });
        if (u.pathname === "/api/coder/projects") return j({ projects: proj ? [proj] : [] });
        return j({});
      }
      const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
    });
    await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    const p = await ctx.newPage();
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdNlRepoList .cd-nl-prow", { timeout: 15000 });
    const shot = async (n) => { if (SHOT) { mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, n) }); } };
    await shot("01-repo-list.png");
    const posts = () => reqs.filter((x) => x === "POST /api/coder/projects").length;

    // 1. A repository click: no clone, no chat; the same card shows the branches, the default first and marked.
    await p.click('[data-clone="ana/shop"]');
    await p.waitForSelector(".cd-nl-pcard #cdNlBr .cd-nl-br-row");
    assert.deepEqual(await p.evaluate(() => window.__clones), []);
    assert.equal(posts(), 0);
    const rows = await p.$$eval(".cd-nl-br-row", (xs) => xs.map((x) => x.textContent));
    assert.deepEqual(rows, ["maindefault", "dev", "feature/login", "fix-typo"]);
    assert.match(await p.textContent(".cd-nl-br-head"), /ana\/shop/);
    await shot("02-branch-step.png");
    // Search filters; back returns to the repositories.
    await p.fill("#cdNlBrQ", "fix");
    await p.waitForFunction(() => document.querySelectorAll(".cd-nl-br-row").length === 1);
    assert.equal(await p.textContent(".cd-nl-br-row"), "fix-typo");
    await p.click("#cdNlBrBack");
    await p.waitForSelector("#cdNlRepoList");
    await p.click('[data-clone="ana/shop"]');
    await p.waitForSelector('.cd-nl-br-row[data-nl-br="dev"]');

    // 2. A branch click closes the card and shows the summary; still nothing cloned.
    await p.click('.cd-nl-br-row[data-nl-br="dev"]');
    await p.waitForSelector("#cdNlGhPicked");
    assert.equal(await p.$(".cd-nl-pcard"), null);
    assert.match(await p.textContent("#cdNlGhPicked"), /ana\/shop·dev/);
    assert.deepEqual(await p.evaluate(() => window.__clones), []);
    assert.equal(posts(), 0);
    await shot("03-picked-summary.png");

    // 3. Send: the clone of dev starts, "Cloning ana/shop…" shows; the chat is made once it is there.
    await p.fill("#cdNlIn", "Fix the login page");
    await p.click("#cdNlForm .cd-send");
    await p.waitForSelector("#cdNlCloning");
    assert.match(await p.textContent("#cdNlCloning"), /Cloning ana\/shop \d+s/);
    assert.deepEqual(await p.evaluate(() => window.__clones), [["ana/shop", "dev"]]);
    assert.equal(posts(), 0, "no chat before the clone is there");
    await shot("04-sent-cloning.png");
    await p.evaluate(() => window.__cloneGo());
    await p.waitForFunction(() => !document.querySelector("#cdNlCloning"));
    await p.waitForFunction(() => window.location.pathname.includes("p1") || !!document.querySelector("#cdGhLine"), null, { timeout: 10000 });
    assert.equal(posts(), 1);
    // 4. The chat's footer: repository and branch under the box.
    await p.waitForSelector("#cdGhLine", { timeout: 10000 });
    // (The chat's own branch, coder/<chat>, from the start: livefix3-1212.)
    assert.match(await p.textContent("#cdGhLine"), /ana\/shop.*coder\/p1/);
    await shot("05-chat-footer.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RB4 the chat is made with the cloned worktree and kind github", () => {
  assert.match(JS, /kind: L\.pickRepo \? 'github' : 'folder'/);
  assert.match(fn("nlSend"), /S\.local\.pick = f\.path; S\.local\.pickRepo = gh\.repo; S\.local\.pickBranch = f\.branch \|\| gh\.branch;/);
});
