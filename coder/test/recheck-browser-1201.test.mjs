// CODER'S BROWSER, RECHECK (2026-12-01) against Claude Code's chrome docs and changelog: the GIF review note
// ("review it before sharing it outside your team") and refusing JSON-text inputs with how to respell them.
// container/coder-chrome.mjs (GIF_REVIEW_NOTE, respellNote, chromeTool).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CH from "../container/coder-chrome.mjs";

function run(name, args) {
  const out = { replies: [], events: [], acted: 0 };
  const hub = { act: async () => { out.acted++; return {}; }, running: async () => true };
  const ctx = { args, id: "t1", deps: { chrome: hub }, emit: (e) => out.events.push(e), reply: (t) => out.replies.push(t), root: "/tmp" };
  return CH.chromeTool(name, ctx).then(() => out);
}

test("respellNote: a coordinate sent as text is refused with the JSON form", () => {
  const r = CH.respellNote("computer", { action: "left_click", coordinate: "[100, 200]" });
  assert.match(r, /coordinate was sent as text/);
  assert.match(r, /coordinate: \[x, y\]/);
});

test("respellNote: real arrays and objects pass", () => {
  assert.equal(CH.respellNote("computer", { action: "left_click", coordinate: [1, 2] }), "");
  assert.equal(CH.respellNote("gif_creator", { action: "export", download: true, options: { quality: 10 } }), "");
  assert.equal(CH.respellNote("navigate", { url: "https://example.com" }), "");
});

test("respellNote: browser_batch actions as text, a step's input as text, and a nested text coordinate", () => {
  assert.match(CH.respellNote("browser_batch", { actions: "[{\"tool\":\"navigate\"}]" }), /actions was sent as text/);
  assert.match(CH.respellNote("browser_batch", { actions: [{ tool: "navigate", input: "{\"url\":\"x\"}" }] }), /step's input was sent as text/);
  assert.match(CH.respellNote("browser_batch", { actions: [{ tool: "computer", input: { action: "left_click", coordinate: "1,2" } }] }), /coordinate was sent as text/);
});

test("chromeTool refuses before touching the browser", async () => {
  const o = await run("computer", { action: "left_click", coordinate: "[5, 5]" });
  assert.equal(o.acted, 0);
  assert.match(o.replies[0], /Send it as JSON itself/);
  assert.equal(o.events.find((e) => e.type === "result").code, 1);
});

test("GIF export results carry the review note, in Claude Code's words' sense", () => {
  assert.match(CH.GIF_REVIEW_NOTE, /account details/);
  assert.match(CH.GIF_REVIEW_NOTE, /review it before it is shared outside the team/);
  const src = readFileSync(new URL("../container/coder-chrome.mjs", import.meta.url), "utf8");
  assert.equal((src.match(/\+ GIF_REVIEW_NOTE/g) || []).length, 2, "saved and dropped GIFs both say it");
});
