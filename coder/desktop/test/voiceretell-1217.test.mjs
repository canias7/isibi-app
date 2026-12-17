// THE VOICE RETELLS THE ANSWER OF ITS OWN TURN (live paid test, 2026-12-17). The voice said "Coder finished its turn, in Just
// reply with the word ready. It didn't actually produce the file list though", while the chat showed Coder's list. The app's
// side: the report gets the answer of the turn the voice's message started (VoiceLogic.ownReport, main.js voiceOwn), an
// empty answer is said plainly, and the picked chat is not named. No network, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");

const LINE = { chat: "c1", kind: "answer", title: "Just reply with the word ready", text: "Just reply with the word ready finished" };

test("VR-1 the picked chat's report has Coder's answer and doesn't name the chat", () => {
  const r = L.ownReport(LINE, { found: true, asked: "Please list the files in the current folder.", answer: "The current folder has these files and directories: .coder/ .git/ a.md b.txt notes.md wf-count.js" }, "Please list the files in the current folder.");
  const t = L.retell(r);
  assert.match(t, /What happened: Coder finished its turn\.\n/);
  assert.match(t, /Coder's answer:\nThe current folder has these files and directories: \.coder\/ \.git\/ a\.md b\.txt notes\.md wf-count\.js\n/);
  assert.doesNotMatch(t, /Just reply with the word ready/, "the picked chat's title is not read out");
  // Another chat's report is named.
  assert.match(L.reportBlock({ kind: "answer", title: "Login fix", elsewhere: true, answer: "Done." }), /What happened: Coder finished its turn, in the chat "Login fix"\./);
  // Details of the picked chat don't carry its title either.
  assert.match(L.reportBlock({ kind: "failed", title: "Deploy", text: "Deploy failed" }), /Details: The chat failed/);
});

test("VR-2 no answer is said plainly, never guessed; stopped and unread say so", () => {
  const none = L.reportBlock(L.ownReport(LINE, { found: true, asked: "Go", answer: "" }, "Go"));
  assert.match(none, /Coder's answer: none; the turn ended without any words from Coder\. Say exactly that; don't guess what it did or didn't do\./);
  assert.doesNotMatch(none, /Details:/);
  const st = L.reportBlock(L.ownReport(LINE, { found: true, asked: "Go", answer: "", stopped: true }, "Go"));
  assert.match(st, /What happened: Coder's turn was stopped\./);
  assert.match(st, /the turn was stopped before Coder answered/);
  const un = L.reportBlock(L.ownReport(LINE, null, "Go"));
  assert.match(un, /it couldn't be read just now/);
  assert.match(L.reportBlock(L.ownReport(LINE, { error: "That chat isn’t on this computer." })), /it couldn't be read just now/);
});

test("VR-3 an earlier turn's end, while the voice's message still waits: no report (its own turn reports when it ends)", () => {
  assert.equal(L.ownReport(LINE, { found: false, asked: "", answer: "" }, "Please list the files"), null);
  // Without the voice's words (it typed nothing this time): the last turn, as before.
  assert.equal(L.ownReport(LINE, { asked: "x", answer: "y" }).answer, "y");
});

test("VR-4 main.js: the voice's message is kept per chat, the page is asked for that turn and waits for its answer, once", () => {
  const main = read("main.js");
  assert.match(main, /if \(op === "send" && r && r\.ok && a && a\.chat\) voiceSent\.set\(String\(a\.chat\), String\(a\.text \|\| ""\)\);/);
  assert.match(main, /if \(op === "start" && r && r\.ok && r\.chat\) voiceSent\.set\(String\(r\.chat\), String\(\(a && a\.request\) \|\| ""\)\);/);
  const own = main.slice(main.indexOf("async function voiceOwn(line)"), main.indexOf("async function voiceTake()"));
  assert.match(own, /voicePage\.ask\("read", \{ chat: line\.chat, whole: true, wait: true, \.\.\.\(voiceText \? \{ voiceText \} : \{\}\) \}\)/);
  assert.match(own, /if \(voiceText\) voiceSent\.delete\(line\.chat\);\n  if \(!out\) return null;/);
});
