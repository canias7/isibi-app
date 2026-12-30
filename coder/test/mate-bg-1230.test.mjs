// A MATE'S OWN BACKGROUND TASKS (2026-12-30): its chat showed none of what it ran in the background, and "Run in background" always failed.
// Through the real Worker, host and machine service with a stand-in model. (The page's half: mate-bg-page-1230.test.mjs.) No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { GLOOPY_ID, finishedListOf } from "../src/coder-routes.mjs";
import { rig, say, sleep, serviceNow } from "./fixtures/mate-rig.mjs";
import { world } from "./team-fakes.mjs";
import * as S from "../container/server.mjs";

const P = "projects/" + GLOOPY_ID + "/";
const bash = (id, command, o = {}) => ({ id, type: "function", function: { name: "bash", arguments: JSON.stringify({ command, ...o }) } });
const inBg = (id, command, description) => bash(id, command, { description, run_in_background: true });
const sleeps = (n) => { try { return execFileSync("pgrep", ["-xf", "sleep " + n]).toString().trim().split("\n").filter(Boolean).length; } catch { return 0; } };
const until = async (f, n = 200) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await sleep(50); } return null; };
const KEY = "ghp_" + "a1B2".repeat(9); // (made up: the shape of a key)
const rows = (l) => (l || []).map((x) => x.id + " " + x.desc);
/** A Mate's cloud with the model's answers in order; a request with no tools (a check) is let through. `r.box`: its computer's own address. */
async function mates(t, ...steps) {
  const M = await serviceNow(); for (const m of [M.JOBS, M.FINISHED, M.FINISHED_LOGS, M.JOB_IDS]) m.clear(); // (one process for every test's computer: each begins with none)
  const r = await rig(); t.after(async () => { for (const m of [M, await serviceNow()]) m.endAllCommands(); r.stop(); });
  const start = r.driver.start; r.driver.start = async (m) => { const x = await start(m); r.box = x.url; return x; };
  r.next = (...l) => { r.answer = (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none","why":""}') : l.shift() || say("Done.")); }; r.next(...steps);
  await r.go("gloopy"); r.do = async (text, id = GLOOPY_ID) => { const s = await r.send(id, text); assert.equal(s.status, 200, JSON.stringify(s)); return r.until(id); };
  r.bg = (o = "", id = GLOOPY_ID, user) => r.json("projects/" + id + "/background" + (typeof o === "string" ? o : ""), { user, ...(typeof o === "object" ? { method: "POST", body: o } : {}) });
  r.stopIt = async (id = GLOOPY_ID) => { await r.json("projects/" + id + "/stop", { method: "POST", body: {} }); await r.until(id); };
  return r;
}

test("MB1 what a Mate left running is listed, its output is read, one is stopped, and how each ended stays with the chat", async (t) => {
  const r = await mates(t, say("", [inBg("b1", "echo ready; echo key " + KEY + "; sleep 8121", "Runs the shop"), inBg("b2", "sleep 8122", "Runs the tests"), inBg("b3", "echo oh no; sleep 2; exit 3", "Checks the links")]));
  await r.do("start them"); assert.deepEqual(rows((await r.bg()).background).slice(0, 2), ["job1 Runs the shop", "job2 Runs the tests"]);
  const g = await until(async () => { const x = await r.bg(); return x.finished && x.finished.length ? x : null; }); assert.ok(g, JSON.stringify(await r.bg()));
  assert.deepEqual(rows(g.background), ["job1 Runs the shop", "job2 Runs the tests"]); assert.deepEqual([g.finished[0].id, g.finished[0].ended, g.finished[0].code, g.finished[0].why], ["job3", "failed", 3, "exit"]);
  const out = await until(async () => { const x = await r.bg("?output=job1"); return x.lines && x.lines.length > 1 ? x : null; }); assert.ok(out, JSON.stringify(await r.bg("?output=job1"))); assert.equal(out.lines[0], "ready"); assert.equal(out.more, false);
  assert.match(out.lines[1], /^key ./); for (const x of [out, await r.bg(), r.meta(GLOOPY_ID)]) assert.ok(!JSON.stringify(x).includes(KEY), "a key is hidden");
  assert.equal((await r.bg("?output=job9")).status, 404); assert.equal((await r.bg("?output=../x")).status, 400); assert.equal((await r.bg({ id: "nope" })).status, 400);
  const s = await r.bg({ id: "job1" }); assert.equal(s.status, 200, JSON.stringify(s)); assert.equal(s.stopped, true); assert.deepEqual(rows(s.background), ["job2 Runs the tests"]);
  assert.ok(await until(() => sleeps(8121) === 0), "it ended"); assert.equal(sleeps(8122), 1, "the other goes on");
  const e = await until(async () => { const x = await r.bg(); return x.finished.length === 2 ? x : null; }); assert.deepEqual(e.finished.map((x) => [x.id, x.ended, x.why]).sort(), [["job1", "stopped", "owner"], ["job3", "failed", "exit"]]);
  assert.deepEqual(r.meta(GLOOPY_ID).finished.map((x) => x.id).sort(), ["job1", "job3"], "kept with the chat");
  const again = await r.bg({ id: "job1" }); assert.equal(again.status, 409); assert.match(again.error, /is not running$/);
  // (Its keys for the internet are for its turn, as before: a task that goes on doesn't keep them open.)
  assert.equal(r.meta(GLOOPY_ID).background, undefined);
});

test("MB2 “Run in background” moves the step a Mate waits for, once; the chat's look says what runs while it works; no word of Coder", async (t) => {
  const r = await mates(t, say("", [bash("m1", "sleep 8123", { description: "Waits a while" })]));
  r.hold = (q) => (q.tools || []).length > 0 && q.messages.some((m) => m.role === "tool");
  await r.send(GLOOPY_ID, "wait"); assert.ok(await until(() => sleeps(8123) === 1)); assert.deepEqual((await r.state(GLOOPY_ID)).background, []);
  const m = await r.bg({ move: true }); assert.deepEqual([m.status, m.ok, m.moved], [200, true, true], JSON.stringify(m)); await r.gate();
  const no = await r.bg({ move: true }); assert.equal(no.status, 409); assert.doesNotMatch(no.error, /Coder/);
  const s = await r.state(GLOOPY_ID); assert.equal(s.running, true); assert.deepEqual(rows(s.background), ["job1 Waits a while"]); assert.equal(sleeps(8123), 1, "it runs on");
  r.open(); const e = await r.until(GLOOPY_ID); assert.deepEqual(rows(e.background || e.project.leftOn), ["job1 Waits a while"]); await r.bg({ id: "job1" });
});

test("MB3 “Commands in the background” on Never: the button gets none and is not offered; a choice changed while it works counts from then on", async (t) => {
  const r = await mates(t, say("", [bash("m1", "sleep 8124")]));
  const stepOf = async (id) => (await r.state(GLOOPY_ID)).events.find((e) => e.type === "bash" && e.id === id), own = () => fetch(r.box + "/bgmove", { method: "POST", body: JSON.stringify({ project: GLOOPY_ID }) }).then((x) => x.json());
  await r.perms({ t_bg: "deny" }); await r.send(GLOOPY_ID, "wait"); assert.ok(await until(() => sleeps(8124) === 1));
  const no = await r.bg({ move: true }); assert.equal(no.status, 409); assert.match(no.error, /set to Never/); assert.equal((await stepOf("m1")).noBg, true);
  // (Its computer refuses by itself too: between a Mate on this computer and its page there is no Worker.)
  { const x = await own(); assert.equal(x.ok, false); assert.match(x.why, /set to Never/); }
  assert.deepEqual((await r.state(GLOOPY_ID)).background, []); await r.stopIt(); assert.ok(await until(() => sleeps(8124) === 0));
  await r.perms({ t_bg: "allow" }); r.next(say("", [bash("m2", "sleep 8125")])); await r.send(GLOOPY_ID, "again"); assert.ok(await until(() => sleeps(8125) === 1)); assert.equal((await stepOf("m2")).noBg, undefined);
  // (Changed while it works: refused by the choice as it is kept, before its computer has heard of it; and by its computer, once it has.)
  await r.perms({ t_bg: "deny" }); assert.equal((await r.bg({ move: true })).status, 409); assert.deepEqual((await r.state(GLOOPY_ID)).background, []);
  await fetch(r.box + "/permissions", { method: "POST", body: JSON.stringify({ project: GLOOPY_ID, permissions: { t_bg: "deny" } }) }); assert.equal((await own()).ok, false); await r.stopIt();
  // (On Ask it asks before it does so by itself; the button is the person's own word.)
  await r.perms({ t_bg: "ask" }); r.next(say("", [bash("m3", "sleep 8126")])); await r.send(GLOOPY_ID, "once more"); assert.ok(await until(() => sleeps(8126) === 1)); assert.equal((await r.bg({ move: true })).status, 200); await r.until(GLOOPY_ID);
});

test("MB4 a computer that sleeps is not woken to be asked, and one that can't be reached says so", async (t) => {
  const r = await mates(t, say("", [inBg("b1", "sleep 0.2", "Copies the files")]));
  await r.do("copy"); assert.ok(await until(async () => (await r.bg()).finished.length));
  await until(async () => { await r.settle(); return !((await r.bg()).untold); }); r.skew = 9 * 3600_000; await r.pool.tick?.(); await until(() => r.driverLog.some((x) => /^sleep/.test(x)), 60);
  if (!r.driverLog.some((x) => /^sleep/.test(x))) await r.crash({ whole: true });
  r.driverLog.length = 0; const g = await r.bg(); assert.equal(g.status, 200); assert.deepEqual([g.background, g.untold, g.running, g.finished.map((x) => x.desc)], [[], 0, false, ["Copies the files"]]);
  assert.match((await r.bg("?output=job1")).error, /asleep/); assert.match((await r.bg({ id: "job1" })).error, /is not running$/); assert.equal((await r.bg({ move: true })).status, 409);
  assert.deepEqual(r.driverLog, [], "not woken");
  r.up = false; for (const x of [await r.bg(), await r.bg("?output=job1"), await r.bg({ id: "job1" })]) { assert.equal(x.status, 502, JSON.stringify(x)); assert.match(x.error, /^Mate's computer could not be reached/); }
});

test("MB5 each Mate has its own: another Mate's, another account's and a deleted one's get nothing, and a deleted Mate's tasks end with it", async (t) => {
  const r = await mates(t, say("", [inBg("b1", "echo here; sleep 8127", "Runs the shop")])), made = await r.json("gloopy/chats", { method: "POST", body: { name: "Rosa" } }), id = (made.project || made.chat || made).id; assert.ok(id, JSON.stringify(made));
  await r.do("start it", id); assert.deepEqual(rows((await r.bg("", id)).background), ["job1 Runs the shop"]);
  assert.deepEqual((await r.bg()).background, [], "the other Mate's list"); assert.equal((await r.bg({ id: "job1" })).status, 409); assert.equal((await r.bg("?output=job1")).status, 404);
  for (const o of ["", "?output=job1", { id: "job1" }, { move: true }]) assert.equal((await r.bg(o, id, "u2")).status, 404, JSON.stringify(o)); assert.equal(sleeps(8127), 1);
  assert.equal((await r.json("projects/" + id, { method: "DELETE" })).status, 200); assert.ok(await until(() => sleeps(8127) === 0), "it goes with its Mate");
  for (const o of ["", "?output=job1", { id: "job1" }, { move: true }]) assert.equal((await r.bg(o, id)).status, 404, JSON.stringify(o)); assert.equal(r.meta(id), null, "and is not made again");
});

test("MB6 its computer started again: what it lost is listed as stopped and told to the Mate, and a new task has a number of its own", async (t) => {
  const r = await mates(t, say("", [inBg("b1", "sleep 8128", "Runs the shop")])); await r.do("start it"); assert.equal((await r.bg()).background.length, 1);
  (await serviceNow()).endAllCommands(); await r.crash(); const g = await r.bg(); assert.deepEqual([g.background, g.finished.map((x) => [x.id, x.desc, x.ended])], [[], [["job1", "Runs the shop", "stopped"]]]);
  const at = g.finished[0].endedAt; await sleep(20); assert.equal((await r.bg()).finished[0].endedAt, at, "said once"); assert.match((await r.bg("?output=job1")).error, /^Its output is no longer kept\.$/);
  r.next(say("", [inBg("b2", "sleep 8129", "Runs it again")])); await r.do("start it again"); assert.match(JSON.stringify(r.seen.at(-1).messages), /restarted before background work/);
  const n = await r.bg(); assert.deepEqual([rows(n.background), rows(n.finished)], [["job2 Runs it again"], ["job1 Runs the shop"]]); await r.bg({ id: "job2" });
});

test("MB7 the finished list keeps who started one, its exit code and why it ended, and nothing else", () => {
  const f = S.finishedRowOf({ id: "job1", command: "npm test", desc: "Runs the tests", at: 1, by: "Explore", end: { code: 2, why: "exit", at: 9 } }), s = S.finishedRowOf({ id: "job2", command: "npm run dev", at: 1, stopping: "owner", end: { code: 143, why: "owner", at: 9 } });
  const [a, b, c] = finishedListOf([f, s, { id: "job3", desc: "x", ended: "failed", code: "7", why: "<b>", by: 5, secret: "no" }]);
  assert.deepEqual([a.by, a.code, a.why], ["Explore", 2, "exit"]); assert.deepEqual([b.by, b.code, b.why], [undefined, 143, "owner"]); assert.deepEqual(c, { id: "job3", desc: "x", command: "", at: 0, ended: "failed" });
});

test("MB8 a team's place that is shut for somebody: its Mate's tasks are not listed, read, moved or stopped", async () => {
  const w = world(); try {
    const ana = w.as("ana"), leo = w.as("leo"), team = await w.team(ana), at = await w.join(team, ana, leo), o = { team: team.id }, B = "/projects/" + GLOOPY_ID + "/background";
    await w.bucket.put("coder/" + at.place + "/" + GLOOPY_ID + "/meta.json", JSON.stringify({ id: GLOOPY_ID, kind: "gloopy", agent: "gloopy", name: "Mate", status: "idle", turn: 1, saved: 1, leftOn: [{ id: "job1", desc: "Runs the shop", at: 1 }] }));
    assert.equal((await ana.post("/team/" + team.id + "/remove", { uid: leo.id })).status, 200);
    for (const r of [await leo.get(B, o), await leo.get(B + "?output=job1", o), await leo.post(B, { id: "job1" }, o), await leo.post(B, { move: true }, o)]) { assert.equal(r.status, 403); assert.doesNotMatch(JSON.stringify(r.d), /Runs the shop/); }
  } finally { w.end(); }
});
