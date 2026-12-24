// THE FIXES TO CODER'S GITHUB TOOLS (2026-12-22; docs/tool-by-tool.md, section 18, GH1 to GH25), what the whole run of
// github-limits-1222.test.mjs doesn't reach: the shared parts one by one, and the cards on the page in a real browser
// (GITHUBCARD_SHOT=<folder>: pictures, light and dark). No AI call; nothing reaches GitHub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pullRefOf, prShown, ghWords, ghPost, ghCommands, GH_TEXT_MAX } from "../container/coder-prref.mjs";
import { inputCheckFor, GH_TOOL_PARAMS, GH_LOCAL_PR_PARAMS } from "../container/coder-inputs.mjs";
import { CODER_TOOLS, localTool, reviewScript } from "../container/coder-agent.mjs";
import { pushFailed, fetchFailed, gitWords, localPushNow, localPullNow, localGit, runIn } from "../container/local-git.mjs";
import * as GH from "../src/coder-github.mjs";

const J = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test("GF1 (GH1) a pull request is read one way, or refused: never taken for another", () => {
  for (const [v, n, repo] of [["7", 7], ["#7", 7], [7, 7], [" #12 ", 12], ["ana/shop#3", 3, "ana/shop"], ["https://github.com/ana/shop/pull/9", 9, "ana/shop"], ["https://github.com/ana/shop/pull/9/files?w=1#diff", 9, "ana/shop"], ["github.com/ana/shop/pull/9", 9, "ana/shop"]]) assert.deepEqual(pullRefOf(v), { n, ...(repo ? { repo } : {}) }, String(v));
  for (const v of ["banana", "-3", "0", "#", "7.5", "1e3", "7 8", "https://github.com/ana/shop/issues/9", "https://evil.test/ana/shop/pull/9", "https://github.com/ana/shop/pull/9x", {}, true]) assert.match(pullRefOf(v).error || "", /is not a pull request: give its number/, String(v));
  for (const v of [undefined, null, "", "  "]) assert.deepEqual(pullRefOf(v), { none: true });
  assert.equal(prShown("#7"), "#7"); assert.equal(prShown(""), "this chat's pull request");
});

test("GF2 (GH13) each GitHub tool's input check is its definition's own parameters, in a local chat too", () => {
  const shape = (p) => ({ keys: Object.keys(p.properties).sort(), types: Object.fromEntries(Object.entries(p.properties).map(([k, v]) => [k, v.type + (v.enum ? ":" + v.enum.join("|") : "")])), required: [...(p.required || [])].sort() });
  for (const [name, [properties, required]] of Object.entries(GH_TOOL_PARAMS)) {
    const def = CODER_TOOLS.find((t) => t.function.name === name);
    assert.deepEqual(shape({ properties, required }), shape(def.function.parameters), name);
  }
  const local = localTool(CODER_TOOLS.find((t) => t.function.name === "pull_request")).function.parameters;
  assert.deepEqual(shape({ properties: GH_LOCAL_PR_PARAMS, required: ["title", "body"] }), shape(local));
  const no = (n, a, re, ctx) => assert.match(inputCheckFor(n)(a, ctx).error || "", re, n + JSON.stringify(a));
  no("auto_fix", { pr: "7", on: "false" }, /`on` type is expected as `boolean` but provided as `string`/);
  no("review", { kind: "speed" }, /kind/);
  no("pr_comments", { summary: "s", comments: [{ path: "a", line: 1, body: "b", side: "LEFT" }] }, /comments\[0\]\.side/);
  no("report_findings", { findings: [{ file: "a", summary: "s", failure_scenario: "f", colour: "red" }] }, /findings\[0\]\.colour/);
  assert.deepEqual(inputCheckFor("pull_request")({ title: "T", body: "b", draft: false }, { local: true }).args, { title: "T", body: "b", draft: false });
  assert.deepEqual(inputCheckFor("pull_request")({ title: "T", body: "b", draft: true }, { local: true }).args, { title: "T", body: "b", draft: true });
  assert.deepEqual(inputCheckFor("pr_read")({ pr: 7 }).args, { pr: "7" });
});

test("GF3 (GH14, GH25) the card's words and the post's are the same ones; a cut is said", () => {
  const scrub = (t) => t.replace("SECRET", "[hidden]");
  const w = ghWords("pr_comments", { summary: " Two things SECRET ", comments: [{ path: "/a.js", line: 2, body: "x".repeat(GH_TEXT_MAX + 5) }] }, scrub);
  assert.equal(w.args.summary, "Two things [hidden]"); assert.equal(w.args.comments[0].path, "a.js"); assert.equal(w.args.comments[0].body.length, GH_TEXT_MAX);
  assert.deepEqual(w.cut, ["comment 1 was cut to 65,000 characters (5 left out)"]);
  const post = ghPost("pr_comments", w.args);
  assert.deepEqual(post.map((p) => p.at), ["The review", "a.js:2"]);
  assert.equal(post[0].text, "Two things [hidden]\n\nReviewed by Coder.");
  assert.deepEqual(ghPost("pr_update", { op: "ready", body: "" }), []);
});

test("GF4 (GH12) the commands a tool stands for hold none of the call's own words", () => {
  for (const [n, a] of [["pull_request", { title: "$(rm -rf /)", body: "`x`" }], ["pr_update", { op: "comment", pr: "7", body: "; rm" }], ["pull", { branch: "a; rm" }]]) assert.doesNotMatch(ghCommands(n, a, { branch: "x; rm" }).join("\n"), /rm|\$\(|`/, n);
  assert.deepEqual(ghCommands("auto_fix", { pr: "7" }), []);
});

test("GF5 (GH7 to GH9) a refused push, a failed fetch and a hook's words, each by its own cause", () => {
  const f = (t, o = {}) => pushFailed(t, { repo: "ana/shop", branch: "coder/x", ...o });
  assert.equal(f("remote: error: GH006: Protected branch update failed\n ! [remote rejected] HEAD -> coder/x (protected branch hook declined)").kind, "protected");
  const r = f("remote: error: GH013: Repository rule violations found for refs/heads/coder/x.\nremote: - Commits must have verified signatures.\nTo https://github.com/ana/shop.git\n ! [remote rejected] HEAD -> coder/x (push declined due to repository rule violations)\nerror: failed to push some refs to 'https://github.com/ana/shop.git'");
  assert.equal(r.kind, "rule"); assert.match(r.why, /Commits must have verified signatures/); assert.doesNotMatch(r.why, /failed to push some refs|newer commits/);
  assert.match(f(" ! [remote rejected] HEAD -> coder/x (refusing to allow a GitHub App to create or update workflow `.github/workflows/a.yml` without `workflows` permission)").why, /without `workflows` permission/);
  assert.equal(f(" ! [rejected] HEAD -> coder/x (fetch first)").kind, "behind");
  assert.equal(f("fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com").kind, "offline");
  assert.equal(f("remote: Permission to ana/shop.git denied to ana.\nfatal: unable to access: The requested URL returned error: 403").why, "You can't push to ana/shop. It isn't your repository.");
  assert.match(f("fatal: Authentication failed for 'https://github.com/ana/shop.git/'").why, /refused the sign-in/);
  assert.match(f("fatal: Authentication failed", { mine: false }).why, /^Connect GitHub/);
  assert.match(fetchFailed("fatal: Authentication failed for 'x'", { repo: "ana/shop" }), /refused the sign-in/);
  assert.equal(fetchFailed("", {}), "GitHub couldn't be reached");
  assert.equal(gitWords("hint: x\n\nerror: LINT src/a.js:3\n"), "LINT src/a.js:3");
});

const GIT = ["-c", "user.name=Ana", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"];
function repo() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ghfix-"))), dir = join(top, "r"), home = join(top, "home");
  const env = { ...process.env, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "a@example.com", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "a@example.com" };
  const git = (...a) => spawnSync("git", [...GIT, ...a], { cwd: dir, encoding: "utf8", env });
  spawnSync("git", ["init", "-q", "-b", "main", dir], { env }); writeFileSync(join(dir, "a.txt"), "one\n"); git("add", "-A"); git("commit", "-qm", "first");
  return { top, dir, env, git, put: (f, t) => writeFileSync(join(dir, f), t), read: (f) => readFileSync(join(dir, f), "utf8"), run: runIn(dir, env), done: () => rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}
const inConflict = (r) => { r.git("switch", "-qc", "x"); r.put("a.txt", "x\n"); r.git("commit", "-qam", "x"); r.git("switch", "-q", "main"); r.put("a.txt", "m\n"); r.git("commit", "-qam", "m"); r.git("remote", "add", "origin", "https://github.com/ana/shop.git"); };

test("GF6 (GH2) a merge, rebase or cherry-pick of the person's own is left as it is by pull, and files in conflict are never pushed", async () => {
  for (const [what, start, ref] of [["merge", ["merge", "x"], "MERGE_HEAD"], ["rebase", ["rebase", "x"], ""], ["cherry-pick", ["cherry-pick", "x"], "CHERRY_PICK_HEAD"]]) {
    const r = repo();
    try {
      inConflict(r); r.git(...start); r.put("a.txt", "HALF RESOLVED\n");
      const before = r.git("status", "--porcelain=v2").stdout;
      const auth = async () => { throw new Error("nothing is asked of GitHub"); };
      const p = await localPullNow(r.run, { auth });
      assert.equal(p.ok, false); assert.match(p.why, new RegExp("a " + what + " is already under way.*a\\.txt.*nothing was pulled"));
      const q = await localPushNow(r.run, { chat: "c1", auth });
      assert.equal(q.ok, false); assert.match(q.why, /nothing was pushed: this folder has files still in conflict \(a\.txt\)/);
      const b = await localGit("/git/push", {}, { cwd: r.dir, run: r.run, auth });
      assert.match(b.body.error, what === "rebase" ? /isn.t on a branch/ : /files still in conflict \(a\.txt\)/);
      assert.equal(r.read("a.txt"), "HALF RESOLVED\n"); assert.equal(r.git("status", "--porcelain=v2").stdout, before);
      if (ref) assert.equal(r.git("rev-parse", "-q", "--verify", ref).status, 0);
    } finally { r.done(); }
  }
});

test("GF7 (GH6) review's look at the chat's own changes: commits against the default branch by any name, staged and new files; nothing at all when there is none", { skip: process.platform === "win32" ? "the Windows button runs it in the suite github-dry" : false }, () => {
  const r = repo();
  try {
    const look = () => spawnSync("bash", ["-c", reviewScript("main", { local: true })], { cwd: r.dir, encoding: "utf8", env: r.env });
    assert.equal(look().stdout, "");
    r.git("switch", "-qc", "coder/c1"); r.put("a.txt", "COMMITTED\n"); r.git("commit", "-qam", "c"); r.put("b.txt", "STAGED\n"); r.git("add", "b.txt"); r.put("né w.txt", "NEW FILE\n");
    const o = look();
    for (const w of ["committed changes (against main)", "+COMMITTED", "+STAGED", "+NEW FILE"]) assert.ok(o.stdout.includes(w), w + "\n" + o.stdout + o.stderr);
    assert.equal(r.git("status", "--porcelain").stdout.includes("A  b.txt"), true, "nothing changed");
  } finally { r.done(); }
});

test("GF8 (GH7, GH4, GH15) GitHub's lists page by page, and its troubles by their own names", async () => {
  const all = Array.from({ length: 230 }, (_, k) => k);
  const pages = async (u) => { const p = Number(new URL(u).searchParams.get("page")); return J(200, all.slice((p - 1) * 100, p * 100)); };
  assert.deepEqual((await GH.ghPages("t", "/x", { fetchFn: pages })).data, all);
  assert.deepEqual(await GH.ghPages("t", "/x?a=1", { fetchFn: pages, pages: 2 }).then((r) => [r.data.length, r.more]), [200, true]);
  const broken = await GH.ghPages("t", "/x", { fetchFn: async (u) => (/page=2/.test(u) ? J(502, {}) : pages(u)) });
  assert.equal(broken.ok, false); assert.equal(broken.data.length, 100); assert.match(broken.why, /had a problem \(502\)/);
  const why = async (res) => GH.ghTrouble(await GH.gh("t", "/x", { fetchFn: async () => res }));
  assert.match(await why(J(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1790) })), /rate limit is reached; wait, and try again in about 30 minutes/);
  assert.match(await why(J(429, {}, { "retry-after": "60" })), /about 1 minute$/);
  assert.match(await why(J(401, { message: "Bad credentials" })), /connect GitHub again/);
  assert.equal(await why(J(403, { message: "Resource not accessible by integration" })), "");
  // A rate limit when a pull request is opened is not "you can't push".
  assert.match((await GH.openPullRequest("t", "a/b", { head: "x", base: "main", title: "T", body: "" }, async () => J(403, { message: "API rate limit exceeded" }))).why, /rate limit/);
});

test("GF9 a sign-in GitHub won't renew is a disconnect, though GitHub answers it with status 200", async () => {
  const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y" };
  const m = new Map(), bucket = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
  await GH.saveConnection(env, bucket, "u1", { access: "a", refresh: "r", expires: Date.now() - 1000 }, "ana");
  const kinds = [];
  assert.equal(await GH.userToken(env, bucket, "u1", { fetchFn: async () => J(200, { error: "bad_refresh_token" }), onFail: (k) => kinds.push(k) }), null);
  assert.equal(await GH.userToken(env, bucket, "u1", { fetchFn: async () => { throw new TypeError("offline"); }, onFail: (k) => kinds.push(k) }), null);
  assert.deepEqual(kinds, ["auth", "network"]);
});

const PUB = fileURLToPath(new URL("../public/", import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const LONG = "Totals were wrong for an empty cart.\n\nWhat changed: the loop starts at 0.\nHow to test: run npm test.";
const CARDS = {
  comment: { tool: "pr_update", hookTool: "mcp__github__pr_update", what: "Comment on pull request #7", why: "Your Connectors page (GitHub) says to ask before Coder uses Update pull request.", post: [{ at: "Your comment", text: "Thanks, on it.\n<b>Not markup</b> LAST-WORD" }] },
  review: { tool: "pr_comments", hookTool: "mcp__github__pr_comments", what: "Post a review with 2 comments on pull request #7", why: "Your Connectors page (GitHub) says to ask before Coder uses Post review comments.", post: [{ at: "The review", text: "Two problems.\n\nReviewed by Coder." }, { at: "src/cart.js:12", text: "Off by one: use <= here." }, { at: "src/cart.js:40", text: "An empty cart crashes this line. LAST-WORD" }] },
  "pull-request": { tool: "bash", kind: "push", strict: true, hookTool: "mcp__github__pull_request", what: "gh pr create --title \"Fix cart totals\"", lines: ["gh pr create --title \"Fix cart totals\""], why: "Opening a pull request on GitHub always asks first.", post: [{ at: "Title", text: "Fix cart totals" }, { at: "Description", text: LONG + "\nLAST-WORD" }] },
  push: { tool: "bash", kind: "push", strict: true, hookTool: "mcp__github__push_branch", what: "git push origin coder/c1abcdef", lines: ["git push origin coder/c1abcdef"], why: "Pushing to github.com asks first." },
};
test("GF10 (GH20, GH25) the page's cards: which pull request, every word that would be posted, where a push goes; no box, light and dark", { skip: !chromium && "playwright not installed", timeout: 120_000 }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now(), browser = await chromium.launch();
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  try {
    for (const [name, card] of Object.entries(CARDS)) for (const dark of [false, true]) {
      const project = { id: "c1", title: "Totals", where: "local", kind: "github", folder: "/work/app", cwd: "/work/app", status: "idle", mode: "default", turn: 1, at, parked: { kind: "permission", pid: "p1" } };
      const events = [{ type: "user", text: "Go on", at }, { type: "permission", pid: "p1", id: "k1", ...card, at }];
      const answers = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { ok: true, project, events, messages: [] }, "GET /api/coder/settings": { prefs: { theme: dark ? "dark" : "light" } } };
      const ctx = await browser.newContext({ viewport: { width: 900, height: 700 }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" }), page = await ctx.newPage();
      await page.addInitScript((d) => { try { localStorage.setItem("gf_theme", d ? "dark" : "light"); } catch { /* about:blank */ } }, dark);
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
      const el = page.locator(".cd-perm.is-live"); await el.waitFor({ timeout: 15000 });
      const text = await el.innerText();
      if (process.env.GITHUBCARD_SHOT) await page.screenshot({ path: join(process.env.GITHUBCARD_SHOT, "github-1222-card-" + name + (dark ? "-dark" : "") + ".png") });
      if (name === "push") { assert.match(text, /Push to GitHub coder\/c1abcdef/); assert.match(text, /Pushing to github\.com asks first/); }
      else {
        assert.match(text, name === "pull-request" ? /Open a pull request/ : /pull request #7/, text);
        for (const p of card.post) assert.ok(text.includes(p.at) && text.replace(/\s+/g, " ").includes(p.text.replace(/\s+/g, " ")), p.at + ": " + text);
        const look = await page.locator(".cd-post").evaluate((n) => { const s = getComputedStyle(n); return [s.backgroundColor, s.borderTopWidth, s.boxShadow]; });
        assert.deepEqual(look, ["rgba(0, 0, 0, 0)", "0px", "none"], "it floats");
      }
      assert.doesNotMatch(text, /mcp__/);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});
