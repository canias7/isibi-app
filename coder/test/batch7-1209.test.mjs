// BATCH 7 (2026-12-09): background tasks, stop_job and the task tools made to match the reference app. K1 one agent of a
// workflow stopped while the others go on; K2 a workflow agent's own background commands stop when it hands back; K3 /clear
// keeps background work running; K4 a helper's notice says it only waits on its own background work, or that a message came
// too late; 5 a command moved at its timeout is told apart from one sent to the background on purpose; 6 a backgrounded cd;
// 7 no made-up result for a helper still running; 8 the to-do's activeForm; 9 stop_job names the task's description;
// 10 rules naming TaskOutput or BashOutput quietly kept; 11 a TaskCompleted hook whose script can't be opened; 12 the
// background list names the helper that started a command; 13 an instant background command keeps its output, a helper
// resumed after a stop works (and a stop during the resume holds), a background helper wakes when its last command ends,
// parallel task updates lose nothing. The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const TK = await import("../container/coder-tasks.mjs");
const P = await import("../container/coder-perms.mjs");
const H = await import("../container/coder-hooks.mjs");

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 3, out: 2 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/batch7";
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "batch7", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text, more = {}) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...more });
const toolText = (msgs, id) => String((msgs.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "");
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("K1: stop_job with a workflow agent's id stops that agent only; the run's control names it", () => {
  const skipped = [];
  const control = { stopAgent: (id) => { if (id === "wf-3-2") { skipped.push(id); return "check b.js"; } return ""; } };
  const live = new Map([["wf-3", control]]);
  const r = G.stopWorkflowAgent(live, "wf-3-2");
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.text), { message: "Successfully stopped task: wf-3-2 (check b.js)", task_id: "wf-3-2", task_type: "local_agent" });
  assert.deepEqual(skipped, ["wf-3-2"], "only that agent");
  assert.equal(G.stopWorkflowAgent(live, "wf-3-9").code, 1, "one not running is said so");
  assert.equal(G.stopWorkflowAgent(live, "wf-3"), null, "the whole run is stop_job's other path");
  assert.equal(G.stopWorkflowAgent(live, "agent-1"), null);
  assert.equal(G.stopWorkflowAgent(null, "wf-3-2"), null);
  // Each workflow row carries its agent's id, and stop_job's description says it can stop one.
  assert.match(src("../container/coder-agents.mjs"), /row\.agentId = o\.tag\.replace\(\/-\$\/, ""\);/);
  assert.match(src("../container/coder-agent.mjs"), /stopWorkflowAgent\(deps\.wfLive, asText\(c\.args\.job\)\)/);
  assert.match(src("../container/coder-agent.mjs"), /or one agent of a running workflow \(its agent id, the taskId then -<n>\), which stops while the others go on\./);
});

test("K2: a workflow agent's own background commands and monitors all stop when it hands back; a plain background helper's keep running", () => {
  const started = [{ pid: 1 }, { pid: 2, monitor: true }];
  assert.deepEqual(A.subJobsToStop(started, { background: true, workflow: true }), started, "a workflow's agent: everything");
  assert.deepEqual(A.subJobsToStop(started, { background: true }), [], "a background helper's commands keep running after its answer");
  assert.deepEqual(A.subJobsToStop(started, { background: true, stopped: true }), [{ pid: 2, monitor: true }]);
  assert.deepEqual(A.subJobsToStop(started, {}), started, "a foreground helper: everything");
  assert.match(src("../container/coder-agents.mjs"), /background: true, workflow: true, system: o\.s/, "workflow agents are started as such");
  // Its own connectors close at its end too (startSub's finally).
  assert.match(src("../container/coder-agent.mjs"), /finally \{ if \(subChrome\) await subChrome\.end\(\); if \(inl\) await inl\.close\(\)\.catch\(\(\) => \{\}\); await stopSubJobs\(deps\.bg, subJobsToStop\(subStarted, \{ background: subBg === true, workflow: subWf === true,/);
});

test("K3: after /clear, background commands from before keep running and are listed; nothing is stopped", async () => {
  const seen = [], stops = [];
  await A.runCoder({ send: async (req) => { seen.push(req); return say("Ok."); }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, bg: { kept: async () => [{ id: "job2", pid: 7, log: "/out/bg-2.log", command: "npm run dev", desc: "Start the dev server", at: Date.now() - 60000 }], alive: async () => true, status: async () => ({ alive: true }), stop: async (pid) => { stops.push(pid); return true; } } }, { text: "hello", cleared: true });
  assert.ok(seen[0].messages.some((m) => m.role === "user" && /a background command is still running from earlier: job2 "Start the dev server"/.test(String(m.content))), "the new conversation still knows of it");
  assert.deepEqual(stops, [], "the cleared conversation stopped nothing");
  // The page's /clear only empties the conversation: no Stop of a background command, helper or workflow.
  const page = src("../public/coder.js");
  const clear = page.slice(page.indexOf("async function localClear("), page.indexOf("// A MESSAGE TYPED WHILE CODER WORKS IN A LOCAL CHAT"));
  assert.ok(clear.length > 200);
  assert.doesNotMatch(clear, /stopBg|bgStopAll|wfControl|\/stop/);
});

test("K4: a helper's notice says when it only waits on its own background work, and when a message came too late", () => {
  assert.equal(G.ownWorkNote(1), "Its answer is complete; it is only waiting on its own background work: 1 background command it started is still running. Nothing else is pending, and you are told when each ends.");
  assert.match(G.ownWorkNote(3), /3 background commands it started are still running/);
  assert.equal(G.lateMsgNote(1), "A message sent to it arrived too late for its result: it ended before reading it, so this result does not answer it. send_message to it again resumes it with the message.");
  assert.match(G.lateMsgNote(2), /^2 messages sent to it arrived too late for its result: it ended before reading them/);
  const s = src("../container/coder-agents.mjs");
  assert.match(s, /const extra = \(ownLeft \? "\\n" \+ ownWorkNote\(ownLeft\) : ""\) \+ \(lateMsgs\.length \? "\\n" \+ lateMsgNote\(lateMsgs\.length, entry\.mate === true\) : ""\);/);
  assert.match(s, /\+ \(waiting \? "\\n" \+ WT_WAIT_NOTE : ""\)\n    \+ extra/);
});

test("5: a command moved to the background at its timeout says it was not sent there on purpose; one asked to run there does not", async () => {
  const steps = [say("", [call("bash", { command: "npm test", description: "Run the tests" }, "b1"), call("bash", { command: "npm run dev", description: "Start the dev server", run_in_background: true }, "b2")]), say("Done.")];
  let n = 0, j = 0;
  const r = await A.runCoder(base(async () => steps[Math.min(n++, steps.length - 1)], { exec: async (o) => (o.tool ? { code: 0, output: "" } : { code: -1, background: true, pid: 900 + ++j, log: "/out/bg-" + j + ".log", output: "" }), bg: { alive: async () => true, stop: async () => true } }), opts("go"));
  const moved = toolText(r.messages, "b1"), asked = toolText(r.messages, "b2");
  assert.match(moved, /did not complete within its \d+s timeout and was moved to the background/);
  assert.ok(moved.includes(A.BG_TIMEOUT_NOTE), moved);
  assert.match(A.BG_TIMEOUT_NOTE, /You did not ask for this command to run in the background: it was moved there only because it was still running at its timeout\. It may be hung/);
  assert.match(asked, /^Command running in background with ID:/);
  assert.ok(!asked.includes(A.BG_TIMEOUT_NOTE), "one sent there on purpose is not called hung");
});

test("6: a cd in a background command is said not to change the folder", () => {
  assert.ok(A.CWD_WORDS.test("cd web && npm run dev"));
  assert.ok(!A.CWD_WORDS.test("npm run dev"));
  // (The machine's words, tried end to end in cwd.test.mjs: "Session cwd remains <dir>; directory changes made by the
  // backgrounded command do not apply to subsequent commands.")
  assert.match(src("../container/server.mjs"), /if \(CWD_WORDS\.test\(command\)\) notes\.push\("Session cwd remains " \+ saidDir\(t\.cwd\) \+ "; directory changes made by the backgrounded command do not apply to subsequent commands\."\)/);
});

test("7: a background helper's or workflow's launch tells Coder never to make up its result", () => {
  assert.equal(G.NO_MADE_UP_RESULT, "Until you are notified that it finished, you do not know its result: never guess or make one up. If asked about it before then, say it is still running and wait for its real result.");
  const s = src("../container/coder-agents.mjs");
  assert.equal(s.split("NO_MADE_UP_RESULT").length - 1, 3, "declared, then in the agent's and the workflow's launch");
});

test("8: the task list shows an in-progress task's activeForm, else its subject", () => {
  const st = { mark: 0, tasks: [
    { id: "1", subject: "Run tests", description: "d", activeForm: "Running tests", status: "in_progress", blocks: [], blockedBy: [] },
    { id: "2", subject: "Fix bug", description: "d", activeForm: "Fixing bug", status: "pending", blocks: [], blockedBy: [] },
    { id: "3", subject: "Ship", description: "d", status: "in_progress", blocks: [], blockedBy: [] },
  ] };
  assert.deepEqual(TK.pageItems(st), [{ text: "Running tests", status: "in_progress" }, { text: "Fix bug", status: "pending" }, { text: "Ship", status: "in_progress" }]);
  assert.deepEqual(TK.todoItems([{ content: "Build", activeForm: "Building", status: "in_progress" }]), [{ text: "Building", status: "in_progress" }]);
});

test("9: stop_job's answer names the stopped command's description (its command when it has none)", async () => {
  const steps = [say("", [call("bash", { command: "python3 -m http.server 8000", description: "Serve the folder", run_in_background: true }, "b1")]), say("", [call("stop_job", { job: "job1" }, "s1")]), say("Done.")];
  let n = 0, running = true;
  const events = [];
  const r = await A.runCoder(base(async () => steps[Math.min(n++, steps.length - 1)], { exec: async (o) => (o.tool ? { code: 0, output: "" } : { code: -1, background: true, pid: 4242, log: "/srv/bg/bg-1.log", output: "" }), bg: { alive: async () => running, stop: async () => { running = false; return true; } }, emit: (e) => events.push(e) }), opts("serve"));
  assert.equal(JSON.parse(toolText(r.messages, "s1")).message, "Successfully stopped task: job1 (Serve the folder)");
  assert.equal(events.find((e) => e.type === "result" && e.id === "s1").output, "Successfully stopped task: job1 (Serve the folder)");
});

test("10: permission rules naming the removed TaskOutput or BashOutput are kept, never match, and get no warning", () => {
  for (const r of ["TaskOutput", "BashOutput", "TaskOutput(*)", "BashOutput(job1)"]) {
    assert.equal(P.ruleKept(r), true, r);
    assert.equal(P.ruleSaved(r), true, r);
    for (const k of ["allow", "ask", "deny"]) assert.equal(P.ruleWarning(k, r), null, k + " " + r);
  }
  assert.ok(P.ruleWarning("deny", "Bsh"), "a typo still gets its warning");
});

test("11: a TaskCompleted (or Stop) hook whose script can't be opened does not keep the task open", () => {
  const h = { type: "command", command: "sh .coder/hooks/check.sh" };
  for (const stderr of ["sh: 0: can't open .coder/hooks/check.sh", "sh: 0: Can't open .coder/hooks/check.sh", "bash: .coder/hooks/check.sh: No such file or directory", "python3: can't open file '/x/check.py': [Errno 2] No such file"]) {
    for (const ev of ["TaskCompleted", "Stop", "SubagentStop"]) {
      const o = H.hookResult(ev, { code: 2, stdout: "", stderr }, h);
      assert.equal(o.kind, "error", ev + ": " + stderr);
      assert.match(o.notice, /^Failed with non-blocking status code: /);
    }
  }
  assert.equal(H.hookResult("TaskCompleted", { code: 2, stdout: "", stderr: "tests still fail" }, h).kind, "block", "a real exit 2 still keeps it open");
});

test("12: the background list names the helper that started a command", () => {
  const s = src("../container/server.mjs");
  assert.match(s, /\.\.\.\(j\.monitor \? \{ monitor: true \} : \{\}\), \.\.\.\(j\.by \? \{ by: j\.by \} : \{\}\) \}\)\);/, "jobsOf gives it");
  assert.equal(s.split('...(typeof asker === "string" && asker ? { by: asker.slice(0, 120) } : {}),').length - 1, 2, "kept for a command moved there and for one that ended at once");
  assert.match(s, /monitor: !!j\.monitor, \.\.\.\(j\.by \? \{ by: j\.by \} : \{\}\),/, "and on its finished row");
  const page = src("../public/coder.js");
  assert.match(page, /const bgByWords = \(by\) => 'started by ' \+ /);
  assert.match(page, /\(b\.by && !bgIsHelper\(b\) \? '<span class="cd-bgp-type cd-bgp-by">' \+ esc\(bgByWords\(b\.by\)\) \+ '<\/span>' : ''\)/);
  // The helper's label goes with each of its commands (subExec's asker).
  let seen = null;
  const d = A.subExec([], { exec: async (o) => { seen = o; return { code: 0, output: "" }; } }, null, "check the API");
  return d.exec({ command: "npm run dev", inBg: true }).then(() => assert.equal(seen.asker, "check the API"));
});

test("13a: a background command that finishes at once keeps its output", async () => {
  const S = await import("../container/server.mjs");
  const http = await import("node:http");
  const root = await mkdtemp(join(tmpdir(), "coder-root-")), mem = await mkdtemp(join(tmpdir(), "coder-mem-")), git = await mkdtemp(join(tmpdir(), "coder-git-")), bgr = await mkdtemp(join(tmpdir(), "coder-bgr-"));
  const seen = [];
  let n = 0;
  const srv = http.createServer(S.createApp({ root, memRoot: mem, gitRoot: git, bgRoot: bgr, send: async (req) => { seen.push(req); return n++ ? say("Done.") : say("", [call("bash", { command: "echo instant-b7", description: "Say hi", run_in_background: true }, "i1")]); } }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const at = "http://127.0.0.1:" + srv.address().port;
  try {
    await fetch(at + "/turn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "b7-instant", text: "go", messages: [] }) });
    for (let i = 0; i < 100; i++) { const st = await (await fetch(at + "/state?project=b7-instant&since=0")).json(); if (st.result) break; await new Promise((ok) => setTimeout(ok, 100)); }
    const said = seen.flatMap((r) => r.messages).filter((m) => m.role === "tool" && m.tool_call_id === "i1").map((m) => String(m.content))[0] || "";
    assert.match(said, /^Command running in background with ID: job\d+\. Output is being written to: (\S+)\./);
    const log = /Output is being written to: (\S+?)\.(\s|$)/.exec(said)[1];
    const text = await readFile(log, "utf8");
    assert.match(text, /instant-b7\n/, "its output is in its file");
    assert.match(text, /\[finished, exit code 0\]\n$/);
  } finally { srv.close(); }
});

test("13b: a helper Coder stopped resumes when messaged; a stop that comes while it is being resumed holds", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const main = [say("", [call("agent", { subagent_type: "general-purpose", description: "slow", prompt: "slow work", name: "slowpoke" }, "a1")]), say("", [call("stop_job", { task_id: "slowpoke" }, "s1")]), say("Stopped it."), say("", [call("send_message", { to: "slowpoke", message: "carry on" }, "m1")]), say("ok")];
  let mi = 0, subN = 0;
  const send = async (req) => {
    if (isSub(req)) { subN++; if (subN === 1) { await gate; return say("", [call("read", { file_path: "a.js" }, "r1")]); } return say("Resumed and finished the work."); }
    mi++;
    if (mi === 3) setTimeout(release, 5);
    return main[Math.min(mi - 1, main.length - 1)];
  };
  const r = await A.runCoder(base(send), opts("go"));
  const m1 = toolText(r.messages, "m1");
  assert.match(m1, /Resumed and finished the work\./, m1);
  assert.match(m1, /· completed/);
  // Stopped while being resumed (the turn's stop arrives as the resumed run starts): it stays stopped.
  let release2, stopNow = false;
  const gate2 = new Promise((r) => { release2 = r; });
  const main2 = [say("", [call("agent", { subagent_type: "general-purpose", description: "slow", prompt: "slow work", name: "slowpoke" }, "a1")]), say("", [call("stop_job", { task_id: "slowpoke" }, "s1")]), say("Stopped it."), say("", [call("send_message", { to: "slowpoke", message: "carry on" }, "m1")]), say("ok")];
  let mj = 0, subM = 0;
  const send2 = async (req) => {
    if (isSub(req)) { subM++; if (subM === 1) { await gate2; return say("", [call("read", { file_path: "a.js" }, "r1")]); } stopNow = true; return say("", [call("read", { file_path: "b.js" }, "r2")]); }
    mj++;
    if (mj === 3) setTimeout(release2, 5);
    return main2[Math.min(mj - 1, main2.length - 1)];
  };
  const r2 = await A.runCoder(base(send2, { stopped: async () => stopNow }), opts("go"));
  const all = JSON.stringify(r2.messages);
  assert.doesNotMatch(all, /r2[^]*b\.js[^]*"content":"[^"]*1\t/, "the resumed run's step after the stop never ran");
  assert.ok(subM <= 2, "no further round after the stop");
});

test("13c: a background helper that answered wakes when its last own background command ends, and goes on", async () => {
  const main = [say("", [call("agent", { subagent_type: "general-purpose", description: "build", prompt: "start the build and report", name: "builder" }, "a1")]), say("Started it."), say("ok")];
  let mi = 0, subN = 0, polls = 0;
  const subSeen = [];
  const send = async (req) => {
    if (isSub(req)) {
      subN++; subSeen.push(req);
      if (subN === 1) return say("", [call("bash", { command: "npm run build", description: "Build", run_in_background: true }, "sb1")]);
      if (subN === 2) return say("Started the build.");
      return say("The build finished: all good.");
    }
    mi++;
    return main[Math.min(mi - 1, main.length - 1)];
  };
  const r = await A.runCoder(base(send, {
    exec: async (o) => (o.tool ? { code: 0, output: "[finished, exit code 0]\n" } : o.inBg ? { code: -1, background: true, pid: 77, log: "/out/bg-7.log", jobId: "job7", output: "" } : { code: 0, output: "" }),
    bg: { alive: async (pid) => (pid === 77 ? ++polls < 3 : false), stop: async () => true, status: async (pid) => (pid === 77 ? (polls < 3 ? (++polls, { alive: true }) : { alive: false, code: 0, why: "exit" }) : { alive: false }) },
    ownJobPollMs: 5,
  }), opts("go"));
  assert.ok(subN >= 3, "woken once its command ended");
  const woke = subSeen[2].messages.filter((m) => m.role === "user").map((m) => String(m.content)).join("\n");
  assert.match(woke, /the last of your own background commands ended, so you are woken to go on/);
  assert.match(woke, /Background command "Build" completed \(exit code 0\)/);
  assert.match(JSON.stringify(r.messages), /The build finished: all good\./, "its final report reached the chat");
  // A workflow's agent never waits (its commands stop at its hand-back).
  assert.match(src("../container/coder-agent.mjs"), /if \(!calls\.length && \(\(subagent && subagent\.background === true && subagent\.workflow !== true\) \|\| \(mateHelper && mateHelper\.background === true\)\)\) \{/);
  assert.equal(A.OWN_JOB_WAIT_MS, 240_000);
});

test("13d: task updates run in parallel lose nothing", async () => {
  let saved = null, loads = 0;
  const store = {
    // (A file: what was saved last is read back. Since 2026-12-21, TL4, the list is read fresh at each call, one call after
    // another, so the chat and its helpers share it.)
    load: async () => { loads++; await new Promise((r) => setTimeout(r, 20)); return saved ? JSON.parse(JSON.stringify(saved)) : { mark: 2, tasks: [{ id: "1", subject: "a", description: "a", status: "pending", blocks: [], blockedBy: [] }, { id: "2", subject: "b", description: "b", status: "pending", blocks: [], blockedBy: [] }] }; },
    save: async (st) => { await new Promise((r) => setTimeout(r, Math.random() * 10)); saved = JSON.parse(JSON.stringify(st)); },
  };
  const steps = [say("", [call("task_update", { taskId: "1", status: "in_progress" }, "u1"), call("task_update", { taskId: "2", metadata: { owner: "x" } }, "u2"), call("task_update", { taskId: "2", addBlockedBy: ["1"] }, "u3")]), say("Done.")];
  let n = 0;
  await A.runCoder(base(async () => steps[Math.min(n++, steps.length - 1)], { tasks: store, env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" } }), opts("go", { model: "grok-4" }));
  assert.equal(loads, 3, "read fresh at each of the three calls, one after another (TL4)");
  const t1 = saved.tasks.find((t) => t.id === "1"), t2 = saved.tasks.find((t) => t.id === "2");
  assert.equal(t1.status, "in_progress");
  assert.deepEqual(t2.metadata, { owner: "x" });
  assert.deepEqual(t2.blockedBy, ["1"]);
  assert.deepEqual(t1.blocks, ["2"]);
  // Two saves in the same millisecond each write a file of their own.
  assert.match(src("../container/coder-tasks.mjs"), /process\.pid \+ "\." \+ Date\.now\(\) \+ "\." \+ \+\+tmpN \+ "\.tmp"/);
});
