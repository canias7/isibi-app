// SIGNED IN, AND ASKED TO SIGN IN AGAIN (2027-01-01): each way a sign-in that was good, or had just been made, was taken for one that had ended. Over the
// real routes, with a made-up service (fixtures/signin-rig.mjs). No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { M, UID, store, envOf, service, browser, list, wait } from "./fixtures/signin-rig.mjs";

const SIDES = ["coder", "mates"], q = (side) => (side === "mates" ? "?for=mates" : "");
const row = async (b, side) => { const [c] = await list(b, side); return c.status + (c.error ? ": " + c.error : ""); };
/** An app added and, unless `only`, signed in to. */
async function app(side, o = {}, only = false) {
  const b = store(), w = service(o), go = browser(b, w), r = await go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" }), id = r.data.connector.id;
  if (!only) assert.match((await go.back(r.data.signIn)).to, /connector=connected/);
  return { b, w, go, id, press: (body = {}) => go("POST", "/connectors/" + id + q(side), body) };
}
/** `fn` with the clock `ms` later. */
async function later(ms, fn) { const real = Date.now; Date.now = () => real() + ms; try { return await fn(); } finally { Date.now = real; } }
const no = () => new Response("no", { status: 401, headers: { "www-authenticate": "Bearer" } });

test("AG1 pressed twice, or in two tabs: what the slow first press hears of the sign-in before is not said of the one made meanwhile, and it opens no other", async () => {
  for (const side of SIDES) for (const answer of [no, () => new Response("down", { status: 500 })]) for (const was of ["new", "ended"]) {
    const { b, w, go, id, press } = await app(side, {}, was === "new"); if (was === "ended") { w.end(); assert.equal((await press({ later: true })).data.connector.status, "auth"); }
    let slow = true, free; const held = new Promise((ok) => { free = ok; });
    w.hook = async (u, init) => { if (!slow || u.pathname !== "/mcp" || init.method !== "POST") return null; slow = false; await held; return answer(); };
    const first = press(); await wait(20); const second = await press(); assert.ok(second.data.signIn);
    assert.match((await go.back(second.data.signIn)).to, /connector=connected/); assert.equal(await row(b, side), "ok");
    free(); const r = await first; assert.equal(await row(b, side), "ok"); assert.equal(r.status, 200); assert.equal(r.data.connector.status, "ok"); assert.equal(r.data.signIn, undefined);
  }
});

test("AG2 a bad moment of its sign-in server while its page is open, or Reconnect is pressed: it isn't working right now, never signed out, and it is back by itself", async () => {
  const bad = { 503: () => new Response("down", { status: 503 }), 429: () => new Response("slow down", { status: 429 }), none: () => { throw new Error("no answer"); } };
  for (const side of SIDES) for (const [what, renew] of Object.entries(bad)) for (const body of [{ later: true }, {}]) {
    const { b, w, press } = await app(side, { exp: 120 }); w.exp = 3600; w.renew = renew;
    await later(200_000, async () => {
      const r = await press(body); assert.equal(r.status, 200); assert.equal(r.data.signIn, undefined, "no sign-in that the same server couldn't finish"); assert.equal(r.data.connector.status, "error", what);
      assert.equal(r.data.connector.error, "It isn’t answering right now. Press Reconnect in a few minutes."); assert.match(await row(b, side), /^error: the sign-in server/);
      w.renew = null; await M.refreshTools(envOf(b), b, UID, { side, fetchFn: w.fetchFn }); assert.equal(await row(b, side), "ok");
    });
  }
});

test("AG3 one whose sign-in server is gone for good: looked at, it says so; Reconnect opens its sign-in; one that refuses the sign-in needs a new one, as before", async () => {
  for (const side of SIDES) {
    const { b, w, press } = await app(side, { exp: 120 }); w.renew = () => new Response("gone", { status: 404 });
    await later(200_000, async () => {
      assert.equal((await press({ later: true })).data.connector.status, "error"); assert.match(await row(b, side), /refused \(404\)/); assert.ok((await press()).data.signIn);
      w.end(); w.renew = null; assert.equal((await press({ later: true })).data.connector.status, "auth"); assert.ok((await press()).data.signIn);
    });
  }
});

test("AG4 a page that stands before the sign-in server says no (a 403 with no word for it): the sign-in goes on; the service's own no ends it", async () => {
  for (const side of SIDES) {
    const { b, w, id } = await app(side, { exp: 120 }), use = () => M.callTool(envOf(b), b, UID, id, "read_mail", {}, { side, fetchFn: w.fetchFn }); w.exp = 3600;
    w.renew = () => new Response("<html>Just a moment…</html>", { status: 403, headers: { "content-type": "text/html" } });
    await later(200_000, async () => {
      const r = await use(); assert.equal(r.isError, true); assert.doesNotMatch(r.text, /sign in again/); assert.equal(await row(b, side), "ok");
      w.renew = null; assert.equal((await use()).isError, false);
    });
    w.renew = () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 403, headers: { "content-type": "application/json" } });
    await later(8_000_000, async () => { assert.match((await use()).text, /sign in again/); assert.equal(await row(b, side), "auth"); });
  }
});
