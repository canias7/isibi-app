// WHAT A PERSON SENDS WHILE CODER WORKS IN A CLOUD CHAT, ON THE SERVER (2026-12-30): what waits never answers a card or a question, goes in the
// order it was written, once, and is never left behind (a Mate's: queue-back-1230.test.mjs). Coder's Worker, the real host and the real machine
// service, with a stand-in model. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say, sleep } from "./fixtures/cloud-rig.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const CARD = say("", [call("bash", { command: "touch made.txt", description: "Makes it" }, "b1")]);
const QUESTION = say("", [call("ask_user", { questions: [{ question: "Which one?", header: "One", options: [{ label: "Red", description: "x" }, { label: "Blue", description: "y" }], multiSelect: false }] }, "u1")]);
const LOOK = say("", [call("bash", { command: "ls", description: "Looks" }, "b2")]);
const works = (q) => (q.tools || []).length > 0;
const once = (l, x) => assert.equal(l.filter((y) => y === x).length, 1, x + " once in " + JSON.stringify(l));
/** One Coder chat; `steps`: the model's answers in order. */
async function chat(steps, { app = null, mode = "default" } = {}) {
  const r = await rig({ app }); const id = await r.scratch(); r.asks = []; r.steps = steps; let i = 0;
  r.answer = (q) => { if (!works(q)) return say("A name"); r.asks.push(q); const s = r.steps[Math.min(i++, r.steps.length - 1)]; return typeof s === "function" ? s(q) : s; };
  r.id = id; r.mode = mode;
  r.write = (text, body = {}) => r.send(id, text, { body: { mode, ...body } });
  r.said = (n) => { const m = r.asks.at(n).messages; return m.slice(m.findLastIndex((x) => x.role === "assistant") + 1).filter((x) => x.role === "user").map((x) => (typeof x.content === "string" ? x.content : JSON.stringify(x.content))); };
  r.users = () => r.events(id).filter((e) => e.type === "user").map((e) => e.text);
  r.waits = () => r.queue(id).map((q) => q.text);
  r.idle = async () => { for (let k = 0; k < 60; k++) { await r.until(id); if (!r.waits().length || r.meta(id).parked) return; await sleep(50); } };
  return r;
}
const parks = { parkMs: 400 };

test("QBC1 a message written before a card was up, its job paused on it since: it waits behind the card, and never closes or answers it", async () => {
  for (const [step, kind] of [[CARD, "permission"], [QUESTION, "question"]]) {
    const r = await chat([step, say("Done.")], { app: parks });
    try {
      await r.write("do it"); await sleep(2500); assert.equal(r.meta(r.id).status, "running", "paused on its machine, not saved yet");
      const q = await r.write("yes", { mid: "m-yes-000001" }); assert.deepEqual([q.status, q.queued], [200, true], JSON.stringify(q).slice(0, 300)); await sleep(500);
      const m = r.meta(r.id); assert.deepEqual([m.status, (m.parked || {}).kind], ["idle", kind]); assert.deepEqual(r.waits(), ["yes"]); assert.equal(r.asks.length, 1, "no turn started by it");
      const f = await r.json("projects/" + r.id + "/queue", { method: "POST", body: { flush: true } }); assert.notEqual(f.sent, true); assert.equal((r.meta(r.id).parked || {}).kind, kind, "still up");
      const a = await r.json("projects/" + r.id + "/answer", { method: "POST", body: { pid: m.parked.pid, ...(kind === "question" ? { choice: "answers", answers: [{ options: [0], other: "" }] } : { choice: "no" }) } }); assert.equal(a.status, 200, JSON.stringify(a).slice(0, 300)); await r.idle();
      once(r.users(), "yes"); assert.deepEqual(r.waits(), []); assert.match(JSON.stringify(r.asks.at(1).messages), kind === "question" ? /Red/ : /./);
    } finally { r.stop(); }
  }
});

test("QBC2 what a failed start left in line goes before a message written later", async () => {
  const r = await chat([say("Hello."), say("Fine.")]);
  try {
    r.hold = () => works(r.seen.at(-1)); await r.write("hello"); await r.gate(); await r.write("the older one", { later: true });
    r.turnSays = [500, { error: "no" }]; r.open(); await r.until(r.id); await sleep(200); assert.deepEqual(r.waits(), ["the older one"], "its start failed"); r.turnSays = null;
    const q = await r.write("the newer one", { mid: "m-new-000001" }); assert.equal(q.status, 200, JSON.stringify(q).slice(0, 300)); await r.idle();
    assert.deepEqual(r.users().join("\n\n").split("\n\n"), ["hello", "the older one", "the newer one"]); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});

test("QBC3 a command in the line never holds up what waits behind it, done or not", async () => {
  for (const c of ["/clear", "/compact"]) {
    const r = await chat([say("Hello."), say("Fine.")]);
    try {
      r.hold = () => works(r.seen.at(-1)); await r.write("hello"); await r.gate(); await r.write(c); await r.write("and now this"); r.open(); await r.idle();
      assert.deepEqual(r.waits(), [], c); assert.deepEqual(r.users().filter((x) => x !== c), ["hello", "and now this"]); assert.ok(r.events(r.id).some((e) => e.type === "note"), "said in the chat");
    } finally { r.stop(); }
  }
});

test("QBC4 the same message sent again after its answer was lost: known when it was read in the turn, went out next, or began a turn before", async () => {
  const r = await chat([LOOK, say("Hello."), say("Yes."), say("Again?")]);
  try {
    r.hold = () => works(r.seen.at(-1)); await r.write("hello", { mid: "m-one-00001" }); await r.gate(); await r.write("read in it", { mid: "m-two-00001" }); await r.write("goes after", { mid: "m-three-001", later: true }); r.open(); await r.idle();
    const n = r.asks.length, all = ["hello", "read in it", "goes after"]; assert.deepEqual(r.users(), all);
    for (const [mid, text] of [["m-two-00001", "read in it"], ["m-three-001", "goes after"], ["m-one-00001", "hello"]]) { const q = await r.write(text, { mid }); assert.equal(q.status, 200); assert.ok(q.project && !q.queued, text); await r.idle(); }
    assert.equal(r.asks.length, n, "nothing began again"); assert.deepEqual(r.users(), all);
  } finally { r.stop(); }
});

test("QBC5 more than one message may hold waits: it goes in parts, in order, none left behind", async () => {
  const r = await chat([say("Hello.")]), long = (i) => i + " " + "x".repeat(8000);
  try {
    r.hold = () => works(r.seen.at(-1)); await r.write("hello"); await r.gate(); for (let i = 0; i < 5; i++) assert.equal((await r.write(long(i), { later: true })).queued, true); r.open(); await r.idle();
    assert.deepEqual(r.waits(), []); assert.deepEqual(r.users().slice(1).join("\n\n").split("\n\n").map((x) => x[0]), ["0", "1", "2", "3", "4"]);
  } finally { r.stop(); }
});

test("QBC6 ten sent fast, answers lost and sent again, Stop pressed once: all ten are in the chat, in order, once each", async () => {
  const r = await chat([LOOK, say("Hello.")]), t = (i) => "message " + i + ".", ten = Array.from({ length: 10 }, (_, i) => t(i));
  try {
    r.hold = () => works(r.seen.at(-1)); await r.write("begin", { mid: "m-begin-01" }); await r.gate();
    for (let i = 0; i < 10; i++) { const mid = "m-ten-000" + i, q = await r.write(t(i), { mid }); assert.equal(q.queued, true); if (i % 3 === 0) assert.equal((await r.write(t(i), { mid })).qid, q.qid, "known"); }
    assert.deepEqual(r.waits(), ten);
    assert.equal((await r.json("projects/" + r.id + "/stop", { method: "POST", body: {} })).status, 200); r.open(); await r.idle(); await sleep(200); await r.idle();
    for (let i = 0; i < 10; i++) await r.write(t(i), { mid: "m-ten-000" + i }); await r.idle();
    assert.deepEqual(r.users().slice(1).join("\n\n").split("\n\n"), ten); assert.deepEqual(r.waits(), []); assert.equal(r.meta(r.id).status, "idle");
  } finally { r.stop(); }
});

test("QBC7 a chat archived with messages waiting: they stay in it, none goes out; unarchived, they go first with the next message, in order", async () => {
  const r = await chat([LOOK, say("Hello."), say("Fine.")]);
  try {
    r.hold = () => works(r.seen.at(-1)); await r.write("begin"); await r.gate(); await r.write("first", { later: true }); await r.write("second", { later: true });
    const a = r.json("projects/" + r.id + "/archive", { method: "POST", body: { archived: true } }); await sleep(100); r.open(); assert.equal((await a).status, 200); await sleep(300); await r.until(r.id);
    const n = r.asks.length; await r.json("projects/" + r.id + "/queue", { method: "POST", body: { flush: true } }); await sleep(200);
    assert.deepEqual(r.waits(), ["first", "second"], "kept"); assert.equal(r.asks.length, n, "none went out"); assert.equal(r.events(r.id).filter((e) => e.type === "note" && /^Not sent yet/.test(e.text)).length <= 1, true);
    assert.equal((await r.json("projects/" + r.id + "/archive", { method: "POST", body: { archived: false } })).status, 200);
    assert.equal((await r.write("third", { mid: "m-third-0001" })).status, 200); await r.idle();
    assert.deepEqual(r.users().join("\n\n").split("\n\n"), ["begin", "first", "second", "third"]); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});

test("QBC8 written while the computer wakes up: it is in line at once, with no word of a job that ends, and is read in this turn, once", async () => {
  const r = await chat([LOOK, say("Done.")]);
  try {
    let up = () => {}, asked = 0; const waking = new Promise((f) => { up = f; }); r.before = async () => { asked++; await waking; };
    const first = r.write("look at it", { mid: "m-first-0001" }); for (let i = 0; i < 100 && !asked; i++) await sleep(50); assert.ok(asked); await sleep(200);
    const t = Date.now(), q = await r.write("and say banana", { mid: "m-second-001" }), took = Date.now() - t;
    assert.deepEqual([q.status, q.queued, q.notRead, q.error], [200, true, undefined, undefined], JSON.stringify(q).slice(0, 300)); assert.ok(took < 2500, took + " ms"); assert.deepEqual(r.waits(), ["and say banana"]);
    r.before = null; up(); assert.equal((await first).status, 200); await r.idle();
    assert.match(r.said(1).join("\n") + r.said(0).join("\n"), /and say banana/, "read in the first turn"); once(r.users(), "and say banana"); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});

test("QBC9 the computer never started: what was written meanwhile is not lost, and goes with the next message in its order", async () => {
  const r = await chat([say("Hello."), say("Fine.")]);
  try {
    let up = () => {}, asked = 0; const waking = new Promise((f) => { up = f; }); r.before = async () => { asked++; await waking; };
    const first = r.write("hello", { mid: "m-first-0001" }); for (let i = 0; i < 100 && !asked; i++) await sleep(50); await sleep(200);
    const q = await r.write("the second", { mid: "m-second-001" }); assert.equal(q.queued, true); r.before = null; r.turnSays = [500, { error: "no" }]; up(); assert.equal((await first).status, 502); await sleep(300); assert.deepEqual(r.waits(), ["the second"], "kept");
    r.turnSays = null; assert.equal((await r.write("the third", { mid: "m-third-0001" })).status, 200); await r.idle(); assert.deepEqual(r.users().join("\n\n").split("\n\n"), ["the second", "the third"]); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});
