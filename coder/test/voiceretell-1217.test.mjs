// THE VOICE RETELLS THE ANSWER OF ITS OWN TURN (live paid test, 2026-12-17). The voice sent "Please list the files in the
// current folder." to the picked chat; Coder ran one command and answered with the list, but the voice said "it didn't
// actually produce the file list". Coder's final answer is the turn's `done` step; the page's read for the voice looked only
// at `text` steps, so the report reached the voice with no answer. The page's side: vmTurnAnswer, vmRead, vmHistory.
// No model call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const cut = (a, b) => { const i = js.indexOf(a); assert.ok(i >= 0, "found: " + a); const j = js.indexOf(b, i); assert.ok(j > i, "found: " + b); return js.slice(i, j); };
const turnAnswer = () => new Function(cut("  function vmAsked(x)", "  /** The chat's recent messages for the voice") + "\nreturn vmTurnAnswer;")();

// The chat from the live test: the earlier turn ("ready"), then the voice's message, one command, and Coder's answer.
const LIVE = [
  { type: "user", text: "Just reply with the word ready" },
  { type: "done", text: "ready" },
  { type: "chatmsg", from: "Voice", ref: "voice", kind: "voice", text: "Please list the files in the current folder." },
  { type: "bash", id: "b1", command: "ls -la" },
  { type: "result", id: "b1", code: 0, output: ".coder\n.git\na.md\nb.txt\nnotes.md\nwf-count.js" },
  { type: "done", text: "The current folder has these files and directories: .coder/ .git/ a.md b.txt notes.md wf-count.js" },
];

test("VR1 the live test's chat: the voice's turn's answer is Coder's final answer (its done step), not an older line or nothing", () => {
  const f = turnAnswer();
  const t = f(LIVE, "Please list the files in the current folder.");
  assert.equal(t.found, true);
  assert.equal(t.askedVoice, true);
  assert.equal(t.asked, "Please list the files in the current folder.");
  assert.equal(t.done, true);
  assert.match(t.answer, /a\.md b\.txt notes\.md wf-count\.js/);
  // (Without the voice's words: the last thing asked, the same turn.)
  assert.match(f(LIVE).answer, /wf-count\.js/);
  // (Matched on the words, whatever the spacing or case.)
  assert.equal(f(LIVE, "  please list the files in   the current folder. ").found, true);
});

test("VR2 the turn is the voice's own: never the earlier answer, never a later turn's, and not found while it waits in the queue", () => {
  const f = turnAnswer();
  // The voice's message is not in the chat yet (an earlier turn ended first): not found, no answer.
  const early = f(LIVE.slice(0, 2), "Please list the files in the current folder.");
  assert.equal(early.found, false); assert.equal(early.answer, "");
  // The turn ended before its answer came in: no answer yet, and not the earlier "ready".
  const mid = f(LIVE.slice(0, 5), "Please list the files in the current folder.");
  assert.equal(mid.found, true); assert.equal(mid.done, false); assert.equal(mid.answer, "");
  // A later message typed by the person: the voice's turn still ends at it.
  const later = f([...LIVE, { type: "user", text: "thanks" }, { type: "done", text: "You're welcome." }], "Please list the files in the current folder.");
  assert.match(later.answer, /wf-count\.js/);
  // The voice's message taken up in a turn already running (it waited in the queue): that turn's final answer.
  const q = f([{ type: "user", text: "Run the tests" }, { type: "text", text: "Running them now." }, { type: "chatmsg", kind: "voice", text: "Also list the files." }, { type: "done", text: "Tests pass. Files: a.md" }], "Also list the files.");
  assert.equal(q.answer, "Tests pass. Files: a.md");
  // A helper's done is not Coder's answer; words between steps count only when there is no final answer.
  const h = f([{ type: "chatmsg", kind: "voice", text: "Go" }, { type: "text", text: "Looking." }, { type: "done", agent: "a1", text: "helper report" }], "Go");
  assert.equal(h.done, false); assert.equal(h.answer, "Looking.");
  // Stopped: said so, with no answer.
  const s = f([{ type: "chatmsg", kind: "voice", text: "Go" }, { type: "stopped" }], "Go");
  assert.equal(s.stopped, true); assert.equal(s.answer, "");
});

test("VR3 the page's read for the voice: the turn's answer, waited for a moment, then from the saved chat; the app's words passed on", () => {
  const read = cut("  async function vmRead(id, whole, o)", "  async function vmAnswer(");
  assert.match(read, /let t = vmTurnAnswer\(evs, opt\.voiceText\);/);
  assert.match(read, /if \(opt\.wait === true && t\.found && !t\.done && !t\.stopped\)/);
  assert.match(read, /const sv = await saved\(\); const t2 = vmTurnAnswer\(sv, opt\.voiceText\);/);
  assert.doesNotMatch(read, /x\.type === 'text' && x\.text\);/, "no longer only text steps");
  assert.match(js, /if \(op === 'read'\) return vmRead\(id, a\.whole === true, \{ wait: a\.wait === true, voiceText: typeof a\.voiceText === 'string' \? a\.voiceText : '' \}\);/);
});

test("VR4 the chat's history for the voice has Coder's final answers too", () => {
  const h = cut("  async function vmHistory(id)", "  /** A chat as a short summary");
  assert.match(h, /\(vmAsked\(x\) && x\.text\) \|\| vmSaid\(x\)/);
  const vmSaid = new Function(cut("  function vmSaid(x)", "  /**\n   * THE ANSWER OF THE TURN") + "\nreturn vmSaid;")();
  assert.equal(vmSaid({ type: "done", text: "ready" }), true);
  assert.equal(vmSaid({ type: "done", agent: "a1", text: "x" }), false);
  assert.equal(vmSaid({ type: "text", text: "x", quiet: true }), false);
  assert.equal(vmSaid({ type: "done", text: "  " }), false);
});
