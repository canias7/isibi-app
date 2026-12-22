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
  assert.match(m, /toVoice\("voice:target", out\);\s*\n\s*\/\/[^\n]*\n(?:\s*if \(quiet\)[^\n]*\n)?\s*if \(voiceWithChats\(\) && voiceReports\.size\(\)\) voiceTake\(\)/);
});

test("VF-4 a response.create is held (4 s at most) until the answer starts; no idle timer is ever synced (no nudges, 2026-12-20)", () => {
  const o = read("voice-overlay.js");
  assert.match(o, /W\.ask = \(m\) => \{ S\.asked\+\+; if \(m && m\.type === "response\.create"\) S\.askAt = Date\.now\(\)/);
  assert.match(o, /const askHeld = \(\) => !!S\.askAt && Date\.now\(\) - S\.askAt < 4000;/);
  assert.match(o, /S\.aiBusy = true; S\.askAt = 0;/, "response.created clears the hold");
  assert.doesNotMatch(o, /W\.idle|mayCheckIn|idle_timeout_ms: \d/);
});

test("VF-5 a report that comes while the voice is busy is kept and said once it is quiet", () => {
  const o = read("voice-overlay.js");
  assert.match(o, /if \(W\.ready && !S\.aiBusy && !S\.calls && !askHeld\(\)\) \{ askRetell\(r\); return; \}\s*\n\s*S\.reports\.push\(r\);/);
  assert.match(o, /if \(S\.reports\.length && !busy && !A\.vad\.talking\(\) && !askHeld\(\)\) \{ const news = S\.reports\.splice\(0\);/);
});

test("VF-6 no idle timer to re-arm (no nudges, 2026-12-20): response.done only ends the answer; an idle event that comes anyway says it off again", () => {
  const o = read("voice-overlay.js");
  assert.match(o, /if \(t === "response\.done"\) \{ S\.aiBusy = false; if/);
  assert.match(o, /if \(t === "input_audio_buffer\.timeout_triggered"\) \{ S\.idleHit = true; W\.send\(L\.idleOff\(\)\); return; \}/);
});

test("VF-7 a cut answer keeps its words with '…' (cancelled while made: partial), the start of a sentence is kept while the line connects", () => {
  const L = require("../voice-logic.js");
  assert.equal(L.cutTranscript("Claro. Una API es un conjunto de reglas que permite que dos programas se comuniquen en un", 14000, 14100, true), "Claro. Una API es un conjunto de reglas que permite que dos programas se comuniquen en un\u2026");
  assert.equal(L.cutTranscript("Once upon a time in a mountain kingdom where the rivers ran silver and the peaks scraped the clouds", 3000, 73000, true).endsWith("\u2026"), true);
  assert.equal(L.cutTranscript("Whole answer.", 5000, 5000), "Whole answer.", "not partial: unchanged");
  assert.equal(L.cutTranscript("Anything", 0, 5000, true), "", "nothing heard: no line");
  const pre = L.makePreroll();
  for (let t = 0; t <= 3000; t += 100) pre.push("c" + t, t, 8000);
  assert.equal(pre.size(), 31, "while connecting nothing from the last 8 s is dropped");
  const pre2 = L.makePreroll();
  for (let t = 0; t <= 3000; t += 100) pre2.push("c" + t, t);
  assert.ok(pre2.size() <= 7, "idle: only the last 600 ms");
  const o = read("voice-overlay.js");
  assert.match(o, /A\.pre\.push\(chunk, now, W\.connecting \|\| W\.ws \? 8000 : undefined\)/);
  assert.match(o, /if \(t\) \{ remember\("ai", t, c\.item\); S\.cut\.get\(c\.item\)\.kept = true; \}/);
  const ui = read("voice.html");
  assert.match(ui, /\.slider\{[^}]*bottom:calc\(100% \+ 80px\)/);
});

test("VF-8 xAI's own cut words (conversation.item.truncated) also end with '…' in the Transcript", () => {
  const o = read("voice-overlay.js");
  assert.match(o, /if \(words && m\.item_id\) setLine\(String\(m\.item_id\), L\.cutTranscript\(words, 1, 1, true\)\);/);
  const L = require("../voice-logic.js");
  assert.equal(L.cutTranscript("There was once a robot named Bramble, built in a small workshop", 1, 1, true), "There was once a robot named Bramble, built in a small workshop\u2026");
});

test("VF-9 a plan waiting for approval is reported with the plan itself; a step waiting for approval says what kind of step and that it waits for a yes or no", () => {
  const L = require("../voice-logic.js");
  const plan = L.reportBlock({ kind: "needs", title: "Docs", card: { kind: "plan", plan: "1. Create readme.md\n2. Write hello in it" } });
  assert.match(plan, /STATUS: plan ready\nThe plan:\n1\. Create readme\.md\n2\. Write hello in it/);
  const stepR = { kind: "needs", title: "Docs", card: { kind: "permission", tool: "write", what: "readme.md" } };
  assert.match(L.reportBlock(stepR), /What it wants: Create or overwrite the file readme\.md\nEND OF/);
  // (The "ask them" is guidance, so since 2026-12-20 it is in the instructions, not the report.)
  assert.match(L.retell(stepR), /It is waiting for the person's yes or no to this step now: ask them\./);
  const other = L.reportBlock({ kind: "needs", card: { kind: "permission", tool: "mcp__x", what: "do a thing" } });
  assert.match(other, /What it wants: do a thing\n/);
  const page = readFileSync(join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.match(page, /\.\.\.\(cards\[0\]\.kind === 'plan' && cards\[0\]\.plan \? \{ plan: String\(cards\[0\]\.plan\)\.slice\(0, 4000\) \} : \{\}\)/, "the page's chat state carries the plan's text");
});

test("VF-10 the voice says it can't change its own voice or speed (live test 2026-12-18: it promised to talk slower and didn't)", () => {
  // (2026-12-20: shortened with the rest of the instructions.)
  assert.match(read("voice-logic.js"), /You can't change your own voice, speed or volume: the person sets them in voice mode.s menu; never promise to talk slower or faster\./);
});

test("VF-sent handing work to the chat is not doing it: the instructions say so, and the tool's answer carries no note that would stay in the talk (live tests 2026-12-18)", async () => {
  const T = require("../voice-tools.js");
  const L = require("../voice-logic.js");
  const tools = T.makeVoiceTools({ page: async () => ({ ok: true }), target: () => "chat-1" });
  assert.deepEqual(JSON.parse(await tools.run("send_to_chat", { text: "Type hello in TextEdit." })), { ok: true });
  assert.match(L.INSTRUCTIONS, /Handing it over is not doing it/);
});

test("VF-retell a finished report tells the voice the wait is over: say how it went, never 'sent' again (live test 2026-12-18)", () => {
  const L = require("../voice-logic.js");
  const t = L.retell({ kind: "answer", asked: "sleep 20", answer: "It printed finished." });
  assert.match(t, /The work you sent is finished now, so say how it went/); assert.match(t, /never "sent" or "I'll tell you" again/);
  assert.doesNotMatch(L.retell({ kind: "needs", card: { kind: "file", what: "a.txt" } }), /is finished now/, "an approval is not a finish");
});

test("VF-tag Grok Voice's stray <ignore_this/> never reaches the Transcript or the saved talk (live test 2026-12-18)", () => {
  const L = require("../voice-logic.js");
  assert.equal(L.plainSpeech("Got it. <ignore_this/>"), "Got it.");
  assert.equal(L.plainSpeech("Use a <br/> here"), "Use a here".replace("a here", "a here"));
  assert.equal(L.plainSpeech("2 < 3 and 5 > 4"), "2 < 3 and 5 > 4", "plain comparisons stay");
});

test("VF-net a dead line is noticed and said; offline says the internet, not the sign-in; a lost line waits for talking (live test 2026-12-18)", () => {
  const L = require("../voice-logic.js");
  assert.equal(L.HEARD_MS, 8000);
  assert.equal(L.NET_LOST, "Connection problem. Check your internet.");
  // Always connected: after a lost line, it doesn't connect again by itself (no internet: no asking every moment) ...
  const line = L.makeLine({ alwaysConnected: true });
  assert.equal(line.step({ now: 0 }), "connect");
  line.lost();
  assert.equal(line.step({ now: 200 }), null);
  assert.equal(line.step({ now: 60_000 }), null);
  // ... and talking connects again.
  assert.equal(line.step({ now: 60_200, talking: true }), "connect");
  const o = readFileSync(join(here, "..", "voice-overlay.js"), "utf8");
  assert.match(o, /if \(t && t !== "ping"\) \{ W\.heardBy = 0; W\.probeBy = 0; \}/, "anything from xAI but a ping says the line is alive");
  assert.equal(L.PROBE_MS, 4000);
  assert.match(o, /W\.probeBy = Date\.now\(\) \+ L\.PROBE_MS; W\.send\(\{ type: "session\.update", session: \{ audio: \{ output: \{ speed:/, "nothing back: ask xAI first (noise isn't a dead line)");
  assert.match(o, /if \(W\.ready && W\.probeBy && Date\.now\(\) > W\.probeBy\) lineLost\(\);/);
  assert.match(o, /if \(W\.ready && W\.wasTalking && !talkNow && !W\.heardBy\) W\.heardBy = Date\.now\(\) \+ L\.HEARD_MS;/);
  assert.match(o, /function lineLost\(\) \{[\s\S]{0,300}W\.line\.lost\(\);[\s\S]{0,200}say\(L\.NET_LOST\);/);
  assert.match(o, /W\.line\.lost\(\); say\(!navigator\.onLine \? L\.NET_LOST :/);
  const m = readFileSync(join(here, "..", "main.js"), "utf8");
  // (Stage 2, 2026-12-19: the token comes with the app's own sign-in; offline is still said as offline.)
  assert.match(m, /net\.isOnline\(\); \} catch \{ \/\* unknown \*\/ \} return online && !\(t && t\.offline\) \? \{ error: \(t && t\.error\) \|\| "Voice couldn't connect\. Try again\." \} : \{ error: VL\.NET_LOST \};/);
});

test("VF-heard a spoken yes answers only the step whose question the voice said to the end (audit + live test 2026-12-18: a yes meant for alpha.txt allowed beta.txt)", () => {
  const o = readFileSync(join(here, "..", "voice-overlay.js"), "utf8");
  assert.match(o, /S\.retellCard = r && r\.kind === "needs" && r\.card && r\.card\.pid \?/);
  assert.match(o, /if \(rd\.status === "completed"\) S\.heardCard = \{ chat: S\.respCard\.chat, pid: S\.respCard\.pid \};/, "heard only when said to the end");
  assert.match(o, /app\.tool\(m\.name, withHeard\(m\.name, m\.arguments \|\| "\{\}"\), S\.heardAt \|\| 0(, words)?\)/);
  assert.match(o, /return JSON\.stringify\(\{ \.\.\.a, pid: h \|\| "unheard" \}\);/, "the model can't choose the step: the overlay sets it");
  assert.match(o, /if \(m\.name === "read_chat2"\) \{[^\n]*rr\.waitingOn && rr\.waitingOn\.pid[^\n]*S\.retellCard = \{ chat: String\(rr\.chat \|\| S\.target\.chat\), pid: String\(rr\.waitingOn\.pid\) \}; \}/, "a step the voice read and asked about counts too (for its own chat)");
  assert.equal((o.match(/askRetell\(/g) || []).length, 4, "every retell goes through askRetell (3 calls + its definition)");
  const c = readFileSync(join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.match(c, /if \(pid === 'unheard'\) return \{ error: 'The person hasn’t heard this question yet\./);
  assert.match(c, /const c = pid \? cards\.find\(\(x\) => x\.pid === pid\) : cards\[0\];\n\s+if \(!c\) return \{ error: 'That question was already answered\./);
  assert.match(c, /a\.accept === true \? '' : String\(a\.note \|\| ''\)\.slice\(0, 2000\), String\(a\.pid \|\| ''\)\);/, "a plan by voice too");
});

test("VF-esc while the voice uses the screen, Esc twice stops that, never the voice too (2026-12-18)", () => {
  // (changed 2026-12-19: the voice view is the app) Esc never closes the voice any more: there is no voice key watching it.
  const m = readFileSync(join(here, "..", "main.js"), "utf8");
  assert.doesNotMatch(m, /onEscape:|voiceClose\(/);
});

test("VF-both every message the voice sent gets its result told (live test 2026-12-18: 'apples' then 'bananas' told only bananas)", () => {
  const L = require("../voice-logic.js");
  const one = L.mergeReports([{ kind: "answer", chat: "c", asked: "sleep 15; echo apples", answer: "It printed apples." }]);
  assert.equal(one.answer, "It printed apples.");
  const both = L.mergeReports([{ kind: "answer", chat: "c", asked: "echo apples", answer: "It printed apples." }, { kind: "answer", chat: "c", asked: "echo bananas", answer: "It printed bananas." }]);
  assert.match(both.answer, /apples[\s\S]*bananas/); assert.match(both.asked, /apples \/ echo bananas/);
  const same = L.mergeReports([{ kind: "answer", asked: "a", answer: "Did both." }, { kind: "answer", asked: "b", answer: "Did both." }]);
  assert.equal((same.answer.match(/Did both/g) || []).length, 1, "one turn's answer once");
  assert.equal(L.mergeReports([]), null);
  const m = readFileSync(join(here, "..", "main.js"), "utf8");
  assert.match(m, /const voiceSentAdd = \(chat, text\) => \{ const l = \(voiceSent\.get\(chat\) \|\| \[\]\)\.concat/);
  assert.match(m, /for \(const t of pend\) \{ const o = VL\.ownReport\(line, await read\(t\), t\); if \(o\) found\.push\(o\); else left\.push\(t\); \}/);
  const o = readFileSync(join(here, "..", "voice-overlay.js"), "utf8");
  assert.match(o, /function newsOf\(news\) \{ const xs = news\.filter\(\(r\) => r && r\.kind === "answer"\); return xs\.length === news\.length \? L\.mergeReports\(xs\) : news\[news\.length - 1\]; \}/);
});

test("VF-heardAt the overlay tells the app when the person was last heard, with every tool call (2026-12-19)", () => {
  const o = readFileSync(join(here, "..", "voice-overlay.js"), "utf8");
  assert.match(o, /\.test\(t\) && m\.transcript\) \{ S\.heardAt = Date\.now\(\); remember\("person", m\.transcript\); return; \}/);
  assert.match(o, /app\.tool\(m\.name, withHeard\(m\.name, m\.arguments \|\| "\{\}"\), S\.heardAt \|\| 0(, words)?\)/);
  const p = readFileSync(join(here, "..", "voice-preload.js"), "utf8");
  assert.match(p, /heardAt: Number\(heardAt\) \|\| 0[ ,]/);
});
