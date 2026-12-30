// BACKGROUND TASKS, THE MACHINE'S AND THE WORKER'S HALF (2026-12-30): a full disk, what goes on after the app is closed, what a restarted
// machine lost, more than twenty at once, one number for two tasks, and the last lines of odd output. Real processes; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs, { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const S = await import("../container/server.mjs");
const { makeLocalRunner } = await import("../container/coder-local.mjs");
const { bgEndNotice } = await import("../container/coder-agent.mjs");
const { macMarked } = await import("../container/coder-stop.mjs");
const { TASK_MARK } = await import("../container/coder-freeze.mjs");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, n = 200) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await wait(50); } return null; };
const temp = (t, name) => { const d = realpathSync(mkdtempSync(join(tmpdir(), name))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
/** How many processes run exactly `sleep <n>`. */
const sleeps = (n) => { try { return execFileSync("pgrep", ["-xf", "sleep " + n]).toString().trim().split("\n").filter(Boolean).length; } catch { return 0; } };

/** A local chat's runner in a folder of its own, its AI stood in: each turn takes the next of `steps`. */
let chats = 0;
async function local(t) {
  const id = "bgb-chat" + ++chats;
  const top = temp(t, "bgt-"), home = join(top, "home"), folder = join(top, "proj"); mkdirSync(home); mkdirSync(folder);
  let steps = [], i = 0, convo = []; const asked = [];
  const send = async (req) => {
    if (/do not answer/.test(String((req.messages || []).at(-1)?.content || "").slice(0, 90))) return { message: { role: "assistant", content: "NONE" }, usage: { in: 1, out: 1 } };
    asked.push(req); const s = steps[i++];
    return { message: s ? { role: "assistant", content: "", tool_calls: s.map((a, k) => ({ id: "c" + i + "_" + k, type: "function", function: { name: "bash", arguments: JSON.stringify(a) } })) } : { role: "assistant", content: "Done." }, usage: { in: 1, out: 1 } };
  };
  const r = await makeLocalRunner({ folder, send, home, login: {}, wake: () => true, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  t.after(async () => { S.endAllCommands(); await r.close?.(); });
  const turn = async (st, text = "go") => {
    steps = st; i = 0;
    const a = await r.call("POST", "/turn", { messages: convo, rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, project: id, text });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const done = await until(async () => { const s = (await r.call("GET", "/state?since=0&project=" + id)).body; return s.result ? s : null; }, 600);
    await r.call("POST", "/claim?project=" + id, { project: id }); convo = done.result.messages; return done;
  };
  const get = async (path) => (await r.call("GET", path + (path.includes("?") ? "&" : "?") + "project=" + id)).body;
  return { r, id, turn, get, folder, asked };
}
/** This process as one that just started: it knows none of the tasks before it. */
const forget = () => { for (const m of [S.JOBS, S.FINISHED, S.FINISHED_LOGS, S.JOB_IDS]) m.clear(); };
/** The disk stands full: each write stream takes `room` more bytes, then fails as a full disk does (`late` ms after it was asked). */
function fullDisk(t, room, late = 0) {
  const real = fs.createWriteStream;
  fs.createWriteStream = (...a) => { const w = real(...a), write = w._write.bind(w); let left = room; w._writev = null; w._write = (b, enc, cb) => ((left -= b.length) < 0 ? setTimeout(cb, late, Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" })) : write(b, enc, cb)); return w; };
  syncBuiltinESMExports();
  const back = () => { fs.createWriteStream = real; syncBuiltinESMExports(); };
  t.after(back); return back;
}

test("BGB1: the disk full while a background command writes: it goes on to its end, the chat and the machine live, and Coder and View output are told that the rest was not kept", async (t) => {
  const c = await local(t), mark = join(c.folder, "ended.txt"), back = fullDisk(t, 20_000);
  const st = await c.turn([[{ command: "echo first; sleep 1.3; for i in $(seq 1 30000); do echo \"line $i of a long output\"; done; echo ok > ended.txt; exit 3", description: "Writes a lot", run_in_background: true }]]);
  assert.match(JSON.stringify(st.result.messages), /running in background with ID: job1/);
  const done = await until(async () => { const b = await c.get("/bgstate"); return b.finished.length ? b : null; });
  back();
  assert.ok(existsSync(mark), "it ran to its end, not stuck on output nobody takes");
  assert.deepEqual([done.background.length, done.finished[0].ended, done.untold], [0, "failed", 1]);
  const out = await c.get("/bgout?id=job1");
  assert.equal(out.lines.length, 40); assert.equal(out.lines.at(-1), "[The disk was full: the rest of its output was not kept.]");
  await c.turn([], "and?");
  const said = JSON.stringify(c.asked.at(-1).messages);
  assert.match(said, /failed with exit code 3/); assert.match(said, /The disk was full: the rest of its output was not kept\./);
  const again = fullDisk(t, 100, 300), two = await c.turn([[{ command: "sleep 1.2; seq 1 3000; true", description: "Ends while Coder works", run_in_background: true }], [{ command: "sleep 4" }]]); again();
  const all = two.result.messages.map((m) => String(m.content || "")).filter((x) => /Ends while Coder works/.test(x));
  assert.ok(all.some((x) => /completed/.test(x) && /The disk was full: the rest/.test(x)), JSON.stringify(all));
});

test("BGB2: no output file can be made at all: the command still runs in the background, and its end is told with its exit code", async (t) => {
  const dir = temp(t, "bgn-"), file = join(dir, "not-a-folder"); writeFileSync(file, "x");
  const r = await S.execIn(dir, "sleep 1.6; echo late; exit 4", 1, { bgDir: file });
  assert.equal(r.background, true);
  t.after(() => S.JOBS.delete(r.pid));
  S.JOBS.set(r.pid, { project: "bgb2", id: "job1", pid: r.pid, log: r.log, command: "x", desc: "Runs", at: Date.now(), deadline: Infinity, end: null, told: false, stopping: "" });
  const j = S.JOBS.get(r.pid); await until(() => { S.checkJobs(); return j.end; });
  assert.deepEqual([j.end.code, j.end.why, !!j.end.lost], [4, "exit", true]);
  assert.match(bgEndNotice({ id: "job1", desc: "Runs", code: 4, lost: S.lostOutputLine(j.end.lost) }).note, /could not be written: the rest of its output was not kept/);
});

test("BGB3: closing the app stops what a command left in a session of its own too, long after that command ended; not what a stopped one was let keep, and nobody else's", async (t) => {
  const c = await local(t); t.after(() => { for (const n of [8101, 8102, 8103, 8104]) try { execFileSync("pkill", ["-xf", "sleep " + n]); } catch { /* none */ } });
  await c.turn([[{ command: "setsid sleep 8101 >/dev/null 2>&1 </dev/null & echo hi" }], [{ command: "setsid sleep 8102 >/dev/null 2>&1 </dev/null & sleep 1.4", run_in_background: true }], [{ command: "setsid sleep 8103 >/dev/null 2>&1 </dev/null & sleep 60", run_in_background: true }]]);
  const { spawn } = await import("node:child_process"); const other = spawn("sleep", ["8104"], { detached: true, stdio: "ignore" }); other.unref();
  await until(async () => (await c.get("/bgstate")).finished.length);
  S.usePrefs({ endDetached: false });
  { const x = await c.r.call("POST", "/bgstop", { project: c.id, id: "job2" }); assert.equal(x.body.ok, true, JSON.stringify([x.body, await c.get("/bgstate")])); }
  await until(async () => (await c.get("/bgstate")).finished.length === 2);
  assert.deepEqual([8101, 8102, 8103, 8104].map(sleeps), [1, 1, 1, 1]);
  S.endAllCommands(); await wait(300);
  assert.deepEqual([8101, 8102, 8103, 8104].map(sleeps), [0, 0, 1, 1]);
  S.usePrefs({});
});

test("BGB4: a Mac's process list is asked once for many marks, and one mark still finds only its own", () => {
  const a = "a".repeat(16), b = "b".repeat(16), ps = () => ["  11  11 S    node x " + TASK_MARK + "=" + a + " HOME=/u", "  12   9 S    vite " + TASK_MARK + "=" + b, "  13  13 Z    gone " + TASK_MARK + "=" + a, "  14  14 S    sh X" + TASK_MARK + "=" + a + "0"].join("\n");
  assert.deepEqual([...macMarked(new Set([a, b]), ps).keys()], [11, 12]);
  assert.deepEqual([...macMarked(a, ps).keys()], [11]); assert.deepEqual([...macMarked("no", ps).keys()], []);
});

test("BGB5: the last lines of odd output: a last line longer than what is read, a letter cut in half at either edge, a title a program set", async (t) => {
  const dir = temp(t, "bgl-"), f = (name, x) => { const p = join(dir, name); writeFileSync(p, x); return p; };
  const one = await S.logTail(f("a", "start\n" + "x".repeat(90_000) + "THE END\n[finished, exit code 0]\n"));
  assert.equal(one.length, 2); assert.match(one[0], /^\u2026x+THE END$/); assert.equal(one[0].length, 300);
  const half = await S.logTail(f("b", Buffer.concat([Buffer.from("€".repeat(30_000)), Buffer.from("€").subarray(0, 2)])));
  assert.equal(half.length, 1); assert.doesNotMatch(half[0], /\uFFFD/);
  assert.deepEqual(await S.logTail(f("c", "\x1b]0;my title\x07ready\n\x1b(Bok")), ["ready", "ok"]);
  assert.deepEqual(await S.logTail(f("d", "a\nb without an end")), ["a", "b without an end"]);
  assert.deepEqual(await S.logTail(f("e", "")), []);
});

test("BGB6: a new background command never gets the number of one the chat still lists as finished", () => {
  const p = "bgb6"; S.JOBS.set("k1", { project: p, id: "job1", end: { code: 0, at: 1 }, told: true });
  assert.equal(S.nextJobId(p), "job2"); S.JOBS.delete("k1");
  assert.equal(S.nextJobId(p), "job3", "forgotten after three hours, its number is not used again");
  S.usedJobIds("bgb6b", 7); assert.equal(S.nextJobId("bgb6b"), "job8", "the machine started again: the chat's saved lists say how far it was");
  S.usedJobIds("bgb6b", "x"); S.usedJobIds("bgb6b", -1); S.usedJobIds("bgb6b", 3); assert.equal(S.nextJobId("bgb6b"), "job9");
});

test("BGB10: a new command given the process number of one that ended: how the ended one went is still told", () => {
  const p = "bgb10", pid = 2_000_000_123; S.JOBS.set(pid, { project: p, id: "job1", pid, at: 1, end: { code: 1, why: "exit", at: Date.now() }, told: false, stopping: "" });
  S.freePid(pid); S.JOBS.set(pid, { project: p, id: "job2", pid, at: 2, deadline: Infinity, end: null, told: false, stopping: "" });
  assert.deepEqual([S.untoldOf(p).map((j) => j.id), S.jobsOf(p).map((j) => j.id)], [["job1"], ["job2"]]);
  S.freePid(pid); assert.equal(S.JOBS.get(pid).id, "job2", "one that runs keeps its place");
  for (const [k, j] of S.JOBS) if (j.project === p) S.JOBS.delete(k);
});

test("BGB11: a key or a secret value of the chat's environment in a command is hidden in the window's rows too, running and finished", async (t) => {
  const { setHiddenValues } = await import("../container/coder-checks.mjs"); t.after(() => setHiddenValues({}));
  setHiddenValues({ API_SECRET: "blue-horse-9917-staple" });
  const words = "! echo blue-horse-9917-staple", j = { desc: words, project: "bgb11", id: "job1", pid: "k11", at: 1, deadline: 9, command: "curl -u me:blue-horse-9917-staple -H 'x: ghp_" + "a".repeat(30) + "' https://x.example\nsecond line", stopping: "" };
  S.JOBS.set("k11", { ...j, end: null }); const row = S.jobsOf("bgb11")[0], end = S.finishedRowOf({ ...j, end: { code: 0, why: "exit", at: 2 } }), run = row.command, done = end.command; S.JOBS.delete("k11");
  assert.equal(run, "curl -u me:[hidden] -H 'x: [hidden]' https://x.example"); assert.equal(done, run); assert.deepEqual([row.desc, end.desc], ["! echo [hidden]", "! echo [hidden]"]);
});

test("BGB12: a chat on the computer whose app was closed, or whose runner stopped, with a task running: its next message says so once, in the chat and to Coder; one that ended before is not named", async (t) => {
  const c = await local(t), notes = (st) => st.events.filter((e) => e.type === "note" && /before background work reported back/.test(e.text)).map((e) => e.text);
  await c.turn([[{ command: "sleep 1.2; echo x", description: "Quick one", run_in_background: true }], [{ command: "sleep 8107", description: "Dev server", run_in_background: true }]]);
  await until(async () => (await c.get("/bgstate")).finished.length);
  S.endAllCommands(); assert.ok(await until(() => sleeps(8107) === 0)); await wait(200); forget();
  assert.deepEqual((await c.get("/bgstate")).background, [], "not shown as running");
  const st = await c.turn([[{ command: "sleep 8107", description: "Dev server again", run_in_background: true }]], "is it up?");
  assert.deepEqual(notes(st), ["Coder stopped on this computer before background work reported back: \"Dev server\". It is not running any more."]);
  assert.match(JSON.stringify(c.asked.at(-1).messages), /The program running this chat on the owner's computer was closed or stopped before background work reported back: \\"Dev server\\" \(task job2\)/);
  assert.equal((await c.get("/bgstate")).background[0].id, "job3");
  assert.deepEqual(notes(await c.turn([], "and now?")), [], "told once");
});

test("BGB13: View output on a finished task still works once its own record is forgotten and the folder was tidied; a gone file says so", async (t) => {
  const c = await local(t);
  await c.turn([[{ command: "sleep 1.1; echo kept words", description: "One", run_in_background: true }]]);
  await until(async () => (await c.get("/bgstate")).finished.length); await c.turn([], "ok");
  for (const [k, j] of S.JOBS) if (j.project === c.id) S.JOBS.delete(k);
  await c.turn([[{ command: "true" }]], "more");
  const o = await c.get("/bgout?id=job1"); assert.deepEqual([o.ok, o.lines[0]], [true, "kept words"]);
  rmSync(o.file); assert.deepEqual(await c.get("/bgout?id=job1"), { ok: false, why: "Its output is no longer kept." });
});

test("BGB14: a connector's long step in the background is in a cloud chat's list too, to see and stop", async () => {
  const { bgListOf } = await import("../src/coder-routes.mjs");
  assert.deepEqual(bgListOf([{ id: "h1", helper: "mcp", desc: "Mail" }, { id: "h2", helper: "other" }, { id: "job3" }]).map((b) => [b.id, b.helper]), [["h1", "mcp"], ["job3", undefined]]);
});

test("BGB15: a task just started keeps the cloud computer awake, also beside one that ran for hours; the old one alone does not", async () => {
  const { holdDecision } = await import("../src/coder-watch.mjs"); const now = 1e12, H = 3_600_000;
  const at = (...xs) => holdDecision(S.busyState(new Map(), now, new Map(xs.map((x, i) => [i, x])), new Map())).hold, run = (h) => ({ at: now - h * H, end: null }), over = (h) => ({ at: 1, end: { at: now - h * H }, told: false });
  assert.deepEqual([at(run(9)), at(run(9), run(0.1)), at(run(0.1), run(9))], [false, true, true]);
  assert.deepEqual([at(over(9)), at(over(9), over(0.1)), at()], [false, true, false]);
});

test("BGB9: a search that found nothing is Completed in the Background window, as the chat says; a real failure is Failed", () => {
  const row = (command, code, why = "exit") => S.finishedRowOf({ id: "job1", command, at: 1, end: { code, why, at: 2 }, stopping: why === "owner" ? "owner" : "" }).ended;
  assert.deepEqual([row("grep -r todo .", 1), row("grep -r todo nowhere", 2), row("npm test", 1), row("npm test", null), row("npm test", 0), row("grep x y", 1, "owner")], ["completed", "failed", "failed", "failed", "completed", "stopped"]);
  assert.match(bgEndNotice({ desc: "Look", command: "grep -r todo .", code: 1 }).said, /completed \(exit code 1: No matches found\)/);
});

test("BGB7: a cloud chat whose computer started again while a task ran: opening the Background window shows it stopped, and Coder is still told at the next message, once", async (t) => {
  const { rig, say } = await import("./fixtures/cloud-rig.mjs");
  const r = await rig(); t.after(() => { S.endAllCommands(); r.stop(); });
  const bg = (n) => ({ id: "b" + n, type: "function", function: { name: "bash", arguments: JSON.stringify({ command: "sleep 8105", description: "Runs the server " + n, run_in_background: true }) } });
  let steps = [say("", [bg(1)])]; r.answer = () => steps.shift() || say("Done.");
  const id = await r.scratch(), look = () => r.json("projects/" + id + "/background"), told = () => (JSON.stringify(r.seen.at(-1).messages).match(/restarted before background work/g) || []).length;
  await r.send(id, "start it"); await r.until(id);
  assert.equal((await look()).background.length, 1);
  for (const j of S.JOBS.values()) { try { process.kill(-j.pid, "SIGKILL"); } catch { /* gone */ } } forget();
  const b = await look();
  assert.deepEqual([b.background, b.finished.map((x) => [x.id, x.desc, x.ended])], [[], [["job1", "Runs the server 1", "stopped"]]]);
  await look();
  assert.match((await r.json("projects/" + id + "/background?output=job1")).error, /^Its output is no longer kept\.$/);
  steps = [say("", [bg(2)])]; await r.send(id, "how is it?"); await r.until(id);
  assert.equal(told(), 1);
  assert.equal(r.events(id).filter((e) => e.type === "note" && /Runs the server 1.*not running any more/.test(e.text)).length, 1);
  const n = await look(); assert.equal(n.background.length, 1); assert.notEqual(n.background[0].id, "job1", "the new one has a number of its own");
  await r.send(id, "and now?"); await r.until(id); assert.equal(r.events(id).filter((e) => e.type === "note" && /not running any more/.test(e.text)).length, 1, "told once");
});

test("BGB8: more than twenty at once: all are listed, and archiving the chat stops every one, also one the chat had not seen yet", async (t) => {
  const { rig, say } = await import("./fixtures/cloud-rig.mjs");
  const r = await rig(); t.after(() => { S.endAllCommands(); r.stop(); });
  const id = await r.scratch(); await r.send(id, "hello"); await r.until(id);
  for (let i = 1; i <= 24; i++) { const x = await S.execIn(tmpdir(), "sleep 8106", 1, { bgDir: temp(t, "bgm-") }); S.JOBS.set(x.pid, { project: id, id: "job" + i, pid: x.pid, log: x.log, command: "sleep 8106", desc: "Task " + i, at: Date.now(), deadline: Infinity, end: null, told: false, stopping: "" }); }
  const b = await r.json("projects/" + id + "/background"); assert.equal(b.background.length, 24);
  const x = await S.execIn(tmpdir(), "sleep 8106", 1, { bgDir: temp(t, "bgm-") }); S.JOBS.set(x.pid, { project: id, id: "job25", pid: x.pid, log: x.log, command: "sleep 8106", desc: "Task 25", at: Date.now(), deadline: Infinity, end: null, told: false, stopping: "" });
  await r.json("projects/" + id + "/archive", { method: "POST", body: { archived: true } });
  assert.ok(await until(() => sleeps(8106) === 0, 160), "still running: " + sleeps(8106));
});
