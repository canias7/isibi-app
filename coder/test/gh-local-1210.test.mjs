// A GITHUB REPOSITORY FOR A LOCAL CHAT (2026-12-10; owner: "just like we had it, but instead of Cloud, Local"). The new
// local chat's folder menu offers the repositories GitHub lets Coder use; picking one has the desktop app clone it into
// ~/.coder/repos/<owner>__<repo> (or bring its copy up to date, never throwing local changes away), trust it, and the chat
// starts there. Private repositories use this computer's own git sign-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync, statSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
const require = createRequire(import.meta.url);
const { makeFolders, repoName } = require("../desktop/folders.js");

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const FOLDERS = readFileSync(new URL("../desktop/folders.js", import.meta.url), "utf8");
const G = (args, cwd) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "init.defaultBranch=main", ...args], { cwd, stdio: "pipe" }).toString();

test("GL1 repository names: only owner/repo as GitHub allows them", () => {
  assert.equal(repoName("ana/shop"), "ana/shop");
  assert.equal(repoName("Ana-1/my_shop.v2"), "Ana-1/my_shop.v2");
  assert.equal(repoName("ana/shop.git"), "ana/shop");
  for (const bad of ["", "ana", "ana/", "/shop", "../x", "ana/..", "ana/.", "ana/a..b", "-ana/shop", "ana/-x", "ana/.hidden", "ana/shop/x", "ana\\shop", "ana/sh op", "ana/shop;rm", "a_b/shop", "https://github.com/ana/shop", null, 5, "a".repeat(40) + "/x", "ana/" + "x".repeat(101)])
    assert.equal(repoName(bad), "", String(bad));
});

function setup() {
  const home = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-gl-")));
  const origin = path.join(home, "origin.git"), work = path.join(home, "work");
  G(["init", "--bare", origin], home); G(["clone", origin, work], home);
  writeFileSync(path.join(work, "a.txt"), "1\n"); G(["add", "."], work); G(["commit", "-m", "one"], work); G(["push", "origin", "HEAD:main"], work);
  const f = makeFolders({ file: path.join(home, "app", "local-folders.json"), home, remote: () => origin });
  return { home, origin, work, f };
}

test("GL2 clone: into ~/.coder/repos/<owner>__<repo>, trusted, on the list; a bad name clones nothing", async () => {
  const { home, f } = setup();
  try {
    const r = await f.clone("ana/shop");
    assert.equal(r.path, path.join(home, ".coder", "repos", "ana__shop"));
    assert.equal(r.trusted, true); assert.equal(r.repo, "ana/shop");
    assert.equal(readFileSync(path.join(r.path, "a.txt"), "utf8"), "1\n");
    assert.equal(f.isTrusted(r.path), true);
    assert.ok(f.recent().some((x) => x.path === r.path));
    const bad = await f.clone("../etc");
    assert.ok(bad.error); assert.equal(existsSync(path.join(home, ".coder", "repos", "..__etc")), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("GL3 already there: fetched and fast-forwarded; local changes are never thrown away", async () => {
  const { home, work, f } = setup();
  try {
    const r = await f.clone("ana/shop");
    writeFileSync(path.join(work, "a.txt"), "2\n"); G(["commit", "-am", "two"], work); G(["push", "origin", "HEAD:main"], work);
    const r2 = await f.clone("ana/shop");
    assert.equal(r2.path, r.path); assert.equal(r2.note, undefined);
    assert.equal(readFileSync(path.join(r.path, "a.txt"), "utf8"), "2\n");
    // A local edit that conflicts: the pull refuses, the edit stays.
    writeFileSync(path.join(r.path, "a.txt"), "mine\n");
    writeFileSync(path.join(work, "a.txt"), "3\n"); G(["commit", "-am", "three"], work); G(["push", "origin", "HEAD:main"], work);
    const r3 = await f.clone("ana/shop");
    assert.equal(r3.path, r.path); assert.ok(r3.note);
    assert.equal(readFileSync(path.join(r.path, "a.txt"), "utf8"), "mine\n");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("GL4 a folder of that name that isn't a git copy is left alone; a failed clone leaves nothing", async () => {
  const { home, f } = setup();
  try {
    const p = path.join(home, ".coder", "repos", "ana__notes");
    mkdirSync(p, { recursive: true }); writeFileSync(path.join(p, "keep.txt"), "x");
    assert.ok((await f.clone("ana/notes")).error);
    assert.equal(readFileSync(path.join(p, "keep.txt"), "utf8"), "x");
    const g = makeFolders({ file: path.join(home, "app2.json"), home, remote: () => path.join(home, "nothing.git") });
    assert.ok((await g.clone("ana/gone")).error);
    assert.equal(existsSync(path.join(home, ".coder", "repos", "ana__gone")), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("GL5 wiring: local:clone in the app and preload; the page offers it only when the app can clone", () => {
  // (2026-12-10, gh-auto-1210: a pull request's branch may be named too, for @coder.)
  // (2026-12-10, gh-clone-token-1210: with the page's sign-in, so the app asks for a GitHub token for the clone itself.)
  assert.match(MAIN, /ipcMain\.handle\("local:clone", allowed\(\(r, br, a\) => fold\(\)\.clone\(String\(r \|\| ""\), String\(br \|\| ""\), \{ auth: /);
  assert.match(PRELOAD, /clone: \(repo, branch, a\) => ipcRenderer\.invoke\("local:clone", String\(repo \|\| ""\), String\(branch \|\| ""\), \{ token: /);
  assert.match(PAGE, /typeof DESKTOP_LOCAL\.clone === 'function'/);
  // (2026-12-10, option E: the repositories as rows in the middle of the new chat, then the folder and No folder; no switch.)
  assert.match(PAGE, /'data-clone="' \+ esc\(x\.repo\)/);
  assert.doesNotMatch(PAGE, /data-nl-side/);
  assert.match(FOLDERS, /GIT_TERMINAL_PROMPT: "0"/);
  assert.match(PAGE, /const NL_EXTRA_MAX = 3;/);
  const a = PAGE.indexOf("await nlAttachExtra();"), b = PAGE.indexOf("return send(text);", a);
  assert.ok(a > 0 && b > a, "extra folders are added before the first message is sent");
  assert.match(FOLDERS, /"https:\/\/github\.com\/" \+ repo \+ "\.git"/);
});

// ── IN CHROMIUM: folder menu, GitHub repository…, pick one, type a message, the chat starts in the copy ────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SCR = "/Users/ana/.coder/repos/ana__shop";
const BRIDGE = `(() => { window.__calls = []; let ev = [];
  const copy = { path: '${SCR}', label: '~/.coder/repos/ana__shop', name: 'ana__shop', trusted: true };
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }),
    recent: async () => (window.__calls.some((c) => c[0] === 'clone') ? [copy] : []),
    choose: async () => null, trust: async () => true, forget: async () => true,
    scratch: async () => { window.__calls.push(['scratch']); return null; },
    clone: async (r) => { window.__calls.push(['clone', r]); return r === 'ana/shop' ? { ...copy, repo: r } : { path: '/Users/ana/.coder/repos/' + r.replace('/', '__'), trusted: true, repo: r }; },
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0]]);
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { ev.push({ type: 'done', text: 'Hey!' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-gl1", name: "ana__shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SCR, mode: "default", turn: 0, at: Date.now(), status: "idle" };

test("GL6 GitHub repository… lists the repos, picking one clones it here and the chat starts in its copy", skip, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
    await ctx.addInitScript(BRIDGE);
    const errors = [], posted = [], perms = [];
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname.startsWith("/api/")) {
        if (m === "POST" && u.pathname === "/api/coder/projects") { posted.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, project: LOCAL }); }
        if (u.pathname === "/api/coder/projects/local-gl1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, title: "HEY", turn: 1 } });
        if (u.pathname === "/api/coder/projects/local-gl1") return j({ project: LOCAL, events: [], messages: [], queue: [] });
        if (/^\/api\/coder\/projects\/local-gl1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        if (u.pathname === "/api/coder/github") return j({ connected: true });
        if (u.pathname === "/api/coder/github/repos") return j({ repos: ["ana/shop", "ana/blog", "ana/api", "ana/web", "ana/docs"].map((repo) => ({ repo, branch: "main" })) });
        if (m === "POST" && u.pathname === "/api/coder/permissions") { perms.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, rules: { allow: [], ask: [], deny: [], dirs: [] } }); }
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
    await p.waitForSelector('[data-clone="ana/blog"]');
    await p.click('[data-clone="ana/shop"]');
    await p.waitForFunction(() => /ana\/shop/.test((document.querySelector("#cdNlFolder") || {}).textContent || ""), null, { timeout: 15000 });
    // + Repository: up to 3 more, as tags with ×.
    for (const r of ["ana/blog", "ana/api", "ana/web"]) { await p.click("#cdNlAddRepo"); await p.click('[data-extra="' + r + '"]'); await p.waitForSelector('[data-extra-tag="' + r + '"]'); }
    assert.equal(await p.$("#cdNlAddRepo"), null, "4 in all: no more");
    await p.click('[data-extra-x="ana/web"]');
    await p.waitForSelector("#cdNlAddRepo");
    assert.equal(await p.$('[data-extra-tag="ana/web"]'), null);
    await p.fill("#cdNlIn", "HEY");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start"), null, { timeout: 15000 });
    const calls = await p.evaluate(() => window.__calls);
    assert.deepEqual(calls.find((c) => c[0] === "clone"), ["clone", "ana/shop"]);
    assert.ok(!calls.some((c) => c[0] === "scratch"));
    assert.deepEqual(calls.find((c) => c[0] === "start"), ["start", "local-gl1", SCR]);
    assert.equal(posted[0].folder, SCR);
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"), null, { timeout: 15000 });
    assert.deepEqual(perms, ["ana__blog", "ana__api"].map((n) => ({ chat: "local-gl1", kind: "dirs", add: "/Users/ana/.coder/repos/" + n })), "each extra copy a working folder, before the first message");
    assert.equal(await p.$("#cdNlErr"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
