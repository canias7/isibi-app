// THE SERVER'S LAST CLOUD AND GITHUB LEFTOVERS ARE STOPPED (owner, 2026-12-05: yes to stopping them; stop, never delete).
// Coder is local only since 2026-12-03. Until today the Worker still: ran code review on its every-minute timer and on
// GitHub's pull-request news (it called Grok with the server's key and posted to GitHub as Coder's app); answered an @coder
// comment on GitHub with a public "Coder could not open ...: Cloud chats are paused" reply; called into the paused chat
// routes for auto-fix; and wrote a coder/page-wakes/ record nothing takes for each new version of a watched page.
// With the Worker's `cloudPaused` (always) none of that happens now. Every test compares the whole bucket before and after and
// counts the calls that left the server: no model call, nothing sent to GitHub. Stored records stay as they are and can still
// be read. /review in a local chat, on the person's computer, is untouched. Without `cloudPaused` everything works as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, generateKeyPairSync } from "node:crypto";
import worker, { everyMinute } from "../worker.js";
import { handleCoder, slashTurn } from "../src/coder-routes.mjs";
import { handleWebhook, startMention, startAutofix, loginKey, profileKey, branchKey } from "../src/coder-mentions.mjs";
import { handleReviewEvent, runReviewJobs, repoReviewKey, prReviewKey, reviewJobKey, REVIEW_STOPPED } from "../src/coder-review.mjs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { commentsNow } from "../src/coder-artifact-live.mjs";
import { rememberPerson } from "../src/coder-artifact-share.mjs";
import { WAKE_PREFIX } from "../src/coder-page-wakes.mjs";

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const UID = "u-owner", EMAIL = "me@x.y", SECRET = "whsec", REPO = "ana/shop";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

/** A bucket that remembers every key it was asked for, and every write. */
function fakeBucket(from) {
  const m = new Map(from ? from.m : []);
  const seen = { get: [], put: [], del: [], list: [] };
  const text = (v) => (typeof v === "string" ? v : new TextDecoder().decode(v));
  return {
    m, seen,
    async get(k) { seen.get.push(k); if (!m.has(k)) return null; const v = m.get(k); return { text: async () => text(v), json: async () => JSON.parse(text(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { seen.put.push(k); m.set(k, v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { seen.del.push(k); m.delete(k); },
    async list({ prefix = "" } = {}) { seen.list.push(prefix); return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }; },
    async head(k) { seen.get.push(k); return m.has(k) ? {} : null; },
  };
}
const snap = (b) => JSON.stringify([...b.m.entries()].map(([k, v]) => [k, typeof v === "string" ? v : "bytes:" + v.length]).sort());
const untouched = (b, before, what) => {
  assert.equal(snap(b), before, what + ": the stored records are exactly as they were");
  assert.deepEqual(b.seen.put, [], what + ": nothing written"); assert.deepEqual(b.seen.del, [], what + ": nothing deleted");
  // (2026-12-10: the one read left is the repository index, and who watches it for Mate since 2026-12-25; nothing else is read.)
  assert.deepEqual(b.seen.get.filter((k) => !/^coder\/(gh-auto-repos|gloopy-watch-gh)\//.test(k)), [], what + ": no stored record is read but the local index"); assert.deepEqual(b.seen.list, [], what + ": nothing listed");
};
const ctx = () => { const waits = []; return { waits, waitUntil: (p) => waits.push(p) }; };

/** Every call that leaves the server while `fn` runs (the Worker's own `fetch`): GitHub answers as it would, the model too. */
async function outside(fn) {
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url && url.url ? url.url : url);
    calls.push(String((init && init.method) || "GET") + " " + u);
    if (/access_tokens$/.test(u)) return new Response(JSON.stringify({ token: "ghs_app" }), { status: 201 });
    if (/\/permission$/.test(u)) return new Response(JSON.stringify({ role_name: "write" }));
    return new Response(JSON.stringify({ id: 77 }), { status: 201 });
  };
  try { return { out: await fn(), calls }; } finally { globalThis.fetch = real; }
}
const github = (calls) => calls.filter((c) => /api\.github\.com/.test(c));
const model = (calls) => calls.filter((c) => /x\.ai/.test(c));

/** The server as it was left: Code Review on for ana/shop (every push), a review in the queue, the owner's GitHub account, a Coder branch with auto-fix. */
function leftOnTheServer() {
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_USERS: EMAIL, CODER_GITHUB_WEBHOOK_SECRET: SECRET, CODER_GITHUB_APP_ID: "1", CODER_GITHUB_APP_PRIVATE_KEY: privateKey, XAI_API_KEY: "xai-test" };
  bucket.m.set(repoReviewKey(REPO), JSON.stringify({ repo: REPO, uid: UID, runs: "push", level: "standard", at: T0 }));
  bucket.m.set(prReviewKey(REPO, 7), JSON.stringify({ subscribed: true, last: { sha: "h0" } }));
  bucket.m.set(reviewJobKey(REPO, 7), JSON.stringify({ repo: REPO, number: 7, sha: "h1", installation: 9, uid: UID, level: "standard", full: true, why: "opened", at: T0, checkId: 55 }));
  bucket.m.set(reviewJobKey(REPO, 8), JSON.stringify({ repo: REPO, number: 8, sha: "h2", installation: 9, uid: UID, level: "quick", full: true, why: "comment", at: T0 - 3600e3, started: T0 - 3000e3, checkId: 56 }));
  bucket.m.set(loginKey("ana"), JSON.stringify({ uid: UID }));
  bucket.m.set("coder/" + UID + "/github.json", JSON.stringify({ login: "ana" }));
  bucket.m.set(profileKey(UID), JSON.stringify({ email: EMAIL }));
  bucket.m.set(branchKey(REPO, "coder/shop-ab12"), JSON.stringify({ uid: UID, id: "shop-ab12" }));
  return { bucket, env };
}
const signed = (event, payload) => { const raw = JSON.stringify(payload); return () => new Request("https://gofarther.dev/api/coder/github/webhook", { method: "POST", body: raw, headers: { "x-github-event": event, "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(raw).digest("hex"), "content-type": "application/json" } }); };
const repoOf = { full_name: REPO, id: 1 }, inst = { id: 9 };
const EVENTS = {
  "a pull request opened": signed("pull_request", { action: "opened", repository: repoOf, installation: inst, pull_request: { number: 7, draft: false, head: { sha: "h1", ref: "feature", repo: { id: 1 } }, base: { repo: { id: 1 } } } }),
  "a push to a pull request": signed("pull_request", { action: "synchronize", repository: repoOf, installation: inst, pull_request: { number: 7, draft: false, head: { sha: "h3", ref: "feature", repo: { id: 1 } }, base: { repo: { id: 1 } } } }),
  "an `@coder review` comment": signed("issue_comment", { action: "created", repository: repoOf, installation: inst, sender: { login: "ana", type: "User" }, issue: { number: 7, pull_request: {} }, comment: { id: 31, body: "@coder review" } }),
  "Re-run on Coder Review's check": signed("check_run", { action: "rerequested", repository: repoOf, installation: inst, sender: { login: "ana", type: "User" }, check_run: { id: 55, name: "Coder Review", head_sha: "h1", pull_requests: [{ number: 7, head: { ref: "feature", repo: { id: 1 } }, base: { repo: { id: 1 } } }] } }),
  "an @coder comment": signed("issue_comment", { action: "created", repository: repoOf, installation: inst, sender: { login: "ana", type: "User" }, issue: { number: 5, title: "Tests fail" }, comment: { id: 32, body: "@coder fix the tests" } }),
  "an issue opened with @coder": signed("issues", { action: "opened", repository: repoOf, installation: inst, sender: { login: "ana", type: "User" }, issue: { number: 6, title: "@coder add a README", body: "" } }),
  "a failed check on a Coder branch (auto-fix)": signed("check_run", { action: "completed", repository: repoOf, installation: inst, check_run: { id: 60, name: "ci", conclusion: "failure", head_sha: "h9", pull_requests: [{ number: 9, head: { ref: "coder/shop-ab12", repo: { id: 1 } }, base: { repo: { id: 1 } } }] } }),
  "a review on a Coder branch (auto-fix)": signed("pull_request_review", { action: "submitted", repository: repoOf, installation: inst, sender: { login: "ana", type: "User" }, review: { id: 70, state: "changes_requested", body: "Please rename this.", user: { login: "ana" } }, pull_request: { number: 9, title: "Shop", head: { ref: "coder/shop-ab12", repo: { id: 1 } }, base: { repo: { id: 1 } } } }),
};
/** The Worker's own paused routes, as a GitHub event would reach them: a cloud chat cannot be opened, an old one can be read. */
const pausedRoutes = () => { const calls = []; return { calls, coder: async (req) => { const u = new URL(req.url); calls.push(req.method + " " + u.pathname); return req.method === "GET" ? Response.json({ ok: true, project: { id: "shop-ab12", repo: REPO, branch: "coder/shop-ab12", autofix: true, pr: { number: 9 } } }) : Response.json({ error: "Cloud chats are paused. Use Local mode in the desktop app to keep working.", paused: true }, { status: 503 }); } }; };

test("SR1 the every-minute timer: a review left in the queue is not read, claimed, run, failed or removed; no model call, nothing sent to GitHub", async () => {
  const a = leftOnTheServer();
  // (Without the stop, the same tick takes the queued reviews and goes to GitHub for them: on a copy.)
  const copy = fakeBucket(a.bucket), c0 = ctx();
  const was = await outside(async () => { const n = await everyMinute({ ...a.env, CODER_BUCKET: copy }, c0); await Promise.all(c0.waits); return n; });
  assert.equal(was.out, 1, "the timer had one job: code review");
  assert.deepEqual(copy.seen.list, ["coder/review/jobs/"]);
  assert.ok(github(was.calls).length > 0, "it went to GitHub: " + was.calls.join(", "));
  assert.notEqual(snap(copy), snap(a.bucket), "and changed the stored review records");
  // Stopped: what the Worker's own timer does on every tick.
  const before = snap(a.bucket), c = ctx();
  const now = await outside(async () => { await worker.scheduled({ cron: "* * * * *", scheduledTime: T0 }, a.env, c); await Promise.all(c.waits); });
  assert.deepEqual(now.calls, [], "nothing left the server");
  assert.deepEqual(c.waits, [], "no work was started");
  untouched(a.bucket, before, "the every-minute timer");
  // And the review code itself, told of the pause, takes nothing (a second lock behind the Worker's).
  let sent = 0;
  const direct = await outside(() => runReviewJobs(a.env, { cloudPaused: true, token: async () => "ghs_app", send: async () => { sent++; return { message: { content: "{\"findings\":[]}" } }; } }, T0));
  assert.equal(direct.out, 0); assert.equal(sent, 0, "no model call"); assert.deepEqual(direct.calls, []);
  untouched(a.bucket, before, "runReviewJobs with the pause");
  assert.equal(JSON.parse(a.bucket.m.get(reviewJobKey(REPO, 7))).started, undefined, "the queued review is still only queued");
});

test("SR2 GitHub's news, through the Worker: a pull request, a review command, Re-run, an @coder comment, a failed check or a review on a Coder branch start nothing, write nothing and post nothing", async () => {
  for (const [what, req] of Object.entries(EVENTS)) {
    const a = leftOnTheServer();
    const before = snap(a.bucket), c = ctx();
    const r = await outside(async () => { const res = await worker.fetch(req(), a.env, c); await Promise.all(c.waits); return res; });
    assert.equal(r.out.status, 202, what + ": GitHub is answered, so it does not mark the delivery as failed");
    assert.deepEqual(r.calls, [], what + ": nothing left the server (no model call, nothing to GitHub)");
    // (LOCAL AGAIN, owner 2026-12-10: the event now goes to src/coder-ghlocal.mjs, which reads one index record and, with
    // nothing switched on for the repository, stops there: still nothing written, nothing to GitHub, no model call.
    // test/gh-auto-1210.test.mjs has what it does when something is on.)
    assert.ok(c.waits.length <= 1, what + ": at most the local look goes on after the answer");
    untouched(a.bucket, before, what);
  }
  // A call that GitHub did not sign is still refused, and GitHub's ping is still answered.
  const a = leftOnTheServer();
  const bad = await worker.fetch(new Request("https://gofarther.dev/api/coder/github/webhook", { method: "POST", body: "{}", headers: { "x-github-event": "pull_request", "x-hub-signature-256": "sha256=00" } }), a.env, ctx());
  assert.equal(bad.status, 401);
  const raw = "{\"zen\":\"x\"}";
  const ping = await worker.fetch(new Request("https://gofarther.dev/api/coder/github/webhook", { method: "POST", body: raw, headers: { "x-github-event": "ping", "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(raw).digest("hex") } }), a.env, ctx());
  assert.equal(await ping.text(), "pong");
});

test("SR3 what each of those did until today (the same signed events, without the stop): reviews were queued and posted as Coder's app, an @coder comment got a public \"could not open\" reply, auto-fix called into the paused routes", async () => {
  const ghPosts = (calls) => calls.filter(([m, u]) => m !== "GET" && /api\.github\.com/.test(u) && !/access_tokens$/.test(u));
  const run = async (what, extra = {}) => {
    const a = leftOnTheServer(), calls = [], o = pausedRoutes();
    const fetchFn = async (url, init = {}) => {
      const u = String(url); calls.push([String(init.method || "GET"), u, typeof init.body === "string" ? init.body : ""]);
      if (/access_tokens$/.test(u)) return new Response(JSON.stringify({ token: "ghs_app" }), { status: 201 });
      if (/\/permission$/.test(u)) return new Response(JSON.stringify({ role_name: "write" }));
      if (/\/pulls\/\d+$/.test(u)) return new Response(JSON.stringify({ state: "open", user: { login: "ana" }, head: { sha: "h1", ref: "feature", repo: { id: 1 } }, base: { repo: { id: 1 } } }));
      return new Response(JSON.stringify({ id: 77 }), { status: 201 });
    };
    const before = snap(a.bucket);
    const res = await handleWebhook(EVENTS[what](), a.env, null, { fetchFn, coder: o.coder, ...extra });
    assert.equal(res.status, 202, what);
    return { a, calls, o, changed: snap(a.bucket) !== before };
  };
  // Code review: a check run made on GitHub as Coder's app, and a job queued for the timer.
  const pr = await run("a push to a pull request");
  assert.ok(ghPosts(pr.calls).some(([m, u]) => m === "POST" && /\/repos\/ana\/shop\/check-runs$/.test(u)), "a check run was posted");
  assert.equal(JSON.parse(pr.a.bucket.m.get(reviewJobKey(REPO, 7))).sha, "h3", "and the review was queued");
  const cmd = await run("an `@coder review` comment");
  assert.ok(ghPosts(cmd.calls).some(([, u]) => /\/issues\/comments\/31\/reactions$/.test(u)), "the comment got its reaction");
  // An @coder comment: the cloud chat cannot open, and the app says so in public.
  const at = await run("an @coder comment");
  assert.deepEqual(at.o.calls, ["POST /api/coder/projects"]);
  const said = ghPosts(at.calls).find(([m, u]) => m === "POST" && /\/repos\/ana\/shop\/issues\/5\/comments$/.test(u));
  assert.ok(said, "a public comment was posted");
  assert.match(JSON.parse(said[2]).body, /^@ana Coder could not open ana\/shop: Cloud chats are paused\./);
  // Auto-fix: stored records read, the paused routes called.
  const fix = await run("a failed check on a Coder branch (auto-fix)");
  assert.ok(fix.a.bucket.seen.get.includes(branchKey(REPO, "coder/shop-ab12")));
  assert.ok(fix.o.calls.includes("GET /api/coder/projects/shop-ab12"), fix.o.calls.join(", "));
  // The very same events with the pause: nothing.
  for (const what of ["a push to a pull request", "an `@coder review` comment", "an @coder comment", "a failed check on a Coder branch (auto-fix)"]) {
    const off = await run(what, { cloudPaused: true });
    assert.deepEqual(off.calls, [], what); assert.deepEqual(off.o.calls, [], what); assert.equal(off.changed, false, what);
    assert.deepEqual(off.a.bucket.seen.get.filter((k) => !/^coder\/(gh-auto-repos|gloopy-watch-gh)\//.test(k)), [], what);
  }
});

test("SR4 each part refuses by itself when told of the pause (a second lock behind the webhook's): the review's event, an @coder comment, auto-fix", async () => {
  const a = leftOnTheServer(), before = snap(a.bucket), o = pausedRoutes();
  const net = [], fetchFn = async (u) => { net.push(String(u)); return new Response("{}"); };
  const d = { cloudPaused: true, fetchFn, coder: o.coder, token: async () => "ghs_app", account: async () => ({ uid: UID, email: EMAIL }), allowed: () => true };
  assert.deepEqual(await handleReviewEvent(a.env, d, { kind: "pr", action: "opened", repo: REPO, number: 7, sha: "h1", draft: false, fork: false, installation: 9 }), { ok: false, why: "stopped" });
  assert.deepEqual(await handleReviewEvent(a.env, d, { kind: "command", cmd: "once", repo: REPO, number: 7, login: "ana", bot: false, commentId: 31, installation: 9 }), { ok: false, why: "stopped" });
  assert.deepEqual(await startMention(a.env, d, { repo: REPO, number: 5, isPr: false, text: "@coder fix the tests", login: "ana", installation: 9, extra: "" }), { ok: false, why: "stopped" });
  assert.deepEqual(await startAutofix(a.env, d, { kind: "check", repo: REPO, branch: "coder/shop-ab12", number: 9, sha: "h9", installation: 9, checkId: 60, text: "The check failed" }), { ok: false, why: "stopped" });
  assert.deepEqual(net, []); assert.deepEqual(o.calls, []);
  untouched(a.bucket, before, "each part with the pause");
});

test("SR5 the Code Review setting, signed in: still read as it was stored; nothing turns a repository on, changes it or removes its setting; GitHub is not asked", async () => {
  const a = leftOnTheServer();
  const deps = { authUser: async () => ({ id: UID, email: EMAIL }), container: () => ({ fetch: async () => Response.json({ paused: true }, { status: 503 }) }), dropMachine: async () => {}, cloudPaused: true };
  const api = async (path, body) => { const r = await handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer t", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), a.env, ctx(), deps); return { status: r.status, data: await r.json() }; };
  const got = await outside(async () => {
    const first = await api("review/settings");
    assert.equal(first.status, 200);
    assert.deepEqual(first.data.repos, { [REPO]: { runs: "push", level: "standard" } }, "the stored setting is still shown");
    const review = () => JSON.stringify([...a.bucket.m.entries()].filter(([k]) => k.startsWith("coder/review/")).sort());
    const before = review();
    for (const body of [{ repo: REPO, runs: "open", level: "deep" }, { repo: "ana/other", runs: "push" }, { repo: REPO, runs: "manual", tips: false }, { repo: REPO, runs: "off" }]) {
      const r = await api("review/settings", body);
      assert.equal(r.status, 503, JSON.stringify(body)); assert.equal(r.data.error, REVIEW_STOPPED); assert.equal(r.data.paused, true);
      assert.equal(review(), before, JSON.stringify(body) + ": every review record is exactly as it was");
    }
  });
  assert.deepEqual(got.calls, [], "GitHub was not asked");
  assert.doesNotMatch(REVIEW_STOPPED, /claude|anthropic/i);
  assert.match(REVIEW_STOPPED, /\/review/, "it names what still works");
});

test("SR6 a watched page's new version: the notice is still kept for the watching chat, and no coder/page-wakes/ record is written (nothing takes them); the chat is told the truth about it", async () => {
  const PAGE = "<!doctype html><html><head><title>Plan</title></head><body><h1>Plan</h1><p>One</p></body></html>";
  const start = async () => {
    const bucket = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: EMAIL, APP_ORIGIN: "https://gofarther.dev" };
    await bucket.put(profileKey("u1"), JSON.stringify({ email: EMAIL }));
    await rememberPerson(bucket, { id: "u1", email: EMAIL });
    const made = await artifactNow(env, bucket, "u1", {}, { html: PAGE, title: "Plan" }, { chat: "chat-one", cloudPaused: true });
    assert.equal(made.ok, true, JSON.stringify(made));
    return { bucket, env, id: made.id };
  };
  const wakes = (b) => [...b.m.keys()].filter((k) => k.startsWith(WAKE_PREFIX));
  const again = (fx, opts) => artifactNow(fx.env, fx.bucket, "u1", {}, { html: PAGE.replace("One", "Two"), title: "Plan", id: fx.id, base: 1 }, { chat: "chat-two", ...opts });
  // (Without the stop: another chat's new version queues a wake for the first chat.)
  const old = await start();
  assert.equal((await again(old, {})).ok, true);
  assert.deepEqual(wakes(old.bucket), [WAKE_PREFIX + "u1--chat-one.json"]);
  // Stopped: the notice, yes; the wake record, no.
  const fx = await start();
  const r = await again(fx, { cloudPaused: true });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.version, 2);
  assert.deepEqual(wakes(fx.bucket), [], "no wake record");
  const notices = JSON.parse(fx.bucket.m.get("coder/u1/chat-one/page-notices.json"));
  assert.equal(notices.length, 1); assert.match(notices[0].text, /has a new version, 2, published from another chat/);
  // What the chat is told about its watches no longer promises a turn that never comes.
  const told = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "watch" }, { chat: "chat-one", cloudPaused: true });
  assert.match(told.text, /leaves a notice for this chat; nothing starts a turn in it by itself/);
  assert.doesNotMatch(told.text, /wakes this chat/);
  assert.match((await commentsNow(old.env, old.bucket, "u1", {}, { op: "watch" }, { chat: "chat-one" })).text, /wakes this chat with a short turn/, "unchanged where there is no pause");
  // Every way a new version is published tells the notice of the pause: a chat's (cloud or local), the page's own save, Restore.
  const arts = readFileSync(new URL("../src/coder-artifacts.mjs", import.meta.url), "utf8");
  const calls = arts.match(/noticeWatchers\([^\n]*\)/g) || [];
  assert.equal(calls.length, 2);
  for (const c of calls) assert.match(c, /now, cloudPaused !== true\)/);
  const live = readFileSync(new URL("../src/coder-artifact-live.mjs", import.meta.url), "utf8");
  assert.equal((live.match(/fromPage: true \}, \{[^\n]*cloudPaused: !!\(deps && deps\.cloudPaused === true\) \}\)/g) || []).length, 2);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.equal((routes.match(/artifactPages\(request, env, bucket, uid, \{ cloudPaused: deps\.cloudPaused === true \}\)/g) || []).length, 2);
  assert.match(routes, /pageLiveRoute\(request, env, bucket, parts, url, \{\n\s+fetchFn, cloudPaused: deps\.cloudPaused === true,/);
  assert.match(readFileSync(new URL("../worker.js", import.meta.url), "utf8"), /handleLocalEnv\(request, env, \{ authUser: \(r\) => authUser\(r, env\), coderAllowed, cloudPaused: true \}\)/);
});

test("SR7 /review in a local chat still works with the pause: it is the person's own chat on their computer, and never the server's review", async () => {
  const bucket = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_USERS: EMAIL };
  const deps = { authUser: async () => ({ id: UID, email: EMAIL }), container: () => ({ fetch: async () => Response.json({ paused: true }, { status: 503 }) }), dropMachine: async () => {}, cloudPaused: true };
  const api = async (path, body) => { const r = await handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer t", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, ctx(), deps); return { status: r.status, data: await r.json() }; };
  const got = await outside(async () => {
    const made = await api("projects", { where: "local", folder: "/home/me/shop", computer: "My Mac", computerId: "ab".repeat(16) });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    for (const typed of ["/review", "/code-review", "/security-review"]) {
      const s = await api("projects/" + made.data.project.id + "/local-setup?slash=" + encodeURIComponent(typed));
      assert.equal(s.status, 200, typed);
      assert.ok(s.data.turn && s.data.turn.text.length > 100, typed + ": its turn is made for the local runner");
      assert.match(s.data.turn.text, /the current branch of this folder/, typed);
      assert.doesNotMatch(s.data.turn.text, /BASE_BRANCH/, typed);
    }
  });
  assert.deepEqual(got.calls, [], "the server calls no model and no GitHub for it: the review runs on the computer");
  assert.equal([...bucket.m.keys()].some((k) => k.startsWith("coder/review/")), false, "and it makes no server review record");
  assert.ok(slashTurn("/review", { local: true }));
});

test("SR8 a deploy applies the stop by itself (the timer left the settings later the same day): no new setting, no secret, no manual step", () => {
  const src = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(src, /async scheduled\(event, env, ctx\) \{\s+await everyMinute\(env, ctx, \{ cloudPaused: true \}\);\s+await alertsMinute\(env, ctx\)/);
  const tick = src.slice(src.indexOf("export async function everyMinute("), src.indexOf("export default {"));
  assert.ok(tick.indexOf("if (cloudPaused === true) return 0;") > 0 && tick.indexOf("if (cloudPaused === true) return 0;") < tick.indexOf("runReviewJobs("), "the pause comes before code review");
  const men = readFileSync(new URL("../src/coder-mentions.mjs", import.meta.url), "utf8");
  const hook = men.slice(men.indexOf("export async function handleWebhook("), men.indexOf("const allowed = "));
  // (2026-12-24: with no cloud the event is dropped; with the owner's host set up it goes to the cloud chats, coder-ghcloud.mjs.)
  const stop = hook.indexOf("if (deps && deps.cloudPaused === true) {");
  assert.ok(stop > 0, "the webhook's stop is there");
  assert.ok(hook.indexOf("if (!deps.cloud) return new Response(\"ignored\", { status: 202 });") > stop && hook.indexOf("cloudGithubEvent(env, d, event, p)") > stop);
  for (const later of ["githubTriggerEvent(", "readReviewEvent(", "readAutofix(", "readMention("]) assert.ok(stop < hook.indexOf(later), "before " + later);
  assert.ok(hook.indexOf("verifySignature(") < stop, "after the signature is checked");
  const wr = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(wr, /"triggers": \{ "crons": \["\* \* \* \* \*"\] \}/, "the timer is the alerts' alone since 2026-12-27 (test/no-cron-1205.test.mjs)");
  assert.doesNotMatch(wr, /REVIEW_STOPPED|REVIEW_OFF|CLOUD_PAUSED/);
  // The page has no control whose only job is one of the stopped things (the Code Review setting left it on 2026-12-04).
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.doesNotMatch(page, /review\/settings/);
});
