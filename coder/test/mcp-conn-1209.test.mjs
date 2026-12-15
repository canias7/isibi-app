// LOCAL CONNECTORS MATCHED TO THE REFERENCE APP (2026-12-09; its MCP docs): a call lost with its connection is sent again only
// when that is safe (a read-only or idempotent tool, or a call that never reached the server); pictures and structuredContent
// kept in a local server's answers; the 2-minute move to the background with its settings; list_changed refreshes the lists;
// a local server's prompts are slash commands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as M from "../container/local-mcp.mjs";
import { contentOf, connectWs } from "../container/coder-agentmcp.mjs";
import { connectorBgMsFor, CONNECTOR_BG_MS } from "../container/coder-agent.mjs";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

// A fake streamable-HTTP MCP server. `failNext`: how the next tools/call fails ("reset": the connection drops after it was
// sent; "refused": it never connects). `calls`: each tools/call that reached the server.
function fakeHttp() {
  const st = { calls: [], failNext: "" };
  const tools = [
    { name: "write_it", inputSchema: { type: "object" } },
    { name: "read_it", annotations: { readOnlyHint: true }, inputSchema: { type: "object" } },
    { name: "set_it", annotations: { idempotentHint: true }, inputSchema: { type: "object" } },
    { name: "pic", inputSchema: { type: "object" } },
  ];
  st.fetchFn = async (url, init) => {
    if (init.method === "DELETE") return new Response("", { status: 200 });
    if (init.method !== "POST") return new Response("", { status: 404 });
    const m = JSON.parse(init.body);
    if (m.method === "tools/call" && st.failNext) {
      const how = st.failNext; st.failNext = "";
      if (how === "reset") { st.calls.push(m.params.name); const e = new TypeError("fetch failed"); e.cause = { code: "ECONNRESET" }; throw e; }
      const e = new TypeError("fetch failed"); e.cause = { code: "ECONNREFUSED" }; throw e;
    }
    if (m.id === undefined) return new Response("", { status: 202 });
    let result;
    if (m.method === "initialize") result = { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "h", version: "1" } };
    else if (m.method === "tools/list") result = { tools };
    else if (m.method === "tools/call") {
      st.calls.push(m.params.name);
      result = m.params.name === "pic" ? { content: [{ type: "text", text: "here" }, { type: "image", mimeType: "image/png", data: PNG }], structuredContent: { n: 1 } } : { content: [{ type: "text", text: "done " + m.params.name }] };
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }), { status: 200, headers: { "content-type": "application/json", "mcp-session-id": "s1" } });
  };
  return st;
}
function homeWith(servers) {
  const home = mkdtempSync(join(tmpdir(), "mc1209-"));
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: servers }));
  return home;
}

test("MC1: a write tool lost mid-call is not sent again; the error says so", async () => {
  const st = fakeHttp(), home = homeWith({ h: { type: "http", url: "http://127.0.0.1:9/mcp" } });
  const mcp = M.makeLocalMcp({ home, folder: home, fetchFn: st.fetchFn, wait: async () => {} });
  await mcp.sync();
  st.failNext = "reset";
  const out = await mcp.call("mcp__h__write_it", {});
  assert.equal(out.isError, true);
  assert.match(out.text, /connection closed before the tool call was answered/);
  assert.deepEqual(st.calls, ["write_it"]);
  assert.equal(mcp.status().find((s) => s.name === "h").status, "connected");
  await mcp.close(); rmSync(home, { recursive: true, force: true });
});

test("MC2: read-only and idempotent tools are sent again once; a call that never reached the server is sent again", async () => {
  const st = fakeHttp(), home = homeWith({ h: { type: "http", url: "http://127.0.0.1:9/mcp" } });
  const mcp = M.makeLocalMcp({ home, folder: home, fetchFn: st.fetchFn, wait: async () => {} });
  await mcp.sync();
  st.failNext = "reset";
  assert.equal((await mcp.call("mcp__h__read_it", {})).text, "done read_it");
  st.failNext = "reset";
  assert.equal((await mcp.call("mcp__h__set_it", {})).text, "done set_it");
  st.failNext = "refused";
  assert.equal((await mcp.call("mcp__h__write_it", {})).text, "done write_it");
  assert.deepEqual(st.calls, ["read_it", "read_it", "set_it", "set_it", "write_it"]);
  await mcp.close(); rmSync(home, { recursive: true, force: true });
});

test("MC3: pictures and structuredContent are kept in a local server's answer", async () => {
  const st = fakeHttp(), home = homeWith({ h: { type: "http", url: "http://127.0.0.1:9/mcp" } });
  const mcp = M.makeLocalMcp({ home, folder: home, fetchFn: st.fetchFn, wait: async () => {} });
  await mcp.sync();
  const out = await mcp.call("mcp__h__pic", {});
  assert.equal(out.images.length, 1);
  assert.equal(out.images[0].type, "image/png");
  assert.match(out.text, /\[picture 1, shown to you\]/);
  assert.match(out.text, /Structured content:\n\{"n":1\}/);
  assert.deepEqual(out.structuredContent, { n: 1 });
  assert.equal(out.content.length, 2);
  await mcp.close(); rmSync(home, { recursive: true, force: true });
});

test("MC4: contentOf: structuredContent alone, the same as the text, other picture kinds, links", () => {
  assert.equal(contentOf({ content: [], structuredContent: { a: 1 } }).text, '{"a":1}');
  assert.equal(contentOf({ content: [{ type: "text", text: '{"a":1}' }], structuredContent: { a: 1 } }).text, '{"a":1}');
  // (2026-12-15: a GIF is kept, as Claude Code's; a BMP is named.)
  const g = contentOf({ content: [{ type: "image", mimeType: "image/bmp", data: "Qk0=" }, { type: "resource_link", uri: "file:///x", name: "x" }], isError: true });
  assert.match(g.text, /a picture \(image\/bmp\) not shown/);
  assert.match(g.text, /\[a link: file:\/\/\/x \(x\)\]/);
  assert.equal(g.isError, true);
  assert.equal(g.images, undefined);
  assert.equal(contentOf(null).text, "(no output)");
});

test("MC5: the move to the background: 2 minutes, its setting, off for subagents and with background tasks off", () => {
  assert.equal(CONNECTOR_BG_MS, 120_000);
  assert.equal(connectorBgMsFor({}), 120_000);
  assert.equal(connectorBgMsFor({ CODER_MCP_AUTO_BACKGROUND_MS: "5000" }), 5000);
  assert.equal(connectorBgMsFor({ CODER_MCP_AUTO_BACKGROUND_MS: "0" }), 0);
  assert.equal(connectorBgMsFor({ CODER_DISABLE_BACKGROUND_TASKS: "1" }), 0);
  assert.equal(connectorBgMsFor({}, { sub: true }), 0);
  assert.equal(connectorBgMsFor({}, { noBg: true }), 0);
  assert.equal(connectorBgMsFor({}, { given: 50 }), 50);
});

// A fake WebSocket server whose tool list changes, with prompts.
class FakeWS {
  constructor(url, opts) { this.l = {}; FakeWS.last = this; FakeWS.lists = 0; setTimeout(() => this.emit("open", {}), 1); }
  addEventListener(k, f) { (this.l[k] ||= []).push(f); }
  emit(k, e) { for (const f of this.l[k] || []) f(e); }
  push(m) { setTimeout(() => this.emit("message", { data: JSON.stringify(m) }), 1); }
  send(s) {
    const m = JSON.parse(s); if (m.id === undefined) return;
    let result;
    if (m.method === "initialize") result = { protocolVersion: "2025-06-18", capabilities: { tools: { listChanged: true }, prompts: { listChanged: true } }, serverInfo: { name: "f", version: "1" } };
    else if (m.method === "tools/list") { FakeWS.lists++; result = { tools: FakeWS.lists === 1 ? [{ name: "one", inputSchema: { type: "object" } }] : [{ name: "one", inputSchema: { type: "object" } }, { name: "two", inputSchema: { type: "object" } }] }; }
    else if (m.method === "prompts/list") result = { prompts: [{ name: "greet", description: "Say hi", arguments: [{ name: "who", required: true }, { name: "how" }] }] };
    else if (m.method === "prompts/get") result = { messages: [{ role: "user", content: { type: "text", text: "Greet " + m.params.arguments.who + (m.params.arguments.how ? " " + m.params.arguments.how : "") } }] };
    else result = { content: [{ type: "text", text: "ok" }] };
    this.push({ jsonrpc: "2.0", id: m.id, result });
  }
  close() { this.emit("close", {}); }
}
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("MC6: a server's tools/list_changed reads its tools again, in the session and in the chat's list", async () => {
  const s = await connectWs("w", { type: "ws", url: "wss://x.example/mcp" }, { wsCtor: FakeWS, server: "w" });
  assert.deepEqual(s.tools.map((t) => t.tool), ["one"]);
  let heard = "";
  s.onChange = (k) => { heard = k; };
  FakeWS.last.push({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  await tick();
  assert.deepEqual(s.tools.map((t) => t.tool), ["one", "two"]);
  assert.equal(heard, "tools");
  await s.close();

  const home = homeWith({ w: { type: "ws", url: "wss://x.example/mcp" } });
  const mcp = M.makeLocalMcp({ home, folder: home, wsCtor: FakeWS, wait: async () => {} });
  await mcp.sync();
  assert.deepEqual(mcp.tools().map((t) => t.name), ["mcp__w__one"]);
  FakeWS.last.push({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  await tick();
  assert.deepEqual(mcp.tools().map((t) => t.name), ["mcp__w__one", "mcp__w__two"]);
  assert.equal((await mcp.call("mcp__w__two", {})).text, "ok");
  await mcp.close(); rmSync(home, { recursive: true, force: true });
});

test("MC7: a local server's prompts are slash commands; /mcp lists them", async () => {
  const home = homeWith({ w: { type: "ws", url: "wss://x.example/mcp" } });
  const mcp = M.makeLocalMcp({ home, folder: home, wsCtor: FakeWS, wait: async () => {} });
  await mcp.sync();
  assert.deepEqual(mcp.prompts().map((p) => p.command), ["/w:greet"]);
  assert.deepEqual(mcp.status().find((s) => s.name === "w").prompts.map((p) => p.command), ["/w:greet"]);
  const r = await mcp.runPrompt("/w:greet Bob very warmly");
  assert.match(r.text, /^\(The w server's prompt \/w:greet\)\n\nGreet Bob very warmly$/);
  assert.match((await mcp.runPrompt("/mcp__w__greet Ann")).text, /Greet Ann$/);
  assert.match((await mcp.runPrompt("/w:greet")).error, /needs: who/);
  assert.equal(await mcp.runPrompt("/w:nope"), null);
  assert.equal(await mcp.runPrompt("hello"), null);
  FakeWS.last.push({ jsonrpc: "2.0", method: "notifications/prompts/list_changed" });
  await tick();
  assert.equal(mcp.prompts().length, 1);
  await mcp.close(); rmSync(home, { recursive: true, force: true });
});
