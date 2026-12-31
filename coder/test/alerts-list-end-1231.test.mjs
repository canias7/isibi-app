// NEW THINGS AT THE END OF A LIST (2026-12-31; container/gloopy-watch.mjs changedThings, newItems): an alert on a connector's list of ten or more took
// what came last for old things from below, so a new row of a sheet, or a new task in a list with the oldest first, was never seen. The real Worker
// on stand-ins, and the comparing by itself; no network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";
import { itemsOf, newItems, readList, thingsOf, changedThings } from "../container/gloopy-watch.mjs";

const things = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: "GO-" + (from + i), title: "Order " + (from + i) }));
/** An alert on the connector's list, its looks one after the other: each says what the AI was shown as new ("" when it wasn't asked). */
async function looks(first, ...then) {
  const r = await alertsRig(), out = [];
  try {
    await r.apps([LIN()]); r.items = first; r.ai.read = () => ({ connector: "c1", events: [], when: "a new order comes in", repos: [] });
    assert.equal((await r.make({ name: "Orders", instructions: "When a new order comes in, check it.", connectors: ["c1"] })).status, 200);
    let t = Date.now(); r.ai.look = (q) => ({ so: true, new: true, what: "A new order", title: "Orders" });
    for (const l of then) { r.items = l; const n = r.reads.length; r.due(); await r.minute((t += 16 * 60_000)); const q = r.reads.slice(n).find((x) => x.k === "look"); out.push(q ? [...new Set((/<new-or-changed[^>]*>([\s\S]*?)<\/new-or-changed/.exec(q.user) || ["", "?"])[1].match(/GO-\d+/g) || [])].join(" ") : ""); }
    return { out, chats: r.chats().length };
  } finally { r.stop(); }
}

test("LE1 a list with its newest last, more than ten long: what comes at its end is new, once", async () => {
  const x = await looks(things(1, 12), things(1, 13), things(1, 13), things(1, 15));
  assert.deepEqual(x.out, ["GO-13", "", "GO-14 GO-15"]); assert.equal(x.chats, 2);
});
test("LE2 a list cut at its end: one goes and an old one comes up from below, which is not new", async () => {
  const cut = (l) => l.sort((a, b) => Number(b.id.slice(3)) - Number(a.id.slice(3))).slice(0, 25), all = things(1, 40);
  const x = await looks(cut([...all]), cut(all.filter((y) => y.id !== "GO-30")), cut([...all.filter((y) => y.id !== "GO-30"), ...things(41, 41)]));
  assert.deepEqual(x.out, ["", "GO-41"]);
});
test("LE3 the same for a Mate's list with no dates; a list read again longer, or with another account's in it, is not one that grew", async () => {
  const w = { at: Date.now(), on: ["new"] }, l = (a, b) => itemsOf(JSON.stringify(things(a, b))), ids = (x) => x.map((y) => y.id);
  const seen = newItems(w, l(1, 12), null).seen; assert.deepEqual(ids(newItems(w, l(1, 13), seen, 12).news), ["GO-13"]); assert.deepEqual(ids(newItems(w, l(2, 13), seen, 12).news), [], "one went, one came: it may be from below");
  // (Forty new ones on top of a list of 25: read again longer, the old ones below them are still old.)
  const t = { name: "list", inputSchema: { properties: { limit: { type: "number" } } } }, down = (n) => [...things(1, n)].reverse(), have = Object.fromEntries(thingsOf(JSON.stringify(down(100).slice(0, 25))).map((x) => [x.id, x.state]));
  const g = await readList({ seen: have, long: 25 }, t, { limit: 25 }, async (a) => ({ text: JSON.stringify(down(140).slice(0, a.limit)) }), thingsOf, false), now = changedThings(g.at.items, g.at.seen, g.long); assert.equal(now.length, 40); assert.equal(now.at(-1).id, "GO-101");
  const two = await readList({ seen: have, long: 25, looked: ["a1234567"] }, t, { limit: 25 }, async () => ({ parts: [{ id: "a1234567", text: "[]" }, { id: "a7654321", text: "[]" }] }), thingsOf, false); assert.equal(two.long, 0);
});
