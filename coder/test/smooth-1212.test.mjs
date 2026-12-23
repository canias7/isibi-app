// A SMOOTH CHAT (owner, 2026-12-12: "messages and text in the chat are not smooth", like the reference desktop app). Measured
// first with a replayed local turn (test/smooth-harness.mjs): the local chat never took the runner's words so far (`drafting`),
// so Coder's answer came whole at the end; every look redrew the whole chat (all its message nodes taken out and put back),
// and pulled the chat to the bottom; the runner's copy of your message replaced the page's, and the turn's timer went back.
// Now: the words come in as they are written, with a soft cursor and "Writing · Ns · ↓ tokens" over the box; only what changed
// is redrawn; the chat follows the words only while you are at the bottom, with "↓ Jump to latest" when you are not; your
// message shows at once and stays; the timer only counts up. The same at phone width. No model call: every event is replayed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { coderSend } from "../container/coder-model.mjs";
import { site, PROBE, ANSWER } from "./smooth-harness.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

const send = async (p) => { await p.evaluate(() => { window.__probe.sentAt = performance.now(); }); await p.fill("#cdIn", "Read tour-data.csv and create summary.md with one line per row."); await p.press("#cdIn", "Enter"); };
// (The first step's line, not the "Thinking…" line drawn before the turn reaches the runner (2026-12-12): until then
// window.__next() has no turn to move on.)
const liveStep = (p) => p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn") && document.querySelector(".cd-sf-live:not(.cd-thinkline)"), null, { timeout: 15000 });
const words = ANSWER.split(/(?<=\s)/);
const draftTo = (p, k) => p.evaluate((t) => window.__draftTo(t), words.slice(0, k).join(""));
// (Through the two steps, to where Coder starts writing.)
async function toWriting(p) {
  await send(p);
  await liveStep(p);
  await p.evaluate(() => window.__next());
  await p.evaluate(() => window.__next());
  await p.waitForFunction(() => /Writing summary/.test((document.querySelector(".cd-sf-live") || {}).textContent || ""), null, { timeout: 15000 });
}

for (const [name, W, H] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
  test(`SM1 ${name}: Coder's answer comes in word by word as it is written, with a soft cursor and no time or token line over the box (2026-12-12); the answer takes the words' place in the same node`, skip, async () => {
    const { browser, p, errors } = await site(chromium, { W, H });
    try {
      await p.evaluate(PROBE);
      await toWriting(p);
      await draftTo(p, 6);
      await p.locator("#cdDraft").waitFor({ timeout: 5000 });
      await p.waitForFunction(() => (document.querySelector("#cdDraft") || {}).textContent.length > 10, null, { timeout: 5000 });
      const first = await p.evaluate(() => document.querySelector("#cdDraft").textContent.length);
      assert.ok(first < ANSWER.length / 4, "only the first words so far: " + first);
      assert.equal(await p.evaluate(() => document.querySelector("#cdDraft").classList.contains("is-writing")), true, "the soft cursor while it writes");
      assert.equal(await p.locator(".cd-turnline").count(), 0, "no line over the box (owner, 2026-12-12)");
      const node = await p.evaluateHandle(() => document.querySelector("#cdDraft"));
      for (let k = 9; k <= words.length; k += 6) { await draftTo(p, k); await p.waitForTimeout(80); }
      await draftTo(p, words.length);
      await p.waitForFunction((n) => (document.querySelector("#cdDraft") || {}).textContent === undefined ? false : document.querySelector("#cdDraft").textContent.replace(/\s+/g, "") === n, ANSWER.replace(/\s+/g, ""), { timeout: 10000 });
      // (Grew a little at a time: never more than a few words between two frames.)
      const steps = await p.evaluate(() => { const d = window.__probe.draft; let m = 0; for (let i = 1; i < d.length; i++) if (d[i - 1] >= 0 && d[i] > d[i - 1]) m = Math.max(m, d[i] - d[i - 1]); return m; });
      assert.ok(steps > 0 && steps < 80, "the words grew smoothly: largest step " + steps);
      await p.evaluate(() => window.__next());
      await p.waitForFunction(() => !document.querySelector("#cdDraft") && !document.querySelector("#cdStop"), null, { timeout: 10000 });
      assert.equal(await p.evaluate((n) => n.isConnected && n.classList.contains("cd-ai") && !n.classList.contains("is-writing"), node), true, "the answer is the same node the words were in: nothing blinks");
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test(`SM2 ${name}: a turn never redraws the chat: no message node is taken out, the earlier messages keep their nodes; your message shows at once, slides in, and stays when the runner's copy comes`, skip, async () => {
    const { browser, p, errors } = await site(chromium, { W, H });
    try {
      await p.evaluate(PROBE);
      await p.evaluate(() => { window.__before = [...document.querySelectorAll(".cd-log .cd-user, .cd-log .cd-ai")]; });
      await p.waitForTimeout(600); // (The chat was just opened: for a moment the page asks if a turn is going on, and a message waits for that.)
      await p.evaluate(() => { window.__turnDelay = 400; });
      await send(p);
      await p.waitForFunction(() => window.__probe.shownAt > 0, null, { timeout: 5000 });
      const ms = await p.evaluate(() => window.__probe.shownAt - window.__probe.sentAt);
      assert.ok(ms < 250, "shown at once: " + ms + " ms");
      const mine = await p.evaluateHandle(() => [...document.querySelectorAll(".cd-log .cd-user")].pop());
      assert.equal(await p.evaluate((n) => n.classList.contains("cd-user-in") && getComputedStyle(n).animationName, mine), "cd-user-in");
      await liveStep(p);
      await p.evaluate(() => window.__next());
      await draftTo(p, 12);
      await p.locator("#cdDraft").waitFor({ timeout: 5000 });
      await p.evaluate(() => window.__next());
      await p.evaluate(() => window.__next());
      await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 15000 });
      assert.equal(await p.evaluate(() => window.__probe.removed), 0, "no message node was taken out of the chat");
      assert.equal(await p.evaluate(() => window.__before.every((n) => n.isConnected)), true, "the earlier messages are the same nodes");
      assert.equal(await p.evaluate((n) => n.isConnected, mine), true, "your message is the node shown when you sent it");
      assert.equal(await p.locator(".cd-log .cd-user", { hasText: "Read tour-data.csv" }).count(), 1, "shown once");
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test(`SM3 ${name}: the chat stays at the bottom while the words come; scrolled up, it stays put and "↓ Jump to latest" shows; the pill goes back down`, skip, async () => {
    const { browser, p, errors } = await site(chromium, { W, H });
    try {
      await p.evaluate(PROBE);
      await toWriting(p);
      for (let k = 3; k <= 30; k += 3) { await draftTo(p, k); await p.waitForTimeout(60); }
      await p.waitForTimeout(500);
      const gap = () => p.evaluate(() => { const l = document.querySelector("#cdLog"); return l.scrollHeight - l.scrollTop - l.clientHeight; });
      assert.ok(await gap() < 4, "pinned to the bottom while writing: " + await gap());
      assert.equal(await p.locator("#cdJump").isVisible(), false);
      await p.evaluate(() => { const l = document.querySelector("#cdLog"); l.scrollTop = 0; l.dispatchEvent(new Event("scroll")); });
      for (let k = 33; k <= words.length; k += 3) { await draftTo(p, k); await p.waitForTimeout(40); }
      await p.waitForTimeout(500);
      assert.equal(await p.evaluate(() => document.querySelector("#cdLog").scrollTop), 0, "left where you scrolled");
      assert.equal(await p.locator("#cdJump").isVisible(), true);
      assert.equal((await p.locator("#cdJump").innerText()).trim(), "↓ Jump to latest");
      await p.locator("#cdJump").click();
      await p.waitForFunction(() => { const l = document.querySelector("#cdLog"); return l.scrollHeight - l.scrollTop - l.clientHeight < 4; }, null, { timeout: 5000 });
      await p.waitForFunction(() => document.querySelector("#cdJump").hidden, null, { timeout: 5000 });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test(`SM4 ${name}: the steps line's timer (the only one since 2026-12-12) counts up smoothly and never resets, even with the runner's clock ahead of the page's`, skip, async () => {
    const { browser, p, errors } = await site(chromium, { W, H, skew: 1700 });
    try {
      await p.evaluate(PROBE);
      await send(p);
      await p.locator(".cd-sf-live [data-work-from]").first().waitFor({ timeout: 5000 }); // (the steps line's timer: the line over the box is gone, 2026-12-12)
      for (let i = 0; i < 2; i++) { await p.waitForTimeout(900); await p.evaluate(() => window.__next()); }
      for (let k = 3; k <= 30; k += 3) { await draftTo(p, k); await p.waitForTimeout(100); }
      await p.waitForTimeout(1200);
      const t = await p.evaluate(() => window.__probe.timer);
      assert.ok(t.length > 20);
      for (let i = 1; i < t.length; i++) { assert.ok(t[i] >= t[i - 1], "never back: " + t.slice(Math.max(0, i - 3), i + 2)); assert.ok(t[i] - t[i - 1] <= 1, "never skips"); }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

test("SM5 the source: the local turn takes the runner's words so far and redraws only what changed; the chat is laid over, not replaced", () => {
  assert.match(JS, /const dNow = st\.drafting && typeof st\.drafting\.text === 'string'/);
  assert.match(JS, /if \(on && !onlyDraft && \(fresh\.length \|\| !!dWas !== !!dNow\)\) draw\(\);/);
  assert.match(JS, /morphInto\(root, '<div class="cd'/);
  assert.doesNotMatch(JS, /root\.innerHTML = '<div class="cd'/);
  assert.ok(!/Claude|Anthropic/.test(JS));
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.match(css, /#gfApp \.cd-user\.cd-user-in \{ animation: cd-user-in 150ms/);
});

// THE WORKER PASSES GROK'S STREAM ON AS IT COMES (src/coder-local.mjs handleLocalModel): its first words reach the runner
// before xAI has finished the answer, and the runner's client reads them as they come (onDelta).
const KEY = "xai-SECRET-key-never-shown-123";
const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef";
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const me = { id: uid, email: "me@x.y" };
const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
const sse = (e) => "data: " + JSON.stringify(e) + "\n\n";
const FINAL = { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Hello there" }] }] };

async function localRoute() {
  const bucket = mkBucket(), env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: KEY, CODER_BUCKET: bucket };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps());
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  return { env, cred };
}

test("SM6 the Worker's local model route streams: Grok's first words are passed on before its answer ends, as text/event-stream", async () => {
  const { env, cred } = await localRoute();
  let push = null, end = null, asked = null;
  const upstream = new ReadableStream({ start(c) { push = (t) => c.enqueue(new TextEncoder().encode(t)); end = () => c.close(); } });
  const fetchFn = async (_u, init) => { asked = JSON.parse(typeof init.body === "string" ? init.body : new TextDecoder().decode(init.body)); return new Response(upstream, { status: 200, headers: { "content-type": "text/event-stream" } }); };
  const req = new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": "local-abc1", "content-type": "application/json" }, body: JSON.stringify({ model: "grok-4.7", input: [], stream: true }) });
  const r = await L.handleLocalModel(req, env, deps(), { fetchFn });
  assert.equal(r.status, 200);
  assert.equal(asked.stream, true, "the stream was asked of xAI");
  assert.match(r.headers.get("content-type"), /event-stream/);
  const reader = r.body.getReader();
  push(sse({ type: "response.output_text.delta", output_index: 0, delta: "Hello " }));
  const first = await reader.read();
  assert.match(new TextDecoder().decode(first.value), /Hello /, "the first words arrived while the answer was still being written");
  push(sse({ type: "response.completed", response: FINAL })); end();
  let rest = ""; for (;;) { const x = await reader.read(); if (x.done) break; rest += new TextDecoder().decode(x.value); }
  assert.match(rest, /response\.completed/);
  assert.equal(rest.includes(KEY), false);
});

test("SM7 the runner's client through the Worker (`via`): streamed, the words so far handed on as they come, the same answer kept", async () => {
  const seen = [];
  const body = sse({ type: "response.output_text.delta", output_index: 0, delta: "Hello " }) + sse({ type: "response.output_text.delta", output_index: 0, delta: "there" }) + sse({ type: "response.completed", response: FINAL });
  let sent = null;
  const fetchFn = async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return new Response(new Blob([body]).stream(), { status: 200, headers: { "content-type": "text/event-stream" } }); };
  const go = coderSend({}, { fetchFn, via: { url: "https://gofarther.dev/api/coder/model", headers: {} } });
  const a = await go({ model: "grok-4.7", messages: [{ role: "user", content: "hi" }], onDelta: (x) => seen.push(x) });
  assert.equal(sent.url, "https://gofarther.dev/api/coder/model");
  assert.equal(sent.body.stream, true);
  assert.ok(seen.includes("Hello "), JSON.stringify(seen));
  assert.equal(seen[seen.length - 1], "Hello there");
  assert.equal(a.choices ? a.choices[0].message.content : a.content || a.text || JSON.stringify(a).includes("Hello there"), a.choices ? "Hello there" : true);
});
