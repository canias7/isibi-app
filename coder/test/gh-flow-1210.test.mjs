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

// (Since 2026-12-21, the owner's "B": a plain push asks only while the Permissions page's git push row is on Ask, its default;
// push-row-1221.test.mjs. A pull request still always asks.)
test("GF2 the AI's push and pull request ask: aiPushWhy, wired before the checker for local chats, Auto too", () => {
  for (const c of ["git push", "git push -u origin HEAD", "cd x && git -C sub push origin main", "git -c a=b push", "gh pr create --title x", "npm test; gh  pr create"]) assert.ok(G.aiPushWhy(c), c);
  for (const c of ["git status", "git log --grep push", "git stash push -m x", "gh pr view 3", "echo pushed", "npm run push-docs"]) assert.equal(G.aiPushWhy(c), "", c);
  const at = AGENT.indexOf("if (ask && ask.allow.every((a) => ownerSaid(convo, a))) ask = null;");
  const wire = AGENT.indexOf("if (!ask && onLocal && !c.rerun && !(plainGitPush(command) && pushRowOf(c.ps ? \"PowerShell\" : \"Bash\") === \"allow\")) { const pw = aiPushWhy(command, ");
  const checker = AGENT.indexOf("let wantsCheck = !c.rerun && !!checker");
  assert.ok(at > 0 && wire > at && checker > wire, "after the owner's-words skip (so it can't be skipped), before the checker (so Auto asks)");
  assert.match(AGENT, /import \{ aiPushWhy[^}]*\} from "\.\/local-git\.mjs";/);
  // (An ask goes to the card in every mode, and its card has no "don't ask again": `once` holds for every ask.)
  assert.match(AGENT, /const once = !!\(rmWhy \|\| ask \|\|/);
});

test("GF8 the page: no reference app's names in the new words", () => {
  const a = PAGE.indexOf("  // WHAT TO WORK ON (2026-12-10"), b = PAGE.indexOf("  // THE BRANCH STEP (2026-12-11;");
  const c = PAGE.indexOf("  // (NO GITHUB BUTTONS ON THE CARD, owner 2026-12-11"), e = PAGE.indexOf("  function lprDiffLines");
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

test("GF9 browser: what to work on: the repositories as rows with a search box, and the folder box beside the GitHub tab", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    assert.equal(await p.$("[data-nl-side]"), null, "no Folder | GitHub switch");
    assert.equal(await p.$("#cdNlCard"), null, "no Choose a folder to work in");
    assert.equal(await p.$("#cdNlAddRepo"), null, "no + Repository (owner, 2026-12-11: one chat, one repository)");
    await p.waitForSelector("#cdNlRepoQ");
    assert.equal(await p.textContent(".cd-nl-ptitle"), "What do you want to work on?");
    assert.deepEqual(await p.$$eval("[data-clone]", (b) => b.map((x) => x.dataset.clone)), REPOS);
    // (2026-12-11: the folder is a small box beside the GitHub repository tab.)
    assert.equal(await p.getAttribute("#cdNlOpenFolder", "aria-label"), "Open a folder on this computer");
    assert.equal(await p.$("#cdNlNoFolder"), null, "no No folder button (owner, 2026-12-10)");
    await shot(p, "picker1-connected.png");
    await p.fill("#cdNlRepoQ", "bl");
    await p.waitForFunction(() => document.querySelectorAll("[data-clone]").length === 1);
    assert.equal(await p.$eval("#cdNlRepoQ", (x) => x === document.activeElement), true, "typing keeps the box");
    await p.fill("#cdNlRepoQ", "");
    await p.click('[data-clone="ana/shop"]');
    // (Owner, 2026-12-12: the pick closes the list and shows "owner/repo · branch"; nothing is cloned yet.)
    await p.waitForSelector("#cdNlGhPicked");
    assert.match(await p.textContent("#cdNlGhPicked"), /ana\/shop/);
    assert.equal(await p.$("#cdNlAddRepo"), null, "no + Repository in a GitHub chat either");
    await shot(p, "picker1-chosen.png");
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => /nlSide/.test(k)).length), 0, "nothing remembered");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GF10 browser: not connected, the Connect GitHub card takes the list's place; folders still work", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { connected: false });
    await p.waitForSelector("#cdNlGhCard #cdNlGhOff");
    assert.equal(await p.$("#cdNlGhConnect"), null);
    assert.equal((await p.textContent("#cdNlGhOff")).trim(), "Connect GitHub");
    assert.equal(await p.$("[data-clone]"), null);
    assert.ok(await p.$("#cdNlOpenFolder"));
    await shot(p, "picker1-not-connected.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GF11 browser: no repository line, Push, Create PR, Pull or GitHub row on the card (owner, 2026-12-11)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, ctx, errors } = await site(browser);
    await p.waitForSelector('[data-clone="ana/shop"]');
    await p.click('[data-clone="ana/shop"]');
    await p.waitForFunction(() => /ana\/shop/.test((document.querySelector("#cdNlGhPicked") || {}).textContent || ""));
    await p.fill("#cdNlIn", "Fix the thing"); await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn"), null, { timeout: 15000 });
    assert.equal(await p.$("#cdNlPick"), null, "the list goes once the chat starts");
    assert.equal(await p.$("#cdGhLine"), null, "a folder chat: no repository line (2026-12-24)");
    assert.equal(await p.$('.cd-head .cd-repo-bar[data-kind="github"]'), null);
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/git/changes"), null, { timeout: 15000 });
    await p.evaluate(() => { window.__gh = { ...window.__gh, ahead: 1, behind: 2 }; });
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.waitForTimeout(800);
    for (const sel of ["#cdLprGh", "#cdGhAhead", "#cdGhBehind", "#cdGhClean", "#cdLprPr", "#cdLprAf", '[data-lpr="push"]', '[data-lpr="pr"]', '[data-lpr="pull"]', ".cd-pr"]) assert.equal(await p.$(sel), null, sel);
    assert.ok(!(await p.evaluate(() => window.__calls.some((c) => ["/git/push", "/git/pull", "/git/pr"].includes(c[0])))));
    await shot(p, "3-changes-card.png");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
