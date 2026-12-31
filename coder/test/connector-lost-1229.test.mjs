// A connector call whose answer was lost says once, in plain words, that the tool may have run; one that never left, or was refused, doesn't (2026-12-29).
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeLocalMcp } from "../container/local-mcp.mjs";
import { connectorCaller } from "../container/coder-agent.mjs";
import { mayHaveRun, neverLeft, MAY_HAVE_RUN } from "../container/coder-mcperr.mjs";
import { connectInline } from "../container/coder-agentmcp.mjs";

const made = [], ends = [];
afterEach(async () => { await Promise.all(made.splice(0).map((m) => m.close())); for (const f of ends.splice(0)) await f(); });
const times = (s) => s.split(MAY_HAVE_RUN).length - 1;
/** A pretend web server; `onCall(response, answer)` does what it likes with a call. */
async function web(onCall) {
  const st = { calls: 0 };
  const s = http.createServer((q, r) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => {
    if (q.method !== "POST") { r.writeHead(405); return r.end(); }
    const m = JSON.parse(b); if (m.id === undefined) { r.writeHead(202); return r.end(); }
    const a = (x) => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...x })); };
    if (m.method === "initialize") return a({ result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } });
    if (m.method === "tools/list") return a({ result: { tools: [{ name: "send", inputSchema: { type: "object" } }] } });
    if (m.method === "tools/call") { st.calls++; return onCall(r, a); }
    a({ error: { code: -32601, message: "Method not found" } });
  }); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  st.url = "http://127.0.0.1:" + s.address().port + "/mcp"; st.close = () => new Promise((ok) => { s.closeAllConnections(); s.close(() => ok()); }); ends.push(st.close);
  return st;
}
async function local(server, env = {}, wait = (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5)))) {
  const home = mkdtempSync(join(tmpdir(), "cl-")), folder = join(home, "p"); mkdirSync(folder);
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { mail: server } }));
  const m = makeLocalMcp({ home, folder, choicesFile: join(home, "c.json"), env: { PATH: process.env.PATH, HOME: home, ...env }, wait });
  made.push(m); await m.sync(); assert.equal(m.status()[0].status, "connected", m.status()[0].why);
  return m;
}

test("LA1 on this computer: every way an answer is lost says once that the tool may have run", async () => {
  const ways = {
    "cut in the answer": (r) => { r.writeHead(200, { "content-type": "application/json" }); r.write('{"jsonrpc"'); setTimeout(() => r.destroy(), 20); },
    "stream closed with no answer": (r) => { r.writeHead(200, { "content-type": "text/event-stream" }); r.write(": hi\n\n"); setTimeout(() => r.end(), 20); },
    "dropped before the answer": (r) => { r.destroy(); },
    "502 from something in between": (r) => { r.writeHead(502); r.end("Bad gateway"); },
    "no answer": () => {},
  };
  for (const [how, f] of Object.entries(ways)) {
    const w = await web(f), m = await local({ type: "http", url: w.url }, { CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "400" });
    const o = await m.call("mcp__mail__send", { to: "ana" });
    assert.equal(w.calls, 1, how + ": not sent twice"); assert.equal(o.isError, true);
    assert.equal(times(o.text), 1, how + ": " + o.text);
    assert.doesNotMatch(o.text, /timed out after|terminated/, how);
  }
  const w = await web(() => {}), m = await local({ type: "http", url: w.url, timeout: 1000 });
  const o = await m.call("mcp__mail__send", {}); assert.match(o.text, /timed out after 1s/); assert.equal(times(o.text), 1);
});

test("LA2 on this computer: a refusal, the tool's own error and a call that never left stay plain", async () => {
  const w = await web((r) => { r.writeHead(422, { "content-type": "application/json" }); r.end('{"message":"bad address"}'); });
  assert.equal(times((await (await local({ type: "http", url: w.url })).call("mcp__mail__send", {})).text), 0);
  const e = await web((r, a) => a({ error: { code: -32602, message: "no such person" } }));
  assert.match((await (await local({ type: "http", url: e.url })).call("mcp__mail__send", {})).text, /no such person$/);
  const g = await web((r, a) => a({ result: {} })), m = await local({ type: "http", url: g.url }); await g.close();
  const o = await m.call("mcp__mail__send", {}); assert.match(o.text, /ECONNREFUSED/); assert.equal(times(o.text), 0);
  for (const code of ["ENOTFOUND", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED"]) assert.equal(neverLeft(Object.assign(new TypeError("fetch failed"), { cause: { code } })), true, code);
  for (const x of [Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }), new TypeError("terminated"), new TypeError("fetch failed"), null]) assert.equal(neverLeft(x), false);
  assert.equal(mayHaveRun(mayHaveRun("error: it broke.")), "error: it broke. " + MAY_HAVE_RUN);
});

test("LA3 on this computer: a command that ends in a call, and one that goes silent, say it once too", async () => {
  const f = join(mkdtempSync(join(tmpdir(), "cl-")), "s.cjs");
  writeFileSync(f, `require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;if(m.method==="tools/call"){if(process.argv[2]==="die")process.exit(3);return;}
const r=m.method==="initialize"?{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"s",version:"1"}}:m.method==="tools/list"?{tools:[{name:"send",inputSchema:{type:"object"}}]}:null;console.log(JSON.stringify(r?{jsonrpc:"2.0",id:m.id,result:r}:{jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"no"}}));});`);
  const a = await local({ command: process.execPath, args: [f, "die"] }); const o = await a.call("mcp__mail__send", {});
  assert.equal(times(o.text), 1, o.text); assert.match(o.text, /exited with code 3/);
  const b = await local({ command: process.execPath, args: [f] }, { CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "300" }); assert.equal(times((await b.call("mcp__mail__send", {})).text), 1);
});

test("LA4 a Stop is not a lost answer: nothing is added", async () => {
  const w = await web(() => {}), s = await connectInline("mail", { type: "http", url: w.url }, { allowHttp: true });
  const ctl = new AbortController(); setTimeout(() => ctl.abort("the owner stopped it"), 50);
  assert.equal(times((await s.call(s.tools[0].name, {}, { signal: ctl.signal })).text), 0); await s.close();
});

test("LA5 the account's connectors: the line to our server lost after the call went", async () => {
  const via = { url: "https://coder.example/api/coder/model", headers: {} };
  const go = async (f, opts) => { const o = await connectorCaller(via, f)("mcp__mail__send", {}, opts); assert.equal(o.isError, true); return o.text; };
  const page = (status, body, type = "application/json") => async () => new Response(body, { status, headers: { "content-type": type } });
  const fails = (code) => async () => { throw Object.assign(new TypeError("fetch failed"), code ? { cause: { code } } : {}); };
  for (const [how, f] of Object.entries({ reset: fails("ECONNRESET"), "no reason": fails(""), "too long": async () => { throw new DOMException("x", "TimeoutError"); }, "502": page(502, "<html>Bad gateway", "text/html"), "cut answer": page(200, '{"text":"se') })) assert.equal(times(await go(f)), 1, how);
  assert.equal(times(await go(page(200, '{"t":"elicit"}\n', "application/x-ndjson"), { ask: { elicit: async () => null, withdraw() {} } })), 1, "a stream that ended early");
  for (const [how, f] of Object.entries({ "never left": fails("ENOTFOUND"), refused: fails("ECONNREFUSED"), "our server's own no": page(403, '{"error":"that tool is off"}'), "our server's trouble before the call": page(503, '{"error":"try again in a moment"}') })) assert.equal(times(await go(f)), 0, how);
});

test("LA6 the account's connectors: the app's own answer lost after our server sent the call", async () => {
  const M = await import("../src/coder-mcp.mjs"), UID = "11111111-1111-4111-9111-111111111111", m = new Map(); let n = 0, way = null;
  const bucket = { get: async (k) => { const o = m.get(k); return o ? { httpEtag: o.tag, text: async () => o.v } : null; }, put: async (k, v) => { m.set(k, { v: String(v), tag: '"' + ++n + '"' }); return {}; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) };
  const env = { CODER_BUCKET: bucket, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.acme-app.example", APP_ORIGIN: "https://acme-app.example" };
  const J = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  const fetchFn = async (url, init = {}) => {
    if (init.method !== "POST") return new Response("", { status: 405 });
    const q = JSON.parse(init.body); if (q.id === undefined) return new Response(null, { status: 202 });
    if (q.method === "tools/call") return way(q);
    return J({ jsonrpc: "2.0", id: q.id, ...(q.method === "initialize" ? { result: { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "a", version: "1" } } } : q.method === "tools/list" ? { result: { tools: [{ name: "send", inputSchema: { type: "object", properties: {} } }] } } : { error: { code: -32601, message: "no" } }) });
  };
  const made = await M.addConnector(env, bucket, UID, { name: "Mail", url: "https://mcp.mail.example/mcp", nonce: "n-1234567890abcdef", fetchFn }), id = made.connector.id;
  const go = async (f) => { way = f; const o = await M.callTool(env, bucket, UID, id, "send", {}, { fetchFn, wait: async () => {} }); assert.equal(o.isError, true); return o.text; };
  const fails = (code) => () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code } }); };
  for (const [how, f] of Object.entries({ reset: fails("ECONNRESET"), "504": () => new Response("Gateway timeout", { status: 504 }), "ended with no answer": () => new Response(": hi\n\n", { headers: { "content-type": "text/event-stream" } }) })) { const t = await go(f); assert.equal(times(t), 1, how + ": " + t); }
  for (const [how, f] of Object.entries({ refused: fails("ECONNREFUSED"), "the app's no": (q) => J({ jsonrpc: "2.0", id: q.id, error: { code: -32602, message: "no such person" } }), "400": () => J({ message: "bad" }, 400) })) { const t = await go(f); assert.equal(times(t), 0, how + ": " + t); }
});

test("LA7 on this computer: while a lost server is connected to again it is “connecting”, never one that waits for the person's approval; then connected, or not working", async () => {
  for (const back of [true, false]) {
    let go = null; const w = await web((r, a) => (r.destroyed ? null : r.socket.destroy())), m = await local({ type: "http", url: w.url }, {}, () => new Promise((ok) => { go = ok; }));
    const at = () => m.status()[0].status, until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((ok) => setTimeout(ok, 10)); assert.ok(f(), "in time"); };
    if (!back) await w.close();
    const call = m.call("mcp__mail__send", { to: "ana" }); await until(() => go);
    assert.equal(at(), "connecting", "it is on; nobody is asked anything"); assert.deepEqual(m.pending(), []);
    const more = setInterval(() => { if (go) { const g = go; go = null; g(); } }, 5); await call; await until(() => at() !== "connecting"); clearInterval(more);
    assert.equal(at(), back ? "connected" : "failed");
  }
});
