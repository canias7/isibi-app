// Messages between two real chats' runners, round trip (live test 2026-12-11: a reply never reached the chat that sent the
// first message). The desktop app's runner code twice, the real agent in each, a stubbed model through the real Worker route.
// No paid call is made. A→B by B's title, B→A by A's title; B's first wake is dropped as the page drops one while the chat's
// last turn is still being saved, and B must be woken again.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const uid = "user-1234567890abcdef";
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket });
const me = { id: uid, email: "me@x.y" };
const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
const INSTALL = "0123456789abcdef0123456789abcdef";
let cid = 0;
const say = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] });
const callTool = (name, args) => ({ output: [{ type: "function_call", call_id: "c" + (++cid), name, arguments: JSON.stringify(args) }] });

const A_TEXT = "The code word is PINEAPPLE. Just reply OK.";
const B_TEXT = "Use list_agents to see my other open chats. Then use send_message to send the chat about PINEAPPLE a hello and wait for its reply.";

test("two runners: A→B by title, B→A by title; the reply arrives and wakes the sender, even when its first wake is dropped", { timeout: 120_000 }, async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Test" }) }), env, deps());
  const A = "local-chata1", B = "local-chatb1";
  for (const id of [A, B]) await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder: "/x", computer: "Test", computerId: INSTALL })));
  const scripts = {
    [A]: [say("OK"), callTool("tool_search", { query: "select:send_message" }), callTool("send_message", { to: B_TEXT.slice(0, 80), message: "pong from A" }), say("Replied.")],
    [B]: [callTool("tool_search", { query: "select:send_message" }), callTool("send_message", { to: A_TEXT, message: "hello from B" }), say("Sent; waiting."), say("A answered: pong.")],
  };
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const chat = String(req.headers["x-coder-local-chat"] || "");
    const r = req.url === L.DESKTOP_PATH
      ? await L.handleDesktopRegister(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps())
      : await L.handleLocalModel(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps(), { fetchFn: async () => new Response(JSON.stringify(/safety checker of Coder's auto mode/.test(body) ? say('{"decision":"allow"}') : (scripts[chat] && scripts[chat].shift()) || say("Done.")), { status: 200, headers: { "content-type": "application/json" } }) });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const server = "http://127.0.0.1:" + srv.address().port;
  const { makeLocal } = require("../desktop/local.js");
  const { makeFolders } = require("../desktop/folders.js");
  const d = mkdtempSync(join(tmpdir(), "coder-cm-")), home = mkdtempSync(join(tmpdir(), "coder-cmh-"));
  const fa = join(home, "2026-12-11-aaaa"), fb = join(home, "2026-12-11-bbbb");
  mkdirSync(fa); mkdirSync(fb);
  const folders = makeFolders({ file: join(d, "f.json"), home });
  for (const f of [fa, fb]) { folders.add(f); folders.trust(f); }
  writeFileSync(join(d, "i.json"), JSON.stringify({ id: INSTALL }));
  // THE PAGE'S PART: a wake starts the turn that reads the news; B's first wake is dropped (its last turn still saving).
  const wakes = { [A]: 0, [B]: 0 };
  let local = null;
  const body = (chat, more) => ({ project: chat, messages: [], mode: "auto", rules: { allow: ["SendMessage", "ListAgents"] }, ...more });
  const onWake = ({ chat }) => { wakes[chat] = (wakes[chat] || 0) + 1; if (chat === B && wakes[B] === 1) return; local.call({ chat, method: "POST", path: "/turn", body: body(chat, { wake: true, text: "" }) }).catch(() => {}); };
  local = makeLocal({ server, script: join(here, "..", "container", "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", onWake, env: { ...process.env, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const stateOf = async (chat) => (await local.call({ chat, method: "GET", path: "/state?project=" + chat + "&since=0" })).body || {};
  const until = async (fn, ms = 60_000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return v; };
  try {
    assert.equal((await local.signin({ token: "t", proof: "p" })).ok, true);
    assert.equal((await local.start({ chat: A, folder: fa, token: "t", proof: "p" })).ok, true);
    assert.equal((await local.start({ chat: B, folder: fb, token: "t", proof: "p" })).ok, true);
    // A's first message: no title from the page yet, so its first message is its name (as Recents shows it).
    assert.equal((await local.call({ chat: A, method: "POST", path: "/turn", body: body(A, { text: A_TEXT }) })).status, 200);
    assert.ok(await until(async () => (await stateOf(A)).result), "A's first turn ended");
    const listed = await local.peer(B, "list", {});
    assert.deepEqual(listed.map((x) => x.name), [A_TEXT], "listed by its title, not its folder");
    // B messages A by A's title.
    assert.equal((await local.call({ chat: B, method: "POST", path: "/turn", body: body(B, { text: B_TEXT }) })).status, 200);
    // A is woken, shows "From chat", and replies to B by B's title.
    const aGot = await until(async () => { const s = await stateOf(A); return s.events && s.events.find((e) => e.type === "chatmsg") && s.result && s; });
    assert.ok(aGot, "A got B's message in a turn of its own");
    const m = aGot.events.find((e) => e.type === "chatmsg");
    assert.equal(m.text, "hello from B");
    assert.equal(m.from, B_TEXT.slice(0, 80));
    assert.ok(aGot.events.some((e) => e.type === "result" && /Delivered to chat/.test(String(e.output))), JSON.stringify(aGot.events.filter((e) => e.type === "result")).slice(0, 800));
    // B: its first wake dropped, woken again; the reply arrives as a "From chat" bubble in a turn of its own.
    const bGot = await until(async () => { const s = await stateOf(B); return s.events && s.events.find((e) => e.type === "chatmsg") && s.result && s; }, 70_000);
    assert.ok(bGot, "B got A's reply (wakes: " + wakes[B] + ")");
    assert.equal(bGot.events.find((e) => e.type === "chatmsg").text, "pong from A");
    assert.ok(wakes[B] >= 2, "woken again after the dropped wake");
  } finally {
    local.stopAll();
    await new Promise((ok) => srv.close(ok));
  }
});
