// A MESSAGE THE PAGE SENT AS ONE THAT WAITS, WHEN THE WORK HAS JUST PAUSED ON A CARD OR A QUESTION (2026-12-30; `waits`): it was written while the work
// still showed as going on, so it closes no card and answers no question; it waits behind it. Coder's Worker, the real host and the real machine
// service, with a stand-in model. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as cloud from "./fixtures/cloud-rig.mjs";
import * as mates from "./fixtures/mate-rig.mjs";
const { say, sleep } = mates;
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const CARD = say("", [call("bash", { command: "echo hi > made.txt", description: "Makes it" }, "b1")]);
const QUESTION = say("", [call("ask_user", { questions: [{ question: "Which one?", header: "One", options: [{ label: "Red", description: "x" }, { label: "Blue", description: "y" }], multiSelect: false }] }, "u1")]);
const works = (q) => (q.tools || []).length > 0;

test("Coder: it closes no permission card and is not the answer to a question; a message written with the card up still is", async () => {
  for (const [step, kind] of [[CARD, "permission"], [QUESTION, "question"]]) {
    const r = await cloud.rig({ app: { parkMs: 400 } }), id = await r.scratch(); let n = 0; r.answer = (q) => (works(q) ? (n++ ? say("Done.") : step) : say("A name"));
    try {
      await r.send(id, "do it", { body: { mode: "default" } }); await r.until(id); assert.equal((r.meta(id).parked || {}).kind, kind);
      const q = await r.send(id, "yes", { body: { mode: "default", waits: true, mid: "m-yes-000001" } }); assert.deepEqual([q.status, q.queued], [200, true], JSON.stringify(q).slice(0, 300));
      assert.equal((r.meta(id).parked || {}).kind, kind, "still up"); assert.deepEqual(r.queue(id).map((x) => x.text), ["yes"]); assert.equal(n, 1, "no turn started by it");
      const now = await r.send(id, "do something else", { body: { mode: "default", mid: "m-new-000001" } }); assert.equal(now.status, 200, JSON.stringify(now).slice(0, 300)); assert.notEqual((r.meta(id).parked || {}).kind, kind, "written with the card up"); await r.until(id);
    } finally { r.stop(); }
  }
});
test("a Mate: it waits behind the card or the question, which stays as it was", async () => {
  for (const [step, perms, waiting] of [[CARD, { t_bash: "ask" }, "approval"], [QUESTION, {}, "question"]]) {
    const r = await mates.rig(), id = "gloopy-main"; await r.json("gloopy"); if (perms.t_bash) await r.perms(perms); let n = 0;
    r.answer = (q) => (works(q) ? (n++ ? say("Done.") : step) : say('{"decision":"allow","kind":"none","why":""}'));
    try {
      await r.send(id, "do it"); await r.until(id); assert.equal(r.meta(id).waiting, waiting);
      const q = await r.send(id, "yes", { body: { waits: true, mid: "m-yes-000001" } }); await sleep(200); assert.deepEqual([q.status, q.queued], [200, true], JSON.stringify(q).slice(0, 300));
      assert.equal(r.meta(id).waiting, waiting, "still up"); assert.deepEqual(r.queue(id).map((x) => x.text), ["yes"]); assert.equal(n, 1, "no turn started by it");
    } finally { r.stop(); }
  }
});
test("Coder, the job still running with its question up: one that waits is read after the answer; the person's own reply is the answer", async () => {
  const last = (q) => JSON.stringify(q.messages.slice(q.messages.findLastIndex((m) => m.role === "assistant")));
  for (const waits of [true, false]) {
    const r = await cloud.rig({ app: { parkMs: 60000 } }), id = await r.scratch(), asks = []; r.answer = (q) => (works(q) ? (asks.push(q), asks.length === 1 ? QUESTION : say("Done.")) : say("A name"));
    try {
      await r.send(id, "do it", { body: { mode: "default" } }); let card; for (let i = 0; i < 300 && !card; i++) { card = ((await r.state(id)).events || []).find((e) => e.type === "question"); await sleep(50); } assert.ok(card, "asked");
      const q = await r.send(id, "yes", { body: { mode: "default", mid: "m-yes-000001", ...(waits ? { waits } : {}) } }); assert.deepEqual([q.status, q.queued], [200, true]); await sleep(900);
      if (waits) { assert.equal(asks.length, 1, "still asked"); const a = await r.json("projects/" + id + "/answer", { method: "POST", body: { pid: card.pid, choice: "answers", answers: [{ options: [0], other: "" }] } }); assert.equal(a.status, 200, JSON.stringify(a).slice(0, 200)); }
      await r.until(id); assert.match(last(asks[1]), waits ? /Red/ : /The owner responded: yes/); if (waits) { assert.doesNotMatch(last(asks[1]), /responded: yes/); assert.match(JSON.stringify(asks.at(-1).messages), /\byes\b/, "and it is read"); }
    } finally { r.stop(); }
  }
});
