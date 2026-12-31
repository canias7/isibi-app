// GITHUB'S ON/OFF AND ITS TOOLS' NEVER, ON THE SERVER (2026-12-27; src/coder-ghgate.mjs): refused in cloud and local chats, not only
// left out of what Coder is offered. Real chats on the rig's machine, with a stand-in for GitHub and for the model. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";
import { handleEnvApi, handleLocalEnv, LOCAL_GITHUB_ACTIONS, LOCAL_GITHUB_SAID } from "../src/coder-envapi.mjs";
import * as L from "../src/coder-local.mjs";
import { handleGit, gitPass } from "../src/coder-git.mjs";
import { githubApi } from "../src/coder-egress.mjs";
import { modelPass } from "../src/coder-model-gate.mjs";
import { toolsPageFor } from "../src/coder-routes.mjs";
import { userToken, saveConnection, setGithubOff, GITHUB_OFF } from "../src/coder-github.mjs";
import { writeConnectorSettings } from "../src/coder-mcp.mjs";
import { ghRequestTool, githubGate } from "../src/coder-ghgate.mjs";
import { autofixLooks, watchedByRepo } from "../src/coder-ghcloud.mjs";
import { GITHUB_ROWS, applyToolChoices } from "../container/coder-toolchoices.mjs";

const going = async (f, opts) => { const r = await ghRig(opts); try { await f(r, r.g); } finally { r.stop(); } };
const post = (body, user) => ({ method: "POST", body, user });
const turnOff = async (r, off = true, user) => { const x = await r.json("github/state", post({ off }, user)); assert.equal(x.status, 200, JSON.stringify(x)); assert.equal(x.off, off); };
const never = async (r, tool, value = "deny") => assert.equal((await r.json("tool-choices", post({ id: "github:" + tool, value }))).status, 200);
const open = async (r, body = {}) => { const x = await r.json("projects", post({ repo: REPO, ...body })); assert.equal(x.status, 200, JSON.stringify(x)); return x.project.id; };
const settle = async (r) => { await r.tick(); await r.settle(); await r.tick(); };
const branches = (g) => execFileSync("git", ["-C", g.bare, "for-each-ref", "--format=%(refname:short)", "refs/heads"], { encoding: "utf8" }).trim().split("\n");
/** A running cloud job's call to Coder's server, with its pass. */
const jobCall = async (r, id, body) => {
  const m = r.meta(id), chat = "u1/" + id, turn = String(m.turn), until = String(Date.now() + 60_000);
  const was = globalThis.fetch; globalThis.fetch = r.deps.fetchFn;
  try { return await (await handleEnvApi(new Request("https://gofarther.dev/api/coder/environment", { method: "POST", headers: { "content-type": "application/json", "x-coder-chat": chat, "x-coder-turn": turn, "x-coder-until": until, "x-coder-model": await modelPass(r.env, chat, turn, until) }, body: JSON.stringify(body) }), r.env)).json(); }
  finally { globalThis.fetch = was; }
};
const gitCall = async (r, id, service) => {
  const m = r.meta(id), chat = "u1/" + id, turn = String(m.turn), until = String(Date.now() + 60_000);
  const x = await handleGit(new Request("https://gofarther.dev/api/coder/git/" + REPO + ".git/info/refs?service=" + service, { headers: { "x-coder-chat": chat, "x-coder-turn": turn, "x-coder-until": until, "x-coder-git": await gitPass(r.env, chat, turn, until) } }), r.env, { fetchFn: async () => new Response("refs", { status: 200 }) });
  return { status: x.status, text: await x.text() };
};
const ghCall = (r, id, method, path) => githubApi(new Request("https://x/", { method: "POST", headers: { "x-coder-method": method }, body: "{}" }), r.env, r.bucket, "u1", r.meta(id), new URL("https://api.github.com" + path), { fetchFn: async () => new Response("[]", { status: 200 }) });

test("the switch: off keeps the sign-in, signing in again turns it on, a renewed login stays off, and it needs a connection", () => going(async (r) => {
  assert.deepEqual([(await r.json("github")).connected, (await r.json("github")).off], [true, undefined]);
  await turnOff(r);
  const s = await r.json("github"); assert.deepEqual([s.connected, s.off, s.login], [true, true, "ana"]);
  let why = ""; assert.equal(await userToken(r.env, r.bucket, "u1", { onFail: (k) => { why = k; } }), null); assert.equal(why, "off");
  assert.equal((await userToken(r.env, r.bucket, "u1", { evenOff: true })).token, "ana-token");
  assert.equal((await r.json("github/state", post({ off: "yes" }))).status, 400);
  await turnOff(r, false); assert.equal((await userToken(r.env, r.bucket, "u1")).token, "ana-token");
  // A login that is renewed while GitHub is off.
  await saveConnection(r.env, r.bucket, "u1", { access: "old", expires: Date.now() + 1000, refresh: "r1" }, "ana"); await setGithubOff(r.bucket, "u1", true);
  const t = await userToken(r.env, r.bucket, "u1", { evenOff: true, fetchFn: async () => new Response(JSON.stringify({ access_token: "new", expires_in: 28800, refresh_token: "r2" }), { status: 200, headers: { "content-type": "application/json" } }) });
  assert.equal(t.token, "new"); assert.equal((await r.json("github")).off, true);
  await saveConnection(r.env, r.bucket, "u1", { access: "again" }, "ana"); assert.equal((await r.json("github")).off, undefined);
  await turnOff(r); assert.equal((await r.json("github/disconnect", post({}))).status, 200);
  assert.equal((await r.json("github/state", post({ off: true }))).status, 409);
  assert.equal(r.bucket.read("coder/u1/github.json"), null);
}));

test("off, opening a repository says so in a few words, and starts working again once it is on", () => going(async (r) => {
  await turnOff(r);
  for (const [p, o] of [["projects", post({ repo: REPO })], ["github/repos"], ["github/branches?repo=" + REPO], ["github/pulls?repo=" + REPO]]) {
    const x = await r.json(p, o); assert.deepEqual([x.status, x.error, x.connect], [409, GITHUB_OFF, undefined], p);
  }
  await turnOff(r, false); await open(r);
}));

test("off, a chat that has its files goes on without GitHub: no GitHub tool offered, the work kept in the chat, nothing pushed", () => going(async (r, g) => {
  const id = await open(r); await r.json("tool-choices", post({ id: "write", value: "allow" }));
  r.answer = () => say("Hello."); await r.send(id, "hi"); await r.settle();
  await turnOff(r);
  const calls = [{ id: "c1", type: "function", function: { name: "write", arguments: JSON.stringify({ file_path: "b.txt", content: "new\n" }) } }];
  calls.push({ id: "c2", type: "function", function: { name: "pr_read", arguments: "{}" } });
  let n = 0; r.answer = () => (n++ ? say("Made it.") : say("", calls));
  const x = await r.send(id, "make b.txt"); assert.equal(x.status, 200, JSON.stringify(x)); await r.settle();
  // (Told at once that the tools are gone, and refused when it calls one all the same.)
  const told = JSON.stringify(r.seen.at(-1).messages);
  assert.match(told, /Switched off by the owner in Plugins, under Connectors, GitHub: auto_fix, pr_comments, pr_read/);
  assert.match(told, /Permission to use Read pull request has been denied: it is off or set to Never in Plugins/);
  assert.ok(!branches(g).includes("coder/" + id), branches(g).join());
  assert.equal(r.meta(id).unpushed, 1); assert.ok(r.meta(id).commits.at(-1).sha);
  assert.ok(r.events(id).some((e) => e.type === "github" && e.text.startsWith("Not pushed. " + GITHUB_OFF)), JSON.stringify(r.events(id).filter((e) => e.type === "github")));
  for (const [p, b] of [["push", {}], ["pr", {}], ["autofix", { on: true }], ["undo", {}]]) { const y = await r.json("projects/" + id + "/" + p, post(b)); assert.deepEqual([y.status, y.error], [409, GITHUB_OFF], p); }
  // On again: the person's Push sends what was kept.
  await turnOff(r, false); const y = await r.json("projects/" + id + "/push", post({})); assert.equal(y.status, 200, JSON.stringify(y));
  assert.ok(branches(g).includes("coder/" + id));
}));

test("cloud: a running job's calls are refused by the server when GitHub is off, or that tool is on Never", () => going(async (r) => {
  const id = await open(r);
  await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), turn: 1, status: "running", pr: { number: 5, url: "x" } });
  const ACT = { pr_read: ["pr_read", {}], pull_request: ["pull_request", { title: "T" }], pr_update: ["pull_request", { op: "comment", body: "x" }], pr_review: ["pr_comments", { comments: [{ path: "a.txt", line: 1, body: "x" }] }], pr_diff: ["review", {}] };
  for (const [action, [tool, more]] of Object.entries(ACT)) {
    await never(r, tool); assert.match((await jobCall(r, id, { action, ...more })).error, /is set to Never\. Change it in Plugins/, action);
    await never(r, tool, "ask"); assert.ok(!/Never|GitHub is off/.test(String((await jobCall(r, id, { action, ...more })).error || "")), action + " on Ask");
  }
  assert.equal((await gitCall(r, id, "git-receive-pack")).status, 200);
  await never(r, "push_branch");
  assert.equal((await gitCall(r, id, "git-receive-pack")).status, 403); assert.equal((await gitCall(r, id, "git-upload-pack")).status, 200, "reading goes on");
  assert.equal((await ghCall(r, id, "PUT", "/repos/" + REPO + "/contents/x")).status, 403); assert.equal((await ghCall(r, id, "GET", "/repos/" + REPO + "/issues")).status, 200);
  await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), status: "idle" });
  assert.equal((await gitCall(r, id, "git-receive-pack")).status, 200, "the person's own Push button");
  await turnOff(r);
  for (const [action, [, more]] of Object.entries(ACT)) assert.equal((await jobCall(r, id, { action, ...more })).error, "error: " + GITHUB_OFF, action);
  for (const s of ["git-receive-pack", "git-upload-pack"]) { const x = await gitCall(r, id, s); assert.deepEqual([x.status, x.text.trim()], [403, GITHUB_OFF]); }
  assert.equal((await ghCall(r, id, "GET", "/repos/" + REPO + "/issues")).status, 403);
}));

test("Never at the end of a turn: nothing is pushed or opened, whatever the machine asks for", () => going(async (r, g) => {
  const id = await open(r); await never(r, "push_branch"); await never(r, "pull_request"); await r.json("tool-choices", post({ id: "write", value: "allow" }));
  const calls = [{ id: "c1", type: "function", function: { name: "write", arguments: JSON.stringify({ file_path: "b.txt", content: "new\n" }) } }, { id: "c2", type: "function", function: { name: "pull_request", arguments: JSON.stringify({ title: "T", body: "b" }) } }, { id: "c3", type: "function", function: { name: "push_branch", arguments: "{}" } }];
  let n = 0; r.answer = () => (n++ ? say("Made it.") : say("", calls));
  await r.send(id, "make b.txt and a pull request"); await r.settle();
  assert.ok(!branches(g).includes("coder/" + id)); assert.equal(g.posts.length, 0); assert.equal(r.meta(id).pr, null);
  assert.match(r.events(id).filter((e) => e.type === "github").map((e) => e.text).join("\n"), /Not pushed\. Push branch is set to Never/);
}));

test("local chats: every GitHub action is refused, on or off; off, a local turn is sent every GitHub tool on Never", () => going(async (r) => {
  assert.equal((await toolsPageFor(r.bucket, "u1"))["github:pr_read"], "allow");
  await turnOff(r);
  for (const gh of [false, true]) { const c = await toolsPageFor(r.bucket, "u1", gh); for (const row of GITHUB_ROWS) assert.equal(c[row.id], "deny", row.id); }
  // A rule the person or the repository wrote does not open one again.
  const rules = applyToolChoices({ allow: ["push_branch", "mcp__github"], ask: [], deny: [] }, await toolsPageFor(r.bucket, "u1"));
  assert.ok(["push_branch", "pull_request", "pr_update", "auto_fix", "review", "pull", "pr_read", "pr_comments", "reply_review"].every((t) => rules.toolChoices.deny.includes(t)), rules.toolChoices.deny.join());
  // The desktop app's real requests, from its own chat: GitHub on, off, and each tool on Never.
  const INSTALL = "0123456789abcdef0123456789abcdef", at = "https://gofarther.dev", deps = { authUser: async () => ({ id: "u1", email: "me@x.y" }), coderAllowed: () => true, fetchFn: async (u) => { throw new Error("no request goes out: " + u); }, cloudPaused: true };
  const { credential } = await (await L.handleDesktopRegister(new Request(at + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), r.env, deps)).json();
  await put(r, "coder/u1/local-gh1/meta.json", L.localChatMeta("local-gh1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL }));
  const refused = async () => { for (const action of LOCAL_GITHUB_ACTIONS) {
    const x = await handleLocalEnv(new Request(at + "/api/coder/environment", { method: "POST", headers: { "content-type": "application/json", [L.DESKTOP_HEADER]: credential, "x-coder-local-chat": "local-gh1" }, body: JSON.stringify({ action, pr: 5, on: true, title: "T" }) }), r.env, deps);
    assert.equal(x.status, 400, action); assert.equal((await x.json()).error, LOCAL_GITHUB_SAID, action);
  } };
  await refused(); await turnOff(r, false); await refused(); for (const row of GITHUB_ROWS) await never(r, row.tool); await refused();
}));

test("Turn off all connectors covers GitHub; the Mates' own switch does not", () => going(async (r) => {
  await writeConnectorSettings(r.bucket, "u1", { allOff: true }, "mates"); assert.equal((await githubGate(r.bucket, "u1")).off, false);
  await writeConnectorSettings(r.bucket, "u1", { allOff: true }); assert.equal((await githubGate(r.bucket, "u1")).no("pr_read"), GITHUB_OFF);
  assert.equal(await userToken(r.env, r.bucket, "u1"), null);
  await writeConnectorSettings(r.bucket, "u1", { allOff: false }); assert.equal((await userToken(r.env, r.bucket, "u1")).token, "ana-token");
}));

test("GitHub's news: a repository's old switches start nothing any more, and what was chosen stays stored", () => going(async (r, g) => {
  const kept = { autofix: { [REPO]: { on: true } }, review: { [REPO]: { on: true } }, indexed: [REPO] };
  await put(r, "coder/u1/gh-auto.json", kept); await put(r, "coder/gh-auto-repos/ana__shop.json", { uids: ["u1"] });
  await g.hook("check_run", g.failed()); await g.hook("pull_request", { action: "opened", pull_request: g.prs[5] });
  await g.hook("pull_request_review_comment", { ...g.comment("ana", "rename this") });
  assert.deepEqual([g.jobs().length, g.posts.length, r.keys("coder/u1/").filter((k) => /meta\.json$/.test(k)).length], [0, 0, 0]);
  assert.equal(await watchedByRepo(r.bucket, { uid: "u1", id: "x" }, REPO, { number: 5 }), null);
  for (const k of ["review", "autofix-repo"]) assert.equal((await r.json("gh-auto/" + k, post({ repo: REPO, on: true }))).status, 410);
  assert.deepEqual(r.bucket.read("coder/u1/gh-auto.json"), kept);
}));

test("Auto-fix in a chat on its own pull request works on Ask and Allow, and starts nothing on Never or with GitHub off; a chat the old switch opened stops until it is turned on there", () => going(async (r, g) => {
  const id = await open(r, { pr: 5, auto: "fix", needPush: true });
  assert.equal(r.meta(id).autofix, true);
  await g.hook("check_run", g.failed({ id: 21 })); assert.equal(g.jobs().length, 0, "opened by the old switch");
  assert.equal((await r.json("projects/" + id + "/autofix", post({ on: true }))).status, 200); assert.equal(r.meta(id).autofixAsked, true);
  await never(r, "auto_fix"); await g.hook("check_run", g.failed({ id: 22 })); assert.equal(g.jobs().length, 0);
  assert.match((await r.json("projects/" + id + "/autofix", post({ on: true }))).error, /Auto-fix is set to Never/);
  assert.equal((await r.json("projects/" + id + "/autofix", post({ on: false }))).status, 200, "off always works");
  await never(r, "auto_fix", "ask"); await r.json("projects/" + id + "/autofix", post({ on: true }));
  await turnOff(r); await g.hook("check_run", g.failed({ id: 23 })); assert.equal(g.jobs().length, 0);
  await turnOff(r, false);
  await g.hook("check_run", g.failed({ id: 24 })); assert.equal(g.jobs().length, 1);
  // Switched off while it waits: it does not start, and does not wait on.
  await turnOff(r); await settle(r); assert.equal(g.jobs().length, 0); assert.equal(r.seen.length, 0);
  await turnOff(r, false); await never(r, "auto_fix", "allow");
  await g.hook("check_run", g.failed({ id: 25 })); r.answer = () => say("Fixed."); await settle(r);
  assert.equal(r.seen.length, 1);
}));

test("@coder and @coder review on GitHub start nothing while GitHub is off; Code review on Never stops the review", () => going(async (r, g) => {
  const cm = (id, body) => g.hook("issue_comment", { action: "created", issue: { number: 5, pull_request: { url: "x" }, title: "Two", author_association: "OWNER" }, comment: { id, user: { login: "ana", type: "User" }, body }, sender: { login: "ana", type: "User" } });
  await turnOff(r); await cm(1, "@coder review"); await cm(2, "@coder hello");
  assert.deepEqual([g.jobs().length, g.posts.length], [0, 0]);
  await turnOff(r, false); await never(r, "review"); await cm(3, "@coder review"); assert.equal(g.jobs().length, 0);
  await never(r, "review", "allow"); await cm(4, "@coder review"); assert.equal(g.jobs().length, 1);
}));

test("what one of gh's requests is", () => {
  const p = "/repos/a/b", w = (m, x) => ghRequestTool(m, p + x);
  assert.deepEqual([w("GET", "/pulls/5"), w("GET", "/issues"), w("POST", "/pulls"), w("PATCH", "/pulls/5"), w("POST", "/pulls/5/comments"), w("POST", "/pulls/5/reviews"), w("PUT", "/pulls/5/merge"), w("PUT", "/contents/a.txt"), w("POST", "/git/refs"), w("POST", "/merges"), w("POST", "/issues")],
    ["pr_read", "", "pull_request", "pull_request", "pr_comments", "pr_comments", "push_branch", "push_branch", "push_branch", "push_branch", ""]);
  // (Written another way, it is the same request.)
  assert.deepEqual([w("PUT", "/%70ulls/5/merge"), w("PUT", "//pulls//5/merge"), w("PUT", "/pulls/5/merge/"), w("GET", "/%70ulls/5"), w("POST", "/%")], ["push_branch", "push_branch", "push_branch", "pr_read", ""]);
});

test("gh's requests go to GitHub as the method they are: one named in a header is left out", () => going(async (r) => {
  const id = await open(r), sent = [], h = Buffer.from(JSON.stringify({ accept: "application/json", "X-HTTP-Method-Override": "PUT", "x-method-override": "PUT", "x-http-method": "PUT" })).toString("base64url");
  await githubApi(new Request("https://x/", { method: "POST", headers: { "x-coder-method": "POST", "x-coder-headers": h }, body: "{}" }), r.env, r.bucket, "u1", r.meta(id), new URL("https://api.github.com/repos/" + REPO + "/issues"), { fetchFn: async (u, o) => { sent.push(o); return new Response("[]", { status: 200 }); } });
  assert.equal(sent.length, 1); assert.deepEqual([sent[0].method, sent[0].headers.accept, Object.keys(sent[0].headers).filter((k) => /method/.test(k))], ["POST", "application/json", []]);
}));
