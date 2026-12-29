// A CONNECTOR'S SIGN-IN RENEWED (src/coder-mcp.mjs tokenOf, claimRenewal): once however many ask at the same moment, on however many copies of the
// server; kept though the storage has a bad moment; and an end that a service says with an ordinary answer is an end.
import { test } from "node:test";
import assert from "node:assert/strict";
import { M, UID, J, store, envOf, service, signedIn, list, wait, stateOf } from "./fixtures/signin-rig.mjs";

const copies = async (n) => Promise.all(Array.from({ length: n }, (_, i) => import("../src/coder-mcp.mjs?copy=" + i))); // (each with a memory of its own, as the site's many copies have)
const ask = (m, b, w, id, more = {}) => m.callTool(envOf(b), b, UID, id, "read_mail", {}, { fetchFn: w.fetchFn, ...more });
const claims = (b) => [...b.m.keys()].filter((k) => k.includes("/renewing-"));
/** Signed in, with a sign-in that has just run out. */
async function rig(o = {}) { const b = store(), w = service({ exp: 0.001, once: true, ...o }), id = await signedIn(b, w); w.exp = 3600; w.renewals = 0; await wait(5); return { b, w, id }; }

test("RN1 several copies of the server renew at the same moment, and the service ends a sign-in whose renewal is used twice: it is asked once, and every call goes through", async () => {
  const { b, w, id } = await rig(), all = await copies(5); w.renew = () => wait(60).then(() => null);
  const r = await Promise.all(all.map((m) => ask(m, b, w, id))); assert.deepEqual(r.map((x) => x.text), Array(5).fill("done with sign-in 2")); assert.equal(w.renewals, 1);
  assert.equal((await list(b))[0].status, "ok"); assert.deepEqual(claims(b), [], "nothing is left behind"); assert.equal((await ask(all[0], b, w, id)).text, "done with sign-in 2");
  // And when the service turned the kept one away before its time.
  w.valid.clear(); w.renewals = 0; assert.deepEqual((await Promise.all(all.map((m) => ask(m, b, w, id)))).map((x) => x.text), Array(5).fill("done with sign-in 3")); assert.equal(w.renewals, 1);
});

test("RN2 a copy that died while it renewed holds the others up only until its claim runs out; one that is still at it is waited for", async () => {
  const { b, w, id } = await rig(), key = "connectors/" + UID + "/renewing-" + id + ".json", hold = (ms) => b.put(key, JSON.stringify({ by: "another", until: Date.now() + ms }));
  await hold(700); const t = Date.now(); assert.equal((await ask(M, b, w, id)).text, "done with sign-in 2"); assert.ok(Date.now() - t >= 600); assert.equal(w.renewals, 1); assert.deepEqual(claims(b), []);
  await hold(-5000); w.valid.clear(); assert.equal((await ask(M, b, w, id)).text, "done with sign-in 3", "one from long ago is nothing");
});

test("RN3 the renewed sign-in could not be saved at first: it is tried again, and is there for every copy", async () => {
  const { b, w, id } = await rig(), [a, c] = await copies(2); let bad = 2; b.fail = (k) => k === M.listKey(UID) && bad-- > 0;
  assert.equal((await ask(a, b, w, id)).text, "done with sign-in 2"); assert.equal((await ask(c, b, w, id)).text, "done with sign-in 2"); assert.equal(w.renewals, 1);
});

test("RN4 it could not be saved at all: this call and the next go on with the new sign-in, and it is saved as soon as that works", async () => {
  const { b, w, id } = await rig(), [a, c] = await copies(2); b.fail = (k) => k === M.listKey(UID);
  assert.equal((await ask(a, b, w, id)).text, "done with sign-in 2"); assert.equal((await ask(a, b, w, id)).text, "done with sign-in 2"); assert.equal(w.renewals, 1);
  b.fail = null; assert.equal((await ask(a, b, w, id)).text, "done with sign-in 2"); assert.equal((await ask(c, b, w, id)).text, "done with sign-in 2"); assert.equal(w.renewals, 1); assert.equal((await list(b))[0].status, "ok");
  // Signed in again meanwhile: that one counts, not the one still waiting to be saved.
  const x = await rig(), e = envOf(x.b); x.b.fail = (k) => k === M.listKey(UID); await ask(a, x.b, x.w, x.id); x.b.fail = null; await M.changeConnector(x.b, UID, x.id, (k) => { k.status = "auth"; });
  const r = await M.signInAccount(e, x.b, UID, x.id, { aid: x.id, nonce: "nonce-1234567890", fetchFn: x.w.fetchFn }); await M.finishSignIn(e, x.b, { state: stateOf(r.signIn), code: "again", nonce: "nonce-1234567890", fetchFn: x.w.fetchFn });
  assert.equal((await ask(a, x.b, x.w, x.id)).text, "done with sign-in 3"); assert.equal(x.w.renewals, 1);
});

test("RN5 the storage can't be asked who renews: the renewal is not spent, and the sign-in is as it was afterwards", async () => {
  const { b, w, id } = await rig(); b.fail = () => true; const r = await ask(M, b, w, id); assert.equal(r.isError, true); assert.doesNotMatch(r.text, /sign in/i); assert.equal(w.renewals, 0);
  b.fail = null; assert.equal((await ask(M, b, w, id)).text, "done with sign-in 2"); assert.equal((await list(b))[0].status, "ok");
});

test("RN6 a sign-in that has ended, said with an ordinary answer (200) as some services do, needs a new sign-in; a passing trouble said so doesn't", async () => {
  for (const body of [{ error: "invalid_grant" }, { error: "bad_refresh_token", error_description: "The refresh token passed is incorrect or expired." }, { ok: false, error: "invalid_refresh_token" }, { ok: false, error: "token_revoked" }]) {
    const { b, w, id } = await rig({ renew: () => J(body) }); w.end(); assert.match((await ask(M, b, w, id)).text, /sign in/i, body.error); assert.equal((await list(b))[0].status, "auth", body.error);
  }
  for (const body of [{ error: "temporarily_unavailable" }, { ok: false, error: "ratelimited" }, { ok: false, error: "fatal_error" }, {}]) { const { b, w, id } = await rig({ renew: () => J(body) }); assert.equal((await ask(M, b, w, id)).isError, true); assert.equal((await list(b))[0].status, "ok", JSON.stringify(body)); }
});
