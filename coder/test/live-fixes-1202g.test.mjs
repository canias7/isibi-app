// LIVE TEST FIXES, 2026-12-02 (g), from the re-test of commit 43ebac0f. The model is stubbed: no paid call is made.
// 1. Save as command on a finished workflow said "that run's script is no longer on Coder's machine": the run's file is written
//    by the job's commands, in the chat's sandbox, whose /tmp is not the service's. The copy kept with the chat's steps is used,
//    and kept from the run's launch. A workflow that finished after the turn ended kept showing "running" (and no Save buttons):
//    its last view and saved run now come with its notification.
// 2. A helper failed after Coder's answer and Coder never went on: a wake that came while the Worker was still saving the
//    chat counted as delivered. Paused cards keep no time limit.
// 3. "Exit the worktree and remove it" with an uncommitted file asks on the Keep/Remove card the first time.
// 4. After a Stop raced a message's start, the chat stayed "still working" for good: the Stop ends only the job it read, a job
//    the chat no longer follows is stopped when a message finds it, and a card the chat says is no longer waiting loses its
//    buttons.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as G from "../container/coder-agents.mjs";
import * as S from "../container/server.mjs";
import * as W from "../src/coder-watch.mjs";
import { parkedOf, parkAnswer } from "../container/coder-park.mjs";
import { egressPass } from "../src/coder-egress.mjs";

const A = await import("../container/coder-agent.mjs");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const SCRIPT = "export const meta = { name: 'lf2g-audit', description: 'Audit things' }\nreturn 1;\n";

test("LF2G-1 /wfsave: the run's file is not on the service's disk; the copy kept with the chat's steps saves it", async () => {
  const roots = { root: await mkdtemp(join(tmpdir(), "coder-lf2g-")), gitRoot: await mkdtemp(join(tmpdir(), "coder-lf2gg-")), memRoot: await mkdtemp(join(tmpdir(), "coder-lf2gm-")), bgRoot: await mkdtemp(join(tmpdir(), "coder-lf2gb-")) };
  const app = S.createApp({ ...roots, send: async () => say("Done.") });
  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, r));
  const base = "http://127.0.0.1:" + srv.address().port;
  const post = async (b) => (await fetch(base + "/wfsave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).json();
  try {
    // (The bug: only this machine's /tmp file was read; in the sandbox it is never there.)
    assert.deepEqual(await post({ project: "lf2g-1", run: "wf-987", personal: true }), { ok: false, why: "that run's script is no longer on Coder's machine" });
    const kept = [{ run: "wf-987", data: JSON.stringify({ runId: "wf-987", script: SCRIPT, scriptPath: "", args: null, done: [] }) }];
    const got = await post({ project: "lf2g-1", run: "wf-987", personal: true, wfRuns: kept });
    assert.equal(got.ok, true, JSON.stringify(got));
    assert.equal(got.name, "lf2g-audit");
    assert.match(got.script, /lf2g-audit/);
  } finally { srv.close(); }
  // The Worker sends the chat's kept runs with both saves.
  assert.match(routes, /const runsKept = wfRunsFrom\(await getJson\(bucket, keyOf\(uid, id, "events\.json"\), \[\]\)/);
  assert.match(routes, /post\("\/wfsave", \{ project: id, run: body\.workflow, personal: true, wfRuns: runsKept \}\)/);
  assert.match(routes, /post\("\/wfsave", \{ project: id, run: body\.workflow, wfRuns: runsKept \}\)/);
});

test("LF2G-2 a run is kept with the chat's steps from its launch, not only once it ends", async () => {
  const kept = [];
  const files = new Map();
  const k = { writeText: async (p, t) => { files.set(p, t); }, keepRun: (st) => kept.push(st) };
  const record = { runId: "wf-55", script: SCRIPT, scriptPath: "", args: undefined, done: new Map(), order: [], status: "running" };
  assert.equal(await G.saveRun(k, record, true), true);
  assert.equal(kept.length, 1, "kept at launch");
  assert.equal(kept[0].type, "wfrun");
  assert.equal(JSON.parse(kept[0].data).script, SCRIPT);
  // A running run's later saves are not sent again each time (only its end).
  await G.saveRun(k, record);
  assert.equal(kept.length, 1);
  record.status = "done";
  await G.saveRun(k, record);
  assert.equal(kept.length, 2);
});

test("LF2G-3 a workflow that finished after the turn ended: its last view (done) and its saved run come with its notification, and the next turn shows them", async () => {
  const events = [{ type: "text", text: "earlier" }];
  let finish;
  const b = { kind: "workflow", entry: { id: "wf-task-1", description: "workflow", record: { runId: "wf-3" } }, done: false };
  b.promise = new Promise((r) => { finish = r; });
  S.helpersAdd("p-lf2g3", [{ id: "wf-task-1", b, note: () => ({ id: "wf-task-1", kind: "workflow", ok: true, usage: [], text: "<task-notification>\n<task-id>wf-task-1</task-id>\n<status>completed</status>\n</task-notification>" }) }], Date.now, events);
  // After the turn's steps were kept, the run goes on and ends: these went into the ended turn's list only.
  events.push({ at: 1, type: "note", workflow: "wf-3", wfView: { runId: "wf-3", status: "running", agents: [{ n: 1, status: "running" }] } });
  events.push({ at: 2, type: "note", workflow: "wf-3", wfView: { runId: "wf-3", status: "done", agents: [{ n: 1, status: "done" }] } });
  events.push({ at: 3, type: "wfrun", run: "wf-3", data: JSON.stringify({ runId: "wf-3", script: SCRIPT, done: [] }) });
  finish();
  await new Promise((ok) => setTimeout(ok, 10));
  const news = S.takeHelperNews("p-lf2g3");
  assert.equal(news.length, 1);
  assert.deepEqual(news[0].late.map((x) => [x.type, x.wfView ? x.wfView.status : x.run]), [["note", "done"], ["wfrun", "wf-3"]]);
  // The next turn emits them, so the chat's block reads Done (with its Save buttons) and the script is kept with the chat.
  const shown = [];
  await A.runCoder({ send: async () => say("The workflow finished."), exec: async () => ({ code: 0, output: "" }), emit: (e) => shown.push(e) }, { text: "", helperNotes: news, mode: "auto" });
  assert.ok(shown.some((e) => e.type === "note" && e.wfView && e.wfView.status === "done"), "the done view");
  assert.ok(shown.some((e) => e.type === "wfrun" && e.run === "wf-3"), "the run kept");
  // The page's block draws the newest view of a run, and Save only on a finished one.
  assert.match(page, /const wfSaveButtons = \(run\) =>/); // (the old block's drawing, wfHTML, was unused and left on 2026-12-13)
});

test("LF2G-4 the wake: a chat not on the background list yet is answered 409 (the machine tries again); a 200 that woke nothing is tried again", async () => {
  const UID = "u-lf2g4", ID = "chat-lf2g4";
  const m = new Map();
  const bucket = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, typeof v === "string" ? v : String(v)); }, delete: async (k) => { m.delete(k); }, list: async () => ({ objects: [] }) };
  const env = { CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40) };
  m.set("coder/" + UID + "/" + ID + "/meta.json", JSON.stringify({ id: ID, turn: 4, status: "idle" }));
  const calls = [];
  const coder = async (req) => { calls.push(new URL(req.url).pathname); return new Response(JSON.stringify(req.method === "GET" ? { ok: true, background: [], untold: 1, hooks: 0, running: false } : { ok: true }), { status: 200 }); };
  const pass = await egressPass(env, UID + "/" + ID, "4");
  const wake = async () => { const r = await W.handleWake(new Request("https://gofarther.dev/api/coder/wake", { method: "POST", headers: { "x-coder-chat": UID + "/" + ID, "x-coder-turn": "4", "x-coder-egress": pass } }), env, { coder }); return [r.status, await r.json()]; };
  assert.deepEqual(await wake(), [409, { ok: false, error: "the chat is still being saved" }]);
  assert.equal(calls.length, 0);
  await W.watchBackground(bucket, { uid: UID, email: "a@b.c", id: ID });
  assert.deepEqual(await wake(), [200, { ok: true, checked: 1, woken: 1, left: 0 }]);
  // The machine side: a 200 with woken 0 does not count the news as told.
  S.noteWake("p-lf2g4", { url: "https://gofarther.dev", chat: UID + "/" + ID, turn: "4", pass });
  let finish;
  const b = { kind: "agent", entry: { id: "agent-9", description: "x" }, done: false };
  b.promise = new Promise((r) => { finish = r; });
  S.helpersAdd("p-lf2g4", [{ id: "agent-9", b, note: () => ({ id: "agent-9", kind: "agent", ok: false, usage: [], text: "<task-notification>\n<status>failed</status>\n</task-notification>" }) }]);
  finish();
  await new Promise((ok) => setTimeout(ok, 10));
  const sent = [];
  const answers = [{ woken: 0 }, { woken: 1 }];
  const fetchFn = async () => { sent.push(1); return new Response(JSON.stringify({ ok: true, checked: 1, left: 0, ...answers.shift() }), { status: 200 }); };
  const turnsOf = new Map();
  let now = Date.now() + 60_000;
  await Promise.all(S.wakeIdle(fetchFn, { now, turnsOf }));
  now += 6000;
  await Promise.all(S.wakeIdle(fetchFn, { now, turnsOf }));
  assert.equal(sent.length, 2, "tried again after a 200 that woke nothing");
  now += 6000;
  await Promise.all(S.wakeIdle(fetchFn, { now, turnsOf }));
  assert.equal(sent.length, 2, "once it woke the chat, not again");
  S.takeHelperNews("p-lf2g4");
});

test("LF2G-5 Coder's own card that paused its job has no time limit: answered 20 minutes later, the turn is taken up", () => {
  const meta = { status: "idle", parked: { pid: "p1abcdef", kind: "permission", site: "tool", call: "c1", at: Date.now() - 20 * 60 * 1000 } };
  assert.ok(parkedOf(meta));
  assert.deepEqual(parkAnswer("permission", { choice: "yes" }), { choice: "yes", comment: "" });
});

test("LF2G-6 exit_worktree: the step names what was asked, not the outcome; the Keep/Remove card comes on the first try", () => {
  assert.match(agent, /verb: remove \? "Exit and remove the worktree" : "Exit the worktree"/);
  assert.doesNotMatch(agent, /verb: remove \? "Removed the worktree"/);
  assert.match(agent, /if \(risk && !v\.args\.discard_changes && !cardFirst\) \{ no\(exitRefusedText\(st\)\); continue; \}/);
});

test("LF2G-7 the Stop ends only the job it read; a job the chat no longer follows is stopped when a message finds it; the card loses its buttons", () => {
  assert.match(routes, /if \(meta\.status === "running"\) \{ const cur = await getJson\(bucket, metaKey, null\); if \(!cur \|\| cur\.turn !== meta\.turn \|\| cur\.status !== "running"\) return json\(\{ ok: true, reload: true \}\); \}\n\s+\/\/ Nothing is running on the machine/);
  assert.match(routes, /error === "busy" && \(await orphanStopped\(\)\)\) r = await post\(\.\.\.lastTurn\);/);
  const line = page.split("\n").find((l) => l.includes("const permGoneSaid = "));
  const permGoneSaid = new Function("return " + line.replace(/^\s*const permGoneSaid = /, "").replace(/;\s*$/, ""))();
  assert.equal(permGoneSaid({ data: { error: "Coder is not waiting for an answer any more." } }), true);
  assert.equal(permGoneSaid({ data: { why: "That card is no longer waiting for an answer." } }), true);
  assert.equal(permGoneSaid({ data: { error: "Your answer could not be sent." } }), false);
});
