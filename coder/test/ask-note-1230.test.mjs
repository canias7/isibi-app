// THE ASK CARD'S ANSWERS, PAST THE PAGE (2026-12-30): "Decline and send" takes the person's words to the assistant as their own, whatever asked; Decline
// without words is what a no was. Coder's on the real local runner, a Mate's through the Worker and on this computer. Scripted models: no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as CH from "../container/coder-chrome.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { REJECTED, REJECTED_SAID } from "../container/coder-perms.mjs";
import { addConnector, toolsFor } from "../src/coder-mcp.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const call = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NOTE = "Use the version we already have.";

/** One turn on this computer: Coder's, or with `mate` a Mate's. `answers(card)` is what the person presses. */
async function run(steps, { mate = null, answers = () => ({ choice: "yes" }), rules = {} } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ask1230-"))), home = join(top, "home"), dir = mate ? join(home, "Documents", "Mate") : join(top, "shop");
  for (const d of [join(home, ".coder"), dir]) mkdirSync(d, { recursive: true });
  writeFileSync(join(dir, "cart.js"), "total = sum - off - off\n");
  const sent = [], cards = []; let i = 0;
  const send = async (req) => { if (!(req.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); sent.push(JSON.parse(JSON.stringify(req.messages))); return steps[Math.min(i++, steps.length - 1)]; };
  const r = await RUN.makeLocalRunner({ folder: dir, home, send, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", ...(mate ? { gloopy: { dirs: [], guard: [] }, gloopyAllow: () => {} } : {}) });
  if (!mate) S.setLocalSandbox(null);
  try {
    const project = mate ? "gloopy-here1" : "local-ask" + Math.random().toString(36).slice(2, 8);
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode: "default", rules: { ...(mate ? { trust: true } : { toolsPage: startingChoices() }), ...rules }, ...(mate ? { gloopy: { permissions: mate }, ownerZone: "Europe/Madrid", checker: true } : {}) });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    const seen = new Set(); let st = null;
    for (let k = 0; k < 1500 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of (st && st.events) || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); const got = await r.call("POST", "/answer", { project, pid: e.pid, ...answers(e, cards.length) }); assert.equal(got.status, 200, JSON.stringify(got.body)); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const files = readdirSync(dir);
    const told = (id) => { const m = (sent.at(-1) || []).filter((x) => x.role === "tool" && x.tool_call_id === id).at(-1); return m ? String(m.content) : ""; };
    return { cards, sent, told, events: st.events, result: st.result, has: (f) => files.includes(f) };
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
}
const no = (note) => () => ({ choice: "no", ...(note ? { comment: note } : {}) });

test("AN1 Coder: a command, a file's change, a web page and a search: the note is the person's own words, the step isn't done and Coder goes on; Decline alone ends the turn", async () => {
  for (const [name, args] of [["bash", { command: "touch made.txt", description: "Make a file" }], ["write", { path: "new.js", content: "x\n" }], ["web_fetch", { url: "https://shop.example.com/a", prompt: "read" }], ["web_search", { query: "mugs" }]]) {
    const a = await run([call(name, args), say("All right.")], { answers: no(NOTE) });
    assert.equal(a.cards.length, 1, name + ": " + JSON.stringify(a.events).slice(0, 600));
    assert.equal(a.told("c1"), REJECTED_SAID + NOTE, name); assert.match(JSON.stringify(a.result), /All right\./, name + ": it goes on");
    assert.equal(a.events.filter((e) => e.type === "permanswer").at(-1).comment, NOTE, "kept with the answer, for its line in the chat");
    const b = await run([call(name, args), say("Never said.")], { answers: no() });
    assert.doesNotMatch(JSON.stringify(b.result), /Never said/, name + ": it stops and waits"); assert.match(JSON.stringify(b.result.messages), new RegExp(REJECTED.slice(0, 40)), name);
    for (const x of [a, b]) { assert.equal(x.has("made.txt"), false); assert.equal(x.has("new.js"), false); }
  }
});

test("AN2 Coder's browser: the note reaches Coder in the same words, and nothing is opened", async () => {
  const go = async (name, args, answer) => {
    const cards = [], out = [], acts = [], events = [];
    const hub = { act: async (n, a) => { acts.push(n); return { text: "Did it\nAddress: https://shop.example.com/", url: "https://shop.example.com/" }; }, allowed: async () => [], tabs: async () => [] };
    const r = await CH.chromeTool(name, { args, id: "c1", deps: { chrome: hub }, emit: (e) => events.push(e), reply: (t) => out.push(String(t)), canAsk: () => true, askOwner: async (c) => { cards.push(c); return answer; }, saidReply: (a) => REJECTED_SAID + a.comment,
      answerOutcome: (a) => (a.choice === "no" ? (a.comment ? "said" : "no") : "go"), siteRule: () => ({ verdict: "", rule: "" }), addRule: () => {} });
    return { r, cards, out: out.join("\n"), acts, events };
  };
  const a = await go("navigate", { url: "https://shop.example.com/" }, { choice: "no", comment: NOTE });
  assert.equal(a.cards.length, 1, JSON.stringify(a)); assert.ok(a.out.endsWith(REJECTED_SAID + NOTE), a.out); assert.notEqual(a.r, "no"); assert.ok(!a.acts.includes("navigate"), a.acts.join());
  assert.deepEqual(a.events.filter((e) => e.type === "result").map((e) => [e.ran, e.output]), [[false, "Not run: you said no."]], "its step says it did not run");
  const b = await go("navigate", { url: "https://shop.example.com/" }, { choice: "no" }); assert.equal(b.r, "no", "without words the turn ends"); assert.doesNotMatch(b.out, /To tell you how to proceed/);
});

test("AN3 a Mate on this computer: the note as the owner's own words, only the declined step refused, and what it asks for done under its own permission; Decline alone: it goes on without it", async () => {
  const ask = { t_write: "ask", t_edit: "ask" };
  const a = await run([call("write", { path: "old.txt", content: "a\n" }, "c1"), call("write", { path: "instead.txt", content: "b\n" }, "c2"), say("Done.")], { mate: ask, answers: (e, n) => (n === 1 ? { choice: "no", comment: "Put it in instead.txt" } : { choice: "yes" }) });
  assert.match(a.told("c1"), /Put it in instead\.txt/); assert.match(a.told("c1"), /in their own words|the owner said:/); assert.doesNotMatch(a.told("c1"), /say what you would have done/);
  assert.deepEqual([a.cards.length, a.has("old.txt"), a.has("instead.txt")], [2, false, true], "the other step asked for itself, and was done");
  const b = await run([call("write", { path: "old.txt", content: "a\n" }, "c1"), say("I left it.")], { mate: ask, answers: no() });
  assert.equal(b.has("old.txt"), false); assert.equal(b.sent.length, 2, "a Mate skips that one thing and goes on"); assert.match(JSON.stringify(b.result), /I left it/);
});

// ── THE WORKER ──
function bucketOf() { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; }
async function worker() {
  const { handleCoder, GLOOPY_ID } = await import("../src/coder-routes.mjs"), bucket = bucketOf(), env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, CODER_PUBLIC_URL: "https://gofarther.example" }, called = [], turns = []; let state = null;
  const fetchFn = async (u, init = {}) => { if (String(u) !== "https://mcp.example.com/mcp") return new Response("no", { status: 404 }); const q = JSON.parse(init.body); if (!("id" in q)) return new Response(null, { status: 202 }); if (q.method === "tools/call") called.push(q.params.name);
    return Response.json({ jsonrpc: "2.0", id: q.id, result: q.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "f", version: "1" } } : q.method === "tools/list" ? { tools: [{ name: "create_issue", description: "d", inputSchema: { type: "object", properties: {} } }] } : { content: [{ type: "text", text: "made" }] } }); };
  const deps = { fetchFn, authUser: async () => ({ id: "u1", email: "me@x.y" }), container: () => ({ fetch: async (req) => { const u = new URL(req.url); if (u.pathname === "/turn") turns.push(await req.json()); return Response.json(u.pathname === "/state" && state ? state : { ok: true }); } }) };
  const go = (p, body) => handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + p, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps), P = "projects/" + GLOOPY_ID;
  await addConnector(env, bucket, "u1", { name: "Fake", url: "https://mcp.example.com/mcp", fetchFn, side: "mates" }); await go("gloopy");
  const send = async (text, extra = {}) => { const r = await go(P + "/message", { text, ...extra }); assert.equal(r.status, 200, await r.clone().text()); return turns.at(-1); };
  /** The turn ends on a card. */
  const card = async (id, more) => { const a = { id, site: "", url: "", ...more }; state = { running: false, events: [{ type: "approval", why: "", ...a }], next: 1, result: { status: "done", messages: [{ role: "user", content: "x" }, { role: "assistant", content: "I'll do it." }], memory: "", summary: "I'll do it.", approvalRequest: a } }; await go(P + "/state?since=0"); state = null; };
  const answer = async (body) => { const r = await go(P + "/approve", body); assert.equal(r.status, 200, await r.clone().text()); return r.json(); };
  return { send, card, answer, called, turns, meta: () => JSON.parse(bucket.m.get("coder/u1/" + GLOOPY_ID + "/meta.json")) };
}
const CONN = { kind: "connector", step: "Use Fake: create_issue", site: "Fake", connector: { tool: "mcp__fake__create_issue", args: { title: "Bug" } } }, TOOL = { kind: "step", step: "Change a file: list.md" };

test("AN4 a Mate in the cloud, a tool and a connector: the note goes on as the person's own message under the line that says what they declined, the step isn't done and stays refused, and what they ask for may be done", async () => {
  const w = await worker(); await w.send("File it");
  for (const [k, c] of [CONN, TOOL].entries()) {
    await w.card("a" + k, c); const r = await w.answer({ id: "a" + k, decision: "deny", note: "  Put it in my list instead.\r\nAnd add a hat.  " });
    assert.equal(r.said, "Denied: " + c.step + "\n\nPut it in my list instead.\nAnd add a hat."); assert.deepEqual(w.called, [], "nothing is called");
    assert.match(r.project.note, /^\(Note from Mate's app, not the owner: the owner said no to: /); assert.match(r.project.note, /What they want instead is in their message, in their own words: do that now; each step of it follows its own permission\.\)$/); assert.doesNotMatch(r.project.note, /say what you would have done|my list/, "their words are never put in the app's mouth");
    assert.ok(r.project.denied.includes(c.step));
    const t = await w.send(r.said, { card: true }); assert.match(t.text, /Put it in my list instead\.\nAnd add a hat\./); assert.ok(t.denied.includes(c.step), "not asked again in this answer"); assert.equal(t.messages.at(-1).content, r.project.note);
  }
});

test("AN5 the Worker: Decline without words, an older page and Allow are as before; a note is at most 2,000 characters, as text, and never goes with an Allow; a long step is one line above it", async () => {
  const w = await worker(); await w.send("File it");
  await w.card("b1", TOOL); let r = await w.answer({ id: "b1", decision: "deny" }); assert.equal(r.said, "Denied: " + TOOL.step); assert.match(r.project.note, /say what you would have done/); await w.send(r.said, { card: true });
  await w.card("b2", TOOL); r = await w.answer({ id: "b2", decision: "deny", note: "   " }); assert.equal(r.said, "Denied: " + TOOL.step, "only spaces: no note"); await w.send(r.said, { card: true });
  await w.card("b3", TOOL); r = await w.answer({ id: "b3", decision: "deny", note: { a: 1 } }); assert.equal(r.said, "Denied: " + TOOL.step); await w.send(r.said, { card: true });
  await w.card("b4", TOOL); r = await w.answer({ id: "b4", decision: "deny", note: "a\u202e\u0000b" + "x".repeat(3000) }); assert.equal(r.said.split("\n\n")[1].length, 2000); assert.match(r.said, /\n\nabx/); await w.send(r.said, { card: true });
  await w.card("b5", { kind: "step", step: "Run a command: echo one\n\necho " + "two ".repeat(80) }); r = await w.answer({ id: "b5", decision: "deny", note: "Not that." }); assert.equal(r.said.split("\n\n").length, 2, "the step is one line"); assert.ok(r.said.split("\n\n")[0].length <= 160); await w.send(r.said, { card: true });
  await w.card("b6", CONN); r = await w.answer({ id: "b6", decision: "once", note: "Something" }); assert.equal(r.said, "Allowed: " + CONN.step); assert.deepEqual(w.called, ["create_issue"]);
});

test("AN6 a connector's tools carry its own logo for the card, and nothing changes for one without", () => {
  const c = (more) => ({ id: "x1", name: "Fake", url: "https://mcp.example.com/mcp", status: "ok", tools: [{ name: "a", schema: {} }], ...more });
  assert.equal("logo" in toolsFor([c()], [], [], { uid: "u1" }).tools[0], false);
  const n = toolsFor([c({ name: "Notion", url: "https://mcp.notion.com/mcp" })], [], [], { uid: "u1" }).tools[0]; assert.match(String(n.logo), /notion/i);
});
