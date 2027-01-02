// A Mate's helpers on its cloud computer (2027-01-02): listed, opened, written to and stopped as Coder's; they work on while the person keeps chatting, and the
// Mate goes on by itself when one is done. Through the real Worker, host and machine service with a stand-in model. No network, no AI call.
// (The loop: mate-helpers-0102. The page: mate-helpers-page-0102. The browser: mate-helpers-browser-0102.)
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GLOOPY_ID } from "../src/coder-routes.mjs";
import { DUE_PREFIX } from "../src/gloopy-schedules.mjs";
import { rig, say, sleep, serviceNow } from "./fixtures/mate-rig.mjs";
import { livePass, makeHelperTabs } from "../container/server.mjs";
import { coderSend } from "../container/coder-model.mjs";
import { connectorCaller } from "../container/coder-agent.mjs";

const call = (name, args, id = "c" + Math.random().toString(36).slice(2, 9)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const until = async (f, n = 200) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await sleep(50); } return null; };
const isHelper = (q) => String(q.messages[0].content).startsWith("You are one of Mate's helpers");
/** What was said since its last answer: the person's words and the app's notes. */
const lastUser = (q) => q.messages.slice(q.messages.findLastIndex((m) => m.role === "assistant") + 1).filter((m) => m.role === "user").map((m) => String(m.content)).join("\n");
/** A Mate's cloud: `main(words, q)` answers the Mate, `helper(task, q)` a helper; `open(name)` lets that helper's held answer go. */
async function mates(t, { main, helper }) {
  const M = await serviceNow(); for (const m of [M.JOBS, M.HELPERS, M.FINISHED, M.FINISHED_LOGS, M.JOB_IDS]) m.clear();
  const r = await rig(); t.after(async () => { for (const m of [M, await serviceNow()]) m.endAllCommands(); for (const g of Object.values(r.held)) g(); r.stop(); });
  r.held = {}; r.hold4 = (name) => new Promise((ok) => { r.held[name] = ok; }); r.letGo = async (name) => { const f = await until(() => r.held[name]); assert.ok(f, name + " is at work"); delete r.held[name]; f(); };
  r.answer = async (q) => { if (!(q.tools || []).length) return say(/progress summary/.test(String(q.messages[0].content) + lastUser(q)) ? "Working on it" : '{"decision":"allow","kind":"none","why":""}'); return isHelper(q) ? helper(String(q.messages.find((m) => m.role === "user").content), q) : main(lastUser(q), q); };
  await r.go("gloopy");
  r.bg = (o = "", id = GLOOPY_ID) => r.json("projects/" + id + "/background" + (typeof o === "string" ? o : ""), { ...(typeof o === "object" ? { method: "POST", body: o } : {}) });
  // (The every-minute look, which is what tells an idle chat of its news here, as no wake goes out in a test.)
  r.woken = (f) => until(async () => { await r.tick(); await sleep(30); const s = await r.state(GLOOPY_ID); return !s.running && f(s) ? s : null; }, 120);
  return r;
}
const three = (q) => say("", [call("helpers", { tasks: [{ name: "Hotels", task: "Find hotels in Lisbon" }, { name: "Trains", task: "Find the trains" }, { name: "Food", task: "Find places to eat" }] }, "h1")]);
const answers = (s) => (s.events || []).filter((e) => e.type === "done").map((e) => e.text);

test("MHS1 three helpers go on while the person keeps chatting; each is listed, opened, written to and stopped; the Mate goes on by itself when one is done", async (t) => {
  const r = await mates(t, {
    main: (words, q) => (/plan a trip/.test(words) ? three(q) : /Started 3 helpers/.test(String(q.messages.at(-1).content)) ? say("Three helpers are on it.") : /weather/.test(words) ? say("Sunny all week.") : /a helper is done|helpers are done/.test(words) ? say("So far: " + (words.match(/^ {2}(Found: .*)$/m) || [, "nothing"])[1]) : say("Fine.")),
    helper: async (task, q) => { const name = /hotels/.test(task) ? "Hotels" : /trains/.test(task) ? "Trains" : "Food"; if (!q.messages.some((m) => m.role === "tool")) return say("", [call("bash", { command: "pwd", description: "Look around" })]); const told = q.messages.some((m) => m.role === "user" && /Only near the river/.test(String(m.content))); if (!told) await r.hold4(name); return say("Found: " + name + (told ? ", near the river" : "")); },
  });
  const sent = await r.send(GLOOPY_ID, "plan a trip"); assert.equal(sent.status, 200, JSON.stringify(sent));
  const a = await r.until(GLOOPY_ID); assert.equal(answers(a).at(-1), "Three helpers are on it.", "its answer comes while they work");
  const b = await until(async () => { const x = await r.bg(); return (x.background || []).length === 3 && Object.keys(r.held).length === 3 ? x : null; }); assert.ok(b, JSON.stringify(await r.bg()));
  assert.deepEqual(b.background.map((x) => [x.helper, x.desc]), [["agent", "Hotels"], ["agent", "Trains"], ["agent", "Food"]]);
  // The chat's own rows: one for each helper, Coder's; no "helpers" step beside them.
  const ev = a.events.filter((e) => e.type === "agent"); assert.deepEqual([...new Set(ev.map((e) => e.agentId))].length, 3); assert.equal(a.events.some((e) => e.type === "bash" && e.tool === "helpers"), false);
  // One opened: its task, its steps with what they gave back.
  const h = b.background[0], o = await r.bg("?output=" + h.agentId); assert.equal(o.status, 200, JSON.stringify(o)); assert.match(o.prompt, /Find hotels in Lisbon/); assert.equal(o.helper, "agent");
  assert.ok(o.chat && o.chat.state === "running" && o.chat.canMessage === true && o.chat.canStop === true && o.chat.events.some((e) => e.type === "task") && o.chat.events.some((e) => e.type === "bash" && e.command === "pwd") && o.chat.events.some((e) => e.type === "result" && /helpers\/hotels-/.test(String(e.output))), JSON.stringify(o.chat).slice(0, 600));
  // Written to by the person: it reads it at its next step.
  const m = await r.bg({ helper: h.agentId, qid: "qabcdef12", message: "Only near the river" }); assert.equal(m.status, 200, JSON.stringify(m));
  assert.equal((await r.bg({ helper: h.agentId, qid: "q!", message: "x" })).status, 400);
  // The person goes on chatting: a turn of its own, the helpers work on.
  await r.send(GLOOPY_ID, "how is the weather?"); const w = await r.until(GLOOPY_ID); assert.equal(answers(w).at(-1), "Sunny all week."); assert.equal((await r.bg()).background.length, 3, "still three");
  // One stopped by the person.
  const food = b.background[2], s = await r.bg({ id: food.id }); assert.equal(s.status, 200, JSON.stringify(s)); await r.letGo("Food");
  // One done: nobody writes, and the Mate goes on with what it found.
  await r.letGo("Trains"); const g = await r.woken((x) => answers(x).some((y) => /Found: Trains/.test(y))); assert.ok(g, JSON.stringify(answers(await r.state(GLOOPY_ID))));
  const asked = r.seen.filter((q) => !isHelper(q) && /helpers? (?:is|are) done/.test(lastUser(q))); assert.ok(asked.length >= 1);
  assert.ok(asked.some((q) => /Found: Trains/.test(lastUser(q)))); assert.ok(r.seen.filter((q) => !isHelper(q)).some((q) => q.messages.some((x) => /Helper “Food” was stopped/.test(String(x.content)))), "and that one was stopped");
  await r.letGo("Hotels"); const e = await r.woken((x) => answers(x).some((y) => /Found: Hotels, near the river/.test(y))); assert.ok(e, JSON.stringify(answers(await r.state(GLOOPY_ID))));
  assert.deepEqual((await r.bg()).background.filter((x) => !x.ended), [], "none is at work");
  assert.equal(r.events(GLOOPY_ID).filter((x) => x.type === "agent" && x.agentId === h.agentId).at(-1).status, "done", "its line in the chat ends too");
});

test("MHS2 helpers keep the computer awake while they work, and no longer", async (t) => {
  const r = await mates(t, { main: (w, q) => (/^go$/m.test(w) && !q.messages.some((m) => m.role === "tool") ? say("", [call("helpers", { tasks: [{ name: "Slow", task: "slow" }] }, "h1")]) : say("Ok.")), helper: async () => { await r.hold4("Slow"); return say("Found."); } });
  await r.send(GLOOPY_ID, "go"); await r.until(GLOOPY_ID); await until(() => r.held.Slow);
  const busy = async () => { const M = await serviceNow(); return M.helpersRunning(); };
  assert.equal(await busy(), 1); r.skew = 3600_000; await r.pool.sweep(); await sleep(50); assert.equal(r.driverLog.some((x) => /^sleep/.test(x)), false, "awake while it works");
  await r.letGo("Slow"); assert.ok(await until(async () => (await busy()) === 0)); assert.ok(await r.woken(() => r.seen.some((q) => /a helper is done/.test(lastUser(q)))));
  r.skew += 3600_000; assert.ok(await until(async () => { await r.pool.sweep(); return r.driverLog.some((x) => /^sleep/.test(x)); }, 60), "then it sleeps");
});

test("MHS3 a schedule's run answers once its helpers are done: what it sends is never half of it", async (t) => {
  const r = await mates(t, { main: (w, q) => (q.messages.some((m) => m.role === "tool") ? (/a helper is done/.test(lastUser(q)) ? say("The news: " + lastUser(q).match(/Found: \w+/)[0]) : say("Started.")) : say("", [call("helpers", { tasks: [{ name: "News", task: "news" }] }, "h1")])), helper: async () => { await sleep(300); return say("Found: rain"); } });
  const it = r.schedule("u1", { task: "Read the news." });
  await r.bucket.put("coder/u1/gloopy/schedules.json", JSON.stringify({ items: [it], day: "", runs: 0, log: [] })); await r.bucket.put(DUE_PREFIX + "u1.json", JSON.stringify({ uid: "u1", email: "me@x.y", next: it.next }));
  await r.settle(); const s = await r.state(GLOOPY_ID);
  assert.equal(answers(s).at(-1), "The news: Found: rain");
});

test("MHS4 the computer stops while helpers work: the Mate is told at its next message which were lost, and waits for none", async (t) => {
  const r = await mates(t, { main: (w, q) => (/^go$/m.test(w) ? say("", [call("helpers", { tasks: [{ name: "Long one", task: "long" }] }, "h1")]) : say("Ok.")), helper: async () => { await r.hold4("Long"); return say("Found."); } });
  await r.send(GLOOPY_ID, "go"); await r.until(GLOOPY_ID); await until(() => r.held.Long);
  await r.crash(); await r.send(GLOOPY_ID, "and now?"); await r.until(GLOOPY_ID);
  const q = r.seen.filter((x) => !isHelper(x)).at(-1); assert.ok(q.messages.some((m) => /restarted before background work reported back: "helper: Long one"/.test(String(m.content))), JSON.stringify(q.messages.slice(-3)).slice(0, 900));
});

test("MHS5 a Mate deleted ends its helpers; its computer runs none of them on", async (t) => {
  const r = await mates(t, { main: (w, q) => (/^go$/m.test(w) ? say("", [call("helpers", { tasks: [{ name: "Long one", task: "long" }] }, "h" + Math.random())]) : say("Ok.")), helper: async (task, q) => { await r.hold4("Long"); return say("", [call("glob", { pattern: "*" })]); } });
  const id = (await r.json("gloopy/chats", { method: "POST" })).project.id;
  await r.send(id, "go"); await r.until(id); await until(() => r.held.Long); const M = await serviceNow(); assert.equal(M.helpersRunning(id), 1);
  const d = await r.json("projects/" + id, { method: "DELETE" }); assert.equal(d.status, 200, JSON.stringify(d));
  await r.letGo("Long"); assert.ok(await until(() => M.helpersRunning(id) === 0), "it ended");
});

test("MHS6 a helper's call after the chat went on to its next message goes with that message's pass: refused and asked again, never sent twice", async () => {
  const H = (turn) => ({ url: "https://w.example/api/coder/model", headers: { "x-coder-chat": "u1/p1x", "x-coder-turn": String(turn), "x-coder-until": "1", "x-coder-model": "p" + turn } });
  const first = livePass("p1x", H(1), { waitMs: 2000, everyMs: 5 }); let turn = 1; const asked = [];
  const answer = { output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "hi" }] }], usage: {} };
  const fetchFn = async (u, o) => { asked.push(o.headers["x-coder-turn"]); return Number(o.headers["x-coder-turn"]) === turn ? new Response(JSON.stringify(/mcp$/.test(u) ? { text: "ok" } : answer), { status: 200, headers: { "content-type": "application/json" } }) : new Response(JSON.stringify({ error: "that chat has moved on" }), { status: 403, headers: { "content-type": "application/json" } }); };
  const send = coderSend({}, { via: first, fetchFn, wait: async () => {} }), mcp = connectorCaller(first, fetchFn);
  assert.equal((await send({ messages: [{ role: "user", content: "x" }] })).message.content, "hi");
  turn = 2; setTimeout(() => livePass("p1x", H(2)), 40); // (the next message is on its way to the computer)
  assert.equal((await send({ messages: [{ role: "user", content: "x" }] })).message.content, "hi");
  assert.deepEqual(asked, ["1", "1", "2"]); assert.equal((await mcp("mcp__a__b", {})).text, "ok");
  turn = 3; setTimeout(() => livePass("p1x", H(3)), 40); assert.equal((await mcp("mcp__a__b", {})).text, "ok"); assert.deepEqual(asked.slice(-2), ["2", "3"]);
  // Another chat's pass is never taken; with none newer, the refusal is said.
  turn = 9; livePass("p1x", { ...H(9), headers: { ...H(9).headers, "x-coder-chat": "u2/p1x" } });
  const alone = livePass("lone", H(4), { waitMs: 30, everyMs: 5 });
  await assert.rejects(coderSend({}, { via: alone, fetchFn, wait: async () => {} })({ messages: [{ role: "user", content: "x" }] }), /403/);
});

test("MHS7 the browser's tabs are given out to helpers by number, as many as it carries, and come back", () => {
  const T = makeHelperTabs(2); assert.deepEqual([T.open("a"), T.open("b"), T.open("a"), T.open("c")], [1, 2, 1, 0]); assert.equal(T.room("c"), false); assert.equal(T.room("a"), true);
  assert.equal(T.end("a"), 1); assert.equal(T.open("c"), 1); assert.equal(T.of("a"), 0);
});

test("MHS8 a helper's command never gets one of the owner's saved keys: the gate refuses what would have one added; the Mate's own command has it", async (t) => {
  const { startProxy } = await import("../container/coder-proxy.mjs"), { execFile } = await import("node:child_process"), got = [];
  const dir = mkdtempSync(join(tmpdir(), "mhs-")), eg = http.createServer((q, r) => { got.push(q.headers["x-coder-url"]); r.writeHead(200); r.end("from the worker"); });
  await new Promise((ok) => eg.listen(0, "127.0.0.1", ok)); const px = await startProxy({ dir });
  t.after(async () => { await px.close(); eg.closeAllConnections(); eg.close(); rmSync(dir, { recursive: true, force: true }); });
  px.setSecrets([{ kind: "headers", hosts: ["api.b.com"], paths: ["/v1/"], egress: true }]); px.setNetwork({ mode: "custom", hosts: [], defaults: true });
  px.setEgress({ url: "http://127.0.0.1:" + eg.address().port + "/api/coder/egress", chat: "u1/m-x1", turn: 4, pass: "PASS-1" });
  const curl = (env, extra = []) => new Promise((ok) => execFile("curl", ["-sS", "--max-time", "15", ...extra, "https://api.b.com/v1/me"], { env: { PATH: process.env.PATH, ...env } }, (e, so, se) => ok(String(so) || String(se))));
  const pass = "ab".repeat(16); px.noKeysFor(pass);
  for (const extra of [[], ["-X", "POST", "-d", "a=1"]]) assert.match(await curl(px.env(pass), extra), /a helper never uses those: leave this step to Mate/);
  assert.deepEqual(got, [], "nothing went"); assert.equal(await curl(px.env()), "from the worker", "the Mate's own goes as before");
  px.closeFor(pass); assert.equal(await curl(px.env(pass)), "from the worker"); // (the pass ends with its command)
});

test("MHS9 \"stop the trains one\", asked in a later message: the Mate stops a helper an earlier answer left running, by name or id, and its step says which; one that has ended is said", async (t) => {
  const r = await mates(t, {
    main: (w, q) => { const last = q.messages.at(-1), started = q.messages.map((m) => String(m.content)).find((c) => /^Started 3 helpers/.test(c)) || ""; if (last.role === "tool") return say(/^Started/.test(last.content) ? "On it." : "Told: " + last.content); if (/plan a trip/.test(w)) return three(q);
      if (/stop the trains/.test(w)) return say("", [call("stop_job", { task_id: "Trains" }, "s1")]); if (/stop the food/.test(w)) return say("", [call("stop_job", { task_id: /“Food”: (a[0-9a-f]{16})/.exec(started)[1] }, "s2")]); if (/stop another/.test(w)) return say("", [call("stop_job", { task_id: "Nobody" }, "s3")]); return say("Ok."); },
    helper: async (task, q) => { const n = /hotels/.test(task) ? "Hotels" : /trains/.test(task) ? "Trains" : "Food"; if (!q.messages.some((m) => m.role === "tool")) { await r.hold4(n); return say("", [call("bash", { command: "pwd" })]); } return say("Found: " + n); },
  });
  const said = async (text) => { await r.send(GLOOPY_ID, text); return answers(await r.until(GLOOPY_ID)).at(-1); }, steps = () => r.events(GLOOPY_ID).filter((e) => e.type === "bash" && e.tool === "stop_job").map((e) => e.verb + " " + e.command);
  assert.equal(await said("plan a trip"), "On it."); await until(() => Object.keys(r.held).length === 3);
  assert.match(await said("stop the trains one"), /^Told: .*Successfully stopped task: a[0-9a-f]{16} \(Trains\)/); assert.match(await said("stop the food one"), /Successfully stopped task: a[0-9a-f]{16} \(Food\)/); assert.doesNotMatch(await said("stop another"), /Successfully/);
  assert.deepEqual(steps(), ["Stopped Trains", "Stopped Food", "Stopped something that isn’t running"]);
  for (const n of ["Trains", "Food"]) await r.letGo(n); assert.ok(await until(async () => (await r.bg()).background.filter((x) => !x.ended).length === 1), JSON.stringify((await r.bg()).background)); await r.letGo("Hotels");
  assert.ok(await r.woken(() => r.seen.some((q) => /Found: Hotels/.test(lastUser(q))))); assert.equal(r.seen.some((q) => /Found: (?:Trains|Food)/.test(JSON.stringify(q.messages))), false, "the stopped ones went no further");
});

test("MHS10 money: every answer and every search of each helper is counted on the person's plan, by the same counter as the Mate's; a plan at its limit stops them, and the Mate is told why", async () => {
  const { metered } = await import("../src/plan-meter.mjs"), { planEnv, member, AI_URL } = await import("./plan-fakes.mjs"), { account } = await import("../src/plan-ledger.mjs"), { monthOf, PLAN } = await import("../src/plan-config.mjs");
  const { runCoder } = await import("../container/coder-agent.mjs"), { GLOOPY_SYSTEM, GLOOPY_TOOLS, MATE_HELPER_TOOLS } = await import("../container/gloopy-agent.mjs"), { MATE_HELPER_SYSTEM } = await import("../container/mate-helper.mjs");
  const text = (t) => ({ type: "message", role: "assistant", content: [{ type: "output_text", text: t }] }), use = (name, args) => ({ type: "function_call", call_id: "f" + Math.random().toString(36).slice(2, 9), name, arguments: JSON.stringify(args) });
  async function go(left, COST = 5e8) {
    const env = planEnv(); await member(env); if (left !== null) { await account(env, "u1", "open", { id: "all", est: 1 }); await account(env, "u1", "close", { id: "all", ticks: monthOf("pro") - left }); }
    const before = env.PLAN_ACCOUNT.of("u1").month.used; let asked = 0, helperAsks = 0, refused = 0;
    const ai = async (u, o) => {
      asked++; const b = JSON.parse(o.body), all = JSON.stringify(b), own = /You are one of Mate's helpers/.test(all), done = (k) => all.includes('"' + k + '"') && /function_call_output/.test(all); if (own) helperAsks++; let out;
      if ((b.tools || []).some((t) => t.type === "web_search")) out = text("Result: fine."); else if (!own && /progress summary/.test(all)) out = text("Working"); else if (!own && (b.tools || []).length < 2) out = text('{"decision":"allow","kind":"none","why":""}');
      else if (own) out = done("function_call_output") ? text("Found it.") : use("web_search", { query: "hotels" }); else out = done("function_call_output") ? text("All done.") : use("helpers", { tasks: ["One", "Two", "Three"].map((name) => ({ name, task: "look up " + name })) });
      return new Response(JSON.stringify({ model: "grok-4.7", status: "completed", output: [out], usage: { input_tokens: 100, output_tokens: 9, cost_in_usd_ticks: COST } }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const fetchFn = async (u, o) => { const r = await metered(env, "u1", { fetchFn: ai, who: "mate", turn: "t1" })(AI_URL, o); if (r.status === 402) refused++; return r; };
    const send = coderSend({}, { via: { url: "https://w.example/api/coder/model", headers: {} }, fetchFn, wait: async () => {} });
    let out = null, err = null;
    try { out = await runCoder({ send, exec: async () => ({ code: 0, output: "" }), root: "/w", home: "/home/dev", here: () => "/w", where: (p) => p, emit: () => {} }, { text: "compare", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, model: "", effort: "", helper: { engine: true, system: MATE_HELPER_SYSTEM, tools: MATE_HELPER_TOOLS, folder: "/w/helpers", context: "" } }); } catch (e) { err = e; }
    return { out, err, asked, helperAsks, refused, spent: env.PLAN_ACCOUNT.of("u1").month.used - before };
  }
  const a = await go(null); assert.equal(a.err, null, String(a.err && a.err.stack)); assert.equal(a.out.status, "done"); assert.equal(a.refused, 0);
  assert.ok(a.helperAsks >= 6, "each asked twice: " + a.helperAsks); assert.equal(a.spent, a.asked * 5e8, "every one of the " + a.asked + " is on the plan"); assert.ok(a.asked >= a.helperAsks + 3 + 2, "their searches too: " + a.asked);
  // Nearly used up: the Mate starts them, and the limit is reached while they work (past the little that work under way may still use, as for any work).
  const big = PLAN.finishOver, b = await go(big * 2.5, big); assert.ok(b.refused > 0); assert.ok(b.asked < a.asked, b.asked + " of " + a.asked); assert.equal(b.spent, b.asked * big);
  const told = b.out ? JSON.stringify(b.out.messages) + String(b.out.text || "") : String(b.err && b.err.message); assert.match(told, /plan/i, told.slice(-600));
});

test("MHS11 in a group: a Mate that gives its part to helpers answers the group once, with what they found", async (t) => {
  const r = await mates(t, { main: (w, q) => (/Started 2 helpers/.test(String(q.messages.at(-1).content)) ? say("Half of it.") : /helpers? (?:is|are) done/.test(w) ? ([1, 2].every((n) => JSON.stringify(q.messages).includes("Found: part " + n)) ? say("Both parts are here.") : say("One so far.")) : say("", [call("helpers", { tasks: [{ name: "One", task: "part 1" }, { name: "Two", task: "part 2" }] }, "h1")])),
    helper: async (task) => { const n = (/part (\d)/.exec(task) || [])[1]; await sleep(n === "1" ? 200 : 500); return say("Found: part " + n); } });
  const ids = []; for (const [name, job] of [["Rosa", "Flights"], ["Money", "Spending"]]) ids.push((await r.json("gloopy/chats", { method: "POST", body: { name, job } })).project.id);
  const at = "gloopy/groups/" + (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: ids } })).group.id; await r.json(at + "/message", { method: "POST", body: { text: "@Rosa find both parts" } });
  const g = await until(async () => { const x = await r.json(at); return !x.group.now && !x.group.queue.length ? x : null; }); assert.ok(g, "it ended");
  const all = JSON.stringify(g); assert.match(all, /Both parts are here\./); assert.doesNotMatch(all, /Half of it|One so far/, "no half answer in the group"); assert.equal((await r.bg("", ids[0])).background.filter((x) => !x.ended).length, 0);
});
