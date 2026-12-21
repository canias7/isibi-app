// A CLICK TAKES OVER, NOT A MOVE (owner, 2026-12-21, on a Mac with 0.1.83: "the mouse is too sensitive, can we try that taking
// over is clicking on the screen instead of just moving the mouse"). With a stand-in helper, no real mouse, no network; the real
// watcher on GitHub's Mac and Windows is test/computer-limits-live.mjs (the test buttons' suite "limits").
//   CT-move   moving the mouse, however far or often, never pauses
//   CT-click  a click (any button: the watcher's mousedown) pauses at once; "go on" (resume) carries on
//   CT-keys   typing doesn't pause (Claude Code's computer use pauses on no key either); Esc twice still stops
//   CT-own    the app's own clicks are never the person's, even when a step is slow; a drag's neither
//   CT-wire   main.js listens to clicks and keys only, not to moves
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const R = require("../computer-run.js");
const C = require("../computer.js");
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

function rig({ clickMs = 0 } = {}) {
  let t = 100_000;
  const did = [];
  let onClick = null;
  const native = {
    frontApp: async () => ({ name: "Notes", pid: 10 }), appAt: async () => ({ name: "Notes", pid: 10 }), windows: async () => [],
    // (A slow click: the time runs on while it is made, and the watcher sees the app's own button press at its end.)
    click: async (...a) => { did.push(["click", ...a]); t += clickMs; if (onClick) onClick(t); },
    scroll: async () => {}, drag: async (...a) => { did.push(["drag", ...a]); t += clickMs; if (onClick) onClick(t); }, key: async () => {}, type: async () => ({}), openApp: async () => {}, hideApp: async () => {},
    elements: async () => ({ elements: [] }),
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 } });
  const comp = R.makeComputer({ settings: () => ({ mode: "full", apps: [] }), native, capture, platform: "darwin", isSelf: () => false, now: () => t, sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  return { comp, did, tick: (ms) => { t += ms; return t; }, now: () => t, watchClicks: (fn) => { onClick = fn; } };
}

test("CT-move moving the mouse never pauses, however far or often", async () => {
  const r = rig();
  await r.comp.act("voice", "look", {});
  r.tick(2000);
  for (let i = 0; i < 50; i++) assert.equal(r.comp.mouse(i * 40, i * 25, r.tick(20)), false, "move " + i);
  assert.equal(r.comp.paused("voice"), null);
  assert.equal((await r.comp.act("voice", "click", { x: 5, y: 5 })).ok, true, "steps go on");
  const k = C.makeTakeover();
  assert.equal(k.move(0, 0, 10_000), false); assert.equal(k.move(900, 900, 10_050), false);
});

test("CT-click a click pauses at once; the next step is refused; go on carries on", async () => {
  const r = rig();
  await r.comp.act("voice", "look", {});
  r.tick(2000);
  assert.equal(r.comp.mouse(NaN, NaN, r.tick(10), true), true, "the person's click");
  assert.ok(r.comp.paused("voice"));
  const refused = await r.comp.act("voice", "click", { x: 5, y: 5 });
  assert.equal(refused.ok, false); assert.match(refused.error, /took over the mouse/);
  assert.equal(r.did.filter((d) => d[0] === "click").length, 0, "nothing was clicked");
  assert.equal(r.comp.mouse(NaN, NaN, r.tick(10), true), false, "a second click while paused changes nothing");
  assert.equal(r.comp.resume("voice"), true);
  assert.equal((await r.comp.act("voice", "click", { x: 5, y: 5 })).ok, true, "after go on");
});

test("CT-keys typing doesn't pause; Esc once doesn't stop; Esc twice stops", async () => {
  const r = rig();
  await r.comp.act("voice", "look", {});
  r.tick(2000);
  // (main.js hands keys on only for Esc, keycode 1: any other key the person types reaches nothing here.)
  assert.match(src("main.js"), /const compKey = \(e\) => \{ if \(compCtl && e && e\.keycode === 1\) compCtl\.escape\(Date\.now\(\)\); \};/);
  assert.equal(r.comp.paused("voice"), null);
  assert.equal(r.comp.escape(r.tick(10)), false, "Esc once");
  assert.equal(r.comp.stopped("voice"), false);
  assert.equal(r.comp.escape(r.tick(200)), true, "Esc twice");
  assert.equal(r.comp.stopped("voice"), true);
});

test("CT-own the app's own click is never the person's, even when the step is slow", async () => {
  for (const clickMs of [0, 300, 2500]) {
    const r = rig({ clickMs });
    await r.comp.act("voice", "look", {});
    r.tick(2000);
    // (The watcher sees the app's own button press as the click ends: it may arrive here before the step has answered, or a
    //  moment after.)
    let late = null;
    r.watchClicks((at) => { r.comp.mouse(NaN, NaN, at, true); late = new Promise((ok) => setImmediate(() => ok(r.comp.mouse(NaN, NaN, at + 50, true)))); });
    assert.equal((await r.comp.act("voice", "click", { x: 5, y: 5 })).ok, true, "click step, " + clickMs + " ms");
    assert.equal(await late, false, "the press that arrives after the step (" + clickMs + " ms)");
    assert.equal(r.comp.paused("voice"), null, "not paused by its own click (" + clickMs + " ms)");
    r.watchClicks(null);
    assert.equal((await r.comp.act("voice", "double_click", { x: 5, y: 5 })).ok, true);
    r.watchClicks((at) => { r.comp.mouse(NaN, NaN, at, true); });
    assert.equal((await r.comp.act("voice", "drag", { x: 5, y: 5, to_x: 50, to_y: 50 })).ok, true);
    assert.equal(r.comp.paused("voice"), null, "not paused by its own drag");
    r.watchClicks(null);
    // (Well after the step, a click is the person's again.)
    assert.equal(r.comp.mouse(NaN, NaN, r.tick(2000), true), true, "the person's click after the step (" + clickMs + " ms)");
  }
});

test("CT-wire main.js listens to clicks and keys, not moves; the guide and the code say a click takes over", () => {
  const m = src("main.js");
  const watch = m.slice(m.indexOf("function compWatch(on)"), m.indexOf("function compWatch(on)") + 600);
  assert.match(watch, /h\.on\("mousedown", compClick\)/);
  assert.match(watch, /h\.on\("keydown", compKey\)/);
  assert.doesNotMatch(watch, /mousemove/);
  assert.doesNotMatch(m, /const compMove =/);
  assert.match(src("computer.js"), /A CLICK takes over/);
  const guide = readFileSync(new URL("../../public/docs.html", import.meta.url), "utf8");
  assert.match(guide, /Click anywhere and you take over at once/);
  assert.doesNotMatch(guide, /Move the mouse and you take over/);
});
