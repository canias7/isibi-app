// THE WORKSPACE DECIDES HOW GITHUB WORKS (owner, 2026-12-11): a GitHub workspace (a local chat started on a repository cloned
// under ~/.coder/repos, with GitHub connected in Coder) gets the built-in GitHub connector's tools, through Coder's GitHub App;
// a folder chat never does.
//   GH1  Which chats get the tools: localGhDeps only for a GitHub workspace with GitHub connected; the tool lists (pull is a
//        local GitHub workspace's only; the cloud-only ones stay off); end to end with the real runner (offered / not offered).
//   GH2  Branch guards: only coder/… branches are pushed; main, master and the default branch never; force pushes, branch and
//        tag deletes and pushes to main by bash are refused outright in a GitHub workspace.
//   GH3  pull (local-git.mjs localPullNow, real git): up to date, fast-forward, merge, a conflict undone, a named branch.
//   GH4  The Tools/Connectors page's settings: the Pull row (Ask), Never refuses, Always allow lets a push go with no card.
//   GH5  The Worker: gh_status, and pr_read / pr_update on the workspace's own repository only (never a merge).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../container/local-git.mjs";
import * as A from "../container/coder-agent.mjs";
import { localGhDeps, githubConnected } from "../container/server.mjs";
import { GITHUB_ROWS, applyToolChoices } from "../container/coder-toolchoices.mjs";
import { GITHUB_CONNECTOR_TOOLS, githubMcpName } from "../container/coder-perms.mjs";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as EA from "../src/coder-envapi.mjs";
import { saveConnection } from "../src/coder-github.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "gh11-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const runner = (cwd) => G.runIn(cwd, GENV);
/** The runner, with "git fetch origin" fetching from the bare repository (a fetch insteadOf would also change what
 *  git remote get-url says, so the folder would no longer read as github.com). */
const pullRunner = (c) => { const real = G.runIn(c.work, GENV); return (cmd, args, o) => real(cmd, args[0] === "fetch" ? ["fetch", "--quiet", c.bare, "+refs/heads/*:refs/remotes/origin/*"] : args, o); };

/** A bare "GitHub" repository with main, and a clone (under a .coder/repos folder when `ws`) whose origin reads github.com. */
function clone({ ws = false } = {}) {
  const bare = tmp("bare"), seed = tmp("seed");
  let work = tmp("work");
  if (ws) { work = path.join(tmp("home"), ".coder", "repos", "ana__shop"); mkdirSync(work, { recursive: true }); }
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\ntwo\nthree\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(work, "clone", "-q", bare, ".");
  git(work, "remote", "set-url", "origin", "https://github.com/ana/shop.git");
  git(work, "config", "url." + bare + ".pushInsteadOf", "https://github.com/ana/shop.git");
  git(work, "config", "user.name", "Ana"); git(work, "config", "user.email", "ana@x.y");
  return { bare, seed, work };
}
/** A new commit on GitHub's `branch` (made from the seed). */
function upstream(c, branch, file, text) {
  git(c.seed, "fetch", "-q", c.bare, "+refs/heads/*:refs/remotes/b/*");
  git(c.seed, "checkout", "-q", "-B", branch, "b/" + branch);
  writeFileSync(path.join(c.seed, file), text); git(c.seed, "add", "-A"); git(c.seed, "commit", "-qm", "upstream " + file);
  git(c.seed, "push", "-q", c.bare, branch);
}

test("GH1 the tools are a GitHub workspace's only, with GitHub connected; pull never on a cloud machine", async () => {
  const c = clone({ ws: true });
  const srv = async () => ({});
  assert.deepEqual(localGhDeps(c.work, "local-abc1", GENV, srv, { kind: "folder", connected: true }), {}, "a folder chat: none");
  assert.deepEqual(localGhDeps(c.work, "local-abc1", GENV, srv, { kind: "github", connected: false }), {}, "GitHub not connected: none");
  assert.deepEqual(localGhDeps(c.work, "local-abc1", GENV, srv), {}, "nothing said: none");
  const plain = tmp("plain"); git(plain, "init", "-q");
  assert.deepEqual(localGhDeps(plain, "local-abc1", GENV, srv, { kind: "github", connected: true }), {}, "no github.com origin: none");
  const d = localGhDeps(c.work, "local-abc1", GENV, srv, { kind: "github", connected: true });
  assert.deepEqual(d.localGh, { repo: "ana/shop", branch: "coder/local-abc1" });
  for (const k of ["pushNow", "pullNow", "beforeChange"]) assert.equal(typeof d[k], "function", k);
  // (Connected? Coder's server says; anything else counts as no.)
  assert.equal(await githubConnected(async () => ({ connected: true })), true);
  assert.equal(await githubConnected(async () => ({ connected: false })), false);
  assert.equal(await githubConnected(async () => { throw new Error("offline"); }), false);
  assert.equal(await githubConnected(null), false);
  // (The lists: the workspace's five come back; the cloud-only ones stay off; pull is never a cloud machine's.)
  const ws = { localGh: { repo: "ana/shop" } };
  for (const n of ["push_branch", "pull_request", "pull", "pr_read", "pr_update"]) { assert.equal(A.localToolOff(n, ws), false, n); assert.equal(A.localToolOff(n, {}), true, n + " off in a folder chat"); }
  // (review, pr_comments and auto_fix came back the same day: gh-review-1211.test.mjs; reply_review stays the cloud's.)
  for (const n of ["reply_review"]) assert.equal(A.localToolOff(n, ws), true, n);
  assert.equal(A.cloudGhOff("pull", false), true); assert.equal(A.cloudGhOff("pull", true), false); assert.equal(A.cloudGhOff("bash", false), false);
  assert.ok(A.NO_REPO_OFF.includes("pull") && A.NOT_FROM_GITHUB.includes("pull"));
  assert.ok(GITHUB_CONNECTOR_TOOLS.includes("pull")); assert.equal(githubMcpName("pull"), "mcp__github__pull");
  assert.ok(A.CODER_TOOLS.some((t) => t.function.name === "pull"));
  // (The note in a GitHub workspace's instructions; never in a folder chat's.)
  assert.match(A.localSystem("x", { folder: "/f", githubWorkspace: true }), /GITHUB WORKSPACE: .*pull \(bring GitHub's newer commits/);
  assert.doesNotMatch(A.localSystem("x", { folder: "/f" }), /GITHUB WORKSPACE/);
  // (The runner wires it: the kind and the connection decide.)
  const s = readFileSync(path.join(ROOT, "container/server.mjs"), "utf8");
  assert.match(s, /chatKindNow === "github" \? await githubConnected\(localServer\) : false/);
});

test("GH1b end to end: offered in a GitHub workspace with GitHub connected; not in a folder chat; not without the connection", async () => {
  const c = clone();
  const names = ["push_branch", "pull_request", "pull", "pr_read", "pr_update"];
  const yes = await harness({ folder: c.work, turn: { kind: "github" }, ghConnected: true, calls: [] });
  for (const n of names) assert.ok(yes.tools.includes(n), n + ": " + yes.tools.join(","));
  assert.ok(!yes.tools.includes("reply_review"));
  const folder = await harness({ folder: c.work, turn: { kind: "folder" }, ghConnected: true, calls: [] });
  for (const n of names) assert.ok(!folder.tools.includes(n), "folder chat: " + n);
  const off = await harness({ folder: c.work, turn: { kind: "github" }, calls: [] });
  for (const n of names) assert.ok(!off.tools.includes(n), "not connected: " + n);
});

test("GH2 branch guards: coder/… only; never main, master or the default branch; no force push or deletes by bash", async () => {
  const c = clone();
  // (On a branch the person made, the work moves to the chat's own coder/… branch before anything is pushed.)
  git(c.work, "switch", "-q", "-c", "feature/mine");
  writeFileSync(path.join(c.work, "b.txt"), "new\n");
  const p = await G.localPushNow(runner(c.work), { chat: "local-abc1" });
  assert.equal(p.ok, true, JSON.stringify(p)); assert.equal(p.branch, "coder/local-abc1");
  assert.equal(git(c.bare, "log", "-1", "--format=%s", "coder/local-abc1"), "Changes from Coder");
  assert.throws(() => git(c.bare, "rev-parse", "--verify", "-q", "feature/mine"), "the person's branch is never pushed");
  assert.equal(git(c.bare, "rev-list", "--count", "main"), "1", "main untouched");
  for (const b of ["main", "master"]) assert.match(G.protectedWhy(b, "trunk"), /protected/);
  assert.match(G.protectedWhy("trunk", "trunk"), /protected/);
  assert.equal(G.protectedWhy("coder/x", "main"), "");
  // (bash in a GitHub workspace: refused outright.)
  for (const cmd of ["git push -f origin coder/x", "git push --force origin HEAD", "git push --force-with-lease", "git push origin +coder/x", "git push -uf origin x",
    "git push origin --delete coder/x", "git push origin :coder/x", "git push -d origin v1", "git push origin main", "git push origin HEAD:main", "cd a && git push origin refs/heads/master", "git -C x push --mirror"]) assert.ok(G.aiPushRefusedWhy(cmd), cmd);
  for (const cmd of ["git push -u origin coder/x", "git push origin HEAD:refs/heads/coder/x", "git status", "git push --follow-tags origin coder/x"]) assert.equal(G.aiPushRefusedWhy(cmd), "", cmd);
  const src = readFileSync(path.join(ROOT, "container/coder-agent.mjs"), "utf8");
  assert.match(src, /if \(onLocal && deps\.localGh\) \{ const mw = aiMergeWhy\(command\) \|\| aiPushRefusedWhy\(command\);/);
});

test("GH3 pull: up to date, fast-forward, merge, a conflict undone, a named branch; never pushes", async () => {
  const c = clone();
  const seen = [];
  const auth = async (repo, write) => { seen.push({ repo, write }); return { none: true }; };
  const r0 = await G.localPullNow(pullRunner(c), { auth });
  assert.deepEqual([r0.ok, r0.how, r0.from], [true, "up-to-date", "origin/main"]);
  assert.deepEqual(seen[0], { repo: "ana/shop", write: false }, "a read token only");
  upstream(c, "main", "c.txt", "from GitHub\n");
  const r1 = await G.localPullNow(pullRunner(c), { auth });
  assert.equal(r1.how, "fast-forward"); assert.equal(readFileSync(path.join(c.work, "c.txt"), "utf8"), "from GitHub\n");
  // (Both changed different files: a merge commit.)
  writeFileSync(path.join(c.work, "d.txt"), "mine\n"); git(c.work, "add", "-A"); git(c.work, "commit", "-qm", "mine");
  upstream(c, "main", "e.txt", "theirs\n");
  const r2 = await G.localPullNow(pullRunner(c), { auth });
  assert.equal(r2.how, "merge", JSON.stringify(r2)); assert.equal(git(c.work, "rev-list", "--count", "--merges", "HEAD"), "1");
  // (Both changed the same line: undone, nothing changed.)
  writeFileSync(path.join(c.work, "a.txt"), "MINE\ntwo\nthree\n"); git(c.work, "commit", "-qam", "mine a");
  const before = git(c.work, "rev-parse", "HEAD");
  upstream(c, "main", "a.txt", "THEIRS\ntwo\nthree\n");
  const r3 = await G.localPullNow(pullRunner(c), { auth });
  assert.equal(r3.ok, false); assert.match(r3.why, /merge was undone/);
  assert.equal(git(c.work, "rev-parse", "HEAD"), before); assert.equal(git(c.work, "status", "--porcelain"), "");
  // (A named branch; a branch GitHub doesn't have; a bad name; a failed token.)
  const c2 = clone();
  upstream(c2, "main", "x.txt", "x\n");
  git(c2.seed, "checkout", "-q", "-b", "coder/other"); writeFileSync(path.join(c2.seed, "o.txt"), "o\n"); git(c2.seed, "add", "-A"); git(c2.seed, "commit", "-qm", "other"); git(c2.seed, "push", "-q", c2.bare, "coder/other");
  const r4 = await G.localPullNow(pullRunner(c2), { branch: "coder/other", auth });
  assert.equal(r4.ok, true); assert.equal(r4.from, "origin/coder/other"); assert.equal(readFileSync(path.join(c2.work, "o.txt"), "utf8"), "o\n");
  assert.match((await G.localPullNow(pullRunner(c2), { branch: "nope", auth })).why, /GitHub has no branch nope/);
  assert.match((await G.localPullNow(pullRunner(c2), { branch: "a b;rm", auth })).why, /branch name/);
  assert.match((await G.localPullNow(pullRunner(c2), { auth: async () => ({ error: "error: no access" }) })).why, /no access/);
  assert.equal(git(c2.bare, "rev-list", "--count", "main"), "2", "nothing pushed");
});

test("GH4 the page's settings: the Pull row asks by default; Never refuses; Always allow lets a push go with no card", async () => {
  const row = GITHUB_ROWS.find((r) => r.id === "github:pull");
  assert.ok(row); assert.equal(row.def, "ask"); assert.deepEqual([...row.rules], ["pull"]);
  for (const id of ["github:push_branch", "github:pull_request"]) assert.equal(GITHUB_ROWS.find((r) => r.id === id).def, "ask", id);
  const never = applyToolChoices({ allow: [] }, { "github:pull": "deny" });
  assert.ok(never.toolChoices.deny.includes("pull"));
  assert.match(readFileSync(path.join(ROOT, "public/coder.js"), "utf8"), /pull: 'Pull from GitHub' \}/);
  // (Never: refused, nothing pulled.)
  const c = clone();
  upstream(c, "main", "n.txt", "n\n");
  const n = await harness({ folder: c.work, turn: { kind: "github" }, ghConnected: true, rules: never, calls: [{ name: "pull", args: {} }] });
  assert.ok(!n.tools.includes("pull") || /denied|Never|not allowed|No such tool/i.test(String(n.replies[0] && n.replies[0].output)), JSON.stringify(n.replies));
  assert.throws(() => readFileSync(path.join(c.work, "n.txt")), "nothing pulled");
  // (Ask, unanswered: nothing pulled.)
  const a = await harness({ folder: c.work, turn: { kind: "github" }, ghConnected: true, mode: "default", answer: false, waitMs: 4000, rules: applyToolChoices({ allow: [] }, {}, { starting: true }), calls: [{ name: "pull", args: {} }] });
  assert.ok(a.tools.includes("pull"));
  assert.throws(() => readFileSync(path.join(c.work, "n.txt")), "unanswered: nothing pulled");
  // (Always allow on push_branch: pushed with no one answering.)
  const p = clone();
  const al = await harness({ folder: p.work, turn: { kind: "github" }, ghConnected: true, mode: "default", answer: false, waitMs: 30000, rules: applyToolChoices({ allow: [] }, { "github:push_branch": "allow" }, { starting: true }), calls: [{ name: "push_branch", args: { message: "x" } }] });
  assert.equal(git(p.bare, "rev-parse", "coder/local-bugs1"), git(p.bare, "rev-parse", "main"), JSON.stringify(al.replies));
});

// ── The Worker ──
const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
async function workerSetup({ connected = true, push = true } = {}) {
  const bucket = mkBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url), m = init.method || "GET";
    calls.push({ m, u, auth: init.headers && init.headers.authorization, body: init.body ? JSON.parse(init.body) : null });
    if (m === "GET" && /\/repos\/ana\/shop$/.test(u)) return Response.json({ full_name: "ana/shop", default_branch: "main", permissions: { push } });
    if (m === "GET" && /\/repos\/ana\/shop\/pulls\/7$/.test(u)) return Response.json({ number: 7, title: "Fix it", state: "open", draft: true, node_id: "PR_x", user: { login: "ana" } });
    if (m === "GET" && /\/(comments|reviews)\?/.test(u)) return Response.json([]);
    if (m === "POST" && /\/issues\/7\/comments$/.test(u)) return Response.json({ id: 1, html_url: "https://github.com/ana/shop/pull/7#c1" }, { status: 201 });
    return Response.json({ message: "nope" }, { status: 404 });
  };
  const deps = { authUser: async () => me, coderAllowed: R.coderAllowed, fetchFn };
  const INSTALL = "0123456789abcdef0123456789abcdef";
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps);
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify({ ...L.localChatMeta("local-abc1", { folder: "/Users/ana/.coder/repos/ana__shop", computer: "Mac", computerId: INSTALL }), pr: { number: 7, url: "u" }, prRepo: "ana/shop" }));
  if (connected) await saveConnection(env, bucket, uid, { access: "ghu_secret_token" }, "ana");
  const ask = async (body, headers = { "x-coder-desktop": cred }) => {
    const r = await EA.handleLocalEnv(new Request("https://gofarther.dev" + EA.ENV_PATH, { method: "POST", headers: { "content-type": "application/json", "x-coder-local-chat": "local-abc1", ...headers }, body: JSON.stringify(body) }), env, deps);
    return { status: r.status, text: await r.clone().text(), data: await r.json() };
  };
  return { calls, ask };
}

test("GH5 the Worker: gh_status; pr_read and pr_update on the workspace's own repository only, never a merge", async () => {
  const w = await workerSetup();
  assert.deepEqual((await w.ask({ action: "gh_status" })).data, { connected: true });
  assert.equal((await w.ask({ action: "gh_status" }, {})).status, 403, "the desktop credential only");
  assert.deepEqual((await (await workerSetup({ connected: false })).ask({ action: "gh_status" })).data, { connected: false });
  // (pr_read: the chat's own pull request, or by number; never another repository's.)
  const r = await w.ask({ action: "pr_read", localRepo: "ana/shop" });
  assert.match(r.data.text, /Pull request #7 in ana\/shop: Fix it/); assert.doesNotMatch(r.text, /ghu_secret_token/);
  assert.match((await w.ask({ action: "pr_read", localRepo: "ana/shop", pr: "https://github.com/evil/x/pull/1" })).data.error, /not this workspace's repository/);
  assert.match((await w.ask({ action: "pr_read", localRepo: "ana/shop", repo: "evil/x" })).data.error, /not this workspace's repository/);
  assert.match((await w.ask({ action: "pr_read", localRepo: "../x" })).data.error, /could not be read/);
  // (pr_update: comment works; merge is no op of its; a read-only repository refused; without localRepo still refused.)
  const c = await w.ask({ action: "pr_update", localRepo: "ana/shop", op: "comment", body: "Thanks" });
  assert.ok(!c.data.error, c.text);
  assert.match((await w.ask({ action: "pr_update", localRepo: "ana/shop", op: "merge" })).data.error, /ready, draft, resolve, reply or comment/);
  assert.ok(!w.calls.some((x) => /\/merge$/.test(x.u) || x.m === "DELETE" || x.m === "PUT"), "no merge, no delete");
  assert.ok((await (await workerSetup({ push: false })).ask({ action: "pr_update", localRepo: "ana/shop", op: "comment", body: "x" })).data.error);
  assert.match((await w.ask({ action: "pr_read" })).data.error, /not available in a local chat/);
  assert.match((await (await workerSetup({ connected: false })).ask({ action: "pr_read", localRepo: "ana/shop" })).data.error, /GitHub connection has ended/);
});

function harness(spec) {
  const dir = tmp("spec"), file = path.join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: path.join(ROOT, "container"), home: tmp("hh"), worker: true, ...spec }));
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(HERE, "local-bugs-harness.mjs"), file], { env: { ...GENV, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => p.kill("SIGKILL"), 110_000);
    p.on("close", () => { clearTimeout(t); let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; } if (!j || j.error) return no(new Error("harness: " + ((j && j.error) || err.slice(-600)))); ok(j); });
  });
}

// ── Fixes from the live test (2026-12-11) ──
import { shownTool, toolChoiceAskWhy, toolChoiceDenied } from "../container/coder-perms.mjs";
test("GH6 ask cards name the GitHub tools as the Connectors page does, never mcp__github__…", () => {
  for (const [n, w] of [["push_branch", "Push branch"], ["pull_request", "Create pull request"], ["pull", "Pull from GitHub"]]) {
    assert.equal(shownTool("mcp__github__" + n), w);
    assert.equal(toolChoiceAskWhy("mcp__github__" + n), "Your Connectors page (GitHub) says to ask before Coder uses " + w + ".");
    assert.doesNotMatch(toolChoiceDenied("mcp__github__" + n), /mcp__/);
  }
  assert.equal(GITHUB_ROWS.find((r) => r.id === "github:pull").name, "Pull from GitHub");
  assert.equal(toolChoiceAskWhy("Bash"), "Your Permissions page says to ask before Coder uses Bash.");
});

test("GH7 each chat its own branch: a new chat never continues another chat's; another chat's uncommitted work is never committed; a worktree branches from where it is", async () => {
  const c = clone();
  const r = runner(c.work);
  // (Chat A starts on main: its own branch from main, carrying nothing.)
  assert.deepEqual(await G.ensureChatBranch(r, "local-aaaa1"), { ok: true, branch: "coder/local-aaaa1", moved: true });
  writeFileSync(path.join(c.work, "a1.txt"), "A's commit\n"); git(c.work, "add", "-A"); git(c.work, "commit", "-qm", "A work");
  writeFileSync(path.join(c.work, "a2.txt"), "A's uncommitted\n");
  // (An old chat B in the same shared copy while A has uncommitted work: refused, A's files named, nothing committed.)
  const b = await G.ensureChatBranch(r, "local-bbbb2");
  assert.equal(b.ok, false); assert.match(b.why, /another chat's uncommitted changes on coder\/local-aaaa1 \(a2\.txt\)/);
  assert.equal(git(c.work, "rev-parse", "--abbrev-ref", "HEAD"), "coder/local-aaaa1");
  assert.match(git(c.work, "status", "--porcelain"), /a2\.txt/);
  assert.equal(git(c.work, "rev-list", "--count", "coder/local-aaaa1"), "2", "no work-in-progress commit");
  // (A clean copy: B branches from the default branch, not A's.)
  git(c.work, "add", "-A"); git(c.work, "commit", "-qm", "A more");
  assert.deepEqual(await G.ensureChatBranch(r, "local-bbbb2"), { ok: true, branch: "coder/local-bbbb2", moved: true });
  assert.equal(git(c.work, "rev-parse", "HEAD"), git(c.work, "rev-parse", "origin/main"), "B starts from main, not A's branch");
  // (Reopening A: back on A's branch with its work.)
  assert.equal((await G.ensureChatBranch(r, "local-aaaa1")).branch, "coder/local-aaaa1");
  assert.equal(readFileSync(path.join(c.work, "a2.txt"), "utf8"), "A's uncommitted\n");
  // (A chat's own worktree, detached at the branch picked: its branch starts there, its own uncommitted work comes along.)
  git(c.work, "switch", "-q", "-c", "feature/picked", "origin/main");
  writeFileSync(path.join(c.work, "p.txt"), "picked\n"); git(c.work, "add", "-A"); git(c.work, "commit", "-qm", "picked");
  const wt = path.join(tmp("wts"), "one");
  git(c.work, "worktree", "add", "-q", "--detach", wt, "feature/picked");
  writeFileSync(path.join(wt, "q.txt"), "mine\n");
  assert.deepEqual(await G.ensureChatBranch(runner(wt), "local-cccc3"), { ok: true, branch: "coder/local-cccc3", moved: true });
  assert.equal(git(wt, "rev-parse", "HEAD"), git(c.work, "rev-parse", "feature/picked"));
  assert.equal(readFileSync(path.join(wt, "q.txt"), "utf8"), "mine\n");
  assert.equal(git(c.work, "rev-parse", "--abbrev-ref", "HEAD"), "feature/picked", "the other copy untouched");
  assert.equal(git(c.bare, "rev-list", "--count", "main"), "1", "nothing pushed");
  assert.doesNotMatch(readFileSync(path.join(ROOT, "container/local-git.mjs"), "utf8"), /Work in progress \(kept on this chat's branch/);
  // (The turn starts there: coder-agent.mjs calls beforeChange first in a GitHub workspace.)
  assert.match(readFileSync(path.join(ROOT, "container/coder-agent.mjs"), "utf8"), /if \(isLocal && deps && deps\.localGh && typeof deps\.beforeChange === "function"\) \{ try \{ await deps\.beforeChange\(\); \}/);
});
