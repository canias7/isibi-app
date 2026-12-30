// WHAT A PERSON SENDS WHILE A MATE WORKS, ON THE SERVER (2026-12-30): a message that waits never answers a card or a question, is read
// before the Mate goes on, goes in the order it was written, once, and is never left behind. Coder's Worker, the real host and the real
// machine service, with a stand-in model. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say, sleep } from "./fixtures/mate-rig.mjs";
import { changeSchedules } from "../src/gloopy-schedules.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const M = "gloopy-main", CMD = { command: "echo hi > made.txt" };
const works = (q) => (q.tools || []).length > 0;
/** The rig with one Mate; `steps`: the model's answers in order (its checks are always "go on"). */
async function mate(steps, perms = {}) {
  const r = await rig(); await r.json("gloopy"); if (Object.keys(perms).length) await r.perms(perms);
  r.asks = []; r.steps = steps; let i = 0;
  r.answer = (q) => { if (!works(q)) return say('{"decision":"allow","kind":"none","why":""}'); r.asks.push(q); const s = r.steps[Math.min(i++, r.steps.length - 1)]; return typeof s === "function" ? s(q) : s; };
  /** The person's words in the n-th request to the model since its last answer. */
  r.said = (n) => { const m = r.asks.at(n).messages; return m.slice(m.findLastIndex((x) => x.role === "assistant") + 1).filter((x) => x.role === "user").map((x) => String(x.content)); };
  r.users = () => r.events(M).filter((e) => e.type === "user").map((e) => e.text);
  r.waits = () => r.queue(M).map((q) => q.text);
  r.press = (decision = "once", go = {}) => r.json("projects/" + M + "/approve", { method: "POST", body: { id: r.meta(M).pending.id, decision, go } });
  return r;
}
const QUESTION = say("", [call("ask_user", { questions: [{ question: "Which table?", header: "Table", options: [{ label: "Inside" }, { label: "Outside" }] }] }, "u1")]);

test("QB1 written in the instant its job ended on a card or a question: the card stays, the message waits behind it and answers nothing", async () => {
  for (const [last, perms, waiting] of [[say("", [call("bash", CMD, "b1")]), { t_bash: "ask" }, "approval"], [QUESTION, {}, "question"]]) {
    const r = await mate([last, say("Done.")], perms);
    try {
      await r.send(M, "do it"); await sleep(1500); assert.equal(r.meta(M).status, "running", "ended on its computer, not saved yet");
      const q = await r.send(M, "yes", { body: { mid: "m-yes-000001" } });
      assert.deepEqual([q.status, q.queued], [200, true], JSON.stringify(q).slice(0, 300));
      await sleep(600); const m = r.meta(M);
      assert.deepEqual([m.status, m.waiting], ["idle", waiting], "still waiting for the person"); assert.deepEqual(r.waits(), ["yes"]); assert.equal(r.asks.length, 1, "no turn started by it");
    } finally { r.stop(); }
  }
});
const once = (l, x) => assert.equal(l.filter((y) => y === x).length, 1, x + " once in " + JSON.stringify(l));
const idle = async (r) => { for (let i = 0; i < 60; i++) { await r.until(M); if (!r.waits().length || r.meta(M).pending || r.meta(M).waiting) return; await sleep(50); } };
/** The Mate has a card up, with these waiting behind it, written while it still worked. */
async function behindCard(steps, waiting, perms = { t_bash: "ask" }) {
  const r = await mate([say("", [call("bash", CMD, "b1")]), ...steps], perms);
  r.hold = works; await r.send(M, "do it", { body: { mid: "m-first-0001" } }); await r.gate();
  for (const [i, t] of waiting.entries()) { const q = await r.send(M, t, { body: { mid: "m-wait-000" + i } }); assert.equal(q.queued, true); }
  r.open(); await r.until(M); assert.equal(r.meta(M).waiting, "approval"); assert.deepEqual(r.waits(), waiting, "behind the card");
  return r;
}

test("QB2 the card's Yes with a message waiting: the message answers nothing, and the Mate reads it with the Yes, before its next step, once", async () => {
  const r = await behindCard([say("Done.")], ["wait, not that one"]);
  try {
    assert.equal(r.asks.length, 1); const p = await r.press("once"); assert.equal(p.went, true, JSON.stringify(p).slice(0, 300)); await idle(r);
    assert.equal(r.asks.length, 2, "one turn, no other after it");
    assert.match(r.said(1).join("\n"), /Allowed[\s\S]*wait, not that one/, "its first request after the Yes holds both");
    once(r.users(), "wait, not that one"); assert.deepEqual(r.waits(), []); assert.equal(r.meta(M).status, "idle");
  } finally { r.stop(); }
});

test("QB3 the card is over without an answer (its settings changed, or its time was up): what waited behind it goes out, once", async () => {
  for (const how of ["settings", "time", "time, pressed"]) {
    const r = await behindCard([say("Fine.")], ["and be quick"]);
    try {
      const card = r.meta(M).pending;
      if (how === "settings") await r.perms({ t_bash: "allow" });
      else { await r.bucket.put("coder/u1/" + M + "/meta.json", JSON.stringify({ ...r.meta(M), pending: { ...card, expires: Date.now() - 1000 } })); if (how === "time") await r.state(M); else assert.equal((await r.press("once")).expired, true); }
      await idle(r);
      assert.deepEqual(r.waits(), [], how); once(r.users(), "and be quick"); assert.equal(r.asks.length, 2);
      assert.ok(r.events(M).some((e) => e.type === "expired" && e.id === card.id), "the card says it is over");
    } finally { r.stop(); }
  }
});

test("QB4 a new message over the card, with an older one behind it: both go together, in the order they were written", async () => {
  const r = await behindCard([say("Fine.")], ["the older one"]);
  try {
    const q = await r.send(M, "the newer one", { body: { mid: "m-newer-0001" } }); assert.deepEqual([q.status, q.reload], [200, true], JSON.stringify(q).slice(0, 300)); await idle(r);
    assert.deepEqual(r.users(), ["do it", "the older one\n\nthe newer one"]); assert.deepEqual(r.waits(), []); assert.equal(r.asks.length, 2); assert.equal(r.meta(M).pending, null);
  } finally { r.stop(); }
});

test("QB5 a command in the line never holds up what waits behind it, done or not", async () => {
  for (const sum of ["They said hello.", ""]) {
    const r = await mate([say("Hello."), say("Yes.")]); r.deps.summarize = async () => sum;
    try {
      r.hold = works; await r.send(M, "hello"); await r.gate(); await r.send(M, "/compact"); await r.send(M, "and now this"); r.open(); await idle(r);
      assert.deepEqual(r.waits(), [], sum ? "summarized" : "not summarized"); assert.deepEqual(r.users(), ["hello", "and now this"]); assert.equal(r.asks.length, 2);
      assert.ok(r.events(M).some((e) => e.type === "note" && (sum ? /Compacted/ : /summary could not be made/).test(e.text)));
    } finally { r.stop(); }
  }
});

test("QB6 taken back at the very moment it goes out: it is in the chat, and not in the box too", async () => {
  const r = await mate([say("Hello."), say("Yes.")]); let go; const gate = new Promise((ok) => { go = ok; });
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate(); const q = await r.send(M, "later on", { body: { later: true } });
    let there = false; r.before = async (p) => { if (/\/turn$/.test(p)) { there = true; await gate; } };
    r.open(); const looks = r.until(M); for (let i = 0; i < 300 && !there; i++) await sleep(20); assert.ok(there, "it is on its way");
    const back = await r.json("projects/" + M + "/queue", { method: "POST", body: { remove: q.qid } });
    go(); await looks; await idle(r);
    assert.deepEqual([back.status, back.read, back.text], [409, true, undefined], JSON.stringify(back).slice(0, 200)); once(r.users(), "later on"); assert.deepEqual(r.waits(), []);
    const again = await r.json("projects/" + M + "/queue", { method: "POST", body: { remove: q.qid } }); assert.equal(again.status, 409); assert.doesNotMatch(again.error, /Coder/);
  } finally { go(); r.stop(); }
});

test("QB7 the same message sent again after its answer was lost: known when it was read in the turn, went out next, or began a turn before", async () => {
  const r = await mate([say("", [call("bash", { command: "ls" }, "b1")]), say("Hello."), say("Yes."), say("Again?")]);
  const count = () => r.asks.length;
  try {
    r.hold = works; await r.send(M, "hello", { body: { mid: "m-one-00001" } }); await r.gate();
    await r.send(M, "read in it", { body: { mid: "m-two-00001" } }); await r.send(M, "goes after", { body: { mid: "m-three-001", later: true } }); r.open(); await idle(r);
    const n = count(); assert.deepEqual(r.users(), ["hello", "read in it", "goes after"]);
    for (const [mid, text] of [["m-two-00001", "read in it"], ["m-three-001", "goes after"], ["m-one-00001", "hello"]]) { const q = await r.send(M, text, { body: { mid } }); assert.equal(q.status, 200); assert.ok(q.project && !q.queued, text); await idle(r); }
    assert.equal(count(), n, "nothing began again"); assert.deepEqual(r.users(), ["hello", "read in it", "goes after"]);
    await r.send(M, "hello", { body: { mid: "m-four-0001" } }); await idle(r); assert.equal(count(), n + 1, "the same words sent anew are a new message");
  } finally { r.stop(); }
});

test("QB8 two sent at the same instant to a Mate that is free: both are read, neither is lost", async () => {
  const r = await mate([say("Hello.")]);
  try {
    const both = await Promise.all([r.send(M, "first", { body: { mid: "m-a-000001" } }), r.send(M, "second", { body: { mid: "m-b-000001" } })]);
    assert.deepEqual(both.map((x) => x.status), [200, 200], JSON.stringify(both).slice(0, 400)); await idle(r);
    const said = r.users().join("\n\n").split("\n\n").sort(); assert.deepEqual(said, ["first", "second"]); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});

test("QB9 what nobody typed (a group, another Mate, Coder, the phone) never joins the line as the person's words: it is tried again later", async () => {
  const r = await mate([say("Hello.")]);
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate();
    for (const from of [{ fromMate: { id: "gloopy-x", name: "Rosa", root: "r" } }, { fromGroup: { id: "group-000000000001", name: "Trip", mid: "t1" } }, { fromCoder: { title: "x", state: "done" } }, { fromPhone: { words: "x" } }]) {
      const q = await r.send(M, "from elsewhere", { body: { mid: "x-" + Object.keys(from)[0], ...from } }); assert.deepEqual([q.status, q.waiting, q.queued], [503, true, undefined], Object.keys(from)[0]);
    }
    assert.deepEqual(r.waits(), []); r.open(); await idle(r); assert.deepEqual(r.users(), ["hello"]);
  } finally { r.stop(); }
});

test("QB10 a task is due while what the person wrote waits behind a card left open: theirs goes first, then the task", async () => {
  const r = await behindCard([say("Fine."), say("The news.")], ["mine first"]);
  try {
    await r.bucket.put("coder/u1/" + M + "/meta.json", JSON.stringify({ ...r.meta(M), pending: { ...r.meta(M).pending, at: Date.now() - 40 * 60_000 } }));
    await changeSchedules(r.bucket, "u1", "me@x.y", (d) => { d.items.push(r.schedule("u1")); }); await r.tick(); await r.settle(); for (let i = 0; i < 5; i++) { await r.tick(); await r.settle(); }
    assert.equal(r.asks.length, 3); assert.match(r.said(1).at(-1), /mine first$/); assert.match(r.said(2).at(-1), /Read the news/);
    assert.deepEqual(r.waits(), []); once(r.users(), "mine first");
  } finally { r.stop(); }
});

test("QB11 the person's own commands while the Mate works are done at once, and never reach the AI as words", async () => {
  const r = await mate([say("Hello.")]);
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate();
    for (const c of ["/pause", "/schedules", "/signins", "/resume"]) { const q = await r.send(M, c); assert.deepEqual([q.status, q.handled, q.queued], [200, true, undefined], c); }
    assert.equal(r.meta(M).status, "running", "it goes on"); r.open(); await idle(r);
    assert.deepEqual(r.users(), ["hello"]); assert.deepEqual(r.waits(), []); assert.equal(r.asks.length, 1); assert.ok(r.events(M).some((e) => /Paused Mate's background work/.test(e.text || "")), "said in the chat");
  } finally { r.stop(); }
});

test("QB12 more than one message may hold waits: it goes in parts, in order, none left behind", async () => {
  const r = await mate([say("Hello.")]), long = (i) => i + " " + "x".repeat(8000);
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate(); for (let i = 0; i < 5; i++) assert.equal((await r.send(M, long(i), { body: { later: true } })).queued, true); r.open(); await idle(r);
    assert.deepEqual(r.waits(), []); assert.deepEqual(r.users().slice(1).join("\n\n").split("\n\n").map((x) => x[0]), ["0", "1", "2", "3", "4"]); assert.ok(r.users().every((x) => x.length <= 20_000));
  } finally { r.stop(); }
});

test("QB13 a comment on its page that waits is a turn of its own, never one text with what the person wrote", async () => {
  const r = await mate([say("Hello.")]), comment = '[Page comment sent to you] page "Trip"\n<page-comment>\nlovely\n</page-comment>';
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate(); await r.send(M, comment, { body: { later: true } }); await r.send(M, "my own words", { body: { later: true } }); r.open(); await idle(r);
    assert.deepEqual(r.waits(), []); assert.equal(r.asks.length, 3); assert.match(r.said(1).join("\n"), /page-comment/); assert.doesNotMatch(r.said(1).join("\n"), /my own words/); assert.match(r.said(2).join("\n"), /my own words/);
  } finally { r.stop(); }
});

test("QB14 ten sent fast, answers lost and sent again, Stop pressed once: all ten are in the chat, in order, once each", async () => {
  const r = await mate([say("", [call("bash", { command: "ls" }, "b1")]), say("Hello.")]), t = (i) => "message " + i + ".";
  try {
    r.hold = works; await r.send(M, "begin", { body: { mid: "m-begin-01" } }); await r.gate();
    for (let i = 0; i < 10; i++) { const body = { mid: "m-ten-000" + i }; const q = await r.send(M, t(i), { body }); assert.equal(q.queued, true); if (i % 3 === 0) { const again = await r.send(M, t(i), { body }); assert.equal(again.qid, q.qid, "known"); } }
    assert.deepEqual(r.waits(), Array.from({ length: 10 }, (_, i) => t(i)));
    assert.equal((await r.json("projects/" + M + "/stop", { method: "POST", body: {} })).status, 200); r.open(); await idle(r); await sleep(200); await idle(r);
    for (let i = 0; i < 10; i++) await r.send(M, t(i), { body: { mid: "m-ten-000" + i } }); await idle(r);
    const got = r.users().slice(1).join("\n\n").split("\n\n"); assert.deepEqual(got, Array.from({ length: 10 }, (_, i) => t(i))); assert.deepEqual(r.waits(), []); assert.equal(r.meta(M).status, "idle");
  } finally { r.stop(); }
});

test("QB15 its computer stops in the middle: what was sent meanwhile goes next, in order, once each", async () => {
  const r = await mate([say("", [call("bash", { command: "ls" }, "b1")]), say("Hello."), say("Fine.")]);
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate(); await r.send(M, "read in it"); r.open();
    r.hold = (q) => works(q) && r.asks.length >= 1; await r.gate(); await r.send(M, "not read yet"); await sleep(1500); assert.deepEqual(r.waits(), ["read in it", "not read yet"]);
    await r.crash(); await idle(r); await sleep(300); await idle(r);
    // (What the lost job had read is known only where its steps were saved as it went: batch-21-lost-jobs. Here none were, so it goes again.)
    assert.deepEqual(r.users().join("\n\n").split("\n\n"), ["hello", "read in it", "not read yet"]); assert.deepEqual(r.waits(), []); assert.equal(r.meta(M).status, "idle");
  } finally { r.stop(); }
});

test("QB16 a start cut off half-way with its server: what it carried still waits, is not said to be lost, and goes out", async () => {
  const r = await mate([say("Hello.")]);
  try {
    await r.json("gloopy"); const old = Date.now() - 7 * 60_000, line = [{ qid: "qaaaaaaaaa", text: "one", at: old, mid: "m-one-00001", going: old }, { qid: "qbbbbbbbbb", text: "two", at: old, going: old }];
    await r.bucket.put("coder/u1/" + M + "/queue.json", JSON.stringify(line));
    await r.bucket.put("coder/u1/" + M + "/meta.json", JSON.stringify({ ...r.meta(M), status: "running", at: old, starting: { id: "t1", mid: "qsm" + "one00001qbbbbbbbbb", turn: 0, was: "idle", at: old, said: "one two", text: "one\n\ntwo" } }));
    await r.state(M); await idle(r);
    assert.deepEqual(r.users(), ["one\n\ntwo"]); assert.deepEqual(r.waits(), []); assert.equal(r.events(M).filter((e) => e.type === "error").length, 0);
  } finally { r.stop(); }
});

test("QB17 ten sent fast in a group while a Mate speaks, some twice: all ten are in it, in order, once each, and are read as the person's own", async () => {
  const r = await mate([say("Hello.")]), ten = Array.from({ length: 10 }, (_, i) => "message " + i + ".");
  try {
    const ids = []; for (const name of ["Rosa", "Ben"]) ids.push((await r.json("gloopy/chats", { method: "POST", body: { name } })).project.id);
    const at = "gloopy/groups/" + (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: ids } })).group.id, write = (text, mid) => r.json(at + "/message", { method: "POST", body: { text, mid } });
    r.hold = works; await write("@Rosa begin", "g-begin-001"); await r.gate();
    for (const [i, t] of ten.entries()) { assert.equal((await write(t, "g-ten-0000" + i)).status, 200); if (i % 3 === 0) await write(t, "g-ten-0000" + i); }
    r.open(); let g; for (let i = 0; i < 100; i++) { await r.settle(); g = (await r.json(at)).group; if (!g.now && !g.queue.length) break; }
    assert.deepEqual(g.events.filter((e) => e.type === "user").map((e) => e.text), ["@Rosa begin", ...ten]);
    const read = r.asks.flatMap((q, i) => [...r.said(i).join("\n").matchAll(/<owner>\n([\s\S]*?)\n<\/owner>/g)].map((m) => m[1])); assert.deepEqual(read, ["@Rosa begin", ...ten]);
    for (const id of ids) assert.deepEqual(r.queue(id), []);
  } finally { r.stop(); }
});

test("QB18 what waits can't go out (the plan is used up): it stays in line, the chat says why, once, and it goes with the next message", async () => {
  const { account } = await import("../src/plan-ledger.mjs"), { monthOf } = await import("../src/plan-config.mjs"), { planSpace, member, KEYS } = await import("./plan-fakes.mjs");
  const r = await mate([say("Hello."), say("Fine.")]);
  try {
    Object.assign(r.env, { CODER_PLANS: "on", PLAN_ACCOUNT: planSpace(), XAI_API_KEY: "k", ...KEYS, CODER_USERS: "everyone" }); await member(r.env);
    r.hold = works; await r.send(M, "hello"); await r.gate(); assert.equal((await r.send(M, "and this")).queued, true);
    await account(r.env, "u1", "open", { id: "all", est: 1 }); await account(r.env, "u1", "close", { id: "all", ticks: monthOf("pro") });
    r.open(); await r.until(M); await r.json("projects/" + M + "/queue", { method: "POST", body: { flush: true } }); await r.state(M);
    const said = () => r.events(M).filter((e) => e.type === "note" && /Your message waits here/.test(e.text)).map((e) => e.text);
    assert.deepEqual(r.waits(), ["and this"]); assert.equal(said().length, 1, JSON.stringify(r.events(M).slice(-4)).slice(0, 500)); assert.match(said()[0], /used all of this month's plan/); assert.equal(r.asks.length, 1);
    r.env.PLAN_ACCOUNT = planSpace(); await member(r.env); await r.send(M, "hello again"); await idle(r);
    assert.deepEqual(r.users(), ["hello", "and this\n\nhello again"]); assert.deepEqual(r.waits(), []); assert.equal(said().length, 1);
  } finally { r.stop(); }
});

test("QB19 the same words written twice both count; nothing but spaces is nothing; a full line says so and keeps what it has, in order", async () => {
  const r = await mate([say("Hello."), say("Fine.")]);
  try {
    r.hold = works; await r.send(M, "hello"); await r.gate();
    for (const mid of ["m-again-0001", "m-again-0002"]) assert.equal((await r.send(M, "more", { body: { mid } })).queued, true);
    assert.deepEqual(r.waits(), ["more", "more"]); for (const t of ["", "  \n ", "\u200b".trim()]) if (!t.trim()) assert.equal((await r.send(M, t)).status, 400);
    let last = null; for (let i = 2; i < 60; i++) { last = await r.send(M, "line " + i, { body: { mid: "m-full-" + String(i).padStart(4, "0") } }); if (last.status !== 200) break; }
    assert.equal(last.status, 429); assert.match(last.error, /messages are already waiting for Mate/); const had = r.waits(); assert.equal(had.length, 20);
    r.open(); await idle(r); assert.deepEqual(r.users().join("\n\n").split("\n\n"), ["hello", ...had]); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});

test("QB20 a Mate deleted with messages waiting: nothing of them is left or sent; renamed, they still wait", async () => {
  const r = await mate([say("Hello."), say("Fine.")]);
  try {
    const { project } = await r.json("gloopy/chats", { method: "POST", body: { name: "Rosa" } }), id = project.id;
    r.hold = works; await r.send(id, "hello"); await r.gate(); await r.send(id, "one more", { body: { mid: "m-gone-00001" } });
    assert.equal((await r.json("gloopy/chats/" + id, { method: "POST", body: { name: "Rosie" } })).status, 200); assert.deepEqual([r.meta(id).name, r.queue(id).map((q) => q.text)], ["Rosie", ["one more"]], "renamed: they still wait");
    assert.equal((await r.json("projects/" + id, { method: "DELETE" })).status, 200); r.open(); for (let i = 0; i < 5; i++) { await r.settle(); await r.tick(); await sleep(100); }
    assert.equal(r.asks.length, 1, "nothing sent"); assert.deepEqual([...r.bucket.m.keys()].filter((k) => k.startsWith("coder/u1/" + id + "/") && /queue|mids/.test(k)), []);
    assert.equal((await r.send(id, "are you there?")).status, 404);
  } finally { r.stop(); }
});

test("QB21 asked from Messages while older words still wait in that Mate's own chat: they go first, and the question is a turn of its own", async () => {
  const { sendAsk } = await import("../src/messages-ai.mjs"), { handleCoder } = await import("../src/coder-routes.mjs");
  const r = await mate([say("Fine."), say("Four.")]);
  try {
    await r.bucket.put("coder/u1/" + M + "/queue.json", JSON.stringify([{ qid: "qolder00001", text: "older words", at: Date.now() }]));
    const who = { id: "u1", email: "me@x.y" }, ask = () => sendAsk(r.bucket, (q, u) => handleCoder(q, r.env, {}, { ...r.deps, user: u }), who, { ai: M, text: "What is two and two?", mid: "m-ask-000001", files: [] });
    let a = await ask(); assert.deepEqual(a, { wait: true }); await idle(r); assert.deepEqual(r.waits(), []);
    a = await ask(); assert.ok(a.turn >= 2, JSON.stringify(a)); await idle(r); assert.deepEqual(r.users(), ["older words", "What is two and two?"]);
  } finally { r.stop(); }
});

test("QB22 written in the group while a Mate works there: it reads it before its next step, as the person's own words; the group shows it once and answers it once", async () => {
  const r = await mate([say("", [call("bash", { command: "ls" }, "b1")]), say("Stopped."), say("Which one, then?")]);
  try {
    const ids = []; for (const name of ["Rosa", "Ben"]) ids.push((await r.json("gloopy/chats", { method: "POST", body: { name } })).project.id);
    const at = "gloopy/groups/" + (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: ids } })).group.id, write = (text, mid) => r.json(at + "/message", { method: "POST", body: { text, mid } });
    r.hold = works; await write("@Rosa book the first one", "g-book-0001"); await r.gate(); await write("wait, not that one", "g-wait-0001"); await write("wait, not that one", "g-wait-0001"); r.open();
    let g; for (let i = 0; i < 100; i++) { await r.settle(); g = (await r.json(at)).group; if (!g.now && !g.queue.length) break; }
    const said = r.said(1).join("\n"); assert.match(said, /^\(In the group “Trip”, while you work, the owner just wrote:\n<owner>\nwait, not that one\n<\/owner>/m); assert.equal(said.split("wait, not that one").length, 2, "once");
    assert.deepEqual(g.events.filter((e) => e.type === "user").map((e) => e.text), ["@Rosa book the first one", "wait, not that one"]); assert.deepEqual(g.events.filter((e) => e.type === "said").map((e) => e.text), ["Stopped.", "Which one, then?"]);
    assert.equal(r.asks.length, 3); for (const id of ids) { assert.deepEqual(r.queue(id), []); assert.equal(r.events(id).filter((e) => e.type === "user" && /^wait/.test(e.text)).length, 0, "no message of that chat"); }
  } finally { r.stop(); }
});

test("QB23 No with a note on the card, another message waiting: the Mate reads both in one turn, the note with the card, the message after it, once", async () => {
  const r = await behindCard([say("OK.")], ["and tell me when it's done"]);
  try {
    const p = await r.json("projects/" + M + "/approve", { method: "POST", body: { id: r.meta(M).pending.id, decision: "deny", note: "use the other folder", go: { note: "use the other folder" } } }); assert.equal(p.status, 200, JSON.stringify(p).slice(0, 300)); await idle(r);
    assert.equal(r.asks.length, 2, "one turn"); assert.match(r.said(1).join("\n"), /use the other folder[\s\S]*and tell me when it's done/); once(r.users(), "and tell me when it's done"); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});

test("QB24 written while a Mate works on something that began by itself: the count of what it may ask of Coder begins again there", async () => {
  const r = await mate([say("One."), say("Two.")]);
  try {
    await r.send(M, "first", { body: { mid: "m-count-0001" } }); await r.until(M); r.hold = works; await r.send(M, "again", { body: { mid: "m-count-0002" } }); await r.gate();
    // (As in a turn that news from Coder began: what counts is still the person's message before it.)
    const key = "coder/" + [...r.bucket.m.keys()].find((k) => k.endsWith("/" + M + "/meta.json")).split("/")[1] + "/" + M + "/meta.json", turn = r.meta(M).turn; await r.bucket.put(key, JSON.stringify({ ...r.meta(M), chainFrom: turn - 1 }));
    assert.equal((await r.send(M, "and this", { body: { mid: "m-count-0003" } })).queued, true); assert.equal(r.meta(M).chainFrom, turn, "from the turn that reads it");
    r.open(); await idle(r); once(r.users(), "and this");
  } finally { r.stop(); }
});

test("QB25 written while a Mate's computer wakes up: in line at once, with no word of a job that ends, and read in this turn, once", async () => {
  const r = await mate([say("", [call("bash", { command: "ls", description: "Looks" }, "b1")]), say("Done.")]);
  try {
    let up = () => {}, asked = 0; const waking = new Promise((f) => { up = f; }); r.before = async () => { asked++; await waking; };
    const first = r.send(M, "look at it", { body: { mid: "m-first-0001" } }); for (let i = 0; i < 100 && !asked; i++) await sleep(50); assert.ok(asked); await sleep(200);
    const t = Date.now(), q = await r.send(M, "and say banana", { body: { mid: "m-second-001" } }), took = Date.now() - t;
    assert.deepEqual([q.status, q.queued, q.notRead, q.error], [200, true, undefined, undefined], JSON.stringify(q).slice(0, 300)); assert.ok(took < 2500, took + " ms");
    r.before = null; up(); assert.equal((await first).status, 200); await idle(r);
    assert.equal(r.asks.length, 2, "one turn"); assert.match(r.said(1).join("\n") + r.said(0).join("\n"), /and say banana/); once(r.users(), "and say banana"); assert.deepEqual(r.waits(), []);
  } finally { r.stop(); }
});
