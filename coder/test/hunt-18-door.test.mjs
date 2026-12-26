// THE HOST'S DOOR AND ITS CLOCK (coder/host): whoever asked is gone, and a clock that was ahead and is put right.
import { test } from "node:test";
import assert from "node:assert/strict";
import { signAsk, TO_HOST } from "../src/gloopy-link.mjs";
import { makeServer } from "../host/server.mjs";
import { makeTicker } from "../host/ticker.mjs";

const SECRET = "test-only-secret-".repeat(3), pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function door(t, { box = {}, ...over } = {}) {
  let open = 0; const pool = { peek: () => null, look: () => ({}), sweep: async () => {}, renew: async (id, how) => ({ ok: false, why: "error", say: how }), async get() { if (box.wait) await box.wait; open++; return { ok: true, url: "http://box", key: "k", end() { open--; } }; } };
  const s = makeServer({ pool, secret: SECRET, started: Date.now() - 1000, ...over }); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  const ask = async (signal, now = Date.now(), path = "/v1/gloopy/box/turn", body = "{}") => fetch("http://127.0.0.1:" + s.address().port + path, { method: "POST", body, signal, headers: await signAsk(SECRET, TO_HOST, { method: "POST", path, account: "ann", body }, { now }) });
  return { ask, get open() { return open; } };
}
const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await pause(20); };

test("whoever reads a stream leaves just as more of it comes: the computer is not held awake for ever", async (t) => {
  let more; const next = new Promise((ok) => { more = ok; }), said = new TextEncoder().encode("data: 1\n\n"); let ended = false;
  const d = await door(t, { fetchFn: async () => ({ status: 200, headers: new Headers({ "content-type": "text/event-stream" }), body: (async function* () { try { yield said; await next; yield said; yield said; } finally { ended = true; } })() }) });
  const gone = new AbortController(), r = await d.ask(gone.signal); await r.body.getReader().read(); assert.equal(d.open, 1); gone.abort(); await pause(100); more();
  await until(() => d.open === 0); assert.equal(d.open, 0); assert.equal(ended, true);
});
test("whoever asked is gone before the computer is awake: nothing is started in it", async (t) => {
  let awake; const wait = new Promise((ok) => { awake = ok; }); let given = 0;
  const d = await door(t, { box: { wait }, fetchFn: async (u, o) => { o.signal.throwIfAborted(); given++; return new Response("{}"); } });
  const gone = new AbortController(), r = d.ask(gone.signal).catch(() => null); await pause(80); gone.abort(); await r; await pause(80); awake(); await pause(100); assert.equal(given, 0); assert.equal(d.open, 0);
});
test("the host started with a clock hours ahead that is then put right: requests are taken", async (t) => {
  let ahead = 3 * 3600_000; const d = await door(t, { now: () => Date.now() + ahead, started: Date.now() + ahead, fetchFn: async () => new Response("{}") });
  assert.equal((await d.ask(undefined, Date.now() + ahead)).status, 200); ahead = 0; assert.equal((await d.ask()).status, 200);
  assert.equal((await d.ask(undefined, Date.now() - 30_000)).status, 401, "still nothing from before it started");
});
test("the tick after a clock that was ahead is put right: its time is today's again", async () => {
  let now = 1_800_000_000_000; const at = [], t = makeTicker({ url: "https://w.example", secret: SECRET, everyMs: 1e9, now: () => now, fetchFn: async (u, o) => { at.push(Number(o.headers["x-gl-at"])); return new Response("{}"); } });
  await t.tick(); now -= 3 * 3600_000; await t.tick(); await t.tick(); assert.equal(at[1], now); assert.ok(at[2] > at[1]); await t.stop();
});
test("renew with a body that is not JSON, or not a list of names: answered plainly", async (t) => {
  const d = await door(t); for (const body of ["{", "5", "null", "[]", "", '{"do":7}']) { const r = await d.ask(undefined, Date.now(), "/v1/gloopy/renew", body); assert.equal(r.status, 409, body); assert.equal((await r.json()).ok, false); }
});
