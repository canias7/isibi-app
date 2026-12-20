// GO FARTHER'S OWN WINDOW NEVER GETS A TYPED TEXT OR KEY PRESS (2026-12-20, after the real-Mac limits suite failed).
//   OW1 Go Farther comes to the front between the step's check and the typing: nothing is typed or pressed.
//   OW2 another app comes to the front meanwhile: nothing is typed or pressed there either.
//   OW3 Go Farther in front with no app worked in this turn: refused; after a step in an app, that app is brought back
//       by its pid and the text goes there (the 2026-12-18 bring-back), never to Go Farther.
//   OW4 the stop holds everyone until the person says to go on: a new turn alone doesn't lift it, their word does.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../computer-run.js");

const GF = { name: "Go Farther", pid: 1 };
const NOTES = { name: "Notes", pid: 22 };
const MAIL = { name: "Mail", pid: 33 };

/** fronts: the answers frontApp gives, in turn (the last one repeats). */
function rig(fronts, { activate = null } = {}) {
  const did = [];
  let i = 0;
  const q = Array.isArray(fronts) ? fronts : [fronts];
  const frontNow = () => q[Math.min(i, q.length - 1)];
  const native = {
    frontApp: async () => { const f = frontNow(); i++; return f; },
    appAt: async () => NOTES,
    windows: async () => [],
    click: async (...a) => { did.push(["click", ...a]); },
    type: async (t) => { did.push(["type", t]); },
    key: async (...a) => { did.push(["key", ...a]); },
    scroll: async () => {}, drag: async () => {}, openApp: async () => {}, elements: async () => ({ elements: [] }),
    ...(activate ? { activate } : {}),
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 } });
  const comp = R.makeComputer({ settings: () => ({ mode: "full", apps: [] }), native, capture, isSelf: (a) => !!a && Number(a.pid) === 1, sleep: async () => {}, settleMs: 0, riskyMs: 0, platform: "darwin" });
  return { comp, did, set: (list) => { q.length = 0; q.push(...list); i = 0; } };
}

test("OW1 Go Farther comes to the front just before the typing: nothing is typed or pressed", async () => {
  for (const step of [["type", { text: "secret" }], ["key", { keys: "cmd+w" }]]) {
    const r = rig([NOTES, GF]);
    await r.comp.act("v", "look", {});
    r.set([NOTES, GF]);
    const res = await r.comp.act("v", ...step);
    assert.equal(res.ok, false, step[0]);
    assert.match(res.error, /Go Farther's own window/);
    assert.ok(!r.did.some((d) => d[0] === "type" || d[0] === "key"), "nothing typed or pressed");
  }
});

test("OW2 another app comes to the front just before the typing: nothing is typed there", async () => {
  const r = rig([NOTES]);
  await r.comp.act("v", "look", {});
  r.set([NOTES, MAIL]);
  const res = await r.comp.act("v", "type", { text: "hi" });
  assert.equal(res.ok, false);
  assert.match(res.error, /app in front changed.*Mail/);
  assert.equal(r.did.length, 0);
  r.set([NOTES]);
  assert.equal((await r.comp.act("v", "type", { text: "hi" })).ok, true, "the same app throughout: typed");
  assert.deepEqual(r.did.at(-1), ["type", "hi"]);
});

test("OW3 Go Farther in front: refused with no app worked in; the app worked in is brought back by its pid", async () => {
  const acts = [];
  const r = rig([GF], { activate: async (pid) => { acts.push(pid); r.set([NOTES]); } });
  await r.comp.act("v", "look", {});
  const a = await r.comp.act("v", "type", { text: "x" });
  assert.match(a.error, /Go Farther's own window/);
  assert.equal(r.did.length, 0);
  // (A click in Notes: Notes is the app worked in.)
  r.set([NOTES]);
  assert.equal((await r.comp.act("v", "click", { x: 5, y: 5 })).ok, true);
  r.set([GF]);
  const b = await r.comp.act("v", "type", { text: "into notes" });
  assert.equal(b.ok, true, b.error);
  assert.deepEqual(acts, [22], "brought back by its pid");
  assert.deepEqual(r.did.at(-1), ["type", "into notes"]);
  assert.match(b.text, /in Notes/);
});

test("OW4 a stop holds everyone until the person says to go on; a new turn alone doesn't lift it", async () => {
  const r = rig([NOTES]);
  assert.equal((await r.comp.act("lim", "look", {})).ok, true);
  assert.equal(r.comp.stop(), true);
  assert.match((await r.comp.act("lim", "look", {})).error, /stopped/);
  r.comp.endTurn("lim");
  assert.match((await r.comp.act("lim", "look", {})).error, /until they say to go on/);
  r.comp.resume("lim");
  assert.equal((await r.comp.act("lim", "look", {})).ok, true);
});
