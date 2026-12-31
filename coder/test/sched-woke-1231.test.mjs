// A TASK ON THIS COMPUTER THAT STARTS BEFORE THE CONNECTION IS BACK (2026-12-31; public/coder.js runScheduled): a laptop wakes, the run it slept through is
// caught up at once, and its Wi-Fi comes a few seconds later. The run failed there and then ("could not be signed in", nothing the person could mend) and
// was not caught up any more. The real page with the desktop app's real list of tasks; no network, no AI.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { desk, done } from "./fixtures/desk-schedule.mjs";
const skip = chromium ? false : process.env.CODER_TESTS_NEED_BROWSER ? false : "no browser"; test.after(done);

/** A daily task whose time went by while the computer slept; `off`: how many times the app's own sign-in finds no connection. `said`: refused by the server instead. */
async function woke({ off = 0, said = false } = {}) {
  const x = await desk({ tasks: [{ name: "morning", schedule: { kind: "daily", time: "09:00" } }], runner: (o, q) => (o.method === "POST" && q === "/turn" ? { status: 200, body: { ok: true } } : null) });
  await x.p.evaluate(([n, no]) => { window.__lscNetMs = 40; const l = window.gofartherDesktop.local, was = l.signin; window.__tries = 0; l.signin = async (a) => { if (window.__tries++ < n) { if (no) return { ok: false }; throw new Error("fetch failed"); } return was(a); }; }, [off, said]);
  const next = x.sc.get("morning").nextRunAt; x.now = () => next + 20 * 60_000; x.sc.woke();
  const h = () => x.sc.get("morning").history; for (let i = 0; i < 100 && !(h()[0] && !h()[0].open); i++) await x.p.waitForTimeout(100);
  const r = { h: h().map((y) => [y.status, y.why || "", y.catchUp === true]), tries: await x.p.evaluate(() => window.__tries), made: x.made.length, errors: x.errors }; await x.end(); return r;
}
test("SW1 the connection comes a little after the wake: the missed run runs, once", { skip }, async () => {
  const r = await woke({ off: 3 }); assert.deepEqual(r.h, [["started", "", true]]); assert.deepEqual([r.tries, r.made, r.errors], [4, 1, []]);
});
test("SW2 it doesn't come: the run failed, and it says that it was the connection; refused by the server, it says that, at once", { skip }, async () => {
  let r = await woke({ off: 999 }); assert.deepEqual(r.h, [["failed", "Coder could not be reached. Check your connection.", true]]); assert.equal(r.made, 0); assert.ok(r.tries > 5 && r.tries < 20, String(r.tries));
  r = await woke({ off: 999, said: true }); assert.match(r.h[0][1], /could not be signed in for Local/); assert.equal(r.tries, 1);
});
