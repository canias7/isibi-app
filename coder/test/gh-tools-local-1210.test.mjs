// THE CLOUD'S GITHUB TOOLS, BACK FOR LOCAL GITHUB CHATS (2026-12-10): a local chat whose folder is a clone with a github.com
// origin gets push_branch and pull_request again.
//   GT1  The chat's own branch: on its first change the folder moves off the default branch onto coder/<chat>, carrying the
//        work; another branch the person chose is kept; nothing is ever committed on the default branch (real git).
//   GT2  The push (local-git.mjs localPushNow): commits and pushes the chat's own branch only, to a real bare repository; the
//        default branch (and main/master) count as protected and are never pushed to.
//   GT3  Merging is refused (gh pr merge, GitHub's merge API); push/PR commands still ask first (aiPushWhy).
//   GT4  The Worker's route (handleLocalEnv, action pull_request with localRepo): only with the desktop credential; opens a
//        DRAFT pull request with the person's GitHub sign-in (mocked GitHub), refuses the default and protected branches and a
//        read-only repository, saves the number on the chat so Recents shows it, and no token goes back.
//   GT5  End to end, the real local runner: push_branch and pull_request are offered only for a github.com clone; each asks
//        first even in bypass (a "no" pushes nothing), and a "yes" pushes the chat's branch with "Pushed to the branch …".
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../container/local-git.mjs";
import * as A from "../container/coder-agent.mjs";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as EA from "../src/coder-envapi.mjs";
import { saveConnection } from "../src/coder-github.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "ght-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

/** A bare "GitHub" repository with main, and a clone whose origin reads https://github.com/ana/shop.git (pushes go to the bare). */
function clone() {
  const bare = tmp("bare"), seed = tmp("seed"), work = tmp("work");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(work, "clone", "-q", bare, ".");
  git(work, "remote", "set-url", "origin", "https://github.com/ana/shop.git");
  git(work, "config", "url." + bare + ".pushInsteadOf", "https://github.com/ana/shop.git");
  git(work, "config", "user.name", "Ana"); git(work, "config", "user.email", "ana@x.y");
  return { bare, work };
}
const runner = (cwd) => G.runIn(cwd, GENV);

test("GT1 the chat's own branch from its first change; another branch is kept; the default branch gets no commit", async () => {
  const { work, bare } = clone();
  assert.equal(G.chatBranchFor("local-abc123def4567"), "coder/local-abc123");
  assert.equal(G.localGithubRepoSync(work, GENV), "ana/shop");
  writeFileSync(path.join(work, "a.txt"), "two\n");
  const r = await G.ensureChatBranch(runner(work), "local-abc123");
  assert.deepEqual(r, { ok: true, branch: "coder/local-abc123", moved: true });
  assert.equal(git(work, "rev-parse", "--abbrev-ref", "HEAD"), "coder/local-abc123");
  assert.match(git(work, "status", "--porcelain"), /a\.txt/, "the work came along");
  assert.equal((await G.ensureChatBranch(runner(work), "local-abc123")).moved, false, "once there, it stays");
  git(work, "switch", "-q", "-c", "feature/mine");
  // (Since 2026-12-11 only a coder/… branch is kept: the work moves off any other branch onto the chat's own.)
  assert.deepEqual(await G.ensureChatBranch(runner(work), "local-abc123"), { ok: true, branch: "coder/local-abc123", moved: true });
  assert.equal(git(bare, "rev-parse", "main"), git(work, "rev-parse", "origin/main"), "main untouched");
});

test("GT2 the push: the chat's branch is committed and pushed to the real bare repository; the default branch never", async () => {
  const { work, bare } = clone();
  const mainWas = git(bare, "rev-parse", "main");
  writeFileSync(path.join(work, "b.txt"), "new\n");
  const p = await G.localPushNow(runner(work), { chat: "local-xyz999", message: "Add b" });
  assert.equal(p.ok, true, JSON.stringify(p)); assert.equal(p.branch, "coder/local-xyz999"); assert.equal(p.changed, true); assert.equal(p.pushed, true); assert.equal(p.repo, "ana/shop");
  assert.equal(git(bare, "rev-parse", "coder/local-xyz999"), p.sha);
  assert.equal(git(bare, "log", "-1", "--format=%s", "coder/local-xyz999"), "Add b");
  assert.equal(git(bare, "rev-parse", "main"), mainWas, "nothing reached main");
  const again = await G.localPushNow(runner(work), { chat: "local-xyz999" });
  assert.equal(again.ok, true); assert.equal(again.pushed, false); assert.equal(again.changed, false);
  // (Protected: the default branch, main and master.)
  assert.match(G.protectedWhy("main", "main"), /protected branch/);
  assert.match(G.protectedWhy("trunk", "trunk"), /protected branch/);
  assert.match(G.protectedWhy("master", "trunk"), /protected branch/);
  assert.equal(G.protectedWhy("coder/x", "main"), "");
  // (A folder with no GitHub origin: nothing.)
  const plain = tmp("plain"); git(plain, "init", "-q", "-b", "main");
  assert.match((await G.localPushNow(runner(plain), { chat: "local-q" })).why, /no GitHub repository/);
  assert.equal(G.localGithubRepoSync(plain, GENV), "");
});

test("GT3 merging is refused; pushes and pull requests by command still ask first", () => {
  for (const c of ["gh pr merge 5 --squash", "cd x && gh pr merge", "gh api -X PUT repos/ana/shop/pulls/5/merge"]) assert.ok(G.aiMergeWhy(c), c);
  for (const c of ["gh pr view 5", "git merge main", "gh api repos/ana/shop/pulls/5"]) assert.equal(G.aiMergeWhy(c), "", c);
  assert.ok(G.aiPushWhy("git push origin HEAD")); assert.ok(G.aiPushWhy("gh pr create --draft"));
  assert.equal(A.localToolOff("push_branch", {}), true);
  assert.equal(A.localToolOff("push_branch", { localGh: { repo: "ana/shop" } }), false);
  assert.equal(A.localToolOff("pull_request", { localGh: { repo: "ana/shop" } }), false);
  assert.equal(A.localToolOff("pr_update", { localGh: { repo: "ana/shop" } }), false, "pr_update too since 2026-12-11");
  assert.equal(A.localToolOff("pr_comments", { localGh: { repo: "ana/shop" } }), false, "pr_comments too since 2026-12-11 (gh-review-1211)");
  assert.equal(A.localToolOff("reply_review", { localGh: { repo: "ana/shop" } }), true, "reply_review stays the cloud's");
});

// ── The Worker's route ──
const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
async function workerSetup({ push = true, protectedHead = false } = {}) {
  const bucket = mkBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url), m = init.method || "GET";
    calls.push({ m, u, auth: init.headers && init.headers.authorization, body: init.body ? JSON.parse(init.body) : null });
    if (m === "GET" && /\/repos\/ana\/shop$/.test(u)) return Response.json({ full_name: "ana/shop", default_branch: "main", permissions: { push } });
    if (m === "GET" && /\/repos\/ana\/shop\/branches\//.test(u)) return Response.json({ name: "x", protected: protectedHead });
    if (m === "GET" && /\/pulls\?/.test(u)) return Response.json([]);
    if (m === "POST" && /\/repos\/ana\/shop\/pulls$/.test(u)) return Response.json({ number: 42, html_url: "https://github.com/ana/shop/pull/42", draft: true }, { status: 201 });
    return Response.json({ message: "nope" }, { status: 404 });
  };
  const deps = { authUser: async () => me, coderAllowed: R.coderAllowed, fetchFn };
  const INSTALL = "0123456789abcdef0123456789abcdef";
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps);
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  await saveConnection(env, bucket, uid, { access: "ghu_secret_token" }, "ana");
  const ask = async (body, headers = { "x-coder-desktop": cred }) => {
    const r = await EA.handleLocalEnv(new Request("https://gofarther.dev" + EA.ENV_PATH, { method: "POST", headers: { "content-type": "application/json", "x-coder-local-chat": "local-abc1", ...headers }, body: JSON.stringify(body) }), env, deps);
    return { status: r.status, text: await r.clone().text(), data: await r.json() };
  };
  return { bucket, calls, ask, cred };
}

test("GT4 the Worker opens a pull request, normal or a draft as asked, with the desktop credential only; refuses default, protected and read-only; saves the number", async () => {
  const w = await workerSetup();
  const pr = { action: "pull_request", title: "Add b", body: "What and why", localRepo: "ana/shop", head: "coder/local-abc1" };
  // (No desktop credential, a wrong one, or a page's Origin: refused, GitHub never asked.)
  assert.equal((await w.ask(pr, {})).status, 403);
  assert.equal((await w.ask(pr, { "x-coder-desktop": "0123456789abcdef0123456789abcdef.AAAAAAAAAAAAAAAAAAAAAAAA" })).status, 403);
  assert.equal((await w.ask(pr, { "x-coder-desktop": w.cred, origin: "https://evil.example" })).status, 403);
  assert.equal(w.calls.length, 0);
  const ok = await w.ask({ ...pr, draft: true });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.data.number, 42); assert.equal(ok.data.url, "https://github.com/ana/shop/pull/42"); assert.equal(ok.data.draft, true);
  assert.equal(ok.data.base, "main"); assert.equal(ok.data.head, "coder/local-abc1");
  const open = w.calls.find((c) => c.m === "POST" && /\/pulls$/.test(c.u));
  assert.equal(open.body.draft, true, "a draft as asked");
  { const n = await workerSetup(), r = await n.ask(pr); assert.equal(r.data.draft, false); assert.equal("draft" in n.calls.find((c) => c.m === "POST" && /\/pulls$/.test(c.u)).body, false, "a normal one when no draft is asked for (2026-12-22)"); }
  assert.equal(open.body.head, "coder/local-abc1"); assert.equal(open.body.base, "main");
  assert.equal(open.auth, "Bearer ghu_secret_token");
  assert.doesNotMatch(ok.text, /ghu_secret_token/, "no token leaves the Worker");
  const meta = JSON.parse(w.bucket.m.get("coder/" + uid + "/local-abc1/meta.json"));
  assert.equal(meta.pr.number, 42); assert.equal(meta.where, "local");
  // (The default branch as head, a protected head, a repository the person may only read: refused, nothing opened.)
  const w2 = await workerSetup();
  assert.match((await w2.ask({ ...pr, head: "main" })).data.error, /default branch/);
  const w3 = await workerSetup({ protectedHead: true });
  assert.match((await w3.ask(pr)).data.error, /protected branch/);
  const w4 = await workerSetup({ push: false });
  assert.ok((await w4.ask(pr)).data.error);
  for (const x of [w2, w3, w4]) assert.ok(!x.calls.some((c) => c.m === "POST"), "nothing opened");
  // (Without localRepo, the cloud's pull_request is still not a local chat's.)
  assert.match((await w2.ask({ action: "pull_request", title: "x", body: "y" })).data.error, /not available in a local chat/);
  // (And the page's Recents shows the number from the chat's record: the same entry the cloud used.)
  // (Recents no longer shows "#N": owner, 2026-12-11, gh-ui-1211. The number is still saved on the chat.)
  assert.ok(!/gf-prn/.test(readFileSync(path.join(ROOT, "public/coder.js"), "utf8")));
});

function harness(spec) {
  const dir = tmp("spec"), file = path.join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: path.join(ROOT, "container"), home: tmp("home"), worker: true, ...spec }));
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(HERE, "local-bugs-harness.mjs"), file], { env: { ...GENV, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => p.kill("SIGKILL"), 110_000);
    p.on("close", () => { clearTimeout(t); let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; } if (!j || j.error) return no(new Error("harness: " + ((j && j.error) || err.slice(-600)))); ok(j); });
  });
}

test("GT5 end to end: offered only for a github.com clone; asks first even in bypass; a no pushes nothing, a yes pushes the chat's branch", async () => {
  const plain = tmp("plainf"); git(plain, "init", "-q", "-b", "main");
  const r0 = await harness({ folder: plain, calls: [] });
  assert.ok(!r0.tools.includes("push_branch") && !r0.tools.includes("pull_request"), r0.tools.join(","));

  const a = clone();
  const no = await harness({ folder: a.work, turn: { kind: "github" }, ghConnected: true, answer: false, waitMs: 4000, calls: [{ name: "write", args: { path: "c.txt", content: "hi\n" } }, { name: "push_branch", args: { message: "Add c" } }] });
  assert.ok(no.tools.includes("push_branch") && no.tools.includes("pull_request"), no.tools.join(","));
  assert.equal(git(a.work, "rev-parse", "--abbrev-ref", "HEAD"), "coder/local-bugs1", "the first change moved it to its own branch");
  assert.throws(() => git(a.bare, "rev-parse", "--verify", "coder/local-bugs1"), "unanswered: nothing pushed");

  // (Auto too: the card waits; no checker or rule lets it through.)
  const au = clone();
  await harness({ folder: au.work, turn: { kind: "github" }, ghConnected: true, mode: "auto", answer: false, waitMs: 4000, calls: [{ name: "push_branch", args: { message: "x" } }] });
  assert.throws(() => git(au.bare, "rev-parse", "--verify", "coder/local-bugs1"), "Auto, unanswered: nothing pushed");

  const b = clone();
  const yes = await harness({ folder: b.work, turn: { kind: "github" }, ghConnected: true, mode: "bypassPermissions", calls: [{ name: "write", args: { path: "c.txt", content: "hi\n" } }, { name: "push_branch", args: { message: "Add c" } }, { name: "pull_request", args: { title: "Add c", body: "why" } }] });
  const asked = JSON.stringify(yes.events);
  assert.match(String(yes.replies[1].output), /pushed to GitHub now/, JSON.stringify(yes.replies));
  assert.equal(git(b.bare, "log", "-1", "--format=%s", "coder/local-bugs1"), "Add c");
  assert.match(asked, /Pushed to the branch coder\/local-bugs1/);
  // (The pull request went to Coder's server, which has no GitHub sign-in in this harness: said plainly, nothing queued.)
  assert.match(String(yes.replies[2].output), /^error: /);
  assert.doesNotMatch(String(yes.replies[2].output), /ghu_/);
  assert.equal(git(b.bare, "rev-parse", "main"), git(b.work, "rev-parse", "origin/main"));
});
