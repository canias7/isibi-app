// Fixes from the live test on test.gofarther.dev, 2026-12-20.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, "..", f), "utf8");
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");

test("LF1: after handing work on, the voice waits for the report and checks read_chat2 only when asked", () => {
  assert.match(L.INSTRUCTIONS, /wait quietly for its report: it comes by itself\. [^.]*\. Call read_chat2 only when the person asks\./);
  assert.doesNotMatch(L.INSTRUCTIONS, /or check with read_chat2 first/);
  // (live: after "Yes" the voice added "Quiet now. I'll speak up when it reports back.")
  assert.match(L.INSTRUCTIONS, /When the tool's answer just says ok, say nothing more/);
  assert.ok(L.INSTRUCTIONS.length < L.INSTRUCTIONS_MAX);
});

test("LF2: a rename of the chat being talked in reaches the pill at once", () => {
  const main = read("main.js"), pre = read("voice-preload.js"), ov = read("voice-overlay.js");
  assert.match(main, /voiceTarget\.title !== before && voiceOpen\) toVoice\("voice:retitle", \{ chat: voiceTarget\.chat, title: voiceTarget\.title, chats:/);
  assert.match(pre, /onRetitle: on\("voice:retitle"\)/);
  assert.match(ov, /app\.onRetitle\(\(r\) => \{[^\n]*S\.target = \{ \.\.\.S\.target, title: String\(r\.title \|\| S\.target\.title\) \}[^\n]*drawPicker\(\); \}\)/);
});

test("LF3: Coder's list keeps a space before \"Voice chat in progress\"", () => {
  const js = fs.readFileSync(path.join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.match(js, /' <small class="gf-item-voice">Voice chat in progress<\/small>'/);
});
