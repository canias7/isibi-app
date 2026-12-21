// A HELPER'S ASK, TOLD TO THE VOICE (live test 2026-12-20): a background Explore helper asked to run a read-only loop of echo and
// cat after Coder answered. The voice's report said only "STATUS: waiting for approval / Details: The chat needs you", so the
// voice asked "May Coder go ahead with the plan?" (there was no plan). Now the page's card says what the helper wants
// (coder.js rcCardWhat, its `agent`), and the report and the spoken question say it as a helper's step.
// No network, no paid call, no Electron.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");
const V = require("../voice.js");

globalThis.fetch = async () => { throw new Error("a real network call was made in a test"); };

const CARD = { pid: "p1weh1w0", kind: "permission", tool: "bash", agent: "Explore project folder", what: "A helper (“Explore project folder”) wants to: Show contents of all text files (for f in *.txt \"to do.txt\"; do echo \"===== $f =====\"; cat -- \"$f\"; echo; done)" };

test("VH1 the report says what the helper wants, never only \"The chat needs you\", and no verb in front of it", () => {
  const r = V.makeReports();
  r.setTarget("c1");
  r.note({ chat: "c1", title: "Plan a small website", status: "working" });
  const line = r.note({ chat: "c1", title: "Plan a small website", status: "waiting", card: CARD });
  assert.equal(line.kind, "needs");
  assert.match(line.text, /needs you: A helper \(“Explore project folder”\) wants to: Show contents of all text files/);
  const block = L.reportBlock(line);
  assert.match(block, /STATUS: waiting for approval/);
  assert.match(block, /^What it wants: A helper \(“Explore project folder”\) wants to: Show contents of all text files/m);
  assert.doesNotMatch(block, /Run the command A helper/);
  assert.doesNotMatch(block, /plan/i);
  assert.doesNotMatch(block, /Details: The chat needs you/);
  // (Coder's own command card keeps its verb.)
  assert.match(L.reportBlock({ kind: "needs", card: { kind: "permission", tool: "bash", what: "Run the tests (npm test)" } }), /What it wants: Run the command Run the tests \(npm test\)/);
});

test("VH2 the spoken question names the helper's step, never a plan", () => {
  const how = L.retell({ kind: "needs", title: "Plan a small website", card: CARD });
  assert.match(how, /such as: "A helper wants to show contents of all text files\. Okay\?"/);
  assert.doesNotMatch(how, /plan would do/);
});

test("VH3 the voice's instructions still answer it with answer_approval (the page answers the helper's card: coder.js vmAnswer)", () => {
  assert.match(L.INSTRUCTIONS, /answer_approval/);
});
