// A LOCAL CHAT'S CHANGES CARD, DIFF WITH COMMENTS, CREATE PR AND THE PULL REQUEST'S CHECKS (2026-12-02, the owner's mockups
// pr-mock 1-4): with the person's own git and `gh` on their computer (container/local-git.mjs), never Coder's GitHub key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as G from "../container/local-git.mjs";
import * as RUN from "../container/coder-local.mjs";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

const here = new URL(".", import.meta.url).pathname;
const require = createRequire(import.meta.url);
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" });

function repo() {
  const d = mkdtempSync(join(tmpdir(), "lpr-"));
  const remote = join(d, "remote.git"), w = join(d, "work");
  git(d, "init", "-q", "--bare", "-b", "main", remote);
  git(d, "init", "-q", "-b", "main", w);
  git(w, "config", "user.email", "t@example.com"); git(w, "config", "user.name", "T");
  writeFileSync(join(w, "a.js"), "one\ntwo\nthree\n");
  git(w, "add", "-A"); git(w, "commit", "-qm", "first");
  git(w, "remote", "add", "origin", remote); git(w, "push", "-q", "-u", "origin", "main");
  return { d, w, remote };
}
// A stand-in `gh` on PATH: logs its arguments; `auth status` fails when GH_FAKE_OUT is set.
function fakeGh(d, { signedIn = true } = {}) {
  const bin = join(d, "bin"); mkdirSync(bin, { recursive: true });
  const log = join(d, "gh.log");
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho \"$*\" >> " + JSON.stringify(log) + "\n" +
    "case \"$1 $2\" in\n" +
    "  \"--version \") echo 'gh version 2.0' ;;\n" +
    "  \"auth status\") " + (signedIn ? "exit 0" : "echo 'not logged in' >&2; exit 1") + " ;;\n" +
    "  \"pr create\") echo 'https://github.com/me/app/pull/42' ;;\n" +
    "  \"pr view\") echo '{\"url\":\"https://github.com/me/app/pull/42\",\"state\":\"OPEN\",\"number\":42,\"title\":\"Fix login redirect\",\"autoMergeRequest\":null,\"statusCheckRollup\":[{\"name\":\"test\",\"status\":\"COMPLETED\",\"conclusion\":\"SUCCESS\"},{\"name\":\"lint\",\"status\":\"COMPLETED\",\"conclusion\":\"FAILURE\"},{\"name\":\"build\",\"status\":\"IN_PROGRESS\",\"conclusion\":\"\"}]}' ;;\n" +
    "  \"pr merge\") exit 0 ;;\n" +
    "  \"api user\") echo 'ana' ;;\n" +
    "  \"api repos/{owner}/{repo}/pulls/42/comments\") echo '[{\"id\":7,\"user\":{\"login\":\"bo\"},\"author_association\":\"COLLABORATOR\",\"body\":\"Rename this.\",\"path\":\"a.js\",\"line\":2,\"created_at\":\"2026-12-02T10:00:00Z\"}]' ;;\n" +
    "esac\n");
  chmodSync(join(bin, "gh"), 0o755);
  return { env: { ...process.env, PATH: bin + ":" + process.env.PATH }, log };
}
// (A PATH with git and no gh: build servers keep gh in /usr/bin, beside git.)
const noGhEnv = () => { const dir = mkdtempSync(join(tmpdir(), "nogh-")); const git = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim(); symlinkSync(git, join(dir, "git")); return { ...process.env, PATH: dir }; };

test("the Changes card counts tracked and untracked files from git diff --numstat", async () => {
  const { d, w } = repo();
  try {
    writeFileSync(join(w, "a.js"), "one\nTWO\nthree\nfour\n");
    writeFileSync(join(w, "new.txt"), "x\ny\n");
    const r = await G.localGit("/git/changes", null, { cwd: w, env: noGhEnv() });
    assert.equal(r.status, 200);
    assert.equal(r.body.repo, true);
    assert.equal(r.body.branch, "main");
    assert.deepEqual(r.body.files, [{ path: "a.js", add: 2, del: 1 }, { path: "new.txt", add: 2, del: 0, untracked: true }]);
    assert.equal(r.body.add, 4); assert.equal(r.body.del, 1);
    const df = await G.localGit("/git/diff", null, { cwd: w, env: noGhEnv() });
    assert.equal(df.body.files.length, 2);
    assert.match(df.body.files[0].patch, /^-two$/m); assert.match(df.body.files[0].patch, /^\+TWO$/m);
    assert.match(df.body.files[1].patch, /^\+x$/m);
    const not = await G.localGit("/git/changes", null, { cwd: d, env: noGhEnv() });
    assert.equal(not.body.repo, false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Create PR without gh asks to install it; signed out asks for gh auth login", async () => {
  const { d, w } = repo();
  try {
    writeFileSync(join(w, "a.js"), "changed\n");
    const r = await G.localGit("/git/pr", { title: "x" }, { cwd: w, env: noGhEnv() });
    assert.deepEqual(r.body, { ok: false, need: "install" });
    const { env } = fakeGh(d, { signedIn: false });
    const s = await G.localGit("/git/pr", { title: "x" }, { cwd: w, env });
    assert.deepEqual(s.body, { ok: false, need: "signin" });
    assert.equal(git(w, "rev-parse", "--abbrev-ref", "HEAD").trim(), "main", "nothing was done");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Create PR: a branch off the default one, a commit, git push -u, gh pr create --fill; then its status and merge", async () => {
  const { d, w, remote } = repo();
  try {
    writeFileSync(join(w, "a.js"), "one\ntwo!\nthree\n");
    writeFileSync(join(w, "b.js"), "new\n");
    const { env, log } = fakeGh(d);
    const r = await G.localGit("/git/pr", { title: "Fix login redirect" }, { cwd: w, env });
    assert.deepEqual(r.body, { ok: true, branch: "fix-login-redirect", url: "https://github.com/me/app/pull/42" });
    assert.equal(git(w, "rev-parse", "--abbrev-ref", "HEAD").trim(), "fix-login-redirect");
    assert.equal(git(w, "log", "-1", "--format=%s").trim(), "Fix login redirect");
    assert.equal(git(w, "status", "--porcelain").trim(), "");
    assert.match(git(remote, "branch"), /fix-login-redirect/);
    assert.match(readFileSync(log, "utf8"), /^pr create --fill$/m);
    const st = await G.localGit("/git/prstatus", null, { cwd: w, env });
    assert.equal(st.body.pr.number, 42); assert.equal(st.body.pr.state, "OPEN");
    assert.deepEqual(st.body.pr.checks, { total: 3, passed: 1, failed: 1, pending: 1, failing: ["lint"] });
    assert.equal(st.body.pr.feedback, undefined, "review comments only while Auto-fix is on");
    assert.doesNotMatch(readFileSync(log, "utf8"), /^api /m);
    const fb = await G.localGit("/git/prstatus", { feedback: true }, { cwd: w, env });
    assert.deepEqual(fb.body.pr.feedback.map((c) => [c.id, c.author, c.path, c.line, c.body]), [["l:7", "bo", "a.js", 2, "Rename this."]]);
    assert.match(readFileSync(log, "utf8"), /^pr view --json url,state,number,title,headRefOid,statusCheckRollup,autoMergeRequest,comments,reviews$/m);
    const m = await G.localGit("/git/merge", {}, { cwd: w, env });
    assert.equal(m.body.ok, true);
    assert.match(readFileSync(log, "utf8"), /^pr merge --auto --squash$/m);
    // On a branch already: no new branch.
    writeFileSync(join(w, "c.js"), "c\n");
    const again = await G.localGit("/git/pr", { title: "More" }, { cwd: w, env });
    assert.equal(again.body.branch, "fix-login-redirect");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("helpers: numstat, checks, branch names", () => {
  assert.deepEqual(G.parseNumstat("3\t1\tx.js\n-\t-\timg.png\n"), [{ path: "x.js", add: 3, del: 1 }, { path: "img.png", add: 0, del: 0 }]);
  assert.equal(G.branchName("Fix the login: redirect!"), "fix-the-login-redirect");
  assert.equal(G.branchName(""), "coder-changes");
  assert.deepEqual(G.sumChecks([]), { total: 0, passed: 0, failed: 0, pending: 0, failing: [] });
});

test("Auto-fix's review comments: someone else's, by the owner, a member, a collaborator or a GitHub App; never the person's own", () => {
  const F = G.reviewFeedback({
    me: "ana",
    comments: [
      { id: "c1", author: { login: "ana" }, authorAssociation: "OWNER", body: "my own note", createdAt: "2026-12-02T01:00:00Z" },
      { id: "c2", author: { login: "bo" }, authorAssociation: "MEMBER", body: "Please add a test.", createdAt: "2026-12-02T03:00:00Z" },
      { id: "c3", author: { login: "rando" }, authorAssociation: "NONE", body: "drive-by", createdAt: "2026-12-02T02:00:00Z" },
      { id: "c4", author: { login: "ci-helper[bot]" }, authorAssociation: "NONE", body: "Coverage dropped.", createdAt: "2026-12-02T02:30:00Z" },
    ],
    reviews: [{ id: "r1", author: { login: "cy" }, authorAssociation: "COLLABORATOR", body: "", state: "APPROVED" }, { id: "r2", author: { login: "cy" }, authorAssociation: "OWNER", body: "Split this up.", submittedAt: "2026-12-02T04:00:00Z" }],
    inline: [{ id: 9, user: { login: "dee", type: "User" }, author_association: "CONTRIBUTOR", body: "nit", path: "x.js", line: 3 }],
  });
  assert.deepEqual(F.map((c) => c.id), ["c:c4", "c:c2", "r:r2"]);
  assert.deepEqual(G.reviewFeedback(), []);
});

test("the git paths are allowed by the runner and the desktop app, and nothing else new", async () => {
  for (const p of G.GIT_PATHS) assert.ok(RUN.LOCAL_PATHS.has(p), p);
  const { PATHS } = require("../desktop/local.js");
  for (const p of G.GIT_PATHS) assert.ok(PATHS.has(p), p);
  assert.equal(PATHS.size, RUN.LOCAL_PATHS.size);
  const src = readFileSync(join(here, "../container/coder-local.mjs"), "utf8");
  assert.match(src, /if \(GIT_PATHS\.includes\(p\)\) return localGit\(p, body, \{ cwd: real, env: cmdEnv \}\);/);
  // Never Coder's own GitHub key: the module reaches no server.
  const g = readFileSync(join(here, "../container/local-git.mjs"), "utf8");
  assert.doesNotMatch(g, /fetch\(|GITHUB_TOKEN|installation/);
});

test("the page: the card in the details panel, the diff with comments, the gh card and the ⋮ menu", () => {
  const js = readFileSync(join(here, "../public/coder.js"), "utf8");
  const css = readFileSync(join(here, "../public/coder.css"), "utf8");
  // (2026-12-02: the card is in the session details panel, not under the answer.)
  assert.match(js, /'<div class="cd-thread">' \+ stepsHTML\(\) \+ '<\/div>'/);
  assert.match(js, /: lprPanelHTML\(\);/);
  assert.match(js, /<aside class="cd-rpanel cd-rp-local" aria-label="Session details">/);
  assert.match(js, /devSet\('coder\.lprAutofix:' \+ id, JSON\.stringify\(v\)\)/);
  assert.match(js, /if \(af\.on\) lprRefresh\(\); else clearTimeout\(S\.lprTimer\);/);
  assert.match(js, /await localRunner\(p\);\n        \[c, s\] = await ask\(\);/);
  assert.match(js, /lprDiffHTML\(\) \+ lprGhHTML\(\)/);
  assert.match(js, /localCall\('GET', '\/git\/changes'\)/);
  assert.match(js, /localCall\('POST', '\/git\/pr'/);
  assert.match(js, /localCall\('POST', '\/git\/merge'/);
  assert.match(js, /if \(e\.metaKey \|\| e\.ctrlKey\) return lprSendComments\(\);/);
  assert.match(js, /Install the GitHub command-line tool/);
  assert.match(js, /https:\/\/cli\.github\.com/);
  assert.match(js, /gh auth login/);
  assert.match(js, /Auto-fix<small>Fix failing checks and new review comments/); assert.match(js, /Merge when ready<small>Squash merge once checks pass/);
  assert.match(js, /startBgWatch\(\); lprRefresh\(\);/);
  for (const c of ["#gfApp .cd-rp-ch .cd-lpr {", "#gfApp .cd-lpr-ons {", "#gfApp .cd-lpr {", "#gfApp .cd-lpr-diff {", "#gfApp .cd-lpr-over {", "#gfApp .cd-lpr-menu {"]) assert.ok(css.includes(c), c);
});

// ── In Chromium, the desktop bridge stubbed (the runner's answers as local-git.mjs gives them) ────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const NEW = "/Users/ana/code/my-app";
const PATCH = "diff --git a/src/auth/login.js b/src/auth/login.js\\n--- a/src/auth/login.js\\n+++ b/src/auth/login.js\\n@@ -38,7 +38,15 @@ export async function signIn(form) {\\n   const user = await checkPassword(form);\\n   setSession(user);\\n-  location.href = '/';\\n+  const next = new URL(location.href).searchParams.get('next');\\n+  location.href = safeNext(next) || '/';\\n+}\\n+\\n+function safeNext(p) {\\n+  if (!p || !p.startsWith('/') || p.startsWith('//')) return null;\\n+  return p;\\n+}\\n+\\n }\\n";
const BRIDGE = `(() => { const F = [];
  window.__calls = []; window.__pr = null; window.__prResult = { ok: false, need: 'install' }; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { const f = { path: '${NEW}', label: '${NEW}', name: 'my-app', trusted: false }; F.unshift(f); return { ...f }; },
    trust: async (p) => { const f = F.find((x) => x.path === p); if (f) f.trusted = true; return true; }, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push([p, o.body]);
      if (p === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (p === '/state' && window.__hold) return { status: 200, body: { running: true, events: [], next: 0 } };
      if (p === '/state') { ev.push({ type: 'text', text: 'Fixed. After signing in, the page now returns to the address in ?next=, and only when it is on your own site. I added a test for it.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (p === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', add: 12, del: 1, files: [{ path: 'src/auth/login.js', add: 9, del: 1 }, { path: 'test/login.test.js', add: 3, del: 0, untracked: true }] } };
      if (p === '/git/diff') return { status: 200, body: { ok: true, repo: true, files: [{ path: 'src/auth/login.js', add: 9, del: 1, patch: "${PATCH}" }, { path: 'test/login.test.js', add: 3, del: 0, untracked: true, patch: "@@ -0,0 +1,3 @@\\n+test('next', () => {\\n+  expect(safeNext('/a')).toBe('/a');\\n+});\\n" }] } };
      if (p === '/git/prstatus') return { status: 200, body: { ok: true, pr: window.__pr && (o.body && o.body.feedback ? { ...window.__pr, feedback: window.__fb || [] } : window.__pr) } };
      if (p === '/git/pr') { const r = window.__prResult; if (r.ok) window.__pr = { url: 'https://github.com/ana/my-app/pull/42', state: 'OPEN', number: 42, title: 'Fix login redirect', head: 'aaa111', autoMerge: false, checks: { total: 3, passed: 2, failed: 1, pending: 0, failing: ['lint'] } }; return { status: 200, body: r }; }
      if (p === '/git/merge') { window.__pr = { ...window.__pr, autoMerge: true }; return { status: 200, body: { ok: true } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-new1", name: "my-app", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: NEW, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { hold = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  // (`hold`: the first turn keeps running until the test lets it end, so "sent while Coder works" is not a race. 2026-12-04.)
  if (hold) await ctx.addInitScript("window.__hold = true;");
  const errors = [];
  const st = { made: false, title: "Fix login redirect", turn: 0, events: [] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); st.turn++; st.events.push(...(b.events || [])); return j({ ok: true, project: { ...LOCAL, title: st.title, turn: st.turn } }); }
      if (u.pathname === "/api/coder/projects/local-new1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-new1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: st.made ? [{ id: "local-new1", title: st.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] },
        "GET /api/coder/projects/local-new1": { project: { ...LOCAL, title: st.title, turn: st.turn }, events: st.events, messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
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
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  await p.click("#cdNlFolder"); await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdTrustWrap"); await p.click("#cdTrustYes");
  await p.waitForFunction(() => document.querySelector("#cdNlFolder span").textContent === "my-app");
  await p.fill("#cdNlIn", "The login page sends people back to / instead of where they were. Fix it.");
  await p.press("#cdNlIn", "Enter");
  return { p, errors };
}
const SHOTS = process.env.LPR_SHOTS || "";
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name) }); };

test("in the browser: the card in the details panel, the diff and its comments sent as one message, the gh card, the PR and its menu", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { hold: true });
    await p.waitForSelector(".cd-rpanel.cd-rp-local #cdLpr", { timeout: 10000 });
    assert.equal(await p.$(".cd-thread #cdLpr"), null, "not under the answer");
    assert.match(await p.textContent("#cdLpr"), /\+12\s*−1/);
    assert.match(await p.textContent("#cdLpr"), /src\/auth\/login\.js/);
    await shot(p, "1-changes-card.png");
    // The diff, a comment on a line, a second one, then Cmd/Ctrl+Enter sends both as one message.
    await p.click(".cd-lpr-counts");
    await p.waitForSelector(".cd-lpr-dl.a");
    await p.click(".cd-lpr-dl.d");
    await p.fill("#cdLprIn", "Keep the old fallback comment.");
    await p.press("#cdLprIn", "Enter");
    await p.click(".cd-lpr-dl.a >> nth=1");
    await p.fill("#cdLprIn", "Also keep the #hash part of the address.");
    await shot(p, "2-diff-comment.png");
    // Sent while Coder still works: held with a note, then sent when the turn ends.
    await p.press("#cdLprIn", "Control+Enter");
    await p.waitForSelector("#cdLprWait", { timeout: 5000 });
    assert.match(await p.textContent("#cdLprWait"), /sent when Coder finishes/);
    await p.evaluate(() => { window.__hold = false; });
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn" && /My line comments on the changes/.test(c[1].text)));
    const sent = await p.evaluate(() => window.__calls.filter((c) => c[0] === "/turn").pop()[1].text);
    assert.match(sent, /src\/auth\/login\.js\n> -  location\.href = '\/';\nKeep the old fallback comment\./);
    assert.match(sent, /src\/auth\/login\.js:41\n> \+  location\.href = safeNext\(next\) \|\| '\/';\nAlso keep the #hash part of the address\./);
    assert.equal(await p.$("#cdLprDiff"), null, "the diff closed");
    // Create PR without gh: the install card.
    await p.waitForSelector("[data-lpr=create]", { timeout: 10000 });
    await p.click("[data-lpr=create]");
    await p.waitForSelector(".cd-lpr-dlg");
    assert.match(await p.textContent(".cd-lpr-dlg"), /Install the GitHub command-line tool[\s\S]*gh auth login/);
    assert.equal(await p.getAttribute(".cd-lpr-dlg a.cd-lpr-pr", "href"), "https://cli.github.com");
    await shot(p, "3-create-pr-gh-prompt.png");
    await p.click(".cd-lpr-b2");
    // With gh: the PR, its checks and the ⋮ menu.
    await p.evaluate(() => { window.__prResult = { ok: true, branch: "fix-login-redirect", url: "https://github.com/ana/my-app/pull/42" }; });
    await p.click("[data-lpr=create]");
    await p.waitForSelector(".cd-lpr-prrow");
    assert.match(await p.textContent(".cd-lpr-prrow"), /#42 Fix login redirect[\s\S]*1 of 3 checks failed/);
    await p.click(".cd-lpr-dots");
    await p.waitForSelector(".cd-lpr-menu");
    await shot(p, "4-pr-checks-menu.png");
    await p.click("[data-lpr=merge]");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/git/merge"));
    await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "/git/prstatus").length >= 3);
    await p.waitForSelector(".cd-lpr-ons");
    assert.match(await p.textContent(".cd-lpr-ons"), /Merge when ready on/);
    await p.click(".cd-lpr-dots");
    assert.equal(await p.getAttribute("[data-lpr=merge]", "aria-checked"), "true");
    assert.equal(await p.$eval("[data-lpr=merge]", (b) => b.disabled), true, "shown as on once set");
    // Auto-fix: a switch that stays on; one fix request for the failing check, never again for the same one.
    await p.evaluate(() => { window.__fb = [{ id: "c:1", author: "bo", body: "Old note, there before Auto-fix." }]; });
    await p.click("[data-lpr=autofix]");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn" && /The check “lint” failed on the pull request/.test(c[1].text)));
    const turns = () => p.evaluate(() => window.__calls.filter((c) => c[0] === "/turn").map((c) => c[1].text));
    const refresh = async () => { await new Promise((r) => setTimeout(r, 800)); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); };
    await refresh(); await refresh();
    await shot(p, "5-autofix-on.png");
    assert.equal((await turns()).filter((t) => /The check “lint” failed/.test(t)).length, 1);
    assert.equal((await turns()).some((t) => /Old note/.test(t)), false, "comments there when it was switched on are not new");
    // A new review comment by someone else, then the same check failing again at a new commit: one request each.
    await p.evaluate(() => { window.__fb = [...window.__fb, { id: "l:9", author: "bo", path: "src/auth/login.js", line: 41, body: "Keep the #hash." }]; });
    await refresh();
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn" && /New review comment on the pull request .* from bo on src\/auth\/login\.js:41:\n\nKeep the #hash\./.test(c[1].text)), null, { timeout: 10000 });
    await p.evaluate(() => { window.__pr = { ...window.__pr, head: "bbb222" }; });
    await refresh();
    await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "/turn" && /The check “lint” failed/.test(c[1].text)).length === 2, null, { timeout: 10000 });
    await refresh(); await refresh();
    assert.equal((await turns()).filter((t) => /The check “lint” failed/.test(t)).length, 2, "never twice for the same failure");
    assert.equal((await turns()).filter((t) => /Keep the #hash/.test(t)).length, 1);
    await p.click(".cd-lpr-dots");
    assert.equal(await p.getAttribute("[data-lpr=autofix]", "aria-checked"), "true", "it stays on");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// An old local chat opened: its runner is started for the card, which shows with no new message (2026-12-02).
test("in the browser: opening an old local chat starts its runner and shows the Changes card in the details panel", skip, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: "block" });
    await ctx.addInitScript(BRIDGE);
    // (No runner until start: every call says "not running", as the desktop app does.)
    await ctx.addInitScript(`(() => { const L = window.gofartherDesktop.local, call = L.call; window.__started = 0; window.__run = false;
      L.recent = async () => [{ path: '${NEW}', label: '${NEW}', name: 'my-app', trusted: true }];
      L.start = async () => { window.__started++; window.__run = true; return { ok: true }; };
      L.call = async (o) => window.__run ? call(o) : (window.__calls.push(['notRunning', o.path]), { status: 404, body: { error: 'not running', notRunning: true } }); })();`);
    const OLD = { ...LOCAL, id: "local-old1", title: "Fix login redirect", turn: 1 };
    const now = Date.now(), events = [{ at: now - 60000, type: "user", text: "Fix the login redirect." }, { at: now - 50000, type: "text", text: "Fixed." }, { at: now - 50000, type: "done" }];
    const errors = [];
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
        if (/^\/api\/coder\/projects\/local-old1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
        const API = {
          "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] },
          "GET /api/coder/projects": { projects: [{ id: "local-old1", title: OLD.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: NEW, at: Date.now() }] },
          "GET /api/coder/projects/local-old1": { project: OLD, events, messages: [], queue: [] },
          "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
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
    await p.waitForSelector(".cd-rpanel.cd-rp-local #cdLpr", { timeout: 15000 });
    assert.doesNotMatch(await p.textContent(".cd-rp-local"), /undefined/);
    assert.match(await p.textContent(".cd-rp-local"), /Environment[\s\S]*Local[\s\S]*my-app[\s\S]*Changes[\s\S]*\+12/);
    assert.equal(await p.evaluate(() => window.__started), 1);
    assert.equal(await p.evaluate(() => window.__calls.some((c) => c[0] === "/turn")), false, "no message was sent");
    await shot(p, "6-old-chat-opened.png");
    // The panel button hides and shows it.
    await p.click("#cdRpToggle");
    assert.equal(await p.$(".cd-rpanel"), null);
    await p.click("#cdRpToggle");
    await p.waitForSelector(".cd-rp-local");
    // +N −M opens the diff view.
    await p.click(".cd-rp-local .cd-lpr-counts");
    await p.waitForSelector("#cdLprDiff .cd-lpr-dl.a");
    await shot(p, "7-diff-from-panel.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
