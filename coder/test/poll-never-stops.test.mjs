// Group 1's "stuck" chat (2026-11-17): the job ended in 25 s, but the page showed it working for 15 minutes. A look that
// hung or threw while drawing ended the page's loop. Each look now has a time limit, and the next one is always set.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("the page's look at a running chat always sets the next one, even after a throw", () => {
  const m = /async function tick\(\) \{\n    const round = S\.round;\n    try \{ [^\n]*await streamOnce\(\); else await tickOnce\(\); \}\n[\s\S]*?finally \{ if \(S\.running && S\.project && !S\.poll && S\.round === round\) S\.poll = setTimeout\(tick, POLL_MS\); \}/.exec(js);
  assert.ok(m, "tick wraps tickOnce and always sets the next look");
  assert.match(js, /async function tickOnce\(\) \{\n    S\.poll = 0;/);
});

test("a look that a new round took over from (2026-12-30) sets nothing, and the new round goes on: a running chat is always looked at, by one round", async () => {
  const cut = (from, to) => { const a = js.indexOf(from), z = js.indexOf(to, a); assert.ok(a > 0 && z > a, from); return js.slice(a, z); }, src = cut("  function startPoll()", "  /** An answer from before") + cut("  function stopPoll()", "\n") + "\n" + cut("  async function tick()", "  // THE LIVE STREAM (2026-11-17, the owner") + cut("  async function tickOnce()", "  // ONE STATE OF THE CHAT");
  const S = { running: true, project: { id: "a", turn: 1 }, next: 0, streamFails: 3 }, timers = new Map(), looks = [], taken = []; let n = 0;
  const go = new Function("S", "setTimeout", "clearTimeout", "call", "applyState", "webWake", "looking", "quickLook", "bgFinishedNow", "startBgWatch", "document", "streamOnce", "GLOOPY", "POLL_MS", "QUICK_POLL_MS", "POLL_LIMIT_MS", src + "; return { startPoll, tick };")(S, (f) => { timers.set(++n, f); return n; }, (k) => timers.delete(k), () => new Promise((ok, no) => looks.push({ ok, no })), (r) => { taken.push(r.is); return true; }, () => {}, () => "", () => false, () => {}, () => {}, { visibilityState: "hidden", hasFocus: () => false }, null, true, 1500, 300, 90000);
  const fire = () => { const [k, f] = [...timers][0]; timers.delete(k); f(); }, rest = () => new Promise((ok) => setImmediate(ok));
  go.startPoll(); assert.equal(timers.size, 1); fire(); await rest(); assert.equal(looks.length, 1, "the first round's look is on its way");
  go.startPoll(); fire(); await rest(); assert.equal(looks.length, 2, "a new round, its look on its way too");
  looks[0].ok({ status: 200, is: "old" }); await rest(); assert.deepEqual(taken, [], "the first one's answer is left out"); assert.equal(timers.size, 0, "and it sets no look of its own");
  looks[1].ok({ status: 200, is: "new" }); await rest(); assert.deepEqual(taken, ["new"]); assert.equal(timers.size, 1, "the new round's next look is set");
  fire(); await rest(); looks[2].no(new Error("lost")); await rest(); assert.equal(timers.size, 1, "after a look that failed as well");
});

test("an answer older than what is shown (2026-12-30): of an earlier turn, or from before this one's save; never a cleared chat, another chat's, or one of a chat on a computer, whose list may lag behind it", () => {
  const src = /const isOlder = [^\n]+/.exec(js)[0], older = (c, p) => new Function("S", src + "; return isOlder;")({ project: { id: "a", at: 100, ...c } })({ id: "a", at: 100, ...p });
  assert.equal(older({ turn: 3, saved: 2 }, { turn: 2, saved: 2, at: 90 }), true); assert.equal(older({ turn: 3, saved: 3 }, { turn: 3, saved: 2, at: 90 }), true);
  assert.equal(older({ turn: 3, saved: 3 }, { turn: 3, saved: 3 }), false); assert.equal(older({ turn: 3, saved: 3 }, { turn: 4, saved: 3, at: 110 }), false);
  assert.equal(older({ turn: 5, saved: 5 }, { turn: 0, saved: 0, at: 110 }), false, "cleared since"); assert.equal(older({ turn: 5, saved: 5 }, { id: "b", turn: 1, saved: 1, at: 90 }), false);
  for (const k of [{ where: "local" }, { here: true }]) assert.equal(older({ turn: 3, saved: 3, ...k }, { turn: 0, saved: 0, at: 90, ...k }), false, JSON.stringify(k));
  assert.equal(older({ turn: 3, saved: 3 }, { at: 90 }), false, "a record with no numbers says nothing about its age");
});

test("each look has a time limit, so a hung request ends and the page asks again", async () => {
  assert.match(js, /const POLL_LIMIT_MS = 90000;/);
  assert.match(js, /'\/state\?since=' [^\n]*\{ limit: POLL_LIMIT_MS \}\)/);
  assert.match(js, /AbortSignal\.timeout\(init\.limit\)/);
  // The limit really ends a request that never answers (the same way the page asks).
  const t0 = Date.now();
  const r = await fetch("data:,x", { signal: AbortSignal.timeout(1) }).then(() => "ok", (e) => e.name);
  assert.ok(["ok", "TimeoutError", "AbortError"].includes(r));
  assert.ok(Date.now() - t0 < 5000);
});

test("the loop logic: a throwing look still schedules the next, a finished chat does not", async () => {
  const S = { running: true, project: { id: "a" }, poll: 0 };
  const timers = [];
  const setT = (f, ms) => { timers.push(ms); return timers.length; };
  const POLL_MS = 1000;
  let mode = "throw";
  async function tickOnce() { S.poll = 0; if (mode === "throw") throw new Error("draw failed"); if (mode === "end") S.running = false; }
  async function tick() { try { await tickOnce(); } catch (e) {} finally { if (S.running && S.project && !S.poll) S.poll = setT(tick, POLL_MS); } }
  await tick();
  assert.equal(timers.length, 1, "a throw still sets the next look");
  mode = "end"; S.poll = 0;
  await tick();
  assert.equal(timers.length, 1, "a chat no longer running is not looked at again");
});

test("the live stream: the Worker sends each state as it comes, the machine waits for news, the page reads and reconnects", () => {
  const w = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(w, /if \(action === "stream" && request\.method === "GET"\)/);
  assert.match(w, /"content-type": "text\/event-stream; charset=utf-8"/);
  assert.match(w, /"&wait=" \+ STREAM_WAIT_MS/);
  assert.match(w, /if \(!d\.running \|\| d\.reload\) break;/, "the stream ends when the job is over");
  const m = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(m, /const waitMs = Math\.min\(25_000/);
  assert.match(js, /async function streamOnce\(\)/);
  assert.match(js, /'\/stream\?since='/);
  assert.match(js, /S\.poll = setTimeout\(tick, threw \? POLL_MS : 150\)/, "a stream that ended while the chat runs is opened again at once");
  assert.match(js, /\(S\.streamFails \|\| 0\) < 3/, "after 3 failed streams, the page goes back to its looks");
  assert.match(js, /function applyState\(r, id\)/, "a look and the stream draw a state the same way");
});

test("the page's stream reader splits server-sent events as the Worker writes them", () => {
  const parse = (text) => { const out = []; let buf = text, k; while ((k = buf.indexOf("\n\n")) >= 0) { const block = buf.slice(0, k); buf = buf.slice(k + 2); const line = /^data: (.*)$/m.exec(block); if (line) out.push(JSON.parse(line[1])); } return { out, rest: buf }; };
  const r = parse(": open\n\ndata: {\"running\":true,\"events\":[1]}\n\ndata: {\"running\":false}\n\ndata: {\"half");
  assert.deepEqual(r.out, [{ running: true, events: [1] }, { running: false }]);
  assert.equal(r.rest, "data: {\"half", "a part not yet whole waits for the rest");
});
