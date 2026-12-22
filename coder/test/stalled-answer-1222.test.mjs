// AN ANSWER THAT NEVER COMES (2026-12-22; docs/tool-by-tool.md, section 16, the live turn that did not end): a chat's request with
// no response is ended after 3 minutes and tried once more, one that goes silent midway after 5; then the turn ends and says why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coderSend, firstByteMsOf, apiErrorText, noResponseText, STREAM_IDLE_ERROR } from "../container/coder-model.mjs";

const FINAL = 'data: {"type":"response.completed","response":{"output":[{"type":"message","content":[{"text":"hello"}]}],"usage":{}}}\n\n';
const never = (sig) => new Promise((_, no) => { const t = setInterval(() => {}, 1000); sig.addEventListener("abort", () => { clearInterval(t); no(Object.assign(new Error("aborted"), { name: "AbortError" })); }); });
const sse = (text, end = true) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(text)); if (end) c.close(); } }), { headers: { "content-type": "text/event-stream" } });
const make = (answers, opts) => { const seen = { calls: 0, notes: [] }; const send = coderSend({ XAI_API_KEY: "k" }, { fetchFn: async (_, o) => answers[seen.calls++](o.signal), wait: async () => {}, ...opts }); return { seen, ask: (more = {}) => send({ messages: [{ role: "user", content: "hi" }], onDelta: () => {}, onRetry: (x) => seen.notes.push(x.error), ...more }) }; };

test("no response at all: given up at the deadline, told in the chat, tried once more", async () => {
  const { seen, ask } = make([never, () => sse(FINAL)], { firstByteMs: 40 });
  assert.equal((await ask()).message.content, "hello");
  assert.deepEqual(seen.notes, ["No response from API"]);
});

test("the deadline: 3 minutes, a second more for every 32 KB, 10 seconds to just under the request's own limit", () => {
  assert.equal(firstByteMsOf({}), 180_000);
  assert.equal(firstByteMsOf({}, 320 * 1024), 190_000);
  assert.equal(firstByteMsOf({ CODER_STREAM_FIRST_BYTE_TIMEOUT_MS: "5" }), 10_000);
  assert.equal(firstByteMsOf({ CODER_STREAM_FIRST_BYTE_TIMEOUT_MS: "99999999" }), 599_000);
  assert.equal(apiErrorText({ noResponse: true, message: noResponseText(180_000, 599_000) }), 'API Error: No response from API (waited 3m, then 10m on the retry). Your message is still in the chat: send "try again". If it repeats, check your connection.');
});

test("a response in time is not cut by the deadline, however long it then streams", async () => {
  const slow = () => new Response(new ReadableStream({ async start(c) { await new Promise((r) => setTimeout(r, 120)); c.enqueue(new TextEncoder().encode(FINAL)); c.close(); } }), { headers: { "content-type": "text/event-stream" } });
  const { seen, ask } = make([slow], { firstByteMs: 40 });
  assert.equal((await ask()).message.content, "hello");
  assert.equal(seen.calls, 1);
});

test("silent midway: tried again once, never ten times, then the turn ends with the reason", async () => {
  const quiet = () => sse('data: {"type":"response.output_text.delta","output_index":0,"delta":"hel"}\n\n', false);
  const a = make([quiet, () => sse(FINAL)], { chatIdleMs: 40 });
  assert.equal((await a.ask()).message.content, "hello");
  assert.deepEqual(a.seen.notes, ["The answer stopped arriving"]);
  const b = make([quiet, quiet, quiet], { chatIdleMs: 40 });
  await assert.rejects(b.ask(), (e) => e.streamIdle === true && apiErrorText(e) === STREAM_IDLE_ERROR);
  assert.equal(b.seen.calls, 2);
});

test("Stop while it waits still ends it at once, with no retry", async () => {
  const stop = new AbortController(), { seen, ask } = make([never, never], { firstByteMs: 5000 });
  setTimeout(() => stop.abort(), 20);
  await assert.rejects(ask({ signal: stop.signal }), /stopped|abort/);
  assert.equal(seen.calls, 1);
  assert.deepEqual(seen.notes, []);
});

test("an answer that says it failed is let go of before the retry: its connection does not stay open", async () => {
  const { coderSend } = await import("../container/coder-model.mjs");
  let n = 0, cancelled = 0;
  const enc = new TextEncoder(), sse = (o) => enc.encode("data: " + JSON.stringify(o) + "\n\n");
  const send = coderSend({}, { wait: async () => {}, via: { url: "https://x.invalid/", headers: {} }, fetchFn: async () => {
    n++;
    const body = n === 1 ? new ReadableStream({ start(c) { c.enqueue(sse({ type: "error", message: "Internal error during token generation" })); }, cancel() { cancelled++; } })
      : new ReadableStream({ start(c) { c.enqueue(sse({ type: "response.completed", response: { status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "hi" }] }], usage: {} } })); c.close(); } });
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  } });
  const r = await send({ messages: [{ role: "user", content: "x" }], tools: [], onDelta: () => {} });
  assert.equal(r.message.content, "hi");
  assert.equal(n, 2); assert.equal(cancelled, 1);
});
