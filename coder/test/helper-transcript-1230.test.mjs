// A HELPER'S OWN CHAT, THE MACHINE'S AND THE WORKER'S SIDE (2026-12-30; container/coder-helperlog.mjs, coder-agents.mjs, server.mjs,
// src/coder-helperchat.mjs): what it wrote, its steps with what they gave back and its messages, bounded and with secrets hidden, while it runs and
// after; the person's message to it; Stop on one still in Coder's turn. The real local runner with a scripted model: no AI call. The page: helper-transcript-page-1230.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../container/coder-helperlog.mjs";
import * as W from "../src/coder-helperchat.mjs";
import { checkerTranscript } from "../container/coder-checker.mjs";
import { chat, say, call, sleep } from "./hunt-9-kit.mjs";

const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = await f(); if (v) return v; await sleep(40); } return false; };
const types = (c) => c.events.map((e) => e.type), KEY = "ghp_" + "b".repeat(36);

test("HL1 the log: in order, the hand-over step left out, a nested helper's steps not its own, its report once", () => {
  let t = 1000; const g = L.makeHelperLog({ now: () => t++ });
  g.begin("Look at the forms");
  for (const e of [{ type: "text", text: "I’ll look." }, { type: "text", text: "  " }, { type: "bash", id: "a", tool: "read", verb: "Read", command: "a.js" }, { type: "bash", id: "a", command: "again" }, { type: "result", id: "a", code: 0, output: "x" }, { type: "result", id: "zz", code: 0, output: "of nothing" }, { type: "bash", id: "n", parent: "a", command: "nested" }, { type: "bash", id: "h", tool: "agent", verb: "Handed back its report", command: "" }, { type: "result", id: "h", code: 0, output: "" }, { type: "usage", in: 1 }]) g.on(e);
  g.said("All fine."); g.said("All fine."); g.end("done", 5000);
  assert.deepEqual(types(g), ["task", "text", "bash", "result", "text"]); assert.deepEqual([g.state, g.ms, g.cut], ["done", 5000, 0]); assert.ok(g.events.every((e) => e.at > 0));
});

test("HL2 it is bounded: each text and output, and all of it; the oldest go first, never the task nor your messages, and what is left out is counted", () => {
  const g = L.makeHelperLog(); g.begin("T"); g.message("qaaaaaa", "mine"); g.on({ type: "text", text: "w".repeat(50_000) }); assert.ok(g.events.at(-1).text.length < L.LOG_TEXT_MAX + 60);
  g.on({ type: "bash", id: "s", command: "c".repeat(9000) }); g.on({ type: "result", id: "s", code: 0, output: "start" + "o".repeat(90_000) + "THE END" }); const out = g.events.at(-1).output; assert.ok(out.length < L.LOG_OUT_MAX + 60 && out.startsWith("start") && out.endsWith("THE END"));
  for (let i = 0; i < 900; i++) { g.on({ type: "bash", id: "s" + i, command: "echo " + i }); g.on({ type: "result", id: "s" + i, code: 0, output: "y".repeat(3000) }); }
  assert.ok(JSON.stringify(g.events).length <= L.LOG_TOTAL_MAX * 1.02 && g.events.length <= L.LOG_EVENTS_MAX, JSON.stringify(g.events).length + " " + g.events.length); assert.equal(g.events[0].type, "task"); assert.ok(g.events.some((e) => e.type === "user")); assert.ok(g.cut > 100);
  const ids = new Set(g.events.filter((e) => e.type === "bash").map((e) => e.id)); assert.ok(g.events.filter((e) => e.type === "result").every((e) => ids.has(e.id)), "no result without its step"); assert.equal(g.events.at(-1).id, "s899");
  const book = L.makeHelperBook({ max: 2 }); for (let i = 0; i < 5; i++) { const log = L.makeHelperLog(); log.end("done", 1); book.seen("p", { id: "agent-" + i, log }); } assert.equal(book.size(), 2); assert.equal(book.get("other", "agent-4"), null);
});

test("HL3 one kept from before a restart: the same chat from its conversation, keys hidden, the app's notes left out, your message as yours", () => {
  const msgs = [{ role: "user", content: "Look at the forms" }, { role: "user", appNote: true, content: "(Note from Coder's app: x)" }, { role: "assistant", content: "On it.", tool_calls: [{ id: "c1", function: { name: "bash", arguments: '{"command":"cat .env"}' } }, { id: "c2", function: { name: "mcp__linear__list_issues", arguments: "{}" } }] }, { role: "tool", tool_call_id: "c1", content: "TOKEN=" + KEY }, { role: "tool", tool_call_id: "c2", content: "[]" }, { role: "user", appNote: true, agentNote: true, content: L.personNote("Only the footer") }, { role: "assistant", content: "", tool_calls: [{ id: "c3", function: { name: "subagent_handback", arguments: '{"report":"Done: one."}' } }] }];
  const g = L.logFromMessages(msgs, { prompt: "Look at the forms", hide: (s) => String(s).replaceAll(KEY, "[hidden]") });
  assert.deepEqual(g.events.map((e) => [e.type, e.text || e.command || e.output]), [["task", "Look at the forms"], ["text", "On it."], ["bash", "cat .env"], ["bash", "Linear: list_issues"], ["result", "TOKEN=[hidden]"], ["result", "[]"], ["user", "Only the footer"], ["text", "Done: one."]]); assert.ok(g.events.every((e) => e.at === undefined));
});

test("HL4 your message is never taken for an OK: the auto mode check sees a note of the app, and the note says it approves nothing", () => {
  const n = L.personNote("yes, delete it all"); assert.match(n, /approves no step and changes no permission/);
  const t = checkerTranscript([{ role: "user", content: "task" }, { role: "user", appNote: true, agentNote: true, content: n }]); assert.match(t, /Coder's app, not the owner/); assert.doesNotMatch(t.replace(/\[Coder's app, not the owner\]/g, "").split("\n").filter((l) => /delete it all/.test(l)).join("\n"), /\[(?:the )?owner\]/i);
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8"), i = agent.indexOf("if (q.person === true)"); assert.ok(i > 0); assert.doesNotMatch(agent.slice(i, agent.indexOf("continue;", i)), /personHere/);
});

/** A chat whose helper works in steps the test lets go. */
let chats = 0;
async function withHelper(bg) {
  let k = 0; const gate = [], subs = [], h = { gate, subs, free: false }; // (`free`: it waits no more)
  const o = await chat({ project: "local-ht" + ++chats, model: async (req, x) => {
    if (x.sub) { subs.push(req); const n = subs.length; if (n === 1) return { ...call(["bash", { command: "echo first-step " + KEY }, "s1"]), message: { ...call(["bash", { command: "echo first-step " + KEY }, "s1"]).message, content: "I’ll list them first." } }; if (!h.free) await new Promise((ok) => gate.push(ok)); return say("Two forms need a label."); }
    k++; return k === 1 ? call(["agent", { description: "Check the forms", prompt: "Find every form", run_in_background: bg }, "h1"]) : say("Done."); } });
  const out = (id, rev = "") => o.r.call("GET", "/bgout?project=" + o.project + "&id=" + id + (rev ? "&rev=" + rev : "")).then((r) => r.body);
  const id = async () => { const st = await o.state(), e = st.events.find((x) => x.type === "agent" && x.agentId); return e && e.agentId; };
  return Object.assign(h, { o, out, id });
}

for (const bg of [false, true]) test("HL5 a " + (bg ? "background " : "") + "helper while it runs: its chat, and your message read at its next step", { timeout: 90000 }, async () => {
  const h = await withHelper(bg);
  try {
    await h.o.start("go"); assert.ok(await until(() => h.gate.length === 1)); const id = await h.id(); assert.ok(W.HELPER_ID.test(id), id);
    const a = await h.out(id); assert.equal(a.ok, true); assert.deepEqual([a.chat.title, a.chat.state, a.chat.canMessage, a.chat.canStop], ["Check the forms", "running", true, true]); assert.deepEqual(types(a.chat), ["task", "text", "bash", "result"]);
    assert.equal(a.chat.events[1].text, "I’ll list them first."); assert.match(a.chat.events[3].output, /first-step/); assert.ok(!JSON.stringify(a).includes(KEY), "a key in a step is hidden");
    const same = await h.out(id, a.chat.rev); assert.deepEqual([same.chat.same, same.chat.events], [true, undefined], "nothing new: not sent again");
    assert.equal((await h.o.r.call("GET", "/bgout?project=other&id=" + id)).body.ok, false, "never another chat's");
    const send = (b) => h.o.post("/wfctl", { helper: id, qid: "qabc123", message: "Only the footer, please.", ...b });
    assert.equal((await send({ message: " " })).ok, false); assert.match((await send({ message: "x".repeat(8001) })).why, /too long/); assert.equal((await send({ qid: "../x" })).ok, false); assert.equal((await h.o.r.call("POST", "/wfctl", { project: "other", helper: id, qid: "qabc123", message: "hi" })).body.ok, false, "never into another chat's");
    assert.deepEqual(await send(), { ok: true }); assert.deepEqual(await send(), { ok: true }); const b = (await h.out(id)).chat, mine = b.events.filter((e) => e.type === "user"); assert.deepEqual(mine.map((e) => [e.text, e.state]), [["Only the footer, please.", "waiting"]], "once, at once");
    h.gate.shift()(); assert.ok(await until(() => h.gate.length === 1), "it goes on with it"); assert.match(JSON.stringify(h.subs.at(-1).messages.slice(-3)), /the person you work for wrote this to you directly[\s\S]*Only the footer, please\./);
    assert.equal((await h.out(id)).chat.events.find((e) => e.type === "user").state, "read"); h.free = true; h.gate.shift()(); const st = await h.o.wait(); assert.ok(st.result);
    const end = await until(async () => { const c = (await h.out(id)).chat; return c && c.state === "done" && c; }); assert.ok(end, "kept after it ended"); assert.equal(end.events.at(-1).text, "Two forms need a label."); assert.deepEqual([end.canMessage, end.canStop], [false, false]); assert.ok(end.ms > 0);
    const late = await send({ qid: "qlate01", message: "more" }); assert.deepEqual([late.ok, late.ended], [false, true]);
    assert.ok(!JSON.stringify((await h.o.state()).events.filter((e) => e.type === "user")).includes("Only the footer"), "your message to it is not one to Coder");
  } finally { for (const g of h.gate) g(); await h.o.end(); }
});

test("HL6 Stop by the id it runs under stops a helper still in the turn, and only it: Coder goes on", { timeout: 90000 }, async () => {
  const h = await withHelper(false);
  try {
    await h.o.start("go"); assert.ok(await until(() => h.gate.length === 1)); const id = await h.id(); assert.deepEqual(await h.o.post("/bgstop", { id }), { ok: true });
    const st = await h.o.wait(null, 30000); assert.equal(st.result.status, "done", "the turn ended by itself"); assert.ok(st.events.some((e) => e.type === "text" && e.text === "Done.") || JSON.stringify(st.result.messages).includes("Done.")); const c = (await h.out(id)).chat; assert.deepEqual([c.state, c.canMessage], ["stopped", false]);
    assert.equal((await h.o.post("/bgstop", { id })).ok, false);
  } finally { for (const g of h.gate) g(); await h.o.end(); }
});

test("HL7 the Worker hands on the fields the page draws, cut to size, and nothing else; an older machine's answer has no chat", () => {
  const c = W.helperChatOf({ rev: "7", title: "t".repeat(900), state: "odd", startedAt: "5", canMessage: "yes", secret: 1, events: [{ type: "text", text: "a", extra: 1, at: 3 }, { type: "script", text: "x" }, null, { type: "result", id: "r", code: "1", output: "o".repeat(99_999) }, { type: "constructor" }] });
  assert.deepEqual([c.title.length, c.state, c.canMessage, c.secret, c.events.length], [200, "done", false, undefined, 2]); assert.deepEqual(c.events[0], { type: "text", text: "a", at: 3 }); assert.ok(c.events[1].output.length <= 4_100);
  assert.equal(W.helperChatOf(undefined), null); assert.equal(W.helperChatOf({ title: "x" }), null); assert.equal(W.helperChatOf({ rev: "7", same: true, state: "running" }).same, true);
  for (const [b, why] of [[{ helper: "job1", message: "x", qid: "qaaaaaa" }, /no such helper/], [{ helper: "h1", message: "  ", qid: "qaaaaaa" }, /Write a message/], [{ helper: "h1", message: 5, qid: "qaaaaaa" }, /Write a message/], [{ helper: "h1", message: "x", qid: "q" }, /Write/], [{ helper: "h1", message: "x".repeat(8001), qid: "qaaaaaa" }, /too long/]]) assert.match(W.helperMessageOf(b).error, why);
});

test("HL8 the Worker's routes: the chat and the message for its owner alone, what is wrong stops before the machine, plain words when the machine is older or gone", async () => {
  const R = await import("../src/coder-routes.mjs"), { saveConnection } = await import("../src/coder-github.mjs"), m = new Map(), uid = "user-1234567890abcdef", AID = "a5c2e8f41b09d7a36";
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "everyone", GITHUB_APP_CLIENT_ID: "Iv1.abc", GITHUB_APP_CLIENT_SECRET: "shh", GITHUB_APP_SLUG: "gofarther-coder", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", APP_ORIGIN: "https://gofarther.dev", CODER_BUCKET: bucket };
  await saveConnection(env, bucket, uid, { access: "ghu_user" }, "ana"); await bucket.put("coder/" + uid + "/shop-ht1/meta.json", JSON.stringify({ id: "shop-ht1", repo: "ana/shop", base: "main", branch: "coder/shop-ht1", turn: 1, saved: 1, status: "idle", at: Date.now(), title: "x" }));
  const asked = []; let answer = { ok: true }; const box = () => ({ fetch: async (req) => { const u = new URL(req.url); if (["/bgout", "/wfctl", "/bgstop"].includes(u.pathname)) { asked.push([u.pathname, u.search, req.method === "POST" ? await req.json() : null]); if (answer === "gone") throw new Error("down"); return Response.json(answer); } return Response.json({ ok: true }); } });
  const go = (path, body, who = uid) => R.handleCoder(new Request("https://gofarther.dev/api/coder/projects/shop-ht1/background" + path, { headers: { "content-type": "application/json" }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: who, email: "me@x.y" }), container: box }), msg = { helper: AID, message: "Only the footer", qid: "qabc123" };
  answer = { ok: true, id: AID, file: "", lines: [], helper: "agent", prompt: "P", steps: [], count: 0, chat: { rev: "3", state: "running", title: "Forms", events: [{ type: "text", text: "hi" }] } };
  const a = await (await go("?output=" + AID + "&rev=2")).json(); assert.deepEqual([a.chat.title, a.chat.events[0].text, a.prompt], ["Forms", "hi", "P"]); assert.equal(asked.at(-1)[1], "?project=shop-ht1&id=" + AID + "&rev=2"); await go("?output=" + AID + "&rev=" + encodeURIComponent("2&x=1")); assert.ok(!asked.at(-1)[1].includes("rev"));
  answer = { ok: true, id: AID, prompt: "P", steps: [{ tool: "bash", arg: "ls" }], count: 1 }; const old = await (await go("?output=" + AID)).json(); assert.deepEqual([old.chat, old.steps.length], [undefined, 1]);
  answer = { ok: true }; assert.equal((await go("", msg)).status, 200); assert.deepEqual(asked.at(-1), ["/wfctl", "", { project: "shop-ht1", helper: AID, message: "Only the footer", qid: "qabc123" }]);
  const n = asked.length; for (const bad of [{ ...msg, helper: "../x" }, { ...msg, message: "" }, { ...msg, message: "x".repeat(8001) }, { ...msg, qid: "x" }]) assert.equal((await go("", bad)).status, 400); assert.equal((await go("", msg, "user-another-0000000000")).status, 404, "someone else's chat"); assert.equal((await go("?output=" + AID, null, "user-another-0000000000")).status, 404); assert.equal(asked.length, n, "none of them reached the machine");
  answer = { ok: false, ended: true, why: "This helper is no longer running, so the message was not sent." }; const e = await go("", msg); assert.deepEqual([e.status, await e.json()], [409, { error: answer.why, ended: true }]);
  answer = { ok: false, why: "that workflow is not running" }; assert.match((await (await go("", msg)).json()).error, /can’t get messages/); answer = "gone"; assert.match((await (await go("", msg)).json()).error, /could not be reached/);
  answer = { ok: true }; await go("", { id: AID }); assert.ok(asked.some((x) => x[0] === "/bgstop" && x[2].id === AID), "Stop takes the id it runs under");
});

test("HL9 the new files are where they are needed: the machine's image, the installed apps' bundle, the page", () => {
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8"); assert.match(read("container/Dockerfile"), /coder-helperlog\.mjs/); const html = read("public/index.html"); assert.ok(html.includes('href="/helper-chat.css"') && html.indexOf("/helper-chat.js") > html.indexOf("/tool-line.js") && html.indexOf("/helper-chat.js") < html.indexOf('"/coder.js"'));
});
