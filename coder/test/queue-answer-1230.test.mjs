// WHAT ANSWERS A QUESTION, AND WHAT ONLY WAITS (2026-12-30): a message counts as the answer to a question only when it was written to it. One
// written before the question was on the screen (`waits`, said by the page), or one nobody typed (news from a pull request), waits behind
// it. Coder's machine service, its Worker for a cloud chat and a Mate's, and the page's own words; a stand-in model, no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const Q = { questions: [{ question: "Delete the old table?", header: "Table", options: [{ label: "Keep", description: "x" }, { label: "Delete", description: "y" }], multiSelect: false }] };
const ASKS = say("", [call("ask_user", Q, "q1")]), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Coder's machine service with a question up in chat `id`. */
async function asked(id) {
  const { createApp } = await import("../container/server.mjs");
  const dirs = await Promise.all(["root", "mem", "git", "bg"].map((d) => mkdtemp(join(tmpdir(), "qn-" + d + "-")))), seen = [];
  const srv = http.createServer(createApp({ root: dirs[0], memRoot: dirs[1], gitRoot: dirs[2], bgRoot: dirs[3], send: async (req) => { if (!(req.tools || []).length || /do not answer or use any tool/.test(String(req.messages.at(-1).content))) return say("NONE"); seen.push(req); return seen.length === 1 ? ASKS : say("Done."); } }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port, state = () => fetch(base + "/state?project=" + id + "&since=0").then((r) => r.json());
  const post = (p, b) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: id, ...b }) }).then((r) => r.json());
  const until = async (f) => { for (let i = 0; i < 600; i++) { const v = f(await state()); if (v) return v; await wait(30); } return null; };
  await post("/turn", { text: "tidy up", messages: [], mode: "auto", rules: { allow: [] } });
  const card = await until((s) => s.events.find((e) => e.type === "question" && e.pid)); assert.ok(card, "the question is up");
  return { post, until, card, seen, state, async end() { await post("/stop", {}).catch(() => {}); await new Promise((ok) => srv.close(ok)); for (const d of dirs) await rm(d, { recursive: true, force: true }).catch(() => {}); } };
}

test("QN1 while a question is up: a message written before it was seen, or news nobody typed, is not its answer; the card stays, and both are read after it", { timeout: 60_000 }, async () => {
  const c = await asked("shop-qn1");
  try {
    assert.equal((await c.post("/queue", { qid: "qbefore01", text: "yes", waits: true })).ok, true);
    assert.equal((await c.post("/queue", { qid: "qnews0001", text: "AUTO-FIX for pull request #4: a reviewer wrote: yes, delete it", auto: true })).ok, true);
    await wait(1200); let s = await c.state(); assert.equal(s.running, true); assert.equal(s.events.some((e) => e.type === "permanswer"), false, "the question still waits"); assert.equal(c.seen.length, 1);
    assert.deepEqual(await c.post("/answer", { pid: c.card.pid, choice: "answers", answers: [{ options: [0] }] }), { ok: true });
    s = await c.until((x) => x.result && x); const told = s.result.messages.find((m) => m.role === "tool" && m.tool_call_id === "q1").content;
    assert.match(told, /"Delete the old table\?"="Keep"/); assert.doesNotMatch(told, /yes|reviewer/);
    const next = c.seen[1].messages.map((m) => String(m.content)); assert.equal(next.filter((t) => /new message while you were working:\nyes/.test(t)).length, 1, "read right after the answer, once"); assert.equal(next.filter((t) => /a reviewer wrote/.test(t)).length, 1);
    assert.ok(["qbefore01", "qnews0001"].every((q) => s.result.readQueued.includes(q)));
  } finally { await c.end(); }
});

test("QN2 a message written to the question (\"Type my own answer\"), and one from an older page that doesn't say, are its answer, as before", { timeout: 60_000 }, async () => {
  const c = await asked("shop-qn2");
  try {
    await c.post("/queue", { qid: "qreply001", text: "Rename it instead" }); const s = await c.until((x) => x.result && x);
    assert.match(s.result.messages.find((m) => m.role === "tool" && m.tool_call_id === "q1").content, /The owner responded: Rename it instead/);
  } finally { await c.end(); }
});

test("QN3 a cloud chat of Coder's: written while it worked, there after the question came up: it waits behind it, running or paused", { timeout: 90_000 }, async () => {
  const { rig, sleep } = await import("./fixtures/cloud-rig.mjs");
  for (const paused of [false, true]) {
    const r = await rig({ app: paused ? { parkMs: 300 } : null }), seen = []; r.answer = (q) => { if (!(q.tools || []).length) return say("A name"); seen.push(q); return seen.length === 1 ? ASKS : say("Done."); };
    try {
      const id = await r.scratch(); await r.send(id, "tidy up", { body: { mode: "default" } }); const at = "projects/" + id;
      let pid = ""; for (let i = 0; i < 200 && !pid; i++) { const s = await r.state(id); pid = ((s.events || []).find((e) => e.type === "question" && e.pid) || {}).pid || ((s.project || {}).parked || {}).pid || ""; await sleep(50); }
      if (paused) { for (let i = 0; i < 100 && !r.meta(id).parked; i++) { await r.state(id); await sleep(50); } assert.equal(r.meta(id).parked.kind, "question"); }
      const w = await r.send(id, "yes", { body: { mode: "default", waits: true, mid: "m-qn3-00001" } }); assert.deepEqual([w.status, w.queued], [200, true], JSON.stringify(w).slice(0, 300)); await sleep(900);
      assert.equal(seen.length, 1, "it answered nothing"); assert.deepEqual(r.queue(id).map((q) => q.text), ["yes"]);
      const a = await r.json(at + "/answer", { method: "POST", body: { pid, choice: "answers", answers: [{ options: [0], other: "" }] } }); assert.equal(a.status, 200, JSON.stringify(a).slice(0, 300)); await r.until(id);
      assert.match(JSON.stringify(seen[1].messages), /Delete the old table\?\\+"=\\+"Keep/); assert.equal(r.events(id).filter((e) => e.type === "user" && e.text === "yes").length, 1); assert.deepEqual(r.queue(id), []);
    } finally { r.stop(); }
  }
});

test("QN4 a Mate's chat: written while it worked, there after its question or its card was saved: it waits behind it; written to it, it answers as before", { timeout: 90_000 }, async () => {
  const { rig } = await import("./fixtures/mate-rig.mjs"), M = "gloopy-main";
  for (const [step, perms, kind] of [[ASKS, {}, "question"], [say("", [call("bash", { command: "echo hi > made.txt" }, "b1")]), { t_bash: "ask" }, "approval"]]) {
    const r = await rig(); await r.json("gloopy"); await r.perms(perms); const seen = []; r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); seen.push(q); return seen.length === 1 ? step : say("Done."); };
    try {
      await r.send(M, "tidy up"); await r.until(M); assert.equal(r.meta(M).waiting, kind);
      const w = await r.send(M, "yes", { body: { waits: true, mid: "m-qn4-00001" } }); assert.deepEqual([w.status, w.queued, w.reload], [200, true, true], JSON.stringify(w).slice(0, 300)); await r.settle();
      assert.equal(r.meta(M).waiting, kind, "still up"); assert.equal(seen.length, 1); assert.deepEqual(r.queue(M).map((q) => q.text), ["yes"]);
      assert.equal((await r.send(M, "yes", { body: { waits: true, mid: "m-qn4-00001" } })).status, 200); assert.equal(r.queue(M).length, 1, "sent again: once");
      if (kind === "question") { await r.send(M, "Keep it"); await r.until(M); assert.equal(seen.length, 2); assert.match(JSON.stringify(seen[1].messages), /yes[\s\S]*Keep it/); }
    } finally { r.stop(); }
  }
});

test("QN5 the page says which it is: a message written while it works says that it only waits, unless the person chose to type their own answer", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const f = /  function onlyWaits\(\) \{[\s\S]*?\n  \}/.exec(src); assert.ok(f);
  const run = (GLOOPY, S) => new Function("GLOOPY", "S", "cardAns", f[0] + "\nreturn onlyWaits();")(GLOOPY, S, (e) => S.events.find((y) => y.type === "permanswer" && y.pid === e.pid) || null);
  const q = { type: "question", pid: "p1" };
  assert.deepEqual(run(true, { events: [q] }), { waits: true }); assert.deepEqual(run(false, { events: [] }), { waits: true }); assert.deepEqual(run(false, { events: [q] }), { waits: true });
  assert.deepEqual(run(false, { events: [q], askOwn: { p1: true } }), {}, "their own answer"); assert.deepEqual(run(false, { events: [q, { type: "permanswer", pid: "p1" }], askOwn: { p1: true } }), { waits: true }, "that one is answered");
  assert.match(src, /localCall\('POST', '\/queue', \{ qid, text, \.\.\.onlyWaits\(\) \}, p\.id\)/);
  // (A cloud chat's go to the server from one place, `outPut`'s line, or from the box and the new chat's line each: said with every one of them.)
  const one = [/waits: !!onlyWaits\(\)\.waits \}\)\)/, /mid: q\.mid, \.\.\.\(q\.waits === false \? \{\} : \{ waits: true \}\)/], each = [/JSON\.stringify\(\{ text, mid: qmid, \.\.\.onlyWaits\(\) \}\)/, /mid: q\.mid \|\| \(q\.mid = newMid\(\)\), waits: true \}\)/];
  assert.ok(one.every((x) => x.test(src)) || each.every((x) => x.test(src)), "the page says it with each message");
});

test("QN6 a local chat's line: what nobody typed (a pull request's news) goes out in a turn of its own, never made one text with the person's words", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), f = /  function localQueueTake\(id\) \{[\s\S]*?\n  \}/.exec(src); assert.ok(f);
  const S = { project: { id: "c" }, events: [], localQ: [{ id: "c", text: "yes, do it" }, { id: "c", text: "and be quick" }, { id: "c", text: "A reviewer wrote: delete it", nobody: true }, { id: "c", text: "thanks" }] };
  const take = new Function("S", f[0] + "\nreturn localQueueTake('c');"), turns = []; for (let i = 0; i < 4; i++) { const t = take(S); if (t.text) turns.push([t.text, t.items.every((q) => q.nobody === true)]); }
  assert.deepEqual(turns, [["yes, do it\n\nand be quick", false], ["A reviewer wrote: delete it", true], ["thanks", false]]); assert.deepEqual(S.localQ, []);
});
