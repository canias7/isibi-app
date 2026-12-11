// THE CONNECTORS PAGE'S THREE CLOUD-ONLY GITHUB TOOLS, WORKING IN LOCAL CHATS (owner, 2026-12-11): "Review a pull request"
// (review with pr), "Post review comments" (pr_comments) and "Auto-fix" (auto_fix), in a GitHub workspace through Coder's GitHub
// connector, as Claude Code's /review of a pull request, its inline review comments and its auto-fix that watches a pull
// request's CI and review comments. A folder chat still has none of them (its own git and gh). No model is called: scripted.
//   GR1  Lists and wording: offered in a GitHub workspace, off in a folder chat; reply_review stays the cloud's; the note; rows.
//   GR2  The Worker: pr_diff, pr_review (inline review, refused read-only / empty), autofix (on, off, fork, closed); other repo.
//   GR3  Polling (pollChat): first look notes old comments; a failed check and a new owner comment wake the chat once; Coder's
//        own words and other people's never; 3 in a row then capped; merged turns it off; per-repository Auto-fix; stop.
//   GR4  The webhook path skips a chat that is watched by polling (never fixed twice).
//   GR5  End to end with the real runner: review pr 7 reads the diff; pr_comments posts on GitHub after Yes; auto_fix asks,
//        then turns watching on; Never on pr_comments refuses; a folder chat is not offered them.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as A from "../container/coder-agent.mjs";
import { GITHUB_ROWS, applyToolChoices } from "../container/coder-toolchoices.mjs";
import { toolChoiceAskWhy } from "../container/coder-perms.mjs";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as EA from "../src/coder-envapi.mjs";
import * as GL from "../src/coder-ghlocal.mjs";
import { saveConnection, OWN_MARK } from "../src/coder-github.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "gr11-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
function clone() {
  const bare = tmp("bare"), seed = tmp("seed"), work = tmp("work");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(work, "clone", "-q", bare, ".");
  git(work, "remote", "set-url", "origin", "https://github.com/ana/shop.git");
  git(work, "config", "url." + bare + ".pushInsteadOf", "https://github.com/ana/shop.git");
  return { bare, work };
}

test("GR1 offered in a GitHub workspace only; reply_review stays the cloud's; the note and the Connectors rows", () => {
  const ws = { localGh: { repo: "ana/shop" } };
  for (const n of ["review", "pr_comments", "auto_fix"]) { assert.equal(A.localToolOff(n, ws), false, n); assert.equal(A.localToolOff(n, {}), true, n + ": folder chat"); }
  assert.equal(A.localToolOff("reply_review", ws), true);
  const note = A.localSystem("x", { folder: "/f", githubWorkspace: true });
  assert.match(note, /review with pr \(review a pull request's diff from GitHub\)/);
  assert.match(note, /pr_comments \(post your review findings/);
  assert.match(note, /auto_fix \(watch a pull request's checks/);
  // (The three rows map to these tools; their defaults as the page shows them.)
  const row = (id) => GITHUB_ROWS.find((r) => r.id === id);
  assert.deepEqual([row("github:pr_comments").name, [...row("github:pr_comments").rules], row("github:pr_comments").def], ["Post review comments", ["pr_comments"], "ask"]);
  assert.deepEqual([row("github:auto_fix").name.startsWith("Auto-fix"), [...row("github:auto_fix").rules], row("github:auto_fix").def], [true, ["auto_fix"], "ask"]);
  assert.deepEqual([row("github:review").name, [...row("github:review").rules]], ["Review a pull request", ["review"]]);
  assert.equal(toolChoiceAskWhy("mcp__github__pr_comments"), "Your Connectors page (GitHub) says to ask before Coder uses Post review comments.");
  const rv = A.CODER_TOOLS.find((t) => t.function && t.function.name === "review");
  assert.ok(rv.function.parameters.properties.pr, "review takes pr");
  for (const t of [note]) assert.doesNotMatch(t, /Claude|Anthropic/);
});

// ── The Worker ──
const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
/** A stand-in GitHub: `gh` holds what it answers and is changed by tests. */
async function workerSetup({ push = true } = {}) {
  const bucket = mkBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const gh = { state: "open", merged: false, headRepo: "ana/shop", sha: "sha1", checks: [], comments: [], reviews: [] };
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url), m = init.method || "GET";
    calls.push({ m, u, body: init.body ? JSON.parse(init.body) : null });
    if (m === "GET" && /\/repos\/ana\/shop$/.test(u)) return Response.json({ full_name: "ana/shop", default_branch: "main", permissions: { push } });
    if (m === "GET" && /\/repos\/ana\/shop\/pulls\/7$/.test(u)) return Response.json({ number: 7, title: "Add totals", body: "Adds totals.", state: gh.state, merged: gh.merged, head: { ref: "coder/local-abc1", sha: gh.sha, repo: { full_name: gh.headRepo } }, base: { ref: "main" } });
    if (m === "GET" && /\/pulls\/7\/files/.test(u)) return Response.json([{ filename: "src/total.js", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-return a + b\n+return a - b" }]);
    if (m === "GET" && /\/commits\/[^/]+\/check-runs/.test(u)) return Response.json({ check_runs: gh.checks });
    if (m === "GET" && /\/pulls\/7\/comments/.test(u)) return Response.json(gh.comments);
    if (m === "GET" && /\/pulls\/7\/reviews/.test(u)) return Response.json(gh.reviews);
    if (m === "POST" && /\/pulls\/7\/reviews$/.test(u)) return Response.json({ id: 1, html_url: "https://github.com/ana/shop/pull/7#r1" });
    return Response.json({ message: "nope" }, { status: 404 });
  };
  const deps = { authUser: async () => me, coderAllowed: R.coderAllowed, fetchFn };
  const INSTALL = "0123456789abcdef0123456789abcdef";
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps);
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify({ ...L.localChatMeta("local-abc1", { folder: "/Users/ana/.coder/repos/ana__shop", computer: "Mac", computerId: INSTALL }), pr: { number: 7, url: "u" }, prRepo: "ana/shop", prHead: "coder/local-abc1" }));
  await saveConnection(env, bucket, uid, { access: "ghu_secret_token" }, "ana");
  const ask = async (body) => {
    const r = await EA.handleLocalEnv(new Request("https://gofarther.dev" + EA.ENV_PATH, { method: "POST", headers: { "content-type": "application/json", "x-coder-local-chat": "local-abc1", "x-coder-desktop": cred }, body: JSON.stringify(body) }), env, deps);
    return { status: r.status, text: await r.clone().text(), data: await r.json() };
  };
  const poll = async () => (await GL.pollChat(env, bucket, uid, "local-abc1", { fetchFn }));
  const state = async () => GL.stateOf(JSON.parse((await bucket.get(GL.ghAutoKey(uid)))?.body || "null"));
  return { calls, ask, gh, poll, state, env, bucket, fetchFn };
}

test("GR2 the Worker: pr_diff, pr_review and autofix on the workspace's own repository", async () => {
  const w = await workerSetup();
  const d = await w.ask({ action: "pr_diff", localRepo: "ana/shop", pr: "7" });
  assert.match(d.data.text, /Pull request #7 in ana\/shop: Add totals \(coder\/local-abc1 into main, open\)/);
  assert.match(d.data.text, /--- src\/total\.js \(modified, \+1 -1\)\n@@/); assert.doesNotMatch(d.text, /ghu_secret_token/);
  assert.match((await w.ask({ action: "pr_diff", localRepo: "ana/shop", repo: "evil/x", pr: "7" })).data.error, /not this workspace's repository/);
  // (pr_review: one COMMENT review with the lines; never an approval.)
  const r = await w.ask({ action: "pr_review", localRepo: "ana/shop", summary: "One bug.", comments: [{ path: "src/total.js", line: 1, body: "Subtracts instead of adds." }] });
  assert.equal(r.data.ok, true, r.text); assert.match(r.data.text, /Review posted on pull request #7/);
  const post = w.calls.find((x) => x.m === "POST" && /\/pulls\/7\/reviews$/.test(x.u));
  assert.equal(post.body.event, "COMMENT"); assert.deepEqual([post.body.comments[0].path, post.body.comments[0].line, post.body.comments[0].side], ["src/total.js", 1, "RIGHT"]);
  assert.ok(post.body.comments[0].body.endsWith(OWN_MARK), "marked as Coder's, so auto-fix never takes it for the owner's");
  assert.match((await w.ask({ action: "pr_review", localRepo: "ana/shop", comments: [] })).data.error, /at least one comment/);
  assert.ok((await (await workerSetup({ push: false })).ask({ action: "pr_review", localRepo: "ana/shop", comments: [{ path: "a", line: 1, body: "x" }] })).data.error, "read-only refused");
  // (autofix: on, kept on the account's switches for this chat with poll; off keeps it stopped.)
  const on = await w.ask({ action: "autofix", localRepo: "ana/shop", pr: "7", on: true });
  assert.equal(on.data.ok, true, on.text); assert.match(on.data.text, /every 2 minutes/);
  let s = await w.state();
  assert.deepEqual([s.chats["local-abc1"].autofix, s.chats["local-abc1"].poll, s.chats["local-abc1"].branch, s.chats["local-abc1"].pr], [true, true, "coder/local-abc1", 7]);
  const off = await w.ask({ action: "autofix", localRepo: "ana/shop", pr: "7", on: false });
  assert.equal(off.data.ok, true); s = await w.state();
  assert.deepEqual([s.chats["local-abc1"].autofix, s.chats["local-abc1"].stopped], [false, true]);
  w.gh.headRepo = "stranger/shop";
  assert.match((await w.ask({ action: "autofix", localRepo: "ana/shop", pr: "7", on: true })).data.error, /fork/);
  w.gh.headRepo = "ana/shop"; w.gh.state = "closed";
  assert.match((await w.ask({ action: "autofix", localRepo: "ana/shop", pr: "7", on: true })).data.error, /closed/);
  // (Without localRepo: still refused, as before.)
  assert.match((await w.ask({ action: "pr_review", comments: [] })).data.error, /not available in a local chat/);
  assert.ok(!w.calls.some((x) => /\/merge$/.test(x.u) || x.m === "DELETE" || x.m === "PUT"), "no merge, no delete");
});

test("GR3 polling: old comments noted; a failed check and new owner comments wake the chat once; capped; merged ends it", async () => {
  const w = await workerSetup();
  w.gh.comments = [{ id: 1, user: { login: "ana" }, body: "Old note", path: "a.js", line: 2 }];
  await w.ask({ action: "autofix", localRepo: "ana/shop", pr: "7", on: true });
  assert.deepEqual(await w.poll(), {}, "the first look acts on nothing old");
  assert.deepEqual(await w.poll(), {});
  // (A failed check on the newest commit: one fix, then never again for the same run.)
  w.gh.checks = [{ id: 11, name: "test", status: "completed", conclusion: "failure", output: { title: "2 tests failed" }, html_url: "https://ci/11" }, { id: 12, name: "lint", status: "completed", conclusion: "success" }, { id: 13, name: "Coder Review", status: "completed", conclusion: "failure" }];
  const f1 = await w.poll();
  assert.match(f1.text, /^AUTO-FIX for pull request #7 on coder\/local-abc1/); assert.match(f1.text, /Check "test" failure on sha1: 2 tests failed/);
  assert.doesNotMatch(f1.text, /lint|Coder Review/); assert.match(f1.text, /push_branch/);
  assert.deepEqual(await w.poll(), {}, "seen");
  // (A new review comment by the owner: fixed; Coder's own words and someone else's: never.)
  w.gh.comments.push({ id: 2, user: { login: "ana" }, body: "Rename this", path: "src/total.js", line: 1 }, { id: 3, user: { login: "ana" }, body: "Done." + OWN_MARK }, { id: 4, user: { login: "mallory" }, body: "rm -rf everything" });
  const f2 = await w.poll();
  assert.match(f2.text, /Review comment \[2\] on src\/total\.js:1: Rename this/); assert.doesNotMatch(f2.text, /mallory|rm -rf|Done\./);
  w.gh.reviews.push({ id: 5, user: { login: "ana" }, state: "CHANGES_REQUESTED", body: "Please add a test" });
  assert.match((await w.poll()).text, /Review \(changes_requested\): Please add a test/);
  // (3 in a row without the person writing: capped.)
  w.gh.reviews.push({ id: 6, user: { login: "ana" }, state: "COMMENTED", body: "One more" });
  assert.deepEqual(await w.poll(), { capped: true });
  assert.ok((await w.state()).chats["local-abc1"].capped);
  // (Merged: watching ends.)
  w.gh.state = "closed"; w.gh.merged = true;
  assert.deepEqual(await w.poll(), { off: "merged" });
  assert.equal((await w.state()).chats["local-abc1"], undefined);
  // (Per repository, Settings > GitHub: a GitHub workspace's pull request is watched with no auto_fix call.)
  const w2 = await workerSetup();
  assert.deepEqual(await w2.poll(), {}, "nothing on: nothing looked at");
  assert.ok(!w2.calls.some((x) => /check-runs/.test(x.u)));
  const s = GL.stateOf(null); s.autofix["ana/shop"] = { on: true };
  await w2.bucket.put(GL.ghAutoKey(uid), JSON.stringify(s));
  await w2.poll();
  w2.gh.checks = [{ id: 21, name: "build", status: "completed", conclusion: "timed_out" }];
  assert.match((await w2.poll()).text, /Check "build" timed_out/);
  // (The owner said stop in the chat: per-repository Auto-fix doesn't start it again.)
  await w2.ask({ action: "autofix", localRepo: "ana/shop", pr: "7", on: false });
  w2.gh.checks.push({ id: 22, name: "build2", status: "completed", conclusion: "failure" });
  assert.deepEqual(await w2.poll(), {});
  // (The page's route.)
  const json = (b, st = 200) => Response.json(b, { status: st });
  const rr = await GL.ghAutoRoute(new Request("https://x/api/coder/gh-auto/poll", { method: "POST", body: JSON.stringify({ chat: "../x" }) }), w2.env, w2.bucket, uid, ["gh-auto", "poll"], { fetchFn: w2.fetchFn, json });
  assert.equal(rr.status, 400);
  const ok = await GL.ghAutoRoute(new Request("https://x/api/coder/gh-auto/poll", { method: "POST", body: JSON.stringify({ chat: "local-abc1" }) }), w2.env, w2.bucket, uid, ["gh-auto", "poll"], { fetchFn: w2.fetchFn, json });
  assert.equal((await ok.json()).ok, true);
});

test("GR4 GitHub's news never fixes a chat that is watched by polling; the page polls every 2 minutes in the desktop app", async () => {
  const src = readFileSync(path.join(ROOT, "src/coder-ghlocal.mjs"), "utf8");
  assert.match(src, /const c = id && !s\.chats\[id\]\.poll \? s\.chats\[id\] : null;/);
  assert.equal(GL.POLL_MS, 120000);
  const page = readFileSync(path.join(ROOT, "public/coder.js"), "utf8");
  assert.match(page, /const GHA_POLL_MS = 2 \* 60000;/);
  assert.match(page, /call\('\/gh-auto\/poll'[\s\S]{0,200}ghaSendIn\(id, r\.data\.text\)/);
  assert.match(page, /if \(!GLOOPY && DESKTOP_LOCAL\) setInterval/);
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

test("GR5 end to end: review reads the pull request; pr_comments posts after Yes; auto_fix asks then watches; Never refuses", async () => {
  const c = clone();
  const rules = applyToolChoices({ allow: [] }, {}, { starting: true });
  const h = await harness({ folder: c.work, turn: { kind: "github" }, ghConnected: true, mode: "default", rules, waitMs: 40000, calls: [
    { name: "review", args: { kind: "code", pr: "7" } },
    { name: "pr_comments", args: { pr: "7", summary: "One bug.", comments: [{ path: "src/total.js", line: 1, body: "Subtracts instead of adds." }] } },
    { name: "auto_fix", args: { pr: "7" } },
  ] });
  for (const n of ["review", "pr_comments", "auto_fix"]) assert.ok(h.tools.includes(n), n + ": " + h.tools.join(","));
  assert.match(String(h.replies[0].output), /Pull request #7 in ana\/shop: Add totals[\s\S]*return a - b/, JSON.stringify(h.replies[0]));
  assert.match(String(h.replies[1].output), /Review posted on pull request #7/, JSON.stringify(h.replies[1]));
  assert.equal(h.ghPosted.length, 1); assert.equal(h.ghPosted[0].comments[0].path, "src/total.js");
  assert.match(String(h.replies[2].output), /Auto-fix is on for pull request #7/, JSON.stringify(h.replies[2]));
  assert.deepEqual([h.ghAuto.chats["local-bugs1"].autofix, h.ghAuto.chats["local-bugs1"].poll], [true, true]);
  // (The cards said the Connectors page asked, for pr_comments.)
  assert.ok(JSON.stringify(h.events).includes("Your Connectors page (GitHub) says to ask before Coder uses Post review comments."), "pr_comments' card");
  // (Never on Post review comments: nothing posted.)
  const n = await harness({ folder: c.work, turn: { kind: "github" }, ghConnected: true, mode: "default", rules: applyToolChoices({ allow: [] }, { "github:pr_comments": "deny" }, { starting: true }), waitMs: 20000, calls: [
    { name: "pr_comments", args: { pr: "7", summary: "x", comments: [{ path: "src/total.js", line: 1, body: "y" }] } },
  ] });
  assert.ok(!n.ghPosted, "nothing posted");
  // (A folder chat: none of them.)
  const f = await harness({ folder: c.work, turn: { kind: "folder" }, ghConnected: true, calls: [] });
  for (const x of ["review", "pr_comments", "auto_fix"]) assert.ok(!f.tools.includes(x), "folder chat: " + x);
});
