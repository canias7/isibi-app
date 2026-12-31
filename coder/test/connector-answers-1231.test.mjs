// AN APP'S ANSWERS IN UNUSUAL BUT READABLE SHAPES (2026-12-31): our request's number given back as text, and answers sent as a list. An app that
// does so worked on one side only, the account's (src/coder-mcp.mjs) or this computer's (container/local-mcp.mjs); both read them now.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as L from "../container/local-mcp.mjs";
import * as M from "../src/coder-mcp.mjs";
import { store, envOf, UID, service, browser, signedIn, list } from "./fixtures/signin-rig.mjs";

const T = (name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } });
const result = (m) => (m.method === "initialize" ? { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "n", version: "1" } } : m.method === "tools/list" ? { tools: [T("send")] } : m.method === "tools/call" ? { content: [{ type: "text", text: "sent" }] } : null);
const answer = (m, id = m.id) => { const r = result(m); return { jsonrpc: "2.0", id, ...(r ? { result: r } : { error: { code: -32601, message: "Method not found" } }) }; };
/** A web app that answers each request with what `shape` makes of it: a value (JSON), or a string (an event stream's data). */
async function app(shape, run) {
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => { b += d; });
    req.on("end", () => {
      const m = b ? JSON.parse(b) : null;
      if (!m) return void res.writeHead(405).end();
      if (m.id === undefined) return void res.writeHead(202).end();
      const v = shape(m), text = typeof v === "string";
      res.writeHead(200, { "content-type": text ? "text/event-stream" : "application/json" }); res.end(text ? "data: " + v + "\n\n" : JSON.stringify(v));
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try { return await run("http://127.0.0.1:" + srv.address().port); } finally { srv.closeAllConnections(); await new Promise((ok) => srv.close(ok)); }
}
/** What the account's side gets from it: its tools, and what a call answers. */
async function account(url, side) {
  const b = store(), env = envOf(b), fetchFn = (u, o) => fetch(url + new URL(String(u)).pathname, o);
  const { connector: c } = await M.addConnector(env, b, UID, { name: "App", url: "https://app.example/mcp", nonce: "n".repeat(20), side, fetchFn });
  return { tools: c.tools.map((t) => t.name), text: (await M.callTool(env, b, UID, c.id, "send", {}, { side, fetchFn })).text };
}
/** What this computer's side gets from it. */
async function computer(server, more = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ans-"))), home = join(top, "h"), folder = join(top, "f");
  mkdirSync(home); mkdirSync(folder); writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { s: server } }));
  const m = L.makeLocalMcp({ home, folder, env: { PATH: process.env.PATH, HOME: home, MCP_TIMEOUT: "2500", MCP_TOOL_TIMEOUT: "2500" }, choicesFile: join(top, "c.json"), wait: async () => {}, ...more });
  try { await m.sync(); const t = m.tools(); return { tools: t.map((x) => x.name), text: t.length ? (await m.call("mcp__s__send", {}, {})).text : "" }; } finally { await m.close(); rmSync(top, { recursive: true, force: true }); }
}
const there = { tools: ["send"], text: "sent" }, here = { tools: ["mcp__s__send"], text: "sent" };

test("an app that gives our request's number back as text works: with Coder, with Mates, on this computer, over the web and from a command", async () => {
  for (const shape of [(m) => answer(m, String(m.id)), (m) => JSON.stringify(answer(m, String(m.id)))]) await app(shape, async (url) => {
    assert.deepEqual(await account(url, "coder"), there);
    assert.deepEqual(await account(url, "mates"), there);
    assert.deepEqual(await computer({ type: "http", url: url + "/mcp" }), here);
  });
  const code = `require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;const r=(${result.toString().replace(/T\("send"\)/, JSON.stringify(T("send")))})(m);process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:String(m.id),...(r?{result:r}:{error:{code:-32601,message:"no"}})})+"\\n");});`;
  assert.deepEqual(await computer({ command: process.execPath, args: ["-e", code] }), here);
});

test("an app that sends its answers as a list has its tools and its answers read, on both sides", () => app((m) => [{ jsonrpc: "2.0", method: "notifications/message", params: { level: "info", data: "working" } }, answer(m)], async (url) => {
  assert.deepEqual(await account(url, "coder"), there);
  assert.deepEqual(await computer({ type: "http", url: url + "/mcp" }), here);
}));

// (A message of the server's own first in the list, then the answer: each is taken for what it is.)
const listOf = (m) => [{ jsonrpc: "2.0", method: "notifications/message", params: { level: "info", data: "working" } }, answer(m)];
test("a list is read wherever a message comes: in an event stream, from a command, over the older stream and over a socket", async () => {
  await app((m) => JSON.stringify(listOf(m)), async (url) => {
    assert.deepEqual(await account(url, "coder"), there);
    assert.deepEqual(await computer({ type: "http", url: url + "/mcp" }), here, "in an event stream");
  });
  const code = `require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;const r=(${result.toString().replace(/T\("send"\)/, JSON.stringify(T("send")))})(m);process.stdout.write(JSON.stringify([{jsonrpc:"2.0",method:"notifications/message",params:{level:"info",data:"x"}},{jsonrpc:"2.0",id:m.id,...(r?{result:r}:{error:{code:-32601,message:"no"}})}])+"\\n");});`;
  assert.deepEqual(await computer({ command: process.execPath, args: ["-e", code] }), here, "from a command");
  let out = null; const old = http.createServer((req, res) => {
    if (req.method === "GET") { out = res; res.writeHead(200, { "content-type": "text/event-stream" }); return void res.write("event: endpoint\ndata: /post\n\n"); }
    let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => { const m = JSON.parse(b); res.writeHead(202).end(); if (m.id !== undefined) out.write("event: message\ndata: " + JSON.stringify(listOf(m)) + "\n\n"); });
  });
  await new Promise((ok) => old.listen(0, "127.0.0.1", ok));
  try { assert.deepEqual(await computer({ type: "sse", url: "http://127.0.0.1:" + old.address().port + "/sse" }), here, "over the older stream"); } finally { old.closeAllConnections(); await new Promise((ok) => old.close(ok)); }
  assert.deepEqual(await computer({ type: "ws", url: "wss://app.example/mcp" }, { wsCtor: socket((m) => JSON.stringify(listOf(m))) }), here, "over a socket");
});

/** A socket whose app answers each request with what `data` makes of it. */
const socket = (data) => class {
  constructor() { this.l = {}; setTimeout(() => this.emit("open", {}), 1); }
  addEventListener(k, f) { (this.l[k] ||= []).push(f); }
  emit(k, e) { for (const f of this.l[k] || []) f(e); }
  send(s) { const m = JSON.parse(s); if (m.id !== undefined) setTimeout(() => this.emit("message", { data: data(m, this) }), 1); }
  close() { this.emit("close", {}); }
};

test("over a real socket an app's answers are read as text, in two parts and as bytes", async () => {
  // (The smallest server of RFC 6455: the handshake, one short masked message at a time, answers under 64 KB.)
  const frame = (first, t) => { const b = Buffer.from(t), n = b.length; return Buffer.concat([Buffer.from(n < 126 ? [first, n] : [first, 126, n >> 8, n & 255]), b]); };
  const ways = { text: (t) => [frame(0x81, t)], parts: (t) => [frame(0x01, t.slice(0, 9)), frame(0x80, t.slice(9))], bytes: (t) => [frame(0x82, t)] };
  let way; const srv = http.createServer().on("upgrade", (q, s) => {
    s.on("error", () => {}); let buf = Buffer.alloc(0);
    s.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 6) return; const long = (buf[1] & 127) === 126, n = long ? buf.readUInt16BE(2) : buf[1] & 127, at = long ? 4 : 2; if (buf.length < at + 4 + n) return;
        const key = buf.subarray(at, at + 4), text = Buffer.from(buf.subarray(at + 4, at + 4 + n).map((x, i) => x ^ key[i % 4])), end = (buf[0] & 15) === 8; buf = buf.subarray(at + 4 + n);
        if (end) return void s.end(); const m = JSON.parse(text.toString()); if (m.id !== undefined) for (const f of ways[way](JSON.stringify(answer(m)))) s.write(f);
      }
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try { for (way of Object.keys(ways)) assert.deepEqual(await computer({ type: "ws", url: "ws://127.0.0.1:" + srv.address().port + "/mcp" }), here, way); } finally { srv.closeAllConnections(); srv.close(); }
});

test("an answer to another request, or to none, is still no answer to this one", async () => {
  await app((m) => answer(m, m.method === "tools/call" ? String(m.id + 1) : m.id), async (url) => { assert.match((await account(url, "coder")).text, /gave no answer/); });
});

test("an app's own error is told in its words also when it is not the text it should be, on both sides", async () => {
  for (const [error, said] of [[{ code: 1, message: { why: "the board is full" } }, '{"why":"the board is full"}'], ["the board is full", "the board is full"], [{ code: 1, message: "the board is full" }, "the board is full"]])
    await app((m) => (m.method === "tools/call" ? { jsonrpc: "2.0", id: m.id, error } : answer(m)), async (url) => {
      const a = (await account(url, "coder")).text, b = (await computer({ type: "http", url: url + "/mcp" })).text;
      for (const t of [a, b]) { assert.ok(t.includes(said), t); assert.doesNotMatch(t, /\[object/); }
    });
});

test("an account ticked at the moment its connector is disconnected on another device: \"no such connector\", not a failure", async () => {
  const b = store(), w = service({ open: false }), D = browser(b, w), id = await signedIn(b, w, { name: "Mail" });
  const add = await D("POST", "/connectors/" + id + "/accounts", {}); assert.equal(add.status, 200); await D.back(add.data.signIn);
  const [one] = (await list(b)).find((c) => c.id === id).every, put = b.put; let gone = false;
  b.put = async (k, v, o) => { const r = await put(k, v, o); if (!gone && /^connectors\/[^/]+\.json$/.test(k)) { gone = true; await D("DELETE", "/connectors/" + id); } return r; };
  const r = await D("POST", "/connectors/" + id + "/accounts/" + one.id + "/use", { on: false });
  assert.equal(gone, true); assert.deepEqual([r.status, r.data], [404, { error: "no such connector" }]);
});

test("one that was disconnected on another device is answered as gone (404), so the page reads its list again; one that can't be connected isn't", async () => {
  const b = store(), w = service({ open: false }), D = browser(b, w), id = await signedIn(b, w, { name: "Mail" }), at = "/connectors/" + id;
  assert.equal((await D("POST", at + "/accounts/a0000000", {})).status, 404, "an account that isn't one of its own"); await D("DELETE", at);
  for (const [path, body] of [[at, {}], [at, { later: true }], [at + "/accounts", {}], [at + "/accounts/" + id, {}]]) assert.equal((await D("POST", path, body)).status, 404, path + " " + JSON.stringify(body));
  assert.equal((await D("POST", "/connectors", { name: "X", url: "http://192.168.0.1/mcp" })).status, 400);
});
