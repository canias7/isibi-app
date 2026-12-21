// Two voice fixes from the live test of 2026-12-20 (owner: "Yes pls"):
//   VST-1..3  several changes to one file in one turn are told apart ("another change to game.html, the 3rd in this turn"),
//             never retold as a loop.
//   VST-4..5  after a stop, only what was done before the stop is said, and that whether the job was finished isn't known.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");
const V = require("../voice.js");
const PAGE = fs.readFileSync(path.join(here, "..", "..", "public", "coder.js"), "utf8");

const edit = (pid, extra = {}) => ({ pid, kind: "permission", tool: "edit", what: "game.html", ...extra });

test("VST-1 the reports count each change to a file in the same turn, and start again with the next turn", () => {
  const r = V.makeReports({ now: () => 1 });
  r.setTarget("c1");
  r.note({ chat: "c1", status: "working", title: "Game" });
  const a = r.note({ chat: "c1", status: "waiting", card: edit("p1") });
  assert.equal(a.kind, "needs");
  assert.equal(a.again, undefined, "the first change is just a change");
  r.note({ chat: "c1", status: "working" });
  const b = r.note({ chat: "c1", status: "waiting", card: edit("p2", { change: { add: 12, del: 3 } }) });
  assert.deepEqual(b.again, { file: "game.html", n: 2 });
  // A new card straight after another (no "working" seen in between) still counts.
  const c = r.note({ chat: "c1", status: "waiting", card: edit("p3") });
  assert.deepEqual(c.again, { file: "game.html", n: 3 });
  // Another file starts its own count; a command is never counted.
  r.note({ chat: "c1", status: "working" });
  assert.equal(r.note({ chat: "c1", status: "waiting", card: { pid: "p4", kind: "permission", tool: "write", what: "style.css" } }).again, undefined);
  r.note({ chat: "c1", status: "working" });
  assert.equal(r.note({ chat: "c1", status: "waiting", card: { pid: "p5", kind: "permission", tool: "bash", what: "ls" } }).again, undefined);
  // The turn ends: the next turn's first change to game.html is the first again.
  r.note({ chat: "c1", status: "idle" });
  r.note({ chat: "c1", status: "working" });
  assert.equal(r.note({ chat: "c1", status: "waiting", card: edit("p6") }).again, undefined);
  // The board doesn't carry the count.
  assert.equal("files" in r.board()[0], false);
  // A helper's change isn't Coder's own and isn't counted.
  assert.equal(V.cardFile({ tool: "edit", what: "x", agent: "Helper" }), "");
  assert.equal(V.countFile({ "a/game.html": ["p1"] }, { pid: "p2", tool: "Edit", what: "a/game.html" }).again.file, "game.html");
});

test("VST-2 the report and the question say which change it is, and how big", () => {
  const line = { chat: "c1", kind: "needs", title: "Game", card: edit("p3", { change: { add: 12, del: 3 } }), again: { file: "game.html", n: 3 } };
  const b = L.reportBlock(line);
  assert.match(b, /What it wants: Change the file game\.html\nWhich change: another change to game\.html, the 3rd in this turn \(a new step of the same job, not a repeat\)\nThis change: 12 lines added, 3 lines removed\nEND OF CODER'S REPORT$/);
  const t = L.retell(line);
  assert.match(t, /"It wants to make another change to game\.html \(the 3rd in this turn\), 12 lines added, 3 lines removed\. Okay\?"/);
  assert.match(t, /Several changes to one file in a row are normal steps of one job: never call it a loop, the same request or a repeat, and never offer to stop the chat unless the person asks/);
  // The first change reads as before, with its size when the card has one.
  const first = { chat: "c1", kind: "needs", card: edit("p1", { change: { add: 1, del: 0 } }) };
  assert.match(L.reportBlock(first), /What it wants: Change the file game\.html\nThis change: 1 line added\nEND/);
  assert.doesNotMatch(L.retell(first), /loop/);
  assert.match(L.retell(first), /"It wants to change the file game\.html\. Okay\?"/);
  assert.equal(L.ordinal(2), "2nd"); assert.equal(L.ordinal(11), "11th"); assert.equal(L.ordinal(22), "22nd"); assert.equal(L.ordinal(4), "4th");
  assert.equal(L.changeSize({ add: 0, del: 2 }), "2 lines removed");
  assert.equal(L.againWords({ file: "a.txt", n: 1 }), "");
  // The note phrases a voice must never say are untouched by the new lines.
  assert.equal(L.noteSaid("Another change to game.html, the third one. Okay?"), "");
  assert.ok(L.INSTRUCTIONS.length <= L.INSTRUCTIONS_MAX);
});

test("VST-3 the page sends a file change's size with the card, and the chat's state carries it", () => {
  assert.match(PAGE, /\.\.\.\(e\.change && typeof e\.change === 'object' && \(e\.change\.add \|\| e\.change\.del\) \? \{ change: \{ add: Number\(e\.change\.add\) \|\| 0, del: Number\(e\.change\.del\) \|\| 0 \} \} : \{\}\)/);
  assert.match(PAGE, /\.\.\.\(cards\[0\]\.change \? \{ change: cards\[0\]\.change \} : \{\}\)/);
  // A chat switched to while it waits on another change says which one too.
  const r = V.makeReports({ now: () => 1 });
  r.note({ chat: "c2", status: "working" });
  r.note({ chat: "c2", status: "waiting", card: edit("q1") });
  r.note({ chat: "c2", status: "working" });
  r.note({ chat: "c2", status: "waiting", card: edit("q2") });
  r.setTarget("c2");
  const q = r.take().find((l) => l.kind === "needs");
  assert.deepEqual(q.again, { file: "game.html", n: 2 });
});

test("VST-4 a stopped turn: only what was done before the stop, and plainly not known if the job was finished", () => {
  const line = { chat: "c1", kind: "answer", title: "Game" };
  const rep = L.withStop(L.ownReport(line, { found: true, asked: "Add a scoreboard", answer: "Adding the scoreboard now." }, "Add a scoreboard"), { did: { changed: ["game.html"], steps: ["edited game.html"] } });
  const b = L.reportBlock(rep);
  assert.match(b, /\nSTATUS: stopped\n/);
  assert.match(b, /Coder's words before the stop \(maybe partial, not a result\):\nAdding the scoreboard now\./);
  assert.match(b, /\nJob finished: not known \(stopped part-way\)\nDone before the stop: changed 1 file: game\.html\nEND OF CODER'S REPORT$/);
  const t = L.retell(rep);
  assert.match(t, /The turn was STOPPED part-way, so it is not known whether the job was finished\. Say it was stopped, then only what the report lists as done before the stop/);
  assert.match(t, /Whether the job was finished isn't known: say so; never say it is done, in, finished or working/);
  assert.doesNotMatch(t, /The work you sent is finished now/);
  assert.match(t, /lead with the stop\./);
  assert.doesNotMatch(t, /lead with the result/);
  // The instructions' own path (a report on reconnect) carries the same note.
  assert.match(L.instructionsFor({ reports: [rep] }), /Whether the job was finished isn't known/);
});

test("VST-5 a turn that was not stopped still reads as before", () => {
  const done = L.ownReport({ chat: "c1", kind: "answer" }, { found: true, asked: "x", answer: "Done." }, "x");
  assert.match(L.reportBlock(done), /\nSTATUS: done\nThe person had asked: x\nCoder's answer:\nDone\.\nEND/);
  assert.match(L.retell(done), /The work you sent is finished now/);
  assert.doesNotMatch(L.retell(done), /not known whether/);
});
