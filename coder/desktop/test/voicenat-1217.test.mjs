// THE VOICE TALKS LIKE A COWORKER (live test, 2026-12-17). The voice said "Coder finished its turn. This folder has six
// items: a couple of hidden ones like `.coder` and `.git`, plus `a.md`, `b.txt`, `notes.md`, and `wf-count.js`." The owner
// wanted "Done. There are six things in there: two hidden folders, .coder and .git, plus a.md, b.txt, notes.md and
// wf-count.js." No status opener, no code marks. No network, no paid call.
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

const SAID = "Coder finished its turn. This folder has six items: a couple of hidden ones like `.coder` and `.git`, plus `a.md`, `b.txt`, `notes.md`, and `wf-count.js`.";

test("VN-1 the instructions forbid status words, ask for a varied coworker opener and no code marks", () => {
  const t = L.instructionsFor({});
  assert.match(t, /Never announce status: don't say "Coder finished its turn"/);
  assert.match(t, /Lead with the result, like a coworker: "Done\.", "Got it,", "Okay, so"/);
  assert.match(t, /vary it; don't start the same way every time/);
  assert.match(t, /No code marks in what you say or write: no backticks, asterisks, markdown or code formatting\. Say file and folder names as plain words/);
  const r = L.retell({ kind: "answer", answer: "Six items." });
  assert.match(r, /no backticks or asterisks/);
  assert.match(r, /don't announce status \(never "Coder finished its turn" or the STATUS label\); lead with the result/);
});

test("VN-2 the report material has a label, not a sayable status sentence", () => {
  const sentence = /finished its turn|turn (is|was) (done|over|finished)|Coder is (done|waiting)|plan is ready for|ran into a problem|What happened:/;
  const blocks = [
    L.reportBlock({ kind: "answer", answer: "Six items." }),
    L.reportBlock({ kind: "answer", title: "Other", elsewhere: true, answer: "Done." }),
    L.reportBlock({ kind: "answer", stopped: true }),
    L.reportBlock({ kind: "answer", unread: true }),
    L.reportBlock({ kind: "needs", card: { kind: "plan", what: "1. Add a route" } }),
    L.reportBlock({ kind: "needs", card: { what: "run npm test" } }),
    L.reportBlock({ kind: "failed", why: "push refused" }),
    L.reportBlock("plain news"),
  ];
  for (const b of blocks) {
    assert.doesNotMatch(b, sentence, b);
    assert.match(b, /\nSTATUS: [a-z ]+( \| CHAT: "[^"]+")?\n/);
  }
  assert.match(blocks[0], /\nSTATUS: done\n/);
  assert.match(blocks[2], /\nSTATUS: stopped\n/);
  assert.match(blocks[4], /\nSTATUS: plan ready\n/);
  assert.match(blocks[5], /\nSTATUS: waiting for approval\n/);
  assert.match(blocks[6], /\nSTATUS: problem\n/);
  assert.match(L.retell({ kind: "answer", unread: true }), /say you couldn't read it just now/);
});

test("VN-3 plainSpeech turns the live example into plain text and keeps file names", () => {
  assert.equal(L.plainSpeech(SAID), "Coder finished its turn. This folder has six items: a couple of hidden ones like .coder and .git, plus a.md, b.txt, notes.md, and wf-count.js.");
  assert.equal(L.plainSpeech("Done. There are six things in there: two hidden folders, .coder and .git, plus a.md, b.txt, notes.md and wf-count.js."),
    "Done. There are six things in there: two hidden folders, .coder and .git, plus a.md, b.txt, notes.md and wf-count.js.");
  assert.equal(L.plainSpeech("## Fixed\n- **src/tabs.js**: the *close* button\n* All tests pass"), "Fixed\nsrc/tabs.js: the close button\nAll tests pass");
  assert.equal(L.plainSpeech("```js\nrun()\n```"), "run()");
  assert.equal(L.plainSpeech("See [the guide](https://x.dev/docs) and ``a`b``."), "See the guide and ab.");
  assert.equal(L.plainSpeech("wf_count.js and my_file_name.md, 2 * 3 is 6, __init__.py"), "wf_count.js and my_file_name.md, 2 * 3 is 6, __init__.py");
  assert.equal(L.plainSpeech(null), "");
});

test("VN-4 the voice's lines are kept and shown as plain text; the person's are untouched", () => {
  const lines = L.transcriptLines([{ who: "ai", text: SAID }, { who: "person", text: "what's in `here`?" }]);
  assert.doesNotMatch(lines[0].text, /`/);
  assert.match(lines[0].text, /like \.coder and \.git, plus a\.md, b\.txt/);
  assert.equal(lines[1].text, "what's in `here`?");
  const ov = read("voice-overlay.js");
  assert.match(ov, /who === "ai" \? L\.plainSpeech\(text\) : String\(text \|\| ""\)/, "remember() cleans the voice's own words before they are kept");
});
