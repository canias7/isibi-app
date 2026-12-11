// A LOCAL CHAT'S CHANGES CARD AND ITS DIFF WITH COMMENTS (2026-12-02, the owner's mockups pr-mock 1-2): with the person's own
// git on their computer (container/local-git.mjs), read only.
// NO GITHUB ON THE CARD (owner, 2026-12-05): Create PR, the pull request's row, its checks and ⋮ menu (Auto-fix, Merge when
// ready) and the box about the GitHub command-line tool were removed, with the runner's /git/pr, /git/prstatus and /git/merge.
// The tests below that used to press them now pin that they are gone.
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
// A stand-in `gh` on PATH that only logs its arguments: nothing here may run it.
function fakeGh(d) {
  const bin = join(d, "bin"); mkdirSync(bin, { recursive: true });
  const log = join(d, "gh.log"); writeFileSync(log, "");
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho \"$*\" >> " + JSON.stringify(log) + "\necho 'https://github.com/me/app/pull/42'\n");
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

test("NP1 the runner has no Create PR, pull request status or merge: the three paths answer 'not found', gh is never run, the folder stays as it is", async () => {
  const { d, w, remote } = repo();
  try {
    writeFileSync(join(w, "a.js"), "one\ntwo!\nthree\n");
    writeFileSync(join(w, "b.js"), "new\n");
    const { env, log } = fakeGh(d);
    const head = git(w, "rev-parse", "HEAD").trim(), status = git(w, "status", "--porcelain");
    for (const p of ["/git/pr", "/git/prstatus", "/git/merge"]) {
      const r = await G.localGit(p, { title: "Fix login redirect", feedback: true }, { cwd: w, env });
      assert.deepEqual(r, { status: 404, body: { error: "not found" } }, p);
      // (CREATE PR BACK, owner 2026-12-10: /git/pr is the runner's own again, coder-local.mjs createPr, which pushes the
      // chat's branch and opens a draft through Coder's server; never gh. gh-auto-1210.test.mjs.)
      assert.equal(RUN.LOCAL_PATHS.has(p), p === "/git/pr", p);
    }
    // The card's own two paths, with gh there: read only, and gh is not asked anything.
    assert.equal((await G.localGit("/git/changes", null, { cwd: w, env })).body.files.length, 2);
    assert.equal((await G.localGit("/git/diff", null, { cwd: w, env })).body.files.length, 2);
    assert.equal(readFileSync(log, "utf8"), "", "gh was never run");
    assert.equal(git(w, "rev-parse", "--abbrev-ref", "HEAD").trim(), "main", "no branch made");
    assert.equal(git(w, "rev-parse", "HEAD").trim(), head, "no commit made");
    assert.equal(git(w, "status", "--porcelain"), status, "nothing staged");
    assert.equal(git(remote, "branch").trim(), "* main", "nothing pushed");
    // (Since 2026-12-10, the owner's plan: /git/push and /git/pull too, run only from the person's buttons; gh-flow-1210.)
    assert.deepEqual(G.GIT_PATHS, ["/git/changes", "/git/diff", "/git/push", "/git/pull"]);
    for (const gone of ["branchName", "sumChecks", "reviewFeedback"]) assert.equal(gone in G, false, gone);
    const src = readFileSync(join(here, "../container/local-git.mjs"), "utf8");
    assert.doesNotMatch(src, /run\("gh"|"checkout"/, "the module never runs gh or checkout");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("helpers: numstat", () => {
  assert.deepEqual(G.parseNumstat("3\t1\tx.js\n-\t-\timg.png\n"), [{ path: "x.js", add: 3, del: 1 }, { path: "img.png", add: 0, del: 0 }]);
});

test("the git paths are allowed by the runner and the desktop app, and nothing else new", async () => {
  for (const p of G.GIT_PATHS) assert.ok(RUN.LOCAL_PATHS.has(p), p);
  const { PATHS } = require("../desktop/local.js");
  for (const p of G.GIT_PATHS) assert.ok(PATHS.has(p), p);
  // (2026-12-05: the app's own list still names the three removed paths until its next build; the runner refuses them.)
  for (const p of RUN.LOCAL_PATHS) if (p !== "/peerinfo" && p !== "/peerin") assert.ok(PATHS.has(p), p);
  assert.deepEqual([...PATHS].filter((p) => !RUN.LOCAL_PATHS.has(p)).sort(), ["/git/merge", "/git/prstatus"]);
  const src = readFileSync(join(here, "../container/coder-local.mjs"), "utf8");
  assert.match(src, /if \(GIT_PATHS\.includes\(p\)\) return localGit\(p, body, \{ cwd: real, env: cmdEnv, auth: gitTokenFn \}\);/);
  // Never Coder's own GitHub key: the module reaches no server.
  const g = readFileSync(join(here, "../container/local-git.mjs"), "utf8");
  assert.doesNotMatch(g, /fetch\(|GITHUB_TOKEN|installation/);
});

test("the page: the card in the details panel and the diff with comments; no Create PR, pull request row, ⋮ menu or gh box", () => {
  const js = readFileSync(join(here, "../public/coder.js"), "utf8");
  const css = readFileSync(join(here, "../public/coder.css"), "utf8");
  const dark = readFileSync(join(here, "../public/coder-dark.css"), "utf8");
  // (2026-12-02: the card is in the session details panel, not under the answer.)
  assert.match(js, /'<div class="cd-thread">' \+ stepsHTML\(\) \+ '<\/div>'/);
  assert.match(js, /: lprPanelHTML\(\);/);
  assert.match(js, /<aside class="cd-rpanel cd-rp-local" aria-label="Session details">/);
  assert.match(js, /const ask = \(\) => localCall\('GET', '\/git\/changes', \{ fetch: true \}\);/);
  assert.match(js, /await localRunner\(p\);\n        c = await ask\(\);/);
  assert.match(js, /localCall\('GET', '\/git\/diff'\)/);
  assert.match(js, /if \(e\.metaKey \|\| e\.ctrlKey\) return lprSendComments\(\);/);
  assert.match(js, /startBgWatch\(\); lprRefresh\(\);/);
  for (const c of ["#gfApp .cd-rp-ch .cd-lpr {", "#gfApp .cd-lpr {", "#gfApp .cd-lpr-diff {", "#gfApp .cd-lpr-wait {"]) assert.ok(css.includes(c), c);
  // GONE (owner, 2026-12-05), from the page's code and both stylesheets.
  const card = js.slice(js.indexOf("  // A LOCAL CHAT'S CHANGES (2026-12-02"), js.indexOf("  function deskPanesCardHTML")).split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");   // (its code, not its notes)
  assert.ok(card.length > 2000);
  // (Create PR, its row and Auto-fix are back, 2026-12-10, gh-auto-1210.test.mjs; gh, merge and the ⋮ menu stay gone.)
  for (const gone of ["/git/merge", "prstatus", "lprCreate", "lprMerge", "lprAutofix", "lprAf", "lprTick", "lprGhHTML", "gh auth login", "cli.github.com", "Install gh", "Merge when ready<", "Pull request menu", "Nothing changed since the pull request", "data-lpr=\"create\"", "data-lpr=\"menu\""]) {
    assert.equal(card.includes(gone), false, "in the card's code: " + gone);
  }
  for (const gone of ["/git/prstatus", "/git/merge", "lprGhHTML", "lprCreate", "lprMerge", "lprAutofix", "coder.lprAutofix", "Install the GitHub command-line tool", "Sign in to the GitHub command-line tool", "gh auth login", "cli.github.com", "data-lpr=\"create\"", "Create PR uses"]) {
    assert.equal(js.includes(gone), false, "on the page: " + gone);
  }
  for (const c of [".cd-lpr-menu", ".cd-lpr-over", ".cd-lpr-dlg", ".cd-lpr-ons", ".cd-lpr-dots", ".cd-lpr-check", ".cd-lpr-why", ".cd-lpr-b2", ".cd-lpr-cmd"]) {
    assert.equal(css.includes(c), false, "coder.css: " + c); assert.equal(dark.includes(c), false, "coder-dark.css: " + c);
  }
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
  window.__calls = []; window.__pr = { url: 'https://github.com/ana/my-app/pull/42', state: 'OPEN', number: 42, title: 'Fix login redirect', head: 'aaa111', autoMerge: false, checks: { total: 3, passed: 2, failed: 1, pending: 0, failing: ['lint'] }, feedback: [{ id: 'c:1', author: 'bo', body: 'Please add a test.' }] }; window.__prResult = { ok: true, branch: 'fix-login-redirect', url: 'https://github.com/ana/my-app/pull/42' }; let ev = [];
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

async function site(browser, { hold = false, seed = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  // (`hold`: the first turn keeps running until the test lets it end, so "sent while Coder works" is not a race. 2026-12-04.)
  if (hold) await ctx.addInitScript("window.__hold = true;");
  if (seed) await ctx.addInitScript(seed);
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

// (What must never show: the bridge above has an open pull request with a failing check and a review comment waiting, and
// would create one if asked. So only the page's own code keeps all of it away.)
const NO_PR = ["[data-lpr=create]", ".cd-lpr-pr", ".cd-lpr-prrow", ".cd-lpr-dots", ".cd-lpr-menu", ".cd-lpr-check", ".cd-lpr-ons", ".cd-lpr-dlg", ".cd-lpr-over", "[data-lpr=merge]", "[data-lpr=autofix]", ".cd-lpr-why"];
const noPr = async (p, when) => {
  for (const sel of NO_PR) assert.equal(await p.$(sel), null, when + ": " + sel);
  assert.doesNotMatch(await p.textContent("#gfApp"), /Create PR|Pull request|pull request|#42|Auto-fix|Merge when ready|checks? (failed|passed)|command-line tool|gh auth login/, when);
  assert.deepEqual(await p.evaluate(() => window.__calls.map((c) => c[0]).filter((x) => /^\/git\/(pr|prstatus|merge)/.test(x))), [], when + ": the runner is never asked about a pull request");
};

test("in the browser: the card in the details panel, the diff and its comments sent as one message; no Create PR, pull request, menu or gh box", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { hold: true });
    await p.waitForSelector(".cd-rpanel.cd-rp-local #cdLpr", { timeout: 10000 });
    assert.equal(await p.$(".cd-thread #cdLpr"), null, "not under the answer");
    assert.match(await p.textContent("#cdLpr"), /\+12\s*−1/);
    assert.match(await p.textContent("#cdLpr"), /src\/auth\/login\.js/);
    // The card is its heading, the counts and the files: no button beside them.
    assert.deepEqual(await p.$$eval("#cdLpr button", (b) => b.map((x) => x.dataset.lpr)), ["diff", "diff", "diff"]);
    assert.deepEqual(await p.$$eval("#cdLpr .cd-lpr-h > *", (n) => n.map((x) => x.className || x.textContent)), ["Changes", "cd-lpr-counts"]);
    await noPr(p, "while Coder works");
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
    // Sent while Coder still works: held with a note, then sent to Coder when the turn ends.
    await p.press("#cdLprIn", "Control+Enter");
    await p.waitForSelector("#cdLprWait", { timeout: 5000 });
    assert.match(await p.textContent("#cdLprWait"), /sent when Coder finishes/);
    await p.evaluate(() => { window.__hold = false; });
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn" && /My line comments on the changes/.test(c[1].text)));
    const sent = await p.evaluate(() => window.__calls.filter((c) => c[0] === "/turn").pop()[1].text);
    assert.match(sent, /src\/auth\/login\.js\n> -  location\.href = '\/';\nKeep the old fallback comment\./);
    assert.match(sent, /src\/auth\/login\.js:41\n> \+  location\.href = safeNext\(next\) \|\| '\/';\nAlso keep the #hash part of the address\./);
    assert.equal(await p.$("#cdLprDiff"), null, "the diff closed");
    // The turn has ended (the card is asked for again then): still no Create PR, and no pull request though one is open.
    await p.waitForFunction(() => !document.querySelector(".cd-stop") && !document.querySelector("#cdLprWait") && window.__calls.filter((c) => c[0] === "/git/changes").length >= 2, null, { timeout: 10000 });
    await p.waitForSelector(".cd-rp-local #cdLpr");
    await noPr(p, "after the turn");
    // Coming back to the window looks at the changes again, and only the changes. Esc closes the diff.
    const before = await p.evaluate(() => window.__calls.filter((c) => c[0] === "/git/changes").length);
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.waitForFunction((n) => window.__calls.filter((c) => c[0] === "/git/changes").length > n, before);
    await p.click(".cd-lpr-files button");
    await p.waitForSelector("#cdLprDiff .cd-lpr-dl.a");
    await noPr(p, "with the diff open");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#cdLprDiff", { state: "detached" });
    // Nothing kept for a pull request on this computer, and no message sent about one (the old Auto-fix's).
    assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => /lprAutofix/.test(k))), []);
    assert.equal(await p.evaluate(() => window.__calls.some((c) => c[0] === "/turn" && /pull request|The check “/.test(c[1].text))), false);
    await shot(p, "3-after-the-turn.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// AUTO-FIX LEFT ON BEFORE (a computer that had the switch on for a chat): nothing reads it now, so no fix request is sent.
test("in the browser: a chat that had Auto-fix switched on before sends nothing by itself and shows no pull request", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { seed: "try { localStorage.setItem('coder.lprAutofix:local-new1', JSON.stringify({ on: true, seen: [], fbBase: true })); } catch (e) {}" });
    await p.waitForSelector(".cd-rpanel.cd-rp-local #cdLpr", { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector(".cd-stop") && window.__calls.filter((c) => c[0] === "/git/changes").length >= 2, null, { timeout: 10000 });
    const before = await p.evaluate(() => window.__calls.filter((c) => c[0] === "/git/changes").length);
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.waitForFunction((n) => window.__calls.filter((c) => c[0] === "/git/changes").length > n, before);
    await noPr(p, "Auto-fix was on before");
    assert.equal(await p.evaluate(() => window.__calls.filter((c) => c[0] === "/turn").length), 1, "only the person's own message");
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
    await noPr(p, "an old chat opened");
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
