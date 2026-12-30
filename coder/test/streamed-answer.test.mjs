// THE ANSWER AS GROK WRITES IT (the owner, 2026-11-29: "make it arrive little by little", like Claude Code): the model client
// streams and reads xAI's events; the loop hands the words so far to the machine (only Coder's own requests); the machine,
// the Worker and the page carry and draw them; the answer kept is the same as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { coderSend, readStream } from "../container/coder-model.mjs";
const A = await import("../container/coder-agent.mjs");

const sse = (events) => events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("");
const bodyOf = (text, cut = 7) => {
  const enc = new TextEncoder().encode(text); let i = 0;
  return { getReader: () => ({ read: async () => (i >= enc.length ? { done: true } : { value: enc.subarray(i, (i += cut)), done: false }) }) };
};
const FINAL = { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Hello **there**" }] }, { type: "message", content: [{ type: "output_text", text: "Second" }] }], usage: { input_tokens: 10, output_tokens: 4, input_tokens_details: { cached_tokens: 8 } } };
const STREAM = sse([
  { type: "response.created", response: { status: "in_progress" } },
  { type: "response.output_text.delta", output_index: 0, delta: "Hello " },
  { type: "response.output_text.delta", output_index: 0, delta: "**there**" },
  { type: "response.output_text.delta", output_index: 1, delta: "Second" },
  { type: "response.completed", response: FINAL },
]);
const streamed = (text) => ({ ok: true, status: 200, headers: { get: (k) => (k === "content-type" ? "text/event-stream" : null) }, body: bodyOf(text), json: async () => { throw new Error("not json"); }, text: async () => "" });

test("readStream: the words so far at each piece, the final response object at the end", async () => {
  const seen = [];
  const j = await readStream(streamed(STREAM), (x) => seen.push(x));
  assert.deepEqual(seen, ["", "Hello ", "Hello **there**", "Hello **there**\n\nSecond"]);
  assert.deepEqual(j, FINAL);
});

test("readStream: a stream that ends before its answer throws; response.failed throws", async () => {
  await assert.rejects(readStream(streamed(sse([{ type: "response.output_text.delta", output_index: 0, delta: "Hi" }])), () => {}), /ended before/);
  await assert.rejects(readStream(streamed(sse([{ type: "response.failed", response: { error: { message: "boom" } } }])), () => {}), /boom/);
});

test("coderSend with onDelta asks with stream: true at the body's end, and returns the same answer as without", async () => {
  const bodies = []; const seen = [];
  const send = coderSend({ XAI_API_KEY: "k" }, { fetchFn: async (_u, o) => { bodies.push(o.body); return streamed(STREAM); } });
  const r = await send({ model: "grok-4.7", messages: [{ role: "system", content: "S" }, { role: "user", content: "hi" }], onDelta: (x) => seen.push(x) });
  assert.equal(r.message.content, "Hello **there**\n\nSecond");
  assert.equal(r.usage.cached, 8);
  assert.ok(seen.length > 2);
  assert.match(bodies[0], /^\{"model":"grok-4\.7",/);
  assert.match(bodies[0], /,"stream":true\}$/);
  // (Without onDelta: no stream, the same body otherwise, so the prompt cache sees the same request.)
  const plain = [];
  const send2 = coderSend({ XAI_API_KEY: "k" }, { fetchFn: async (_u, o) => { plain.push(o.body); return { ok: true, status: 200, headers: { get: () => null }, json: async () => FINAL, text: async () => "" }; } });
  const r2 = await send2({ model: "grok-4.7", messages: [{ role: "system", content: "S" }, { role: "user", content: "hi" }] });
  assert.deepEqual(r2.message, r.message);
  assert.equal(plain[0], bodies[0].replace(',"stream":true', ""));
});

test("a stream cut off half-way is tried again, and the draft starts over", async () => {
  let n = 0; const seen = [];
  const send = coderSend({ XAI_API_KEY: "k" }, { wait: async () => {}, rand: () => 0, fetchFn: async () => (++n === 1 ? streamed(sse([{ type: "response.output_text.delta", output_index: 0, delta: "Hel" }])) : streamed(STREAM)) });
  const r = await send({ model: "m", messages: [{ role: "user", content: "hi" }], onDelta: (x) => seen.push(x) });
  assert.equal(n, 2);
  assert.equal(r.message.content, "Hello **there**\n\nSecond");
  assert.deepEqual(seen.slice(0, 3), ["", "Hel", ""]);
});

async function job({ deps = {}, extra = {} } = {}) {
  const events = [], drafts = [], reqs = [];
  const r = await A.runCoder({
    send: async (req) => {
      reqs.push(req);
      if (typeof req.onDelta === "function") {
        req.onDelta(""); req.onDelta("Done");
        await new Promise((ok) => setTimeout(ok, 60));
        req.onDelta("Done, sk-ant-abcdefghijklmnopqrstuvwxyz0123456789ABCDEF here");
        await new Promise((ok) => setTimeout(ok, 60));
      }
      return { message: { role: "assistant", content: "Done." }, usage: { in: 1, out: 1 } };
    },
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: (e) => events.push(e),
    draft: (x) => drafts.push({ x, events: events.length }),
    here: () => "/work/shop", root: "/work/shop", chatId: "shop-st", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ...deps,
  }, { text: "hi", mode: "auto", ...extra });
  return { r, events, drafts, reqs };
}

test("the loop hands the words so far to deps.draft, and ends the draft when the answer's step is shown", async () => {
  const { events, drafts, reqs } = await job();
  assert.equal(typeof reqs[reqs.length - 1].onDelta, "function");
  const shown = drafts.filter((d) => d.x);
  assert.ok(shown.length >= 2);
  assert.equal(shown[0].x, "Done");
  assert.ok(shown.every((d) => !/abcdefghijklmnopqrstuvwxyz0123456789ABCDEF/.test(d.x)), "scrubbed");
  const text = events.findIndex((e) => e.type === "text" || e.type === "done");
  assert.equal(events[text].text, "Done.");
  const cleared = drafts.findIndex((d) => d.x === null);
  assert.ok(cleared > 0 && drafts[cleared].events === text, "cleared just before the text step is shown");
  assert.equal(drafts[drafts.length - 1].x, null);
});

test("no draft without deps.draft, nor for a subagent", async () => {
  const a = await job({ deps: { draft: undefined } });
  assert.ok(a.reqs.every((q) => q.onDelta === undefined));
  const b = await job({ extra: { subagent: { id: "a1", type: "general-purpose", depth: 1 } } });
  assert.ok(b.reqs.every((q) => q.onDelta === undefined));
  assert.equal(b.drafts.length, 0);
});

test("the machine, the Worker and the page carry the draft", () => {
  const srv = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(srv, /draft: \(text\) => \{ t\.drafting = /);
  assert.match(srv, /t\.running && t\.drafting \? \{ drafting: t\.drafting \}/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  // (Since 2026-12-24 a look goes to the page when any of these changed: new words count, as a new phase or running line does.)
  assert.match(routes, /const now = JSON\.stringify\(\[[^\n]*d\.phase \|\| ""[^\n]*\(d\.progress \|\| \{\}\)\.at[^\n]*\(d\.drafting \|\| \{\}\)\.at[^\n]*\]\);\n\s+if \(steps \|\| over \|\| now !== was/);
  assert.match(srv, /t\.drafting = [^\n]*\bat: /);
  assert.match(routes, /\.\.\.\(drafting \? \{ drafting \} : \{\}\)/);
});

test("the page reveals the draft word by word at a steady pace, catching up when far behind", async () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /if \(S\.running && S\.drafting && S\.drafting\.text\) out\.push\(draftHTML\(\)\)/);
  assert.match(js, /const DRAFT_DRAW_MS = 30;/);
  const pick = (name) => { const i = js.indexOf("function " + name + "("); let d = 0; const k = js.indexOf("{", i); for (let j = k; j < js.length; j++) { if (js[j] === "{") d++; else if (js[j] === "}" && --d === 0) return js.slice(i, j + 1); } return ""; };
  const src = ["draftStep", "draftShown", "draftHTML", "draftSoon"].map(pick).join("\n");
  // (draftStep alone: a word at a time, whole words, faster when far behind.)
  const step = new Function(pick("draftStep") + "; return draftStep;")();
  assert.equal(step("Hello there world", 0), 5);
  assert.equal(step("Hello there world", 5), 11);
  const long = "word ".repeat(400);
  assert.ok(step(long, 0) > 150, "catches up");
  assert.match(long.slice(0, step(long, 0)), /word$/);
  // (In a page: the box grows over several ticks, never all at once, and ends with the whole text.)
  const run = async (evaluate) => {
    const S = { running: true, drafting: { text: "one two three four five six" } };
    return evaluate(S);
  };
  let chromium = null;
  try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
  if (!chromium) return;
  let browser;
  try { browser = await chromium.launch(); } catch { return; }
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="root"><div id="cdLog"></div></div>');
    const out = await page.evaluate(async (src) => {
      const S = { root: document.getElementById("root"), running: true, drafting: { text: "one two **three** four five six" } };
      const prose = (t) => "<p>" + String(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>") + "</p>";
      // (2026-12-12: the box is brought up to date in place, and the line over the box and the Jump pill with it: stand-ins here.)
      const f = new Function("S", "prose", "inBubbles", "DRAFT_DRAW_MS", "morphKids", "turnLineTick", "jumpSee", src + "; return { draftHTML, draftSoon };")(S, prose, (h) => h, 30, (el, frag) => el.replaceChildren(frag), () => {}, () => {});
      document.getElementById("cdLog").innerHTML = f.draftHTML();
      const seen = [];
      for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 15)); const h = document.getElementById("cdDraft").innerHTML; if (seen[seen.length - 1] !== h) seen.push(h); }
      return seen;
    }, src);
    assert.ok(out.length >= 4, "shown in several steps: " + out.length);
    assert.equal(out[out.length - 1], "<p>one two <b>three</b> four five six</p>");
  } finally { await browser.close(); }
  void run;
});
