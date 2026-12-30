// HELPER IDS ARE RANDOM AND UNIQUE IN THE WHOLE CHAT (owner, 2026-12-14: as Claude Code; audit YELLOW-11). Before, an id was
// "agent-" + a count kept by each parent, so a helper and its own helper were both agent-1, and so were two helpers started
// in two messages of one chat (same output file, same transcript, one row on the page). Claude Code's docs show opaque ids
// ("a5c2e8f41b09d7a36", "a4d2c8f1e0b3a297") and one transcript a helper, agent-{agentId}.jsonl.
// The model is stubbed everywhere: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { outputIdOk, stopIdOk } from "../src/coder-helperchat.mjs";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const G = await import("../container/coder-agents.mjs");
const A = await import("../container/coder-agent.mjs");
const RUN = await import("../container/coder-local.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

const NEW_ID = /^a[0-9a-f]{16}$/;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const kOf = (startSub, extra = {}) => {
  const replies = [], events = [];
  return { replies, events, k: { reply: (t) => replies.push(t), emit: (e) => events.push(e), runs: new Map(), agents: new Map(), bg: new Map(), isSub: false, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } }, startSub, stopped: async () => false, env: {}, chat: { model: "grok-4.7" }, ...extra } };
};
const doneRun = (text) => ({ status: "done", messages: [{ role: "user", content: "task" }, { role: "assistant", content: text }], usage: [{ in: 1, out: 1 }] });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const idIn = (text) => (/agentId: (\S+)/.exec(String(text)) || [])[1] || "";

test("1 a helper's id is a random string in Claude Code's form, and the model is given it", async () => {
  const { k, replies } = kOf(async () => doneRun("report"));
  await G.agentToolCall({ id: "c1", name: "agent", args: { description: "a task", prompt: "look", run_in_background: false } }, k);
  const [id] = [...k.agents.keys()];
  assert.match(id, NEW_ID);
  assert.equal(id.length, "a5c2e8f41b09d7a36".length);
  assert.equal(idIn(replies[0]), id);
  assert.ok(G.AGENT_ID.test(id));
  assert.match(G.newAgentId(), NEW_ID);
});

test("2 fifty helpers, each started in its own message of a chat, get fifty different ids (all were agent-1)", async () => {
  const ids = new Set();
  for (let i = 0; i < 50; i++) {
    const { k } = kOf(async () => doneRun("r"));
    const got = await G.startAgent({ id: "c" + i, name: "agent", args: { description: "a task", prompt: "task " + i } }, k);
    await got.entry.promise;
    ids.add(got.entry.id);
  }
  assert.equal(ids.size, 50);
  for (const id of ids) assert.match(id, NEW_ID);
  // Fifty in one message too.
  const { k } = kOf(async () => doneRun("r"));
  for (let i = 0; i < 50; i++) await (await G.startAgent({ id: "d" + i, name: "agent", args: { description: "a task", prompt: "task " + i } }, k)).entry.promise;
  assert.equal(k.agents.size, 50);
  assert.equal([...k.agents.keys()].filter((id) => NEW_ID.test(id) && !ids.has(id)).length, 50);
});

test("3 an id already taken is never given again; forks get the same kind of id", async () => {
  const seq = ["a000000000000000a", "a000000000000000a", "a000000000000000b"];
  const { k } = kOf(async () => doneRun("r"), { newId: () => seq.shift() });
  const one = await G.startAgent({ id: "c1", name: "agent", args: { description: "a task", prompt: "one" } }, k);
  const two = await G.startAgent({ id: "c2", name: "agent", args: { description: "a task", prompt: "two" } }, k);
  assert.deepEqual([one.entry.id, two.entry.id], ["a000000000000000a", "a000000000000000b"]);
  const f = kOf(async () => doneRun("r"), { forkOf: () => ({ system: "sys", tools: [{ type: "function", function: { name: "bash" } }], messages: [] }) });
  const fork = await G.startAgent({ id: "c3", name: "agent", args: { description: "a task", prompt: "fork it", subagent_type: "fork" } }, f.k);
  assert.match(fork.entry.id, NEW_ID);
});

test("4 a helper and its own helper get different worktrees, named after their ids", async () => {
  const names = [];
  const worktree = { create: async (name) => { names.push(name); return { path: "/wt/" + name, branch: "b-" + name }; }, finish: async () => ({}) };
  const outer = kOf(async () => doneRun("r"), { worktree });
  const inner = kOf(async () => doneRun("r"), { worktree, isSub: true, depth: 1 });
  const a = await G.startAgent({ id: "c1", name: "agent", args: { description: "a task", prompt: "outer", isolation: "worktree" } }, outer.k);
  const b = await G.startAgent({ id: "c2", name: "agent", args: { description: "a task", prompt: "inner", isolation: "worktree" } }, inner.k);
  await a.entry.promise; await b.entry.promise;
  assert.equal(names.length, 2);
  assert.ok(names[0].startsWith("agent-" + a.entry.id + "-"), names[0]);
  assert.ok(names[1].startsWith("agent-" + b.entry.id + "-"), names[1]);
  assert.notEqual(names[0].slice(0, 23), names[1].slice(0, 23));
});

// ── A helper that starts its own helper, on Coder's real loop ──
test("5 nested: the helper and its own helper have different ids; list_agents, send_message and the chat's rows tell them apart", async () => {
  const events = [], seen = {};
  const ROOT = "/work/shop";
  const who = (req) => { const u = JSON.stringify((req.messages || []).filter((m) => m.role === "user")); return u.includes("INNER-TASK") ? "inner" : u.includes("OUTER-TASK") ? "outer" : "main"; };
  const at = { main: 0, outer: 0, inner: 0 };
  const toolOut = (req, id) => { const m = (req.messages || []).find((x) => x.role === "tool" && x.tool_call_id === id); return m ? String(m.content) : ""; };
  const send = async (req) => {
    const w = who(req), n = at[w]++;
    if (w === "main") {
      if (n === 0) return say("", [call("agent", { description: "outer", prompt: "OUTER-TASK", run_in_background: false }, "m1")]);
      seen.outerResult = seen.outerResult || toolOut(req, "m1");
      return say("Done.");
    }
    if (w === "outer") {
      if (n === 0) return say("", [call("agent", { description: "inner", prompt: "INNER-TASK", run_in_background: false }, "o1")]);
      if (n === 1) { seen.innerId = idIn(toolOut(req, "o1")); return say("", [call("list_agents", {}, "o2")]); }
      if (n === 2) { seen.outerList = toolOut(req, "o2"); return say("", [call("send_message", { to: seen.innerId, message: "ONE MORE THING" }, "o3")]); }
      seen.sendResult = seen.sendResult || toolOut(req, "o3");
      return say("OUTER-REPORT");
    }
    if (n === 0) return say("", [call("list_agents", {}, "i1")]);
    if (n === 1) { seen.innerList = toolOut(req, "i1"); return say("INNER-REPORT"); }
    seen.innerHeard = JSON.stringify(req.messages).includes("ONE MORE THING");
    return say("INNER-AGAIN");
  };
  const r = await A.runCoder({
    send, exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }),
    emit: (e) => events.push(e), sleep: async () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "ids-1214", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false,
  }, { text: "go", mode: "auto" });
  assert.equal(r.status, "done");
  const outerId = idIn(seen.outerResult), innerId = seen.innerId;
  assert.match(outerId, NEW_ID);
  assert.match(innerId, NEW_ID);
  assert.notEqual(outerId, innerId, "a helper's own helper had its parent's id");
  // Inside the outer helper: itself and its helper, two different ids.
  assert.ok(seen.outerList.includes("- " + outerId + " (you)"), seen.outerList.slice(0, 200));
  assert.ok(seen.outerList.includes("- " + innerId + " · general-purpose"), seen.outerList.slice(0, 300));
  assert.ok(seen.innerList.includes("- " + innerId + " (you)"), seen.innerList.slice(0, 200));
  // send_message by the inner helper's id reached the inner helper, and its answer came back under the same id.
  assert.equal(seen.innerHeard, true);
  assert.match(seen.sendResult, /INNER-AGAIN/);
  assert.equal(idIn(seen.sendResult), innerId);
  // The chat's lines: one for each, each with its own id; the inner one hangs under the outer one's line.
  const lines = {};
  for (const e of events) if (e.type === "agent") lines[e.id] = e;
  assert.equal(lines.m1.agentId, outerId);
  const innerLine = lines[outerId + "-o1"];
  assert.ok(innerLine, Object.keys(lines).join(" "));
  assert.equal(innerLine.agentId, innerId);
  assert.equal(innerLine.parent, "m1");
  assert.ok(events.some((e) => e.type === "bash" && e.id === outerId + "-" + innerId + "-i1" && e.parent === outerId + "-o1"));
});

// ── Two background helpers started in two messages of one chat, on the real local runner ──
test("6 two messages, two background helpers at once: their own ids, output files, transcripts and rows", async () => {
  const base = mkdtempSync(path.join(tmpdir(), "agentid-"));
  const dirs = {}; for (const d of ["app", "home", "mem", "git", "bg"]) { dirs[d] = path.join(base, d); mkdirSync(dirs[d]); }
  writeFileSync(path.join(dirs.app, "a.txt"), "hi\n");
  const seen = {}; const at = { main: 0, A: 0, B: 0 };
  const toolOut = (req, id) => { const m = (req.messages || []).find((x) => x.role === "tool" && x.tool_call_id === id); return m ? String(m.content) : ""; };
  let releaseA = false;
  const send = async (req) => {
    if (!Array.isArray(req.tools) || !req.tools.length) return say("");
    const users = (req.messages || []).filter((m) => m.role === "user");
    if (JSON.stringify(users.slice(-1)).includes("Write only the message the owner would most likely send you next")) return say("");
    const u = JSON.stringify(users);
    const w = u.includes("HELPER-A-TASK") ? "A" : u.includes("HELPER-B-TASK") ? "B" : "main";
    const n = at[w]++;
    if (w === "A") { if (n === 0) return say("", [call("bash", { command: "echo A-STEP-MARK" }, "a1")]); for (let i = 0; i < 400 && !releaseA; i++) await sleep(25); return say("REPORT-OF-A"); }
    if (w === "B") { if (n === 0) return say("", [call("bash", { command: "echo B-STEP-MARK" }, "b1")]); for (let i = 0; i < 1200 && !releaseA; i++) await sleep(25); return say("REPORT-OF-B"); }
    if (n === 0) return say("", [call("agent", { description: "task A", prompt: "HELPER-A-TASK", run_in_background: true }, "m1")]);
    if (n === 1) { seen.a = toolOut(req, "m1"); return say("first message over"); }
    if (n === 2) return say("", [call("agent", { description: "task B", prompt: "HELPER-B-TASK", run_in_background: true }, "m2")]);
    if (n === 3) { seen.b = toolOut(req, "m2"); return say("second message over"); }
    return say("heard");
  };
  const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", HOME: dirs.home, CODER_ENABLE_PROMPT_SUGGESTION: "false" };
  const r = await RUN.makeLocalRunner({ folder: dirs.app, send, home: dirs.home, login: {}, env: ENV, platform: "linux", memRoot: dirs.mem, gitRoot: dirs.git, bgRoot: dirs.bg });
  const project = "local-ids";
  let messages = [];
  const turn = async (text) => {
    const t = await r.call("POST", "/turn", { project, text, messages, mode: "bypassPermissions", allowBypass: true, rules: { allow: [] } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let i = 0; i < 1500 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(20); }
    assert.ok(st && st.result, "the turn did not end");
    if (Array.isArray(st.result.messages)) messages = st.result.messages;
    return st;
  };
  const get = async (p) => (await r.call("GET", p)).body;
  try {
    await turn("first");
    const st2 = await turn("second");
    const aId = idIn(seen.a), bId = idIn(seen.b);
    assert.match(aId, NEW_ID);
    assert.match(bId, NEW_ID);
    assert.notEqual(aId, bId, "two helpers running at once had the same id");
    // Each its own output file.
    const fileOf = (t) => (/outputFile: (\S+)/.exec(t) || [])[1];
    assert.ok(fileOf(seen.a).endsWith("/" + aId + ".output"), seen.a.slice(0, 300));
    assert.ok(fileOf(seen.b).endsWith("/" + bId + ".output"));
    assert.notEqual(fileOf(seen.a), fileOf(seen.b));
    // The chat's line for B names B's id.
    assert.ok(st2.events.some((e) => e.type === "agent" && e.id === "m2" && e.agentId === bId));
    // The page's list: two rows, two ids. Each helper's transcript by its own id.
    let bgs = (await get("/bgstate?project=" + project)).background;
    for (let i = 0; i < 100 && bgs.length < 2; i++) { await sleep(20); bgs = (await get("/bgstate?project=" + project)).background; }
    assert.deepEqual(bgs.map((b) => b.agentId).sort(), [aId, bId].sort());
    let ta = null, tb = null;
    for (let i = 0; i < 200; i++) { ta = await get("/bgout?project=" + project + "&id=" + aId); tb = await get("/bgout?project=" + project + "&id=" + bId); if (ta.count >= 1 && tb.count >= 1) break; await sleep(20); }
    assert.equal(ta.prompt, "HELPER-A-TASK");
    assert.equal(tb.prompt, "HELPER-B-TASK", "B's transcript showed another helper's");
    assert.equal(ta.steps[0].arg, "echo A-STEP-MARK");
    assert.equal(tb.steps[0].arg, "echo B-STEP-MARK");
    releaseA = true;
    let out = "";
    for (let i = 0; i < 300 && !out.includes("REPORT-OF-A"); i++) { try { out = readFileSync(fileOf(seen.a), "utf8"); } catch { out = ""; } await sleep(20); }
    assert.match(out, /REPORT-OF-A/);
    assert.doesNotMatch(readFileSync(fileOf(seen.b), "utf8"), /REPORT-OF-A/);
  } finally {
    releaseA = true;
    await Promise.resolve(r.close()).catch(() => {});
    rmSync(base, { recursive: true, force: true });
  }
});

test("6b stop_job in a nested setup: the chat's background helper and a helper's background helper; the id named is the one stopped", async () => {
  let free = null; const gate = new Promise((ok) => { free = ok; });
  const main = kOf(async () => { await gate; return doneRun("r"); });
  const sub = kOf(async () => { await gate; return doneRun("r"); }, { isSub: true, depth: 1 });
  await G.agentToolCall({ id: "c1", name: "agent", args: { description: "the chat's", prompt: "one", run_in_background: true } }, main.k);
  await G.agentToolCall({ id: "c2", name: "agent", args: { description: "the helper's", prompt: "two", run_in_background: true } }, sub.k);
  const outerId = idIn(main.replies[0]), innerId = idIn(sub.replies[0]);
  assert.match(outerId, NEW_ID); assert.match(innerId, NEW_ID);
  assert.notEqual(outerId, innerId);
  const all = new Set([main.k.bg, sub.k.bg]);
  assert.deepEqual(G.runningBgAgents(all, main.k.bg).map((a) => a.id).sort(), [outerId, innerId].sort());
  const r = G.stopAnyBgTask(all, innerId);
  assert.equal(JSON.parse(r.text).task_id, innerId);
  assert.match(r.text, /the helper's/);
  assert.equal(sub.k.agents.get(innerId).stopReq, true);
  assert.notEqual(main.k.agents.get(outerId).stopReq, true, "the chat's own helper was stopped in its place");
  free();
  await main.k.agents.get(outerId).promise; await sub.k.agents.get(innerId).promise;
});

// ── Chats saved before the change (agent-N ids) ──
test("7 an old chat's kept helpers still resume by earlier-N; an old agent-N answers as before; a new id still reaches its helper in a later message", async () => {
  const old = [
    { id: "earlier-1", agentId: "agent-1", name: "scout", type: "general-purpose", description: "first", status: "completed", messages: [{ role: "user", content: "t" }, { role: "assistant", content: "r" }] },
    { id: "earlier-2", agentId: "agent-1", name: "", type: "general-purpose", description: "second", status: "completed", messages: [{ role: "user", content: "t" }, { role: "assistant", content: "r" }] },
    { id: "earlier-3", agentId: "a0123456789abcdef", name: "", type: "general-purpose", description: "third", status: "completed", messages: [{ role: "user", content: "t" }, { role: "assistant", content: "r" }] },
  ];
  assert.equal(G.earlierView(old)[0].agentId, "agent-1");
  assert.match(G.earlierAgentsNote(old), /- earlier-1 \(name: scout\)/);
  const prompts = [];
  const { k, replies } = kOf(async (o) => { prompts.push(o.prompt); return doneRun("again"); });
  assert.equal(G.seedEarlier(k.agents, old), 3);
  await G.agentToolCall({ id: "s1", name: "send_message", args: { to: "earlier-2", message: "more on the second" } }, k);
  assert.match(replies[0], /again/);
  assert.match(prompts[0], /more on the second/);
  await G.agentToolCall({ id: "s2", name: "send_message", args: { to: "scout", message: "more on the first" } }, k);
  assert.match(prompts[1], /more on the first/);
  await G.agentToolCall({ id: "s3", name: "send_message", args: { to: "agent-1", message: "which one?" } }, k);
  assert.match(replies[2], /no agent is called agent-1/);
  assert.equal(prompts.length, 2);
  await G.agentToolCall({ id: "s4", name: "send_message", args: { to: "a0123456789abcdef", message: "more on the third" } }, k);
  assert.match(prompts[2], /more on the third/);
  // A new helper in a chat that has old ones never takes an old one's id; the kept list carries both kinds on.
  const made = await G.startAgent({ id: "c9", name: "agent", args: { description: "a task", prompt: "new one" } }, k);
  await made.entry.promise;
  assert.match(made.entry.id, NEW_ID);
  const kept = G.earlierOf(k.agents, old, 5);
  assert.deepEqual(kept.map((p) => p.id), ["earlier-1", "earlier-2", "earlier-3", "earlier-4"]);
  assert.deepEqual(kept.map((p) => p.agentId), ["agent-1", "agent-1", "a0123456789abcdef", made.entry.id]);
});

test("8 both shapes of id pass the checks on the way to a helper's transcript (the machine, the Worker, the page); nothing else does", () => {
  for (const ok of ["agent-1", "agent-12", "a5c2e8f41b09d7a36", "a0123456789abcdef"]) assert.ok(G.AGENT_ID.test(ok), ok);
  for (const bad of ["", "a5c2", "a5c2e8f41b09d7a36x", "A5C2E8F41B09D7A36", "b5c2e8f41b09d7a36", "h1", "job1", "earlier-1", "../x", "agent-", "agent-1/../x"]) assert.ok(!G.AGENT_ID.test(bad), bad);
  const shape = "/^(?:a[0-9a-f]{16}|agent-[0-9a-z-]{1,40})$/";
  assert.equal(String(G.AGENT_ID), shape);
  // (The page and the Worker ask by a row's id too since 2026-12-30: one rule each, for the transcript, Stop and a message.)
  const inPage = new Function("return " + /const HELPER_KEY = (\/.+\/);/.exec(PAGE)[1])();
  for (const ok of ["agent-1", "agent-12", "a5c2e8f41b09d7a36", "a0123456789abcdef", "h1", "earlier-1"]) assert.ok(inPage.test(ok) && outputIdOk(ok) && stopIdOk(ok), ok);
  for (const bad of ["", "a5c2", "a5c2e8f41b09d7a36x", "A5C2E8F41B09D7A36", "b5c2e8f41b09d7a36", "../x", "agent-", "agent-1/../x", "h1/x"]) assert.ok(!inPage.test(bad) && !outputIdOk(bad) && !stopIdOk(bad), bad);
  assert.ok(ROUTES.includes("if (!outputIdOk(want)) return json(") && ROUTES.includes("if (!stopIdOk(job)) return json("));
  assert.match(SERVER, /if \(!AGENT_ID\.test\(agentId\)\) return;/);
  assert.match(SERVER, /if \(AGENT_ID\.test\(aid\)\) \{ const k = helperByAgent\(project, aid\);/);
  // Nothing makes the counted ids any more, and nothing reads a number out of one.
  const AGENTS = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(AGENTS, /"agent-" \+ \(k\.agents\.size/);
  for (const src of [PAGE, ROUTES, SERVER, AGENTS]) assert.doesNotMatch(src, /agent-\(\\d|agent-\\d/);
});

// ── The page ──
const cut = (from, to) => { const i = PAGE.indexOf(from); assert.ok(i >= 0, "not in the page: " + from); const j = PAGE.indexOf(to, i); assert.ok(j > i, "not in the page: " + to); return PAGE.slice(i, j); };
const helperLines = (evs) => { const o = {}; for (const e of evs) if (e.type === "agent") o[e.id] = { ...(o[e.id] || {}), ...e }; return o; };
const earlierRows = (events, earlier) => new Function("S", "helperLines", "helperState", "bgEarlierList", cut("  function bgTree(rows) {", "  // (The path back to main,") + cut("  function earlierTreeRows() {", "  // (The path back to main,") + "\nreturn earlierTreeRows;")({ events }, helperLines, (h) => h.status, () => earlier)();

test("9 the page: a chat saved with agent-N ids still shows its helpers, nested ones under their parent", () => {
  const events = [
    { type: "agent", id: "c1", agentId: "agent-1", description: "review", prompt: "review the parser", status: "done" },
    { type: "agent", id: "agent-1-c2", parent: "c1", agentId: "agent-1", description: "verify finding 1", status: "done" },
    { type: "agent", id: "agent-1-agent-1-c3", parent: "agent-1-c2", agentId: "agent-1", description: "deeper", status: "done" },
    { type: "agent", id: "c9", agentId: "agent-2", description: "other", prompt: "other", status: "done" },
  ];
  const earlier = [{ id: "earlier-1", agentId: "agent-1", desc: "review", prompt: "review the parser", status: "done" }, { id: "earlier-2", agentId: "agent-2", desc: "other", prompt: "other", status: "done" }];
  assert.deepEqual(earlierRows(events, earlier).map((r) => [r.id, r._depth, r._more]), [["earlier-2", 0, 0], ["earlier-1", 0, 2], ["ev:agent-1-c2", 1, 1], ["ev:agent-1-agent-1-c3", 2, 0]]);
});

test("10 the page: the same chat with the new ids shows the same rows, and two running helpers are two rows", () => {
  const X = "a1111111111111111", Y = "a2222222222222222", Z = "a3333333333333333", W = "a4444444444444444";
  const events = [
    { type: "agent", id: "c1", agentId: X, description: "review", prompt: "review the parser", status: "done" },
    { type: "agent", id: X + "-c2", parent: "c1", agentId: Y, description: "verify finding 1", status: "done" },
    { type: "agent", id: X + "-" + Y + "-c3", parent: X + "-c2", agentId: Z, description: "deeper", status: "done" },
    { type: "agent", id: "c9", agentId: W, description: "other", prompt: "other", status: "done" },
  ];
  const earlier = [{ id: "earlier-1", agentId: X, desc: "review", prompt: "review the parser", status: "done" }, { id: "earlier-2", agentId: W, desc: "other", prompt: "other", status: "done" }];
  assert.deepEqual(earlierRows(events, earlier).map((r) => [r.id, r._depth, r._more]), [["earlier-2", 0, 0], ["earlier-1", 0, 2], ["ev:" + X + "-c2", 1, 1], ["ev:" + X + "-" + Y + "-c3", 2, 0]]);
  const m = /const bgOnce = (\(rows\) => \{.*?\});\n/.exec(PAGE);
  assert.ok(m);
  const bgOnce = new Function("bgIsHelper", "return " + m[1])((b) => b && (b.helper === "agent" || b.helper === "workflow"));
  // Two helpers running at once, each with its own id: both rows stay. (With the counted ids both were agent-1: one row.)
  assert.equal(bgOnce([{ id: "h1", helper: "agent", agentId: X }, { id: "h2", helper: "agent", agentId: W }]).length, 2);
  assert.equal(bgOnce([{ id: "h1", helper: "agent", agentId: "agent-1" }, { id: "h2", helper: "agent", agentId: "agent-1" }]).length, 1);
});
