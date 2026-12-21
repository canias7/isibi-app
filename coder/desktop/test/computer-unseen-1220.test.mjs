// A STEP NOT SEEN (2026-12-20, found by the voice's screen Model on GitHub's real Mac, test/screen-ai-live.mjs): a digit in
// Calculator's display moved the feed's tiny probe too little to count, so the click came back "hasn't changed", the look after
// it too, and the model clicked on blind. Now a caller whose last acting step came back without a picture gets one on its next
// look; a look after a look still gets one only when the screen changed (CU-feed5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const R = require("../computer-run.js");

function rig() {
  let px = 10, made = 0;
  const probe = async () => new Uint8Array(64).fill(px);
  const capture = async () => ({ type: "jpeg", data: "F" + (++made), width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } });
  const native = { frontApp: async () => ({ name: "Calculator", pid: 7 }), appAt: async () => ({ name: "Calculator", pid: 7 }), windows: async () => [], click: async () => {}, type: async () => {}, key: async () => {} };
  const comp = R.makeComputer({ settings: () => ({ mode: "full" }), native, capture, probe, sleep: async () => {}, settleMs: 0, feedOpts: { setI: () => ({}), clearI: () => {} } });
  return { comp, made: () => made, paint: (v) => { px = v; } };
}

test("UNSEEN-1 a click the probe can't see: its look after it gets the picture, once", async () => {
  const r = rig();
  const a = await r.comp.act("voice", "look", {});
  assert.ok(a.image);
  // (The click changes only a digit: the probe doesn't move.)
  const c = await r.comp.act("voice", "click", { x: 100, y: 100 });
  assert.equal(c.ok, true);
  assert.equal(c.image, undefined, "the step itself still says it hasn't changed");
  assert.match(c.text, /hasn't changed since your last view/);
  const l = await r.comp.act("voice", "look", {});
  assert.ok(l.image, "the look after an unseen step gets the picture");
  assert.match(l.text, /The screen now/);
  const l2 = await r.comp.act("voice", "look", {});
  assert.equal(l2.image, undefined, "a look after that look: only when the screen changed");
  assert.match(l2.text, /hasn't changed since your last view/);
});

test("UNSEEN-2 a step that came back with its picture leaves the next look to the feed; each caller is its own", async () => {
  const r = rig();
  await r.comp.act("voice", "look", {});
  r.paint(200);
  const c = await r.comp.act("voice", "click", { x: 100, y: 100 });
  assert.ok(c.image, "a change the probe sees: the step's picture");
  const l = await r.comp.act("voice", "look", {});
  assert.equal(l.image, undefined, "seen already: no second picture");
  // (Typing nothing visible, then a look with seconds: the picture comes even when nothing changed in the wait.)
  const t = await r.comp.act("voice", "type", { text: "1" });
  assert.equal(t.image, undefined);
  const w = await r.comp.act("voice", "look", { seconds: 1 });
  assert.ok(w.image);
  // (Forgotten callers start afresh.)
  await r.comp.act("voice", "click", { x: 1, y: 1 });
  r.comp.forget("voice");
  const f = await r.comp.act("voice", "look", {});
  assert.ok(f.image, "a first look after forget gets a frame anyway");
  assert.equal((await r.comp.act("voice", "look", {})).image, undefined);
});
