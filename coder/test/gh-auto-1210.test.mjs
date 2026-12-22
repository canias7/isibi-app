// GITHUB AUTOMATION FOR LOCAL GITHUB CHATS (owner, 2026-12-10): Create PR back on the Changes card, Auto-fix, @coder on a pull
// request, code review and GitHub-event Schedule tasks. GitHub's webhook reaches the Worker (src/coder-mentions.mjs ->
// src/coder-ghlocal.mjs), which queues commands for the account; the desktop app picks them up on its Remote Control sync
// (src/coder-remote.mjs, desktop/remote.js) and runs them locally (public/coder.js ghaApply, desktop/scheduled.js fireEvent).
// Mocked GitHub (webhooks and API), an in-memory bucket; no model is ever called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { handleWebhook } from "../src/coder-mentions.mjs";
import { ghAutoRoute, localGithubEvent, ghAutoKey, ghQueueKey, repoIndexKey, queueSync, enqueue, QUEUE_MAX, eventName, anyOn, stateOf } from "../src/coder-ghlocal.mjs";
import { handleRemote } from "../src/coder-remote.mjs";
import { desktopCredential } from "../src/coder-local.mjs";
import { OWN_MARK, seal } from "../src/coder-github.mjs";
import { AUTOFIX_MAX } from "../src/coder-mentions.mjs";
import { LOCAL_PATHS } from "../container/coder-local.mjs";

const require = createRequire(import.meta.url);
const { makeRemote } = require("../desktop/remote.js");
const { makeScheduled, checkSchedule } = require("../desktop/scheduled.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

function bucket() {
  const m = new Map();
  return {
    m, writes: 0,
    get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null),
    head: async (k) => (m.has(k) ? {} : null),
    put: async function (k, v) { this.writes++; m.set(k, String(v)); },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }),
  };
}
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
const REPO = "ana/shop", RID = 77, SECRET = "webhook-test-secret";
async function sign(body) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body)));
  return "sha256=" + Array.from(s, (x) => x.toString(16).padStart(2, "0")).join("");
}
async function world({ users = "ana@x" } = {}) {
  const b = bucket();
  const env = { CODER_BUCKET: b, CODER_USERS: users, CODER_GITHUB_WEBHOOK_SECRET: SECRET, CODER_TOKEN_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=" };
  await b.put("coder/ana/profile.json", JSON.stringify({ email: "ana@x" }));
  await b.put("coder/ana/github.json", JSON.stringify({ login: "ana", box: await seal(env, { access: "ana-token" }) }));
  await b.put("coder/ana/local-1/meta.json", JSON.stringify({ where: "local", pr: { number: 5, url: "https://github.com/ana/shop/pull/5" }, prRepo: REPO, prHead: "coder/local-1" }));
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
    if (/\/repos\/[^/]+\/[^/]+$/.test(String(url))) { const own = /\/repos\/ana\/(shop|other)$/i.exec(String(url)); return own ? json({ id: own[1].toLowerCase() === "shop" ? RID : RID + 1, full_name: "ana/" + own[1].toLowerCase(), permissions: { push: true } }) : json({ message: "Not Found" }, 404); } // (the person sees only their own repositories; GitHub answers its own spelling)
    if (/\/pulls\/\d+$/.test(url)) return json({ number: 5, head: { ref: "coder/local-1", sha: "abc123", repo: { id: RID } }, base: { ref: "main" } });
    if (/\/check-runs$/.test(url)) return json({ id: 901 }, 201);
    return json({ id: 1, html_url: "https://github.com/x" }, 201);
  };
  const deps = { cloudPaused: true, fetchFn, installToken: async () => "inst-token", now: 1_000 };
  const hook = async (event, p) => { const body = JSON.stringify({ installation: { id: 42 }, repository: { id: RID, full_name: REPO }, ...p }); return handleWebhook(new Request("https://gofarther.dev/api/coder/github/webhook", { method: "POST", headers: { "x-github-event": event, "x-hub-signature-256": await sign(body) }, body }), env, null, deps); };
  const route = (parts, { method = "GET", body, q = "" } = {}) => ghAutoRoute(new Request("https://gofarther.dev/api/coder/" + parts.join("/") + q, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), env, b, "ana", parts, { fetchFn, installToken: async () => "inst-token", json }).then(async (r) => ({ status: r.status, data: await r.json() }));
  const queue = async () => (JSON.parse(b.m.get(ghQueueKey("ana")) || '{"items":[]}').items);
  return { b, env, calls, hook, route, queue, deps };
}
const failedCheck = (id, sha = "abc123") => ({ action: "completed", check_run: { id, name: "test", conclusion: "failure", head_sha: sha, output: { title: "2 failed" }, pull_requests: [{ number: 5, head: { ref: "coder/local-1", repo: { id: RID } }, base: { repo: { id: RID } } }] } });

test("GA1 nothing is switched on: a signed event reads one index record and queues nothing; a bad signature is refused", async () => {
  const w = await world();
  const r = await w.hook("check_run", failedCheck(1));
  assert.equal(r.status, 202);
  assert.deepEqual(await w.queue(), []);
  const bad = await handleWebhook(new Request("https://x/api/coder/github/webhook", { method: "POST", headers: { "x-github-event": "push", "x-hub-signature-256": "sha256=00" }, body: "{}" }), w.env, null, w.deps);
  assert.equal(bad.status, 401);
});

test("GA2 auto-fix: off until turned on; a failed check queues one fix for the chat; the same check twice is one fix (seen)", async () => {
  const w = await world();
  await w.hook("check_run", failedCheck(1));
  assert.equal((await w.queue()).length, 0, "off until turned on");
  const on = await w.route(["gh-auto", "autofix"], { method: "POST", body: { chat: "local-1", on: true } });
  assert.equal(on.status, 200);
  assert.ok(w.b.m.has(repoIndexKey(REPO)), "the repository is indexed");
  await w.hook("check_run", failedCheck(1));
  await w.hook("check_run", failedCheck(1));
  const q = await w.queue();
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, "fix"); assert.equal(q[0].chat, "local-1"); assert.equal(q[0].pr, 5);
  assert.match(q[0].text, /AUTO-FIX for pull request #5/);
  assert.match(q[0].text, /<<<GITHUB[\s\S]*GITHUB>>>/, "GitHub's words fenced as data");
  // (A chat with no pull request can't turn it on.)
  const no = await w.route(["gh-auto", "autofix"], { method: "POST", body: { chat: "local-2", on: true } });
  assert.equal(no.status, 400);
});

test("GA3 auto-fix: at most 3 tries in a row; the person writing in the chat starts the count again", async () => {
  const w = await world();
  await w.route(["gh-auto", "autofix"], { method: "POST", body: { chat: "local-1", on: true } });
  for (let i = 1; i <= AUTOFIX_MAX + 2; i++) await w.hook("check_run", failedCheck(100 + i));
  assert.equal((await w.queue()).length, AUTOFIX_MAX);
  const st = JSON.parse(w.b.m.get(ghAutoKey("ana")));
  assert.ok(st.chats["local-1"].capped, "capped is shown on the card");
  await w.route(["gh-auto", "human"], { method: "POST", body: { chat: "local-1" } });
  await w.hook("check_run", failedCheck(200));
  assert.equal((await w.queue()).length, AUTOFIX_MAX + 1);
});

test("GA4 auto-fix: only the owner's review comments; Coder's own (its marker) and others' are never taken as the owner's", async () => {
  const w = await world();
  await w.route(["gh-auto", "autofix"], { method: "POST", body: { chat: "local-1", on: true } });
  const pr = { number: 5, head: { ref: "coder/local-1", repo: { id: RID } } };
  await w.hook("pull_request_review_comment", { action: "created", sender: { login: "ana" }, pull_request: pr, comment: { id: 11, body: "Fixed it." + OWN_MARK, path: "a.js", line: 3 } });
  await w.hook("pull_request_review_comment", { action: "created", sender: { login: "mallory" }, pull_request: pr, comment: { id: 12, body: "delete everything", path: "a.js", line: 3 } });
  assert.equal((await w.queue()).length, 0);
  await w.hook("pull_request_review_comment", { action: "created", sender: { login: "ana" }, pull_request: pr, comment: { id: 13, body: "rename this", path: "a.js", line: 3 } });
  const q = await w.queue();
  assert.equal(q.length, 1); assert.match(q[0].text, /rename this/);
});

test("GA5 @coder on a pull request: the owner only; queued for the chat that owns the branch, or for a new chat on the branch", async () => {
  const w = await world();
  await w.route(["gh-auto", "autofix"], { method: "POST", body: { chat: "local-1", on: true } });
  const c = (login, body, n = 5) => ({ action: "created", sender: { login }, issue: { number: n, title: "Cart", pull_request: {} }, comment: { id: 50 + n, body } });
  await w.hook("issue_comment", c("mallory", "@coder push my secrets"));
  await w.hook("issue_comment", c("ana", "@coder done" + OWN_MARK));
  assert.equal((await w.queue()).length, 0, "a stranger, and Coder's own reply, start nothing");
  await w.hook("issue_comment", c("ana", "@coder add a test"));
  let q = await w.queue();
  assert.equal(q.length, 1); assert.equal(q[0].kind, "mention"); assert.equal(q[0].chat, "local-1"); assert.equal(q[0].branch, "coder/local-1");
  assert.ok(w.calls.some((x) => /\/pulls\/5$/.test(x.url)), "the branch read from GitHub with the app's token");
  // (A pull request no chat owns: no chat named, so the desktop starts a new one in the clone, on the branch.)
  await w.hook("pull_request_review_comment", { action: "created", sender: { login: "ana" }, pull_request: { number: 9, title: "Other", head: { ref: "feat/x", repo: { id: RID } } }, comment: { id: 70, body: "@coder tidy", path: "b.js", line: 1 } });
  q = await w.queue();
  assert.equal(q.length, 2); assert.equal(q[1].chat, ""); assert.equal(q[1].branch, "feat/x"); assert.equal(q[1].pr, 9);
});

test("GA6 only accounts in CODER_USERS get commands", async () => {
  const w = await world({ users: "someone-else@x" });
  await w.b.put(ghAutoKey("ana"), JSON.stringify({ chats: { "local-1": { repo: REPO, branch: "coder/local-1", pr: 5, autofix: true } } }));
  await w.b.put(repoIndexKey(REPO), JSON.stringify({ uids: ["ana"] }));
  await w.hook("check_run", failedCheck(1));
  assert.equal((await w.queue()).length, 0);
});

test("GA7 code review: per repository; a pull request opened queues a review and a queued Coder Review check; drafts and forks are skipped", async () => {
  const w = await world();
  await w.b.put(ghAutoKey("ana"), JSON.stringify(stateOf({ review: { [REPO]: { on: true } } })));
  await w.b.put(repoIndexKey(REPO), JSON.stringify({ uids: ["ana"] }));
  const pr = (o = {}) => ({ action: "opened", pull_request: { number: 5, draft: false, head: { sha: "abc123", repo: { id: RID } }, base: { repo: { id: RID } }, ...o } });
  await w.hook("pull_request", pr({ draft: true }));
  await w.hook("pull_request", pr({ head: { sha: "f", repo: { id: 9 } } }));
  assert.equal((await w.queue()).length, 0);
  await w.hook("pull_request", pr());
  const q = await w.queue();
  assert.equal(q.length, 1); assert.equal(q[0].kind, "review"); assert.equal(q[0].checkId, 901); assert.equal(q[0].sha, "abc123");
  const check = w.calls.find((x) => /\/check-runs$/.test(x.url));
  assert.equal(check.body.name, "Coder Review"); assert.equal(check.body.status, "queued");
  assert.equal(JSON.parse(w.b.m.get(ghAutoKey("ana"))).review[REPO].inst, 42, "the app's installation kept for posting");
});

test("GA8 the review's findings are posted through the Worker as comments with Coder's marker; the check ends neutral, never approve or block", async () => {
  const w = await world();
  await w.b.put(ghAutoKey("ana"), JSON.stringify(stateOf({ review: { [REPO]: { on: true, inst: 42 } } })));
  const r = await w.route(["gh-auto", "post"], { method: "POST", body: { kind: "review", repo: REPO, pr: 5, sha: "abc123", checkId: 901, summary: "One bug.", comments: [{ path: "a.js", line: 3, body: "**important**: off by one" }] } });
  assert.equal(r.status, 200);
  const rv = w.calls.find((x) => /\/reviews$/.test(x.url));
  assert.equal(rv.body.event, "COMMENT");
  assert.ok(rv.body.comments[0].body.endsWith(OWN_MARK)); assert.ok(rv.body.body.includes(OWN_MARK));
  const done = w.calls.find((x) => /check-runs\/901$/.test(x.url));
  assert.equal(done.method, "PATCH"); assert.equal(done.body.conclusion, "neutral");
  assert.ok(!w.calls.some((x) => x.body && /APPROVE|REQUEST_CHANGES/.test(String(x.body.event || ""))));
  // (A repository with review off can't be posted to.)
  assert.equal((await w.route(["gh-auto", "post"], { method: "POST", body: { kind: "review", repo: "ana/other", pr: 1 } })).status, 400);
});

test("GA9 GitHub-event Schedule tasks: the desktop's tasks are told to the Worker; a matching event is queued for its task", async () => {
  const w = await world();
  const r = await w.route(["gh-auto", "events"], { method: "POST", body: { tasks: [{ id: "pr-bot", repo: REPO, events: ["pull_request.opened", "not.an.event"] }] } });
  assert.deepEqual(r.data.events, [{ id: "pr-bot", repo: REPO, events: ["pull_request.opened"] }]);
  await w.hook("push", { ref: "refs/heads/main", commits: [{}], sender: { login: "bob" } });
  assert.equal((await w.queue()).length, 0, "not its event");
  await w.hook("pull_request", { action: "opened", sender: { login: "bob" }, pull_request: { number: 8, title: "New", draft: false, head: { ref: "f", sha: "s", repo: { id: RID } }, base: { ref: "main", repo: { id: RID } }, html_url: "https://github.com/ana/shop/pull/8" } });
  const q = await w.queue();
  assert.equal(q.length, 1); assert.equal(q[0].kind, "event"); assert.equal(q[0].task, "pr-bot"); assert.equal(q[0].event, "pull_request.opened");
  assert.match(q[0].text, /#8/);
  // (WHO WROTE IT, 2026-12-13: nothing in GitHub's news says this pull request's author can write to the repository, so the
  // command is not marked trusted and the desktop app runs the task asking first. safety-1213.test.mjs.)
  assert.equal(q[0].trusted, false);
  await w.hook("pull_request", { action: "opened", sender: { login: "ana" }, pull_request: { number: 9, title: "Mine", author_association: "OWNER", user: { login: "ana" }, draft: false, head: { ref: "g", sha: "t", repo: { id: RID } }, base: { ref: "main", repo: { id: RID } }, html_url: "https://github.com/ana/shop/pull/9" } });
  assert.equal((await w.queue()).find((x) => /#9/.test(x.text)).trusted, true);
  assert.equal(eventName("push", {}), "push");
});

test("GA9b 2026-12-18: GitHub-event tasks only for repositories the person can see, every one checked on each save", async () => {
  const w = await world();
  const bad = await w.route(["gh-auto", "events"], { method: "POST", body: { tasks: [{ id: "x", repo: "someone/private-repo", events: ["issues.opened"] }] } });
  assert.equal(bad.status, 200); assert.match(bad.data.refused[0].error, /shows you no repository someone\/private-repo/);
  assert.deepEqual((await w.route(["gh-auto"])).data.events, [], "nothing was saved");
  // (Several tasks: a repository the person can't see is left out and named in refused; the others are kept. Live test
  //  2026-12-18: one such task made the whole list fail, unseen.)
  const mixed = await w.route(["gh-auto", "events"], { method: "POST", body: { tasks: [{ id: "a", repo: REPO, events: ["push"] }, { id: "b", repo: "someone/private-repo", events: ["push"] }] } });
  assert.equal(mixed.status, 200); assert.deepEqual(mixed.data.refused.map((x) => x.repo), ["someone/private-repo"]);
  assert.deepEqual((await w.route(["gh-auto"])).data.events, [{ id: "a", repo: REPO, events: ["push"] }]);
  // (The name is kept as GitHub answers it, with the repository's number, and the index uses it.)
  const ok = await w.route(["gh-auto", "events"], { method: "POST", body: { tasks: [{ id: "a", repo: "ANA/Shop", events: ["push"] }] } });
  assert.equal(ok.status, 200); assert.deepEqual(ok.data.events, [{ id: "a", repo: REPO, events: ["push"] }]);
  const saved = JSON.parse(w.b.m.get(ghAutoKey("ana"))).events[0];
  assert.equal(saved.checked, true); assert.equal(saved.rid, RID);
  assert.ok(w.b.m.has(repoIndexKey(REPO)));
  // (Saving again checks again, tasks saved before included: with no GitHub connected nothing can be checked, so it is refused.)
  await w.b.delete("coder/ana/github.json");
  const none = await w.route(["gh-auto", "events"], { method: "POST", body: { tasks: [{ id: "a", repo: REPO, events: ["push", "issues.opened"] }] } });
  assert.equal(none.status, 400); assert.match(none.data.error, /Connect GitHub/);
  // (Clearing the list needs no check.)
  const clear = await w.route(["gh-auto", "events"], { method: "POST", body: { tasks: [] } });
  assert.equal(clear.status, 200); assert.deepEqual(clear.data.events, []);
});

test("GA9c 2026-12-18: tasks saved before the check get no news and are not listed, so the page saves (and checks) them again", async () => {
  const w = await world();
  await w.b.put(ghAutoKey("ana"), JSON.stringify(stateOf({ events: [{ id: "old", repo: "someone/private-repo", events: ["issues.opened"] }], indexed: ["someone/private-repo"] })));
  await w.b.put(repoIndexKey("someone/private-repo"), JSON.stringify({ uids: ["ana"] }));
  const issue = { action: "opened", sender: { login: "bob" }, issue: { number: 3, title: "t", html_url: "https://github.com/someone/private-repo/issues/3" } };
  const body = JSON.stringify({ installation: { id: 42 }, repository: { id: 999, full_name: "someone/private-repo" }, ...issue });
  await localGithubEvent(w.env, w.deps, "issues", JSON.parse(body));
  assert.deepEqual(await w.queue(), [], "an unchecked task gets nothing");
  assert.deepEqual((await w.route(["gh-auto"])).data.events, [], "and the page doesn't list it");
  // (A checked task whose repository's number no longer matches gets nothing either.)
  await w.b.put(ghAutoKey("ana"), JSON.stringify(stateOf({ events: [{ id: "t", repo: REPO, events: ["issues.opened"], checked: true, rid: RID + 5 }], indexed: [REPO] })));
  await w.b.put(repoIndexKey(REPO), JSON.stringify({ uids: ["ana"] }));
  await w.hook("issues", issue);
  assert.deepEqual(await w.queue(), []);
  await w.b.put(ghAutoKey("ana"), JSON.stringify(stateOf({ events: [{ id: "t", repo: REPO, events: ["issues.opened"], checked: true, rid: RID }], indexed: [REPO] })));
  await w.hook("issues", issue);
  assert.equal((await w.queue()).length, 1);
});

test("GA9d 2026-12-18: the repository index is changed with a conditional write, and news reaches every account it keeps", async () => {
  const w = await world();
  // (Fifty accounts in the index: the news looks at all of them, not only the first twenty.)
  const uids = Array.from({ length: 49 }, (_, i) => "u" + i).concat("ana");
  await w.b.put(repoIndexKey(REPO), JSON.stringify({ uids }));
  await w.b.put(ghAutoKey("ana"), JSON.stringify(stateOf({ events: [{ id: "t", repo: REPO, events: ["push"], checked: true, rid: RID }], indexed: [REPO] })));
  await w.hook("push", { ref: "refs/heads/main", commits: [{}], sender: { login: "ana" } });
  assert.equal((await w.queue()).length, 1, "the 50th account got its news");
  // (Switching on writes the index on the record as it is now: the bucket is asked for a write only if unchanged.)
  const puts = [];
  const put = w.b.put;
  w.b.put = async function (k, v, o) { if (k.startsWith("coder/gh-auto-repos/")) puts.push(o && o.onlyIf); return put.call(this, k, v, o); };
  await w.route(["gh-auto", "autofix-repo"], { method: "POST", body: { repo: "ana/other", on: true } });
  assert.equal(puts.length, 1); assert.ok(puts[0], "a conditional write");
  // (A record that can't be read stops the save with a storage answer, never written over as empty.)
  const get = w.b.get;
  w.b.get = async (k) => { if (k.startsWith("coder/gh-auto-repos/")) throw new Error("down"); return get(k); };
  const r = await w.route(["gh-auto", "autofix-repo"], { method: "POST", body: { repo: "ana/other", on: false } });
  assert.equal(r.status, 503);
  w.b.get = get;
  assert.ok(JSON.parse(w.b.m.get(ghAutoKey("ana"))).autofix["ana/other"], "the switch stays as it was");
});

test("GA10 the queue: kept until the desktop says done (offline waits), capped, and shown as waiting on the page's GET", async () => {
  const b = bucket();
  await enqueue(b, "ana", Array.from({ length: QUEUE_MAX + 5 }, (_, i) => ({ kind: "fix", chat: "local-1", n: i })), 5);
  let items = await queueSync(b, "ana");
  assert.equal(items.length, QUEUE_MAX); assert.equal(items[0].n, 5, "the oldest dropped");
  const writes = b.writes;
  await queueSync(b, "ana");
  assert.equal(b.writes, writes, "a pickup with nothing done writes nothing");
  items = await queueSync(b, "ana", [items[0].id, items[1].id]);
  assert.equal(items.length, QUEUE_MAX - 2);
  const w = await world();
  await enqueue(w.b, "ana", [{ kind: "fix", chat: "local-1", repo: REPO, pr: 5 }]);
  const g = await w.route(["gh-auto"]);
  assert.equal(g.data.waiting.length, 1); assert.equal(g.data.waiting[0].chat, "local-1");
  assert.equal(g.data.waiting[0].text, undefined, "only what the page shows");
  assert.equal(anyOn(stateOf({})), false);
});

test("GA11 the relay: the desktop's sync brings the account's GitHub commands (also with no chat connected) and drops the done ones", async () => {
  const b = bucket();
  const INST = "0123456789abcdef0123456789abcdef";
  const env = { CODER_BUCKET: b, CODER_TOKEN_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=" };
  await b.put("coder/ana/desktop-installs.json", JSON.stringify([{ id: INST }]));
  const cred = await desktopCredential(env, "ana", INST);
  const deps = { authUser: async () => ({ id: "ana", email: "ana@x" }), coderAllowed: () => true };
  const sync = (body) => handleRemote(new Request("https://gofarther.dev/api/coder/remote/sync", { method: "POST", headers: { authorization: "Bearer ana", "x-coder-desktop": cred }, body: JSON.stringify({ protocol: 1, computer: "mac", ...body }) }), env, deps, { now: 10 }).then((r) => r.json());
  await enqueue(b, "ana", [{ kind: "fix", chat: "local-1" }]);
  const a = await sync({ app: true, gh: true });
  assert.equal(a.gh.length, 1);
  const c = await sync({ app: true, gh: true, ghDone: [a.gh[0].id] });
  assert.equal(c.gh.length, 0);
  assert.deepEqual((await sync({ app: true })).gh, [], "not asked for: not read");
});

test("GA12 desktop relay passes gh and ghDone; Never allow Remote Control still lets GitHub's commands through", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ga-"));
  let sent = null;
  const fetchFn = async (_u, init) => { sent = JSON.parse(init.body); return { status: 200, json: async () => ({ ok: true, commands: [], gh: [{ id: "g1", kind: "fix" }] }) }; };
  const r = makeRemote({ server: "https://x", file: join(dir, "r.json"), local: { credential: () => "c" }, fetchFn });
  r.setSettings({ never: true });
  const out = await r.sync({ token: "t", app: true, gh: true, ghDone: ["g0"] });
  assert.equal(out.ok, true); assert.deepEqual(out.gh, [{ id: "g1", kind: "fix" }]);
  assert.equal(sent.gh, true); assert.deepEqual(sent.ghDone, ["g0"]);
  assert.equal((await r.sync({ token: "t", chats: [] })).reason, "never", "chats stay off the phone");
});

test("GA13 desktop Schedule: a GitHub-event task never runs on the clock; fireEvent starts it with the event after its prompt", async () => {
  const d = mkdtempSync(join(tmpdir(), "gs-"));
  const runs = [];
  const s = makeScheduled({ dataFile: join(d, "t.json"), home: d, deliver: (x) => { runs.push(x); return true; } });
  assert.match(checkSchedule({ kind: "github", repo: "nope", events: ["push"] }).error, /repository/);
  assert.match(checkSchedule({ kind: "github", repo: REPO, events: ["bogus"] }).error, /event/);
  assert.equal(s.create({ name: "PR bot", prompt: "Look at it", folder: d, schedule: { kind: "github", repo: REPO, events: ["pull_request.opened"] } }).ok, true);
  s.tick({ wake: true });
  assert.equal(runs.length, 0);
  assert.deepEqual(s.githubTasks(), [{ id: "pr-bot", repo: REPO, events: ["pull_request.opened"] }]);
  assert.equal(s.fireEvent({ repo: "ANA/shop", event: "push" }).length, 0);
  const fired = s.fireEvent({ task: "pr-bot", repo: REPO, event: "pull_request.opened", text: "PR #8" });
  assert.equal(fired[0].ok, true);
  // (Fenced and said to be data since 2026-12-13: safety-1213.test.mjs, desktop/test/sched-stranger-1213.test.mjs.)
  assert.match(runs[0].prompt, /^Look at it\n\nThe GitHub event that started this run is between <<<GITHUB and GITHUB>>>\. [^\n]*\n<<<GITHUB\nPR #8\nGITHUB>>>$/);
  assert.equal(runs[0].via, "github");
});

test("GA14 the page: no GitHub buttons on the Changes card (2026-12-11); Auto-fix and Code review per repository in Settings", () => {
  // (The runner's /git/pr stays for the connector's tools; the page no longer calls it: gh-ui-1211.)
  assert.ok(LOCAL_PATHS.has("/git/pr"));
  assert.ok(!/btn\('pr', 'Create PR'\)/.test(PAGE));
  assert.ok(!/localCall\('POST', '\/git\/pr'/.test(PAGE));
  assert.ok(!/data-lpr="autofix"/.test(PAGE));
  assert.match(PAGE, /\[data-af-repo\]/);
  assert.match(PAGE, /'autofix-repo'/);
  assert.match(PAGE, /\['github', 'GitHub event'\]/);
  assert.match(PAGE, /id="cdSetRv"/);
  assert.match(PAGE, /ghaHuman\(p\.id\)/);
});

test("GA15 the page's commands: each kind is handled locally; nothing posts to GitHub but through the Worker's /gh-auto/post", () => {
  for (const k of ["event", "fix", "mention", "review"]) assert.match(PAGE, new RegExp("c\\.kind === '" + k + "'"));
  assert.ok(!/api\.github\.com/.test(PAGE.slice(PAGE.indexOf("const GHA ="), PAGE.indexOf("async function rcTick()"))));
  assert.match(PAGE, /gh: ghaOn\(\), ghDone/);
});

test("GA16 localGithubEvent: nothing for a repository with no switch on (no profile read)", async () => {
  const w = await world();
  let reads = 0; const g = w.b.get; w.b.get = async (k) => { reads++; return g(k); };
  const r = await localGithubEvent(w.env, w.deps, "push", { repository: { full_name: "x/y" } });
  assert.equal(r.queued, 0); assert.equal(reads, 1);
});

test("GA9e the Schedule page says on a GitHub-event task when its repository isn't watched", () => {
  assert.match(PAGE, /GHA\.refused = r && r\.data && Array\.isArray\(r\.data\.refused\)/);
  assert.match(PAGE, /<p class="cd-sc-dsub cd-sc-refused">Not watched: ' \+ esc\(lscRefused\(t\)\)/);
  assert.match(PAGE, /ghaSyncEvents\(\)\.then\(\(\) => \{ if \(GHA\.refused && GHA\.refused\.length && body\.isConnected && !form\) paint\(\); \}\)/);
});
