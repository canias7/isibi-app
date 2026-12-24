// THE SCHEDULE PAGE'S TASKS, 2026-12-15 (scheduled.js, awake.js, local.js; the agent's side is coder/test/sched-1215.test.mjs):
// a local chat lists, creates, edits, pauses and resumes them; a task's Worktree switch; its "Always allowed" approvals;
// one-time tasks that already ran ("Include completed"); and Keep computer awake.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const S = require("../scheduled.js");
const { makeAwake } = require("../awake.js");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function setup({ trusted = () => true, clock = { t: new Date(2026, 11, 15, 8, 0).getTime() } } = {}) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "s15-")));
  const repo = join(d, "repo"), plain = join(d, "plain");
  mkdirSync(join(repo, ".git"), { recursive: true }); mkdirSync(plain);
  const runs = [], changes = [];
  const s = S.makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, isTrusted: (f) => trusted(f), deliver: (r) => { runs.push(r); return true; }, changed: () => changes.push(1) });
  return { d, repo, plain, s, runs, changes, clock, done: () => rmSync(d, { recursive: true, force: true }) };
}

test("SD1 a chat creates tasks: a cron with no once-an-hour limit, one run at a future time, or Run-now only; each in the chat's folder unless it names another", () => {
  const x = setup();
  try {
    const a = x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "check-often", prompt: "Look at the logs.", cronExpression: "*/15 * * * *" } });
    assert.equal(a.ok, true, a.error);
    assert.match(a.text, /^Created the scheduled task check-often\. check-often: Look at the logs\. · cron \*\/15 \* \* \* \* \(local time\) · active · next run /);
    const t = x.s.get("check-often");
    assert.equal(t.folder, x.plain); assert.equal(t.mode, "default"); assert.equal(t.byChat, true); assert.equal(t.worktree, false);
    // (A TASK'S MODE FROM THE CHAT, the owner 2026-12-15: Manual (none given), Plan or Auto; never Bypass.)
    assert.equal(x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "auto-one", prompt: "p", mode: "auto" } }).task.mode, "auto");
    assert.equal(x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "plan-one", prompt: "p", mode: "plan" } }).task.mode, "plan");
    assert.match(x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "bp-one", prompt: "p", mode: "bypassPermissions" } }).error, /never runs in Bypass permissions/);
    assert.equal(x.s.get("bp-one"), null);
    // (The page's own form keeps its limit.)
    assert.match(x.s.create({ name: "form", prompt: "p", folder: x.plain, schedule: { kind: "custom", cron: "*/15 * * * *" } }).error, /once an hour/);
    const at = new Date(2026, 11, 15, 15, 0).getTime();
    const b = x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "check-deploy", prompt: "Check the deploy.", fireAt: "2026-12-15T15:00:00", folder: x.repo, worktree: true } });
    assert.equal(b.ok, true, b.error);
    assert.deepEqual(x.s.get("check-deploy").schedule, { kind: "once", at });
    assert.equal(x.s.get("check-deploy").folder, x.repo); assert.equal(x.s.get("check-deploy").worktree, true);
    const c = x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "by-hand", prompt: "Tidy up." } });
    assert.deepEqual(c.task.schedule, { kind: "manual" });
    assert.ok(x.changes.length >= 3, "the page is told each time");
    // (What is refused, in plain words.)
    const no = (args, re) => assert.match(x.s.fromChat({ op: "create", folder: x.plain, args }).error, re);
    no({ prompt: "p" }, /Give taskId/);
    no({ taskId: "x-task" }, /Give prompt/);
    no({ taskId: "x-task", prompt: "p", fireAt: "2026-12-14T10:00:00" }, /in the future/);
    no({ taskId: "x-task", prompt: "p", fireAt: "tomorrow" }, /not a time/);
    no({ taskId: "x-task", prompt: "p", fireAt: "2026-12-16T10:00:00", cronExpression: "0 9 * * *" }, /not both/);
    no({ taskId: "x-task", prompt: "p", worktree: true }, /Worktree needs a folder that is a Git repository/);
    no({ taskId: "x-task", prompt: "p", worktree: "yes" }, /true or false/);
    no({ taskId: "check-often", prompt: "p" }, /already exists/);
  } finally { x.done(); }
});

test("SD2 a chat never makes a task in a folder the owner doesn't trust", () => {
  const x = setup();
  try {
    const y = setup({ trusted: (f) => f !== x.plain });
    try { assert.match(y.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "sneaky", prompt: "p" } }).error, /Trust the folder first/); assert.equal(y.s.list().length, 0); } finally { y.done(); }
  } finally { x.done(); }
});

test("SD3 a chat lists, pauses, resumes and changes a task; what it doesn't name stays as the page set it", () => {
  const x = setup();
  try {
    assert.equal(x.s.fromChat({ op: "list" }).text, "No scheduled tasks on this computer yet.");
    x.s.create({ name: "nightly", prompt: "Run the tests.", folder: x.plain, schedule: { kind: "daily", time: "21:00" }, mode: "acceptEdits", effort: "high" });
    const l = x.s.fromChat({ op: "list" }).text;
    assert.match(l, /^- nightly: Run the tests\. · every day at 21:00 · active · next run 2026-12-15 21:\d\d local time · folder /);
    assert.equal(x.s.fromChat({ op: "update", args: { taskId: "nightly", enabled: false } }).task.enabled, false);
    assert.match(x.s.fromChat({ op: "list" }).text, / · paused · /);
    assert.equal(x.s.fromChat({ op: "update", args: { taskId: "nightly", enabled: true } }).task.enabled, true);
    const r = x.s.fromChat({ op: "update", args: { taskId: "nightly", prompt: "Run every test.", cronExpression: "0 22 * * 1-5" } });
    assert.equal(r.ok, true, r.error);
    const t = x.s.get("nightly");
    assert.equal(t.prompt, "Run every test."); assert.deepEqual(t.schedule, { kind: "custom", cron: "0 22 * * 1-5" });
    assert.equal(t.mode, "acceptEdits"); assert.equal(t.effort, "high"); assert.equal(t.description, "Run the tests.");
    assert.deepEqual(x.s.fromChat({ op: "update", args: { taskId: "nightly", cronExpression: "" } }).task.schedule, { kind: "manual" });
    assert.match(x.s.fromChat({ op: "update", args: { taskId: "nope", enabled: false } }).error, /No scheduled task is named nope/);
    assert.match(x.s.fromChat({ op: "update", args: { taskId: "nightly" } }).error, /Nothing to change/);
    assert.match(x.s.fromChat({ op: "delete", args: { taskId: "nightly" } }).error, /Unknown/);
    assert.ok(x.s.get("nightly"), "there is no delete from a chat");
  } finally { x.done(); }
});

test("SD4 the Worktree switch: only a Git repository; an edit that doesn't name it keeps it; each run is told", () => {
  const x = setup();
  try {
    assert.equal(S.isGitFolder(x.repo), true); assert.equal(S.isGitFolder(x.plain), false); assert.equal(S.isGitFolder(""), false);
    assert.equal(x.s.isGit(x.repo), true); assert.equal(x.s.isGit(x.plain), false);
    const y = setup({ trusted: () => false });
    try { mkdirSync(join(y.d, "r2", ".git"), { recursive: true }); assert.equal(y.s.isGit(join(y.d, "r2")), false, "only a trusted folder is looked at"); } finally { y.done(); }
    assert.match(x.s.create({ name: "wt", prompt: "p", folder: x.plain, schedule: { kind: "manual" }, worktree: true }).error, /Git repository/);
    assert.equal(x.s.create({ name: "wt", prompt: "p", folder: x.repo, schedule: { kind: "manual" }, worktree: true }).task.worktree, true);
    assert.equal(x.s.edit("wt", { prompt: "q", folder: x.repo, schedule: { kind: "manual" } }).task.worktree, true, "kept");
    x.s.runNow("wt");
    assert.equal(x.runs[0].worktree, true);
    x.s.ended(x.runs[0].id);
    assert.equal(x.s.edit("wt", { prompt: "q", folder: x.repo, schedule: { kind: "manual" }, worktree: false }).task.worktree, false);
    // (A folder that is no longer a repository: off, not refused.)
    assert.equal(x.s.edit("wt", { prompt: "q", folder: x.repo, schedule: { kind: "manual" }, worktree: true }).task.worktree, true);
    assert.equal(x.s.edit("wt", { prompt: "q", folder: x.plain, schedule: { kind: "manual" } }).task.worktree, false);
  } finally { x.done(); }
});

// (BY FOLDER since 2026-12-15, the owner: every task in the folder shares the list; SD5b.)
test("SD5 Always allowed: a run's saved approvals are kept for its folder, handed to its later runs, and removed one by one", () => {
  const x = setup();
  try {
    x.s.create({ name: "ap", prompt: "p", folder: x.plain, schedule: { kind: "manual" } });
    assert.equal(x.s.allow("ap", "Bash(npm test)").ok, true);
    x.s.allow("ap", "Bash(npm test)");
    x.s.allow("ap", "  Edit  ");
    assert.deepEqual(x.s.get("ap").allowed, ["Bash(npm test)", "Edit"]);
    assert.match(x.s.allow("ap", "a\nb").error, /not a rule/);
    assert.match(x.s.allow("ap", "x".repeat(501)).error, /not a rule/);
    assert.match(x.s.allow("none", "Edit").error, /No such task/);
    x.s.runNow("ap");
    assert.deepEqual(x.runs[0].allowed, ["Bash(npm test)", "Edit"]);
    x.s.ended(x.runs[0].id);
    assert.equal(x.s.revoke("ap", "Edit").ok, true);
    assert.deepEqual(x.s.get("ap").allowed, ["Bash(npm test)"]);
    assert.match(x.s.revoke("ap", "Edit").error, /not saved for this folder/);
    // (Kept on disk, by folder.)
    const disk = JSON.parse(readFileSync(join(x.d, "t.json"), "utf8"));
    assert.deepEqual(disk.allowedBy[x.plain], ["Bash(npm test)"]); assert.equal("allowed" in disk.tasks[0], false);
    for (let i = 0; i < S.ALLOWED_MAX; i++) x.s.allow("ap", "Bash(x" + i + ")");
    assert.match(x.s.allow("ap", "Bash(one more)").error, /saved approvals already/);
    assert.equal(S.cleanRule(" Read "), "Read"); assert.equal(S.cleanRule(5), "");
  } finally { x.done(); }
});

test("SD6 a run for someone else's GitHub event gets none of the task's approvals", () => {
  const sc = read("scheduled.js");
  assert.match(sc, /allowed: !stranger \? allowedOf\(t\)\.slice\(\) : \[\]/);
});

test("SD5b by folder: two tasks in one folder share the list (either page adds or removes); a task elsewhere has its own; old per-task lists move to their folder", () => {
  const x = setup();
  try {
    x.s.create({ name: "one", prompt: "p", folder: x.plain, schedule: { kind: "manual" } });
    x.s.create({ name: "two", prompt: "q", folder: x.plain, schedule: { kind: "manual" } });
    x.s.create({ name: "three", prompt: "r", folder: x.repo, schedule: { kind: "manual" } });
    x.s.allow("one", "Bash(npm test)");
    assert.deepEqual(x.s.get("two").allowed, ["Bash(npm test)"], "shared by the folder");
    assert.equal(x.s.get("two").allowedFolder, x.plain);
    assert.deepEqual(x.s.get("three").allowed, []);
    x.s.runNow("two");
    assert.deepEqual(x.runs[0].allowed, ["Bash(npm test)"]);
    assert.equal(x.s.revoke("two", "Bash(npm test)").ok, true);
    assert.deepEqual(x.s.get("one").allowed, []);
  } finally { x.done(); }
  // An old file: each task's own list goes to its folder's, once, and is saved that way.
  const y = setup();
  try {
    writeFileSync(join(y.d, "t2.json"), JSON.stringify({ tasks: [
      { name: "a", folder: y.plain, schedule: { kind: "manual" }, mode: "default", enabled: true, allowed: ["Edit", "Bash(npm test)"] },
      { name: "b", folder: y.plain, schedule: { kind: "manual" }, mode: "default", enabled: true, allowed: ["Bash(npm test)", "Write"] },
      { name: "c", folder: y.repo, schedule: { kind: "manual" }, mode: "default", enabled: true, allowed: ["Read"] },
      { name: "d", folder: "__proto__", schedule: { kind: "manual" }, mode: "default", enabled: true, allowed: ["Edit"] },
    ] }));
    const s2 = S.makeScheduled({ dataFile: join(y.d, "t2.json"), home: join(y.d, "h2"), isTrusted: () => true, deliver: () => true });
    assert.deepEqual(s2.get("b").allowed, ["Edit", "Bash(npm test)", "Write"]);
    assert.deepEqual(s2.get("c").allowed, ["Read"]);
    assert.deepEqual(s2.get("d").allowed, ["Edit"], "any folder text is a plain key");
    const disk = JSON.parse(readFileSync(join(y.d, "t2.json"), "utf8"));
    assert.deepEqual(disk.allowedBy[y.plain], ["Edit", "Bash(npm test)", "Write"]);
    assert.ok(disk.tasks.every((t) => !("allowed" in t)));
  } finally { y.done(); }
});

test("SD7 Include completed: a one-time task that already ran is marked completed (the page hides it unless asked)", () => {
  const x = setup();
  try {
    const at = new Date(2026, 11, 15, 9, 0).getTime();
    x.s.fromChat({ op: "create", folder: x.plain, args: { taskId: "once", prompt: "p", fireAt: "2026-12-15T09:00:00" } });
    assert.equal(x.s.get("once").completed, false);
    x.clock.t = at + S.jitterMs("once") + 60_000; x.s.tick();
    assert.equal(x.runs.length, 1);
    const t = x.s.get("once");
    assert.equal(t.enabled, false); assert.equal(t.completed, true);
    assert.match(x.s.fromChat({ op: "list" }).text, / · done \(it ran once\) · /);
    // (A paused task is not completed.)
    x.s.create({ name: "paused", prompt: "p", folder: x.plain, schedule: { kind: "manual" } }); x.s.setEnabled("paused", false);
    assert.equal(x.s.get("paused").completed, false);
  } finally { x.done(); }
});

test("SD8 Keep computer awake: off by default, kept in its file, holds prevent-app-suspension only while on, let go on quit", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "aw-")));
  const file = join(d, "keep-awake.json");
  const held = new Set(); let n = 0; const types = [];
  const blocker = { start: (t) => { types.push(t); held.add(++n); return n; }, stop: (id) => held.delete(id), isStarted: (id) => held.has(id) };
  try {
    const a = makeAwake({ file, blocker });
    assert.deepEqual(a.get(), { on: false, holding: false });
    assert.deepEqual(a.set(true), { on: true, holding: true });
    assert.deepEqual(types, ["prevent-app-suspension"]);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { on: true });
    a.set(true); assert.equal(held.size, 1, "one hold, not two");
    const b = makeAwake({ file, blocker: { ...blocker } });
    assert.equal(b.get().on, true, "remembered at the next start"); b.stop();
    assert.deepEqual(a.set(false), { on: false, holding: false });
    assert.equal(held.size, 0);
    a.set(true); a.stop(); assert.equal(held.size, 0, "quitting lets it sleep");
    writeFileSync(file, "not json"); assert.equal(makeAwake({ file, blocker }).get().on, false);
    assert.deepEqual(makeAwake({ file: join(d, "none.json"), blocker: null }).set(true), { on: true, holding: false });
  } finally { rmSync(d, { recursive: true, force: true }); }
  const main = read("main.js"), pre = read("preload.js"), pkg = JSON.parse(read("package.json"));
  assert.match(main, /powerSaveBlocker/);
  for (const k of ["awake:get", "awake:set", "sched:git", "sched:allow", "sched:revoke", "sched:changed"]) { assert.ok(main.includes(k), "main " + k); assert.ok(pre.includes(k), "preload " + k); }
  assert.ok(pkg.build.files.includes("awake.js") || JSON.stringify(pkg).includes("\"awake.js\""), "packaged");
});

test("SD9 local.js passes a chat's scheduled-task call to the app with the chat's own folder; nothing for a chat that isn't open", async () => {
  const { makeLocal } = require("../local.js");
  const d = realpathSync(mkdtempSync(join(tmpdir(), "lsc-")));
  const kids = [], seen = [];
  const spawn = () => { const c = new EventEmitter(); c.pid = 0; c.sent = []; c.send = (m) => c.sent.push(m); c.kill = () => {}; kids.push(c); return c; };
  try {
    const loc = makeLocal({ server: "https://gofarther.dev", script: "x.mjs", folders: { isTrusted: () => true }, installFile: join(d, "i.json"), platform: "linux", env: { PATH: "/usr/bin" }, spawn, gitChoice: () => ({ kind: "system", path: "git", dir: "" }), fetchFn: async () => Response.json({ credential: "c".repeat(40) }), onSched: async (o) => { seen.push(o); return { ok: true, text: "listed" }; } });
    await loc.signin({ token: "t", proof: "p" });
    loc.start({ chat: "sched-chat-1", folder: "/proj/a", token: "t" }).catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    const kid = kids[kids.length - 1];
    assert.ok(kid, "a runner was started");
    kid.emit("message", { type: "peer", id: 7, op: "sched", args: { op: "list", args: { folder: "/elsewhere" } } });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(seen, [{ chat: "sched-chat-1", folder: "/proj/a", op: "list", args: { folder: "/elsewhere" } }]);
    assert.deepEqual(kid.sent.find((m) => m.type === "peerReply"), { type: "peerReply", id: 7, value: { ok: true, text: "listed" } });
    assert.match((await loc.peer("not-open-chat", "sched", { op: "list" })).error, /can't be reached/);
    loc.stop({ chat: "sched-chat-1" });
  } finally { rmSync(d, { recursive: true, force: true }); }
  assert.match(read("main.js"), /onSched: \(o\) => sc\(\)\.fromChat\(\{ \.\.\.o, only: gloopyHome\(\)\.is\(o\.folder\)/);
});
