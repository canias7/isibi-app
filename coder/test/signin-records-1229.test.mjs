// A SIGN-IN'S TWO SHORT RECORDS (src/signin-records.mjs): sealed while they wait, an end that is looked at, and what nobody came back for taken away.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { handleOAuth, sha256 } from "../src/coder-oauth.mjs";
import { FLOW_MS, DONE_MS, SWEEP_MAX, SWEEP_EVERY, flowKey, doneKey, keepDone, openDone, sweepSignInRecords } from "../src/signin-records.mjs";
import { planFor } from "../src/coder-account-delete.mjs";

const UID = "11111111-1111-4111-9111-111111111111", MIN = 60_000, K = "a".repeat(43), ID = "i".repeat(43), T0 = Date.UTC(2026, 11, 29, 12, 0, 0);
const jwt = "x." + Buffer.from(JSON.stringify({ session_id: "S1" })).toString("base64url") + ".y";
const SESSION = { access_token: jwt, refresh_token: "refresh-word", expires_in: 3600, user: { id: UID, email: "ana@shop.test" } };
function rig() {
  const m = new Map(), log = [], bucket = { m, log, get: async (k) => { log.push("get"); return m.has(k) ? { text: async () => m.get(k).v } : null; }, put: async (k, v, o, at = Date.now()) => { m.set(k, { v: String(v), uploaded: new Date(at) }); }, delete: async (k) => { log.push("delete " + [k].flat().length); for (const x of [k].flat()) m.delete(x); },
    list: async ({ prefix, limit = 1000, cursor = "" }) => { const l = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(), i = cursor ? l.findIndex((k) => k > cursor) : 0, page = i < 0 ? [] : l.slice(i, i + limit), more = i >= 0 && i + limit < l.length; return { objects: page.map((key) => ({ key, uploaded: m.get(key).uploaded })), truncated: more, ...(more ? { cursor: page.at(-1) } : {}) }; } };
  const env = { CODER_ON: "on", SUPABASE_URL: "https://sb.example", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  const fetchFn = async (u) => (String(u).endsWith("/settings") ? Response.json({ external: { google: true } }) : String(u).includes("grant_type=pkce") ? Response.json(SESSION) : new Response("{}", { status: 404 }));
  const call = (path, init, now = Date.now()) => handleOAuth(new Request("https://acme-app.example/api/auth/oauth/" + path, init), env, { fetchFn, now });
  const claim = async (id, now, k = K) => { const r = await call("claim", { method: "POST", body: JSON.stringify({ id, k }) }, now); return { status: r.status, d: await r.json() }; };
  const begin = async (now) => new URL(new URL((await call("start?provider=google&h=" + (await sha256(K)), {}, now)).headers.get("location")).searchParams.get("redirect_to")).searchParams.get("s");
  return { m, log, bucket, env, call, claim, begin };
}

test("SR1 a finished sign-in is sealed while it waits, opened once for its own page, and not at all past its end", async () => {
  const r = rig(), finish = async () => /gf_oauth=(.{43})$/.exec((await r.call("callback?s=" + (await r.begin()) + "&code=C")).headers.get("location"))[1];
  const id = await finish(), kept = r.m.get(doneKey(id)).v; assert.deepEqual(Object.keys(JSON.parse(kept)).sort(), ["box", "x"]);
  for (const word of [jwt, "refresh-word", UID, "ana@shop.test", await sha256(K)]) assert.ok(!kept.includes(word), word);
  assert.equal((await r.claim(id, Date.now(), "b".repeat(43))).status, 401); const ok = await r.claim(id); assert.equal(ok.status, 200); assert.equal(ok.d.session.refresh_token, "refresh-word"); assert.ok(ok.d.proof); assert.equal((await r.claim(id)).status, 401, "once");
  const late = await finish(); assert.equal((await r.claim(late, Date.now() + DONE_MS + 1000)).status, 401); assert.ok(!r.m.has(doneKey(late)));
  // Kept with another key: not opened, not given.
  const other = await finish(); r.env.CODER_TOKEN_KEY = Buffer.alloc(32, 9).toString("base64"); assert.equal((await r.claim(other)).status, 401);
  // No key at all: nothing is kept in the open instead.
  const none = rig(); none.env.CODER_TOKEN_KEY = ""; assert.equal(await keepDone(none.env, ID, { h: "h", session: SESSION }), false); assert.equal(none.m.size, 0);
});

test("SR2 one the version before began or finished is still finished here, until its end", async () => {
  const r = rig(), h = await sha256(K), s = "s".repeat(43);
  await r.bucket.put(flowKey(s), JSON.stringify({ h, provider: "google", desktop: false, verifier: "v", x: Date.now() + MIN })); assert.match((await r.call("callback?s=" + s + "&code=C")).headers.get("location"), /gf_oauth=/);
  const old = (x) => r.bucket.put(doneKey(ID), JSON.stringify({ h, session: SESSION, proof: "p", ...(x ? { x } : {}) }));
  await old(Date.now() + MIN); const got = await r.claim(ID); assert.equal(got.status, 200); assert.equal(got.d.session.user.id, UID); assert.ok(!r.m.has(doneKey(ID)));
  for (const x of [Date.now() - 1, 0]) { await old(x); assert.equal((await r.claim(ID)).status, 401); assert.ok(!r.m.has(doneKey(ID))); }
});

test("SR3 the timer takes away what nobody came back for, some at a time, opens none of it and leaves the rest", async () => {
  const r = rig(), at = (ago) => T0 - ago, put = (k, ago) => r.bucket.put(k, "{}", null, at(ago));
  for (let i = 0; i < SWEEP_MAX + 20; i++) await put(flowKey("old" + String(i).padStart(5, "0")), 3 * FLOW_MS);
  await put(doneKey("old"), 3 * DONE_MS); await put(flowKey("a-now"), FLOW_MS / 2); await put(doneKey("a-now"), DONE_MS / 2); await put("coder/" + UID + "/settings.json", 1e9); await put("coder/oauth-other/x.json", 1e9);
  const tick = (now) => worker.scheduled({ scheduledTime: now }, r.env, { waitUntil() {} });
  await tick(T0 + MIN); assert.deepEqual(r.log, [], "not every minute");
  await tick(T0); assert.deepEqual(r.log, ["delete " + SWEEP_MAX, "delete 1"]); assert.equal(r.m.size, 20 + 4);
  await tick(T0 + SWEEP_EVERY * MIN - 1); await tick(T0 + SWEEP_EVERY * MIN / 2); assert.equal(r.m.size, 24);
  assert.equal(await sweepSignInRecords(r.env, T0), 20); assert.deepEqual([...r.m.keys()].sort(), ["coder/" + UID + "/settings.json", "coder/oauth-other/x.json", doneKey("a-now"), flowKey("a-now")].sort());
  // Nothing at all where nobody can sign in this way, and storage that fails stops nothing.
  r.bucket.list = async () => { throw new Error("down"); }; await tick(T0); assert.equal(await sweepSignInRecords({ ...r.env, SUPABASE_URL: "" }, T0), 0);
});

test("SR4 an account that is deleted takes its sealed sign-in along, and nobody else's", async () => {
  const r = rig(), other = "22222222-2222-4222-9222-222222222222"; await keepDone(r.env, ID, { h: "h", session: SESSION }); await keepDone(r.env, "j".repeat(43), { h: "h", session: { ...SESSION, user: { id: other } } });
  assert.deepEqual([...(await planFor(r.env, r.bucket, UID)).remove], [doneKey(ID)]); assert.equal((await openDone(r.env, JSON.parse(r.m.get(doneKey(ID)).v))).session.user.id, UID);
});
