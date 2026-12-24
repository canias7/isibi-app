// WHAT THE PAGE SHOWS FOR THE GITHUB TOOLS AND WORKTREES, in a real browser (2026-12-22; docs/tool-by-tool.md, section 18): the events
// below are the runner's own, as github-ai-live.mjs saw them (paths and ids shortened). Each step by its GitHub name, a failed one
// marked, the findings card, a worktree's steps, and the keep-or-remove question once answered. GITHUBPAGE_SHOT=<file.png>: a picture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PUB = fileURLToPath(new URL("../public/", import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const at = Date.now();
let n = 0;
const step = (tool, verb, command, code, output, label) => { const id = "k" + (++n); return [{ type: "bash", id, tool, verb, command, at }, { type: "result", id, code, output, ...(label ? { label } : {}), at }]; };
const EVENTS = [
  { type: "user", text: "Push this, open a pull request and read its comments", at },
  ...step("push_branch", "Push", "git push (the chat's branch)", 0, "pushed to GitHub now (commit ec3aec2)."),
  ...step("pull_request", "Create pull request", "pull request #7 into main from coder/c1 · git push (coder/c1)", 0, "Draft pull request #7 opened into main from coder/c1: https://github.com/ana/shop/pull/7"),
  ...step("pull", "Pull", "git pull (this branch)", 1, "error: origin/main and this copy changed the same lines, so the merge was undone and nothing changed. Tell the owner."),
  ...step("pr_read", "Read", "pull request 7", 0, "Pull request #7 in ana/shop: Add totals (open, by @ana)"),
  ...step("pr_update", "Comment on", "pull request 7", 0, "Commented on pull request #7: https://github.com/ana/shop/pull/7#issuecomment-1001"),
  ...step("pr_comments", "Post", "2 review comments on pull request 7", 0, "Review posted on pull request #7"),
  ...step("auto_fix", "Turn on", "Auto-fix on for pull request 7", 0, "Auto-fix is on for pull request #7"),
  ...step("review", "Reviewed", "pull request 7", 0, "Pull request #7 in ana/shop: Add totals"),
  { type: "findings", at, text: "", findings: [{ file: "src/a.js", line: 2, severity: "important", summary: "Off by one", failure_scenario: "n = 0 → crash" }] },
  ...step("worktree", "Entered a worktree", "c1", 0, "Created worktree at /work/app/.coder/worktrees/c1 on branch worktree-c1.", "Created worktree c1"),
  { type: "bash", id: "kx", tool: "worktree", verb: "Exit and remove the worktree", command: "remove", at },
  { type: "permission", pid: "p2", tool: "exit_worktree", hookTool: "ExitWorktree", id: "kx", keepRemove: true, what: "Remove the worktree at /work/app/.coder/worktrees/c1 and its branch worktree-c1", why: "It has 1 uncommitted file and 1 commit not pushed or not on the original branch, which would be lost.", path: "/work/app/.coder/worktrees/c1", branch: "worktree-c1", files: ["new.txt"], commits: ["1a2b3c4 own work"], at },
  { type: "permanswer", pid: "p2", choice: "no", at },
  { type: "result", id: "kx", code: 0, output: "The owner chose to keep the worktree. Exited the worktree.", label: "Left the worktree (kept)", at },
  { type: "answer", text: "Done.", at },
];

test("GP1 the page: each GitHub step by its name, a failed one marked, the findings card, the worktree's steps; no Claude Code names", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test";
  const project = { id: "c1", title: "Totals", where: "local", kind: "github", folder: "/work/app", cwd: "/work/app", status: "idle", mode: "default", turn: 1, at };
  const answers = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { ok: true, project, events: EVENTS, messages: [] }, "GET /api/coder/settings": { prefs: {} } };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 1000 }, serviceWorkers: "block" })).newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
    await page.route(ORIGIN + "/**", (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(answers[route.request().method() + " " + u.pathname] || {}) });
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.goto(ORIGIN + "/#/coder/c1", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.CoderView && window.CoderView._state.projects); await page.evaluate(() => window.CoderView.split.open("c1")); // (a browser does not list a local chat: 2026-12-24)
    await page.locator(".cd-findings").waitFor({ timeout: 15000 });
    // (Steps are grouped, a failed one counted in the group's line; the group opened with a click.)
    const group = page.getByText(/Did .*1 failed/).first();
    await group.click();
    await page.getByText("Push branch").first().waitFor({ timeout: 5000 });
    const text = await page.locator("body").innerText();
    if (process.env.GITHUBPAGE_SHOT) await page.screenshot({ path: process.env.GITHUBPAGE_SHOT, fullPage: true });
    for (const w of ["Push branch", "Create pull request", "Pull from GitHub", "Read pull request", "Update pull request", "Post review comments", "Auto-fix", "Review"]) assert.ok(text.includes(w), w + " is not on the page: " + text.slice(0, 1500));
    assert.match(text, /Off by one/);
    assert.match(text, /worktree/i);
    assert.doesNotMatch(text, /mcp__|EnterWorktree|ExitWorktree|ReportFindings/, "no code names");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GP2 auto-fix's 2-minute timer: the page looks by itself, and sends the fix into the open chat once", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", CID = "0123456789abcdef0123456789abcdef", FOLDER = "/work/app";
  const project = { id: "local-af1", title: "Totals", name: "app", where: "local", kind: "github", computer: "vm", computerId: CID, folder: FOLDER, cwd: FOLDER, status: "idle", mode: "default", turn: 1, at, pr: 7 };
  const FIX = "AUTO-FIX for pull request #7: the check test failed.";
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  // (The desktop app's bridge stood in for: it only writes down the turns it is asked to run.)
  const bridge = `(() => { window.__turns = []; window.__auto = []; let ev = [];
    window.gofartherDesktop = { local: {
      info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'app', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { const p = q.path.split('?')[0];
        if (p === '/turn') { window.__turns.push(q.body.text); window.__auto.push(q.body.auto === true); ev = [{ type: 'user', text: q.body.text, at: Date.now() }, { type: 'done', text: 'Fixed.', at: Date.now() }]; return { status: 200, body: { ok: true } }; }
        if (p === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } }; }
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;
  let polls = 0;
  const api = (m, p) => {
    if (p === "/api/coder/gh-auto") return { ok: true, chats: { "local-af1": { poll: true, autofix: true, pr: 7 } }, autofix: {}, review: {}, commands: [] };
    if (m === "POST" && p === "/api/coder/gh-auto/poll") { polls++; return { ok: true, ...(polls === 1 ? { text: FIX } : {}) }; }
    if (p === "/api/coder/github") return { connected: true, login: "ana" };
    if (p === "/api/coder/projects") return { projects: [project] };
    if (p === "/api/coder/projects/local-af1") return { ok: true, project, events: [], messages: [] };
    if (p === "/api/coder/projects/local-af1/local-setup") return { ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" };
    if (p === "/api/coder/projects/local-af1/local-save") return { ok: true, project };
    if (p === "/api/coder/settings") return { prefs: {} };
    return {};
  };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: "block" });
    await ctx.addInitScript(bridge);
    const page = await ctx.newPage();
    await page.clock.install();
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
    await page.route(ORIGIN + "/**", (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname)) });
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.goto(ORIGIN + "/#/coder/local-af1", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await page.clock.runFor(2000);
    await page.clock.runFor(100_000);
    assert.equal(polls, 0, "nothing is looked at before the two minutes are up");
    await page.clock.runFor(25_000);
    await page.waitForFunction(() => window.__turns.length > 0, null, { timeout: 15000, polling: 200 }).catch(() => {});
    assert.equal(polls, 1, "one look, by the timer alone");
    assert.deepEqual(await page.evaluate(() => window.__turns), [FIX], "the fix was sent into the chat as a turn");
    assert.deepEqual(await page.evaluate(() => window.__auto), [true], "told as a turn nobody typed: a pull request in it opens as a draft");
    await page.clock.runFor(120_000);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(polls, 2, "it looks again two minutes later");
    assert.deepEqual(await page.evaluate(() => window.__turns), [FIX], "with nothing new, nothing is sent");
  } finally { await browser.close(); }
});
