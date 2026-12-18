// TWO VOICE BUGS FOUND IN THE LIVE TEST (2026-12-18, real Grok Voice, desktop 0.1.69):
//   1. A retell's response.create followed 30 ms later by the idle timer's session.update was never answered by xAI (the
//      answer came 10 s late, after the idle timeout). The overlay now holds that update until the answer has started,
//      and says news that came while the voice was busy once it is quiet.
//   2. Switching (picker, shortcut or the voice's switch_chat) to a chat that waits for the person did not ask its approval
//      out loud, and "yes" went to the chat as a typed message. The reports now queue that chat's "needs you" on a switch.
// No network, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const V = require("../voice.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");

test("VF-1 switching to a chat that waits queues its 'needs you' for the new target, with the card", () => {
  const r = V.makeReports();
  r.setTarget("c1");
  r.note({ chat: "c2", title: "Weather notes", status: "waiting", card: { kind: "permission", pid: "p1", what: "touch /tmp/x" } });
  assert.deepEqual(r.alerts().map((a) => a.chat), ["c2"], "while c1 is picked, c2 is an alert");
  r.setTarget("c2");
  assert.equal(r.size(), 1, "the approval is queued for c2");
  const [line] = r.take();
  assert.equal(line.kind, "needs"); assert.equal(line.chat, "c2"); assert.equal(line.card.pid, "p1");
  assert.match(line.text, /Weather notes needs you: touch \/tmp\/x/);
  assert.equal(r.alerts().length, 0, "no alert for the chat now picked");
});

test("VF-2 a plan that waits is queued the same way; a chat that does not wait queues nothing; no double line", () => {
  const r = V.makeReports();
  r.note({ chat: "c3", title: "Plan chat", status: "waiting", card: { kind: "plan", pid: "p2" } });
  r.note({ chat: "c4", title: "Busy chat", status: "working" });
  r.setTarget("c4"); assert.equal(r.take().filter((l) => l.kind === "needs").length, 0, "only an alert for c3 is queued, no needs line");
  r.setTarget("c3"); assert.match(r.take().find((l) => l.kind === "needs").text, /its plan is ready/);
  r.setTarget("c3"); r.setTarget("c3"); assert.equal(r.size(), 1, "setting the same target again does not add a second line");
  r.setTarget(""); assert.equal(r.size(), 0, "New chat has none");
});

test("VF-3 main.js flushes the queue to the voice after a switch", () => {
  const m = read("main.js");
  assert.match(m, /toVoice\("voice:target", out\);\s*\n\s*\/\/[^\n]*\n\s*if \(voiceOpen && voiceReports\.size\(\)\) voiceTake\(\)/);
});

test("VF-4 the overlay holds the idle update after a response.create, until the answer starts (4 s at most)", () => {
  const o = read("voice-overlay.js");
  assert.match(o, /W\.ask = \(m\) => \{ S\.asked\+\+; if \(m && m\.type === "response\.create"\) S\.askAt = Date\.now\(\)/);
  assert.match(o, /const askHeld = \(\) => !!S\.askAt && Date\.now\(\) - S\.askAt < 4000;/);
  assert.match(o, /S\.aiBusy = true; S\.askAt = 0;/, "response.created clears the hold");
  assert.match(o, /const u = askHeld\(\) \? null : W\.idle\.sync\(mayCheckIn\(\)\);/);
});

test("VF-5 a report that comes while the voice is busy is kept and said once it is quiet", () => {
  const o = read("voice-overlay.js");
  assert.match(o, /if \(W\.ready && !S\.aiBusy && !S\.calls && !askHeld\(\)\) \{ W\.ask\(\{ type: "response\.create", response: \{ instructions: L\.retell\(r\) \} \}\); return; \}\s*\n\s*S\.reports\.push\(r\);/);
  assert.match(o, /if \(S\.reports\.length && !busy && !A\.vad\.talking\(\) && !askHeld\(\)\) \{ const news = S\.reports\.splice\(0\);/);
});
