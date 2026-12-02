// WORKFLOW FAN-OUT HOLD AND STREAM IDLE WATCHDOG, 2026-12-03, from the workflows docs: "When a fan-out starts several
// matching agents at once, ... holds all but the first until the first agent's response begins ... caps the hold at ...
// 5000 by default. Set it to 0 to disable the hold." and "agent lost its reply on all 6 attempts: every attempt's response
// stream went silent ...". Coder's names: CODER_WORKFLOW_PREFIX_STAGGER_MS, CODER_STREAM_IDLE_TIMEOUT_MS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PREFIX_STAGGER_MS, prefixStaggerMsOf, prefixKeyOf, prefixHolds, lostReplyText } from "../container/coder-agents.mjs";
import { STREAM_IDLE_MS, STREAM_IDLE_ERROR, streamIdleMsOf, readStream, coderSend } from "../container/coder-model.mjs";
import { idleWatchedSend } from "../container/coder-agent.mjs";

const agents = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
const VENDOR = /(?<!\.)claude|anthropic/i;

test("WS1203-1 the hold's cap: 5000 by default, CODER_WORKFLOW_PREFIX_STAGGER_MS sets it, 0 turns it off", () => {
  assert.equal(PREFIX_STAGGER_MS, 5000);
  assert.equal(prefixStaggerMsOf({}), 5000);
  assert.equal(prefixStaggerMsOf(undefined), 5000);
  assert.equal(prefixStaggerMsOf({ CODER_WORKFLOW_PREFIX_STAGGER_MS: "2500" }), 2500);
  assert.equal(prefixStaggerMsOf({ CODER_WORKFLOW_PREFIX_STAGGER_MS: "0" }), 0);
  assert.equal(prefixStaggerMsOf({ CODER_WORKFLOW_PREFIX_STAGGER_MS: "nope" }), 5000);
});

test("WS1203-2 matching agents share a key; a different model or system does not match", () => {
  const a = { type: "general-purpose", model: "m", system: "s", toolNames: ["read"] };
  assert.equal(prefixKeyOf(a), prefixKeyOf({ ...a, label: "other", prompt: "x" }));
  assert.notEqual(prefixKeyOf(a), prefixKeyOf({ ...a, model: "m2" }));
  assert.notEqual(prefixKeyOf(a), prefixKeyOf({ ...a, system: "t" }));
});

test("WS1203-3 all but the first are held until the first's response begins, then released together", async () => {
  const hold = prefixHolds(5000);
  const first = await hold("k");
  const order = [];
  const b = hold("k").then(() => order.push("b"));
  const c = hold("k").then(() => order.push("c"));
  const other = await hold("other"); other.begun();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(order, [], "held");
  first.begun();
  await Promise.all([b, c]);
  assert.deepEqual(order.sort(), ["b", "c"]);
  const late = Date.now(); await hold("k"); assert.ok(Date.now() - late < 50, "after release, no wait");
});

test("WS1203-4 the hold is capped, and 0 disables it", async () => {
  const hold = prefixHolds(40);
  await hold("k");
  const t = Date.now(); await hold("k");
  assert.ok(Date.now() - t >= 30, "waited up to the cap");
  const off = prefixHolds(0);
  await off("k"); const t2 = Date.now(); await off("k");
  assert.ok(Date.now() - t2 < 20);
});

test("WS1203-5 the workflow's agents go through the hold and pass the stream watchdog to startSub", () => {
  assert.match(agents, /const holdFor = prefixHolds\(prefixStaggerMsOf\(k\.env\)\)/);
  assert.match(agents, /await holdFor\(prefixKeyOf\(o\)\)/);
  assert.match(agents, /streamIdleMs: idleMs, onStreamIdle:/);
  assert.match(agents, /ends\.every\(\(x\) => x === "lost its reply"\)/);
});

test("WS1203-6 the watchdog's timeout: 90 s unset; set explicitly, at least 5 minutes and at most 30", () => {
  assert.equal(STREAM_IDLE_MS, 90_000);
  assert.equal(streamIdleMsOf({}), 90_000);
  assert.equal(streamIdleMsOf({ CODER_STREAM_IDLE_TIMEOUT_MS: "1000" }), 300_000);
  assert.equal(streamIdleMsOf({ CODER_STREAM_IDLE_TIMEOUT_MS: "600000" }), 600_000);
  assert.equal(streamIdleMsOf({ CODER_STREAM_IDLE_TIMEOUT_MS: "99999999" }), 1_800_000);
});

const silentBody = (first) => {
  let sent = false;
  return { getReader: () => ({ read: () => (sent ? new Promise(() => {}) : ((sent = true), Promise.resolve({ value: new TextEncoder().encode(first), done: false }))), cancel() {} }) };
};

test("WS1203-7 a stream that goes silent is given up with the idle error", async () => {
  const r = { body: silentBody('data: {"type":"response.output_text.delta","delta":"hi","output_index":0}\n\n') };
  await assert.rejects(readStream(r, () => {}, 30), (e) => e.streamIdle === true && e.message === STREAM_IDLE_ERROR);
});

test("WS1203-8 coderSend streams a request with idleMs and does not retry a silent stream", async () => {
  let calls = 0, body = null;
  const fetchFn = async (_u, o) => { calls++; body = JSON.parse(o.body); return { ok: true, status: 200, headers: { get: () => "text/event-stream" }, body: silentBody(": ping\n\n") }; };
  const send = coderSend({ XAI_API_KEY: "x" }, { fetchFn, wait: async () => {} });
  await assert.rejects(send({ messages: [{ role: "user", content: "hi" }], idleMs: 30 }), (e) => e.streamIdle === true);
  assert.equal(calls, 1);
  assert.equal(body.stream, true);
});

test("WS1203-9 idleWatchedSend tells the workflow of a silent stream; the lost-reply message", async () => {
  let told = 0, seen = null;
  const s = idleWatchedSend(async (req) => { seen = req; throw Object.assign(new Error(STREAM_IDLE_ERROR), { streamIdle: true }); }, 1234, () => told++);
  await assert.rejects(s({ messages: [] }));
  assert.equal(seen.idleMs, 1234); assert.equal(told, 1);
  const t = lostReplyText(6, 90_000);
  assert.match(t, /^agent lost its reply on all 6 attempts/);
  assert.match(t, /CODER_STREAM_IDLE_TIMEOUT_MS/);
  assert.doesNotMatch(t, VENDOR);
});
