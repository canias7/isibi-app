// THE ANSWER TO A START LOST ON THE WAY (2026-12-29): the machine took the message, and Coder's Worker never heard so. It keeps the
// message and sends it again; the job there is taken over, and the message is done once.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as coder from "./fixtures/cloud-rig.mjs";
import * as mate from "./fixtures/mate-rig.mjs";
import { GLOOPY_ID, nextQueued } from "../src/coder-routes.mjs";

const { sleep, say } = coder;
/** The first /turn is done by the machine, and its answer never arrives. */
const loseFirst = (r) => { const f = r.deps.fetchFn, got = []; let lost = false; r.deps.fetchFn = async (u, o) => { const a = await f(u, o); if (!/\/turn(\?|$)/.test(String(u))) return a; const text = await a.text(); got.push(JSON.parse(text)); if (!lost) { lost = true; throw new Error("socket hang up"); } return new Response(text, { status: a.status, headers: a.headers }); }; return got; };

for (const [who, side] of [["Coder", coder], ["Mate", mate]]) for (const done of [false, true]) test(who + ": a message whose start's answer was lost is done once, " + (done ? "its job already over" : "its job still working"), async () => {
  const r = await side.rig();
  try {
    let id = GLOOPY_ID; if (who === "Coder") id = await r.scratch(); else await r.go("gloopy");
    r.answer = () => say("Sent the letter."); const got = loseFirst(r); if (!done) r.hold = () => true;
    const w = await r.send(id, "send the letter", { body: { mid: "mid-the-letter" } }); assert.deepEqual([w.status, w.queued], [200, true]);
    if (done) for (let i = 0; i < 100 && !r.seen.length; i++) await sleep(20);
    if (done) await sleep(300);
    // (Another message meanwhile: it goes after, never joined with the one the machine has.)
    assert.equal((await r.send(id, "and the second one", { body: { mid: "mid-the-second" } })).status, 200);
    r.open(); await r.settle(); await r.until(id); await r.settle();
    assert.deepEqual(got[1], { ok: true, again: true });
    assert.equal(r.seen.length, 2, "one job for each message"); assert.equal(r.meta(id).turn, 2); assert.equal(r.queue(id).length, 0);
    assert.equal(r.events(id).filter((e) => e.type === "user" && e.text === "send the letter").length, 1);
  } finally { r.stop(); }
});
test("a message its machine may have already goes alone", () => {
  const a = { qid: "a", text: "a", alone: true }, b = { qid: "b", text: "b" }, c = { qid: "c", text: "c" };
  assert.deepEqual(nextQueued([a, b, c]), [a]); assert.deepEqual(nextQueued([b, c, a]), [b, c]);
});
