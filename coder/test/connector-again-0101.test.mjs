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
