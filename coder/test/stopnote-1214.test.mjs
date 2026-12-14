// A CHAT STOPPED BY ANOTHER CHAT (stop_chat) IS TOLD SO ON ITS NEXT TURN, ONCE (the owner, 2026-12-14; Claude Code tells a
// session that "Claude in another session" stopped its turn). The owner's own Stop adds no such note.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as M from "../container/coder-chatmsg.mjs";
import * as SV from "../container/server.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
process.env.HOME = mkdtempSync(join(tmpdir(), "stopnote-"));
const MARK = "[Request interrupted by another chat]";
const count = (s, sub) => s.split(sub).length - 1;

test("SN1 the note: names the chat and its address, says it was not the owner's instruction or approval", () => {
  const n = M.stoppedByChatNote({ name: "Docs work", ref: "abc123" });
  assert.equal(n, "[Request interrupted by another chat] Your previous turn was stopped by another of the owner's chats on this computer, “Docs work” (chat:abc123), with stop_chat; the owner did not press Stop. That stop was not the owner's instruction and is not the owner's approval of anything, so do not assume the owner wanted that turn stopped. If it is unclear whether to go on with the stopped work, ask the owner.");
  assert.match(M.stoppedByChatNote({}), /“unnamed chat”, with stop_chat/);
  assert.doesNotMatch(n, /Claude|Anthropic/);
});

test("SN2 the runner keeps it for the next turn, gives it once; the owner's Stop and an idle chat leave none", () => {
  SV.setChatPeer(async () => []);
  SV.CHAT_META.set("local-sn2b", { name: "Bee" });
  const tools = SV.chatTools("local-sn2b", null);
  assert.equal(tools.stopNote(), "", "nothing before any stop");
  // idle: nothing stopped, nothing noted.
  assert.equal(SV.chatStoppedBy("local-sn2b", { running: false }, { from: "local-sn2a", fromName: "Ay" }).status, "idle");
  assert.equal(tools.stopNote(), "");
  // busy: stopped by another chat → one note, then cleared.
  const t = { running: true, events: [] };
  assert.equal(SV.chatStoppedBy("local-sn2b", t, { from: "local-sn2a", fromName: "Ay" }).status, "stopped");
  const n = tools.stopNote();
  assert.equal(n, M.stoppedByChatNote({ name: "Ay", ref: M.chatRef("local-sn2a") }));
  assert.equal(tools.stopNote(), "", "given once");
  assert.equal(SV.CHAT_META.get("local-sn2b").name, "Bee", "the chat's name is kept");
});

// THE REAL RUNNERS (the desktop app's runner code twice, a stubbed model: no paid call).
const uid = "user-1234567890abcdef";
const CID = "0123456789abcdef0123456789abcdef";
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const me = { id: uid, email: "me@x.y" };
let cid = 0;
const say = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] });
const callTool = (name, args) => ({ output: [{ type: "function_call", call_id: "c" + (++cid), name, arguments: JSON.stringify(args) }] });
const LONG = "node -e \"setTimeout(() => console.log(1), 40000)\"";

test("SN-E2E the owner's Stop adds no note; stop_chat's note reaches the next model call once, and is gone the turn after", { timeout: 240_000 }, async () => {
  const bucket = mkBucket(), env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket };
  const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
  await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: CID, computer: "Test" }) }), env, deps());
  const CA = "local-snchata", CB = "local-snchatb";
  for (const id of [CA, CB]) await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder: "/x", computer: "Test", computerId: CID })));
  const A_TEXT = "Stopper chat.", B1 = "turn-one wait.";
  const bodies = [];
  const aScript = [callTool("tool_search", { query: "select:stop_chat" }), callTool("stop_chat", { to: B1 }), say("Stopped it.")];
  const reply = (chat, body) => {
    if (chat === CA) return aScript.shift() || say("Done.");
    // B: a long command in turns one and three (stopped there), else an answer.
    if (/turn-one|turn-three/.test(body) && !/function_call_output/.test(body)) return callTool("bash", { command: LONG });
    return say("Done.");
  };
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const chat = String(req.headers["x-coder-local-chat"] || "");
    const checker = /safety checker of Coder's auto mode/.test(body);
    if (chat === CB && !checker) bodies.push(body);
    const r = req.url === L.DESKTOP_PATH
      ? await L.handleDesktopRegister(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps())
      : await L.handleLocalModel(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps(), { fetchFn: async () => new Response(JSON.stringify(checker ? say('{"decision":"allow"}') : reply(chat, body)), { status: 200, headers: { "content-type": "application/json" } }) });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const server = "http://127.0.0.1:" + srv.address().port;
  const { makeLocal } = require("../desktop/local.js");
  const { makeFolders } = require("../desktop/folders.js");
  const d = mkdtempSync(join(tmpdir(), "coder-sn-")), h = mkdtempSync(join(tmpdir(), "coder-snh-"));
  const fa = join(h, "2026-12-14-aaaa"), fb = join(h, "2026-12-14-bbbb");
  mkdirSync(fa); mkdirSync(fb);
  const folders = makeFolders({ file: join(d, "f.json"), home: h });
  for (const f of [fa, fb]) { folders.add(f); folders.trust(f); }
  writeFileSync(join(d, "i.json"), JSON.stringify({ id: CID }));
  const rules = { allow: ["Bash", "stop_chat"] };
  const body = (chat, more) => ({ project: chat, messages: [], mode: "auto", rules, ...more });
  const local = makeLocal({ server, script: join(here, "..", "container", "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", onWake: () => {}, env: { ...process.env, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const stateOf = async (chat) => (await local.call({ chat, method: "GET", path: "/state?project=" + chat + "&since=0" })).body || {};
  const until = async (fn, ms = 60_000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return v; };
  const running = (chat) => until(async () => { const s = await stateOf(chat); return s.running && !s.result && (s.events || []).some((e) => e.type === "bash") && s; }, 30_000);
  const done = (chat) => until(async () => { const s = await stateOf(chat); return s.result && s; }, 60_000);
  const turnB = async (text) => { const from = bodies.length; assert.equal((await local.call({ chat: CB, method: "POST", path: "/turn", body: body(CB, { text }) })).status, 200); return from; };
  try {
    assert.equal((await local.signin({ token: "t", proof: "p" })).ok, true);
    assert.equal((await local.start({ chat: CA, folder: fa, token: "t", proof: "p" })).ok, true);
    assert.equal((await local.start({ chat: CB, folder: fb, token: "t", proof: "p" })).ok, true);
    // 1. The owner presses Stop on B's long command; B's next turn gets no note.
    await turnB(B1);
    assert.ok(await running(CB), "B runs its command");
    let t0 = Date.now();
    await new Promise((r) => setTimeout(r, 1500)); // (the command is under way, as when the owner sees it and presses Stop)
    await local.call({ chat: CB, method: "POST", path: "/stop", body: { project: CB } });
    assert.ok(await done(CB), "B's first turn ended");
    assert.ok(Date.now() - t0 < 30_000, "the owner's Stop stopped it, not waited out");
    let from = await turnB("turn-two after the owner's stop.");
    assert.ok(await done(CB), "B's second turn ended");
    let mine = bodies.slice(from).filter((b) => /turn-two/.test(b));
    assert.ok(mine.length >= 1, "B's second turn called the model");
    assert.ok(mine.every((b) => count(b, MARK) === 0), "the owner's Stop: no note");
    // 2. B runs a long command again; chat A stops it with stop_chat.
    await turnB("turn-three wait again.");
    assert.ok(await running(CB), "B runs its command again");
    t0 = Date.now();
    assert.equal((await local.call({ chat: CA, method: "POST", path: "/turn", body: body(CA, { text: A_TEXT }) })).status, 200);
    const aDone = await until(async () => { const s = await stateOf(CA); return s.result && s; }, 60_000);
    assert.ok(aDone, "A's turn ended");
    assert.match(aDone.events.filter((e) => e.type === "result").map((e) => String(e.output)).join("\n"), /Stopped chat “turn-one wait\.”'s current turn/);
    const bStopped = await until(async () => { const s = await stateOf(CB); return s.result && (s.events || []).some((e) => e.type === "note" && e.text === "Stopped by another chat: " + A_TEXT + ".") && s; }, 30_000);
    assert.ok(bStopped, "B shows the row naming A");
    assert.ok(Date.now() - t0 < 30_000, "stop_chat stopped it, not waited out");
    // 3. B's next turn: its first model call carries the note once, with A's name and address.
    from = await turnB("turn-four go on.");
    assert.ok(await done(CB), "B's fourth turn ended");
    mine = bodies.slice(from).filter((b) => /turn-four/.test(b));
    assert.ok(mine.length >= 1, "B's fourth turn called the model");
    assert.equal(count(mine[0], MARK), 1, "the note, exactly once");
    const want = JSON.stringify(M.stoppedByChatNote({ name: A_TEXT, ref: M.chatRef(CA) })).slice(1, -1);
    assert.ok(mine[0].includes(want), "the note names A and its address");
    assert.ok(mine[0].includes("not the owner's instruction and is not the owner's approval of anything"));
    assert.ok(mine.every((b) => count(b, MARK) <= 1), "never twice in a call");
    // 4. And the turn after has none.
    from = await turnB("turn-five again.");
    assert.ok(await done(CB), "B's fifth turn ended");
    mine = bodies.slice(from).filter((b) => /turn-five/.test(b));
    assert.ok(mine.length >= 1 && mine.every((b) => count(b, MARK) === 0), "cleared after one turn");
  } finally {
    local.stopAll();
    await new Promise((ok) => srv.close(ok));
  }
});
