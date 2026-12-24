// DELETE YOUR OWN ACCOUNT (owner, 2026-12-19): POST /api/coder/account/delete from the desktop app's Profile → Delete account.
// Only that signed-in account's data goes (the same list as the delete-accounts workflow, narrowed to one uid); app-wide
// config and every other account's data stay; the account can't sign in or call Coder again. Fakes only: a bucket holding two
// accounts and a made-up Supabase. No real data, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleCoder } from "../src/coder-routes.mjs";
import { handleSignin } from "../src/coder-signin.mjs";
import { authUser, proofFor, makeTicket, codeCountKeyOf, sendCountKeyOf } from "../src/coder-auth.mjs";
import { personKey } from "../src/coder-artifact-share.mjs";
import { planFor, names, without, TRIES_MAX } from "../src/coder-account-delete.mjs";
import { accountDeleted, deletedKey, PERSON_DIRS } from "../src/coder-account-scope.mjs";
import { plan as planAll, classify } from "../delete-accounts.mjs";
import { handleLegal } from "../src/coder-legal.mjs";

const A = "11111111-aaaa-4aaa-8aaa-111111111111", B = "22222222-bbbb-4bbb-8bbb-222222222222";
const EA = "a@example.com", EB = "b@example.com";
const KEY = Buffer.alloc(32, 7).toString("base64");
const SB = "https://sb.example";
const jwt = (claims) => "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".c2ln";

/** A bucket like R2 where it matters here: get/put/list (paged by `limit`) and delete of one key or a list of keys. */
function fakeBucket() {
  const m = new Map();
  return {
    m,
    read: (k) => (m.has(k) ? JSON.parse(m.get(k)) : undefined),
    async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; },
    async put(k, v) { m.set(k, String(v)); return { key: k }; },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "", cursor, limit = 1000 } = {}) {
      const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = cursor ? Number(cursor) : 0;
      const page = all.slice(from, from + Math.min(limit, 3)); // (3 a page: the paging is used)
      const next = from + page.length;
      return { objects: page.map((key) => ({ key })), truncated: next < all.length, ...(next < all.length ? { cursor: String(next) } : {}) };
    },
  };
}
const envFor = (extra = {}) => ({ CODER_ON: "on", CODER_USERS: EA + "," + EB, CODER_TOKEN_KEY: KEY, SUPABASE_URL: SB, SUPABASE_ANON_KEY: "anon", CODER_BUCKET: fakeBucket(), ...extra });
const put = (b, k, v) => b.m.set(k, typeof v === "string" ? v : JSON.stringify(v));

/** Two accounts' data, Coder's app-wide config and the old app's files. */
async function seed(env) {
  const b = env.CODER_BUCKET;
  for (const [u, e, login] of [[A, EA, "octa"], [B, EB, "octb"]]) {
    for (const k of ["settings.json", "c1/meta.json", "c1/events.jsonl", "memory/notes.md", "connectors.json", "plugins.json", "me.json", "desktop-installs.json", "local-calls/2026-12-19.json"]) put(b, "coder/" + u + "/" + k, { uid: u, k });
    put(b, await personKey(e), { uid: u, email: e, name: e.split("@")[0] });
    put(b, await codeCountKeyOf(env, e), { n: 1, since: 1 });
    put(b, await sendCountKeyOf(env, e), { n: 2, since: 1 });
    put(b, "coder/logins/" + login + ".json", { uid: u });
    put(b, "coder/running-jobs/" + u + "__c1__1.json", { uid: u, id: "c1", turn: 1 });
    put(b, "coder/page-wakes/" + u + "--c1.json", { uid: u, chat: "c1" });
    put(b, "coder/page-links/link-" + login + ".json", { uid: u, id: "p1" });
    put(b, "coder/page-invites/tok-" + login + ".json", { owner: u, id: "p1", role: "viewer" });
    put(b, "coder/trigger-hooks/h-" + login + ".json", { uid: u, email: e, trigger: "t1" });
    put(b, "coder/oauth/done/d-" + login + ".json", { h: "x", session: { user: { id: u, email: e } }, proof: "p" });
    put(b, "coder/review/repos/" + login + "__r.json", { repo: login + "/r", uid: u, runs: "every" });
    put(b, "coder-shared/s-" + login + ".json", { uid: u, id: "c1" });
    put(b, "coder-feedback/fbr_" + login + ".json", { receipt: "fbr_" + login, uid: u, title: "t" });
  }
  // Records several accounts share: only A's entry goes; a record left with nobody goes.
  put(b, "coder/gh-auto-repos/o__both.json", { uids: [A, B] });
  put(b, "coder/gh-auto-repos/o__only-a.json", { uids: [A] });
  put(b, "coder/trigger-gh/o__both.json", [{ uid: A, hook: "h1" }, { uid: B, hook: "h2" }]);
  // Not about anyone, or not Coder's: kept.
  put(b, "coder/push/vapid.json", { box: "keys" });
  put(b, "coder/loose.json", { app: true });
  put(b, "coder/review/prs/o__r__1.json", { running: null });
  put(b, "coder/signin-all/sends.json", { n: 3, since: 1 });
  put(b, "coder-shared/voice-samples/v1/eve.mp3", "audio");
  put(b, "sites/old-app/index.html", "<html>");
  return new Map(b.m);
}
const call = (env, path, { method = "POST", body, user = { id: A, email: EA }, fetchFn, headers = {} } = {}) =>
  handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer tok-a", ...headers }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) }), env, {}, { authUser: async () => user, fetchFn: fetchFn || (async () => new Response("{}", { status: 204 })) });

test("AD1 the route deletes only that account's keys: a bucket with two accounts keeps every key of the other", async () => {
  const env = envFor(); const before = await seed(env); const b = env.CODER_BUCKET;
  const r = await call(env, "account/delete", { body: { confirm: "DELETE" } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.ok, true);
  assert.ok(d.removed >= 20, "A's keys: " + d.removed);
  // Nothing of A's is left but its mark.
  const leftA = [...b.m.keys()].filter((k) => k.includes(A) || (b.m.get(k) || "").includes(A));
  assert.deepEqual(leftA, [deletedKey(A)]);
  for (const k of [await personKey(EA), await codeCountKeyOf(env, EA), await sendCountKeyOf(env, EA), "coder/logins/octa.json", "coder-shared/s-octa.json", "coder-feedback/fbr_octa.json", "coder/gh-auto-repos/o__only-a.json"]) assert.ok(!b.m.has(k), k);
  // Every key of B's is there, the same as before.
  const bKeys = [...before.keys()].filter((k) => k.includes(B) || k.includes("octb") || before.get(k).includes(B));
  assert.ok(bKeys.length >= 20, "B has " + bKeys.length + " keys");
  for (const k of [...bKeys, await personKey(EB), await codeCountKeyOf(env, EB), await sendCountKeyOf(env, EB)]) {
    if (k.startsWith("coder/gh-auto-repos/o__both") || k.startsWith("coder/trigger-gh/o__both")) continue;
    assert.equal(b.m.get(k), before.get(k), "B's " + k);
  }
  // A shared record loses only A's entry.
  assert.deepEqual(b.read("coder/gh-auto-repos/o__both.json"), { uids: [B] });
  assert.deepEqual(b.read("coder/trigger-gh/o__both.json"), [{ uid: B, hook: "h2" }]);
});

test("AD2 the app-wide keys are kept: the push key pair, loose files, the voice samples, a PR's review state, the old app's files", async () => {
  const env = envFor(); const before = await seed(env); const b = env.CODER_BUCKET;
  await call(env, "account/delete", { body: { confirm: "DELETE" } });
  for (const k of ["coder/push/vapid.json", "coder/loose.json", "coder-shared/voice-samples/v1/eve.mp3", "coder/review/prs/o__r__1.json", "coder/signin-all/sends.json", "sites/old-app/index.html"]) assert.equal(b.m.get(k), before.get(k), k);
});

test("AD3 a missing or wrong confirmation is refused, and nothing is deleted", async () => {
  for (const body of [{}, { confirm: "" }, { confirm: "delete" }, { confirm: " DELETE" }, { confirm: true }, "not json"]) {
    const env = envFor(); const before = await seed(env);
    const r = await call(env, "account/delete", { body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match((await r.json()).error, /Type DELETE to confirm/);
    const now = [...env.CODER_BUCKET.m.keys()].filter((k) => !k.endsWith("account-delete-tries.json"));
    assert.deepEqual(now.sort(), [...before.keys()].sort());
    assert.equal(await accountDeleted(env, A), false);
  }
});

test("AD4 not being signed in is refused (no sign-in, a session without the Worker's proof, a deleted account); other methods too", async () => {
  for (const user of [null, { signin: true }, { signin: true, deleted: true }]) {
    const env = envFor(); const before = await seed(env);
    const r = await call(env, "account/delete", { body: { confirm: "DELETE" }, user });
    assert.equal(r.status, 401);
    assert.equal(env.CODER_BUCKET.m.size, before.size);
  }
  const env = envFor(); await seed(env);
  // (Signed in but not one of CODER_USERS: refused like every other Coder route.)
  assert.equal((await call(env, "account/delete", { body: { confirm: "DELETE" }, user: { id: B, email: "stranger@example.com" } })).status, 403);
  assert.equal((await call(env, "account/delete", { method: "GET" })).status, 405);
  // (An id too short to be a real account's is never used to pick keys.)
  await assert.rejects(planFor(env, env.CODER_BUCKET, "abc"), /not an account id/);
  await assert.rejects(planFor(env, env.CODER_BUCKET, ""), /not an account id/);
});

test("AD5 rate-limited: " + TRIES_MAX + " asks an hour per account, wrong ones counted too", async () => {
  const env = envFor(); await seed(env);
  for (let i = 0; i < TRIES_MAX; i++) assert.equal((await call(env, "account/delete", { body: { confirm: "nope" } })).status, 400);
  const r = await call(env, "account/delete", { body: { confirm: "DELETE" } });
  assert.equal(r.status, 429);
  assert.equal(await accountDeleted(env, A), false);
  // (B's count is its own.)
  assert.equal((await call(env, "account/delete", { body: { confirm: "nope" }, user: { id: B, email: EB } })).status, 400);
});

test("AD6 every session is ended (Supabase's logout, scope global); the sign-in user is deleted only when the Worker has SUPABASE_SERVICE_KEY", async () => {
  for (const service of [false, true]) {
    const env = envFor(service ? { SUPABASE_SERVICE_KEY: "service-fake" } : {}); await seed(env);
    const calls = [];
    const fetchFn = async (url, init = {}) => { calls.push({ url: String(url), method: init.method, auth: (init.headers || {}).authorization }); return new Response("{}", { status: 200 }); };
    const d = await (await call(env, "account/delete", { body: { confirm: "DELETE" }, fetchFn })).json();
    assert.equal(d.signin, service ? "deleted" : "blocked");
    assert.deepEqual(calls[0], { url: SB + "/auth/v1/logout?scope=global", method: "POST", auth: "Bearer tok-a" });
    if (service) assert.deepEqual(calls[1], { url: SB + "/auth/v1/admin/users/" + A, method: "DELETE", auth: "Bearer service-fake" });
    else assert.equal(calls.length, 1);
    // Its desktop credentials stop working: their list was in its folder.
    assert.equal(env.CODER_BUCKET.m.has("coder/" + A + "/desktop-installs.json"), false);
  }
});

test("AD7 afterwards the account is refused everywhere: its calls, a new code sign-in, a renewal", async () => {
  const env = envFor(); await seed(env);
  await call(env, "account/delete", { body: { confirm: "DELETE" } });
  assert.equal(await accountDeleted(env, A), true);
  assert.equal(await accountDeleted(env, B), false);
  const sid = "5e550001-0000-4000-8000-000000000000";
  const token = jwt({ sub: A, email: EA, session_id: sid });
  const sb = async (url, init = {}) => {
    const p = new URL(String(url)).pathname;
    if (p === "/auth/v1/user") return new Response(JSON.stringify({ id: A, email: EA }));
    if (p === "/auth/v1/verify" || p === "/auth/v1/token") return new Response(JSON.stringify({ access_token: token, refresh_token: "rt", expires_in: 3600, user: { id: A, email: EA } }));
    return new Response("{}");
  };
  // Its calls (a token that is still within its hour, with a genuine proof).
  const req = new Request("https://gofarther.dev/api/coder/settings", { headers: { authorization: "Bearer " + token, "x-coder-proof": await proofFor(env, sid) } });
  assert.deepEqual(await authUser(req, env, { fetchFn: sb }), { signin: true, deleted: true });
  const r = await handleCoder(req, env, {}, { authUser: (q) => authUser(q, env, { fetchFn: sb }) });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).signin, true);
  // A new sign-in with the emailed code.
  const v = await handleSignin(new Request("https://gofarther.dev/api/auth/verify", { method: "POST", body: JSON.stringify({ email: EA, code: "123456", type: "email", ticket: await makeTicket(env, EA, "email") }) }), env, { fetchFn: sb });
  assert.equal(v.status, 403);
  const vd = await v.json();
  assert.equal(vd.error, "This account was deleted.");
  assert.equal(vd.proof, undefined);
  // A renewal.
  const f = await handleSignin(new Request("https://gofarther.dev/api/auth/refresh", { method: "POST", body: JSON.stringify({ refresh_token: "rt", proof: "x" }) }), env, { fetchFn: sb });
  assert.equal(f.status, 401);
  assert.equal((await f.json()).ended, true);
  // B still signs in and calls Coder.
  const tb = jwt({ sub: B, email: EB, session_id: sid });
  const sbB = async () => new Response(JSON.stringify({ id: B, email: EB }));
  assert.deepEqual(await authUser(new Request("https://x/", { headers: { authorization: "Bearer " + tb, "x-coder-proof": await proofFor(env, sid) } }), env, { fetchFn: sbB }), { id: B, email: EB });
});

test("AD8 the same list as the delete-accounts workflow; the marks of deleted accounts are kept by it, and Google/GitHub sign-in checks them", () => {
  for (const d of PERSON_DIRS) assert.ok(classify("coder/" + d + "/x.json"), d);
  assert.equal(classify(deletedKey(A)), null, "a deleted account's mark is kept by the workflow");
  assert.deepEqual(planAll([deletedKey(A), "coder/" + A + "/me.json"]).kept, [deletedKey(A)]);
  const oauth = readFileSync(new URL("../src/coder-oauth.mjs", import.meta.url), "utf8");
  assert.match(oauth, /accountDeleted\(env, s\.user\.id\)/);
  const wf = readFileSync(new URL("../../.github/workflows/delete-accounts.yml", import.meta.url), "utf8");
  assert.match(wf, /coder\/src\/coder-account-scope\.mjs/, "the workflow's sparse checkout has the shared list");
});

test("AD9 helpers: whose a record is, and a shared record without one account", () => {
  assert.equal(names({ uid: A }, A), true);
  assert.equal(names({ owner: A }, A), true);
  assert.equal(names({ session: { user: { id: A } } }, A), true);
  assert.equal(names({ uid: B }, A), false);
  assert.equal(names([{ uid: A }], A), false);
  assert.deepEqual(without({ uids: [A, B] }, A), { uids: [B] });
  assert.equal(without({ uids: [A] }, A), null);
  assert.equal(without({ uids: [B] }, A), undefined);
  assert.deepEqual(without([{ uid: A }, { uid: B }], A), [{ uid: B }]);
  assert.equal(without([{ uid: A }], A), null);
});

test("AD10 the Privacy page: delete it yourself from Profile → Delete account, or email us", async () => {
  const html = await handleLegal(new Request("https://gofarther.dev/privacy"), "/privacy").text();
  assert.match(html, /<h2>Deleting your account<\/h2>\n<p>You can delete your account yourself: in the Go Farther app, open Profile, then Delete account, and type DELETE to confirm\./);
  assert.match(html, /Chats, memory and files on your computer aren't touched; Delete data on this computer, in Profile, removes the chats and memory there\. You can also email us/);
  assert.match(html, /Last updated: 2026-12-24/);
});
