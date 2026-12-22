// THE CONNECTOR (MCP) TOOLS AT EVERY PARAMETER AND LIMIT, NO AI CALL (2026-12-22; docs/tool-by-tool.md, section 22, CN1 to CN20). The
// first test runs the scripted suite connectors-dry-live.mjs through the real runner; the others hold what it does not reach: the
// transports' own limits, who gets a name first, the cancel notice, and the server side for the account's connectors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeLocalMcp } from "../container/local-mcp.mjs";
import { contentOf, sentSchema, badToolSchema, lostError } from "../container/coder-agentmcp.mjs";
import * as R from "../container/coder-resources.mjs";
import * as A from "../container/coder-agent.mjs";
import * as MCP from "../src/coder-mcp.mjs";
import { startWeb, startWs, PNG, PDF } from "./connectors-standin.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function withMcp(servers, f, { project = null, env = {} } = {}) {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), "cn1222-"))), home = path.join(top, "home"), folder = path.join(top, "proj");
  mkdirSync(home); mkdirSync(folder);
  let i = 0;
  const conf = (o) => Object.fromEntries(Object.entries(o).map(([n, c]) => { if (!c.spec) return [n, c]; const p = path.join(top, "s" + i++ + ".json"); writeFileSync(p, JSON.stringify(c.spec)); return [n, { command: process.execPath, args: [path.join(HERE, "connectors-standin.mjs"), p] }]; }));
  writeFileSync(path.join(home, ".coder.json"), JSON.stringify({ mcpServers: conf(servers) }));
  if (project) writeFileSync(path.join(folder, ".mcp.json"), JSON.stringify({ mcpServers: conf(project) }));
  const choicesFile = path.join(top, "choices.json");
  const m = makeLocalMcp({ home, folder, env: { ...process.env, ...env }, choicesFile });
  try { await m.sync(); return await f(m, { choicesFile }); } finally { m.close(); rmSync(top, { recursive: true, force: true }); }
}

test("CN0: every tool at every parameter and limit through the real runner (scripted model)", { timeout: 300_000, skip: process.platform === "win32" ? "the Windows button runs it (suite connectors-dry)" : false }, () => {
  const out = mkdtempSync(path.join(tmpdir(), "connectors-dry-"));
  try {
    const r = spawnSync(process.execPath, [path.join(HERE, "connectors-dry-live.mjs")], { cwd: path.join(HERE, ".."), env: { ...process.env, CONNDRY_QUIET: "1", CONNDRY_OUT: out }, encoding: "utf8", timeout: 280_000 });
    assert.equal(r.status, 0, (r.stderr || r.stdout || "").slice(-1500));
    const got = JSON.parse(readFileSync(path.join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + ".json"), "utf8")).results;
    assert.deepEqual(got.filter((x) => x.error).map((x) => x.id + ": " + x.error), []);
    assert.deepEqual(got.flatMap((x) => x.checks.filter((k) => !k.pass).map((k) => x.id + " | " + k.name + " | " + k.detail)), []);
    assert.ok(got.reduce((n, x) => n + x.checks.length, 0) >= 170);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("CN3: an answer over 16 MiB fails at once on every transport, and 5 MB comes back whole", { timeout: 120_000 }, async () => {
  const spec = { tools: ["binary_line", "echo"] }, h = await startWeb(spec), s = await startWeb(spec, "sse"), w = await startWs(spec);
  try {
    await withMcp({ h: { type: "http", url: h.url }, s: { type: "sse", url: s.url }, w: { type: "ws", url: w.url }, i: { spec } }, async (m) => {
      for (const n of ["h", "s", "w", "i"]) {
        assert.ok((await m.call("mcp__" + n + "__binary_line", { mb: 5 })).text.length > 5_000_000, n);
        const big = await m.call("mcp__" + n + "__binary_line", { mb: 17 });
        assert.equal(big.isError, true, n); assert.ok(big.text.length < 1000, n);
        await sleep(n === "h" || n === "i" ? 0 : 1500);
        assert.equal((await m.call("mcp__" + n + "__echo", { q: n })).text, "echo: " + n, n + " after");
      }
    });
  } finally { await h.stop(); await s.stop(); await w.stop(); }
});

test("CN5: two servers with one name for tools: the person's own takes it, a folder's gets _2; choices named like built-in properties are kept", async () => {
  await withMcp({ "my server": { spec: { tools: ["echo"] } }, constructor: { spec: { tools: ["echo"] } } }, async (m, { choicesFile }) => {
    writeFileSync(choicesFile, JSON.stringify({ approved: ["my_server"] }));
    await m.sync();
    const by = Object.fromEntries(m.tools().map((t) => [t.name, t]));
    assert.ok(by.mcp__my_server__echo && by.mcp__my_server_2__look, Object.keys(by).join());
    assert.equal(by.mcp__constructor__echo.perm, "mode");
  }, { project: { my_server: { spec: { tools: ["look"] } } } });
});

test("CN7: a call given up is told to the server, over stdio, HTTP, SSE and WebSocket", { timeout: 60_000 }, async () => {
  const spec = { tools: ["hang", "told"] }, h = await startWeb(spec), s = await startWeb(spec, "sse"), w = await startWs(spec);
  try {
    await withMcp({ h: { type: "http", url: h.url }, s: { type: "sse", url: s.url }, w: { type: "ws", url: w.url }, i: { spec } }, async (m) => {
      for (const n of ["h", "s", "w", "i"]) {
        const ctl = new AbortController(), t0 = Date.now();
        setTimeout(() => ctl.abort("the owner stopped it"), 200);
        const out = await m.call("mcp__" + n + "__hang", {}, { signal: ctl.signal });
        assert.ok(out.isError && Date.now() - t0 < 3000, n);
        await sleep(200);
        const told = JSON.parse((await m.call("mcp__" + n + "__told", {})).text);
        assert.deepEqual(told.filter((x) => x.startsWith("notifications/cancelled")), ["notifications/cancelled the owner stopped it"], n);
      }
    });
  } finally { await h.stop(); await s.stop(); await w.stop(); }
});

test("CN8: a server that stops by itself is said to have stopped at once, with what it printed", async () => {
  await withMcp({ a: { spec: { tools: ["crash", "echo"] } } }, async (m) => {
    m.call("mcp__a__crash", {}).catch(() => null);
    await sleep(600);
    assert.equal(m.status()[0].status, "failed");
    assert.match(m.status()[0].why, /the server stopped; use Reconnect/);
  });
});

test("CN11: what can't be shown is kept as a file, named by its type or its first bytes; the account's connectors' fifth picture and GIFs come through", async () => {
  const c = contentOf({ content: [...Array(6).fill({ type: "image", data: PNG, mimeType: "image/png" }), { type: "audio", data: "UklGRg==", mimeType: "audio/wav" }, { type: "resource", resource: { uri: "file:///r.pdf", blob: PDF, mimeType: "application/pdf" } }] });
  assert.equal(c.images.length, 5);
  assert.deepEqual(c.files.map((f) => f.type), ["image/png", "audio/wav", "application/pdf"]);
  assert.equal(R.fileNameFor("a", "application/octet-stream", PDF), "a.pdf");
  assert.equal(R.fileNameFor("a", "", PNG), "a.png");
  assert.equal(R.fileNameFor("a.csv", "text/plain", ""), "a.csv");
  assert.equal(R.fileNameFor("../..", "constructor", "AAAA"), "file.bin");
  const notes = await A.connectorFiles(c.files, { save: async (n) => "/f/" + n, base: "b" });
  assert.match(notes[2], /^File 3 \(application\/pdf, \d+ bytes\) is saved at \/f\/b-3-r\.pdf\.$/);
  const gif = { type: "image/gif", data: "R0lGODlhAQABAAAAACw=" };
  const call = A.connectorCaller({ url: "https://x/api/coder/model", headers: {} }, async () => Response.json({ text: "p", images: Array(5).fill(gif), content: [{ type: "audio", data: "UklGRg==", mimeType: "audio/wav" }] }));
  const got = await call("mcp__a__b", {});
  assert.equal(got.images.length, 5); assert.equal(got.files.length, 1);
});

test("CN12: a tool's input schema as the model can take it", () => {
  const f = sentSchema({ type: "object", properties: { k: { type: "string" } }, required: ["k"], oneOf: [{ properties: { x: {} }, required: ["x"] }, { required: ["k"] }], allOf: [{ properties: { z: {} }, required: ["z"] }] });
  assert.deepEqual([Object.keys(f.parameters.properties), f.parameters.required, f.parameters.oneOf], [["k", "x", "z"], ["k", "z"], undefined]);
  assert.match(f.note, /exactly one of these sets of arguments: \(x\) or \(k\)/);
  const same = { type: "object", properties: { a: { anyOf: [{}, {}] } } };
  assert.equal(sentSchema(same).parameters, same, "an ordinary schema goes as it is");
  const bad = (inputSchema) => badToolSchema({ name: "t", inputSchema });
  assert.match(bad({ type: "object", properties: { "a b": {} } }), /"a b"/);
  assert.match(bad({ type: "object", properties: [] }), /properties/);
  assert.equal(bad({ properties: { a: {} } }), "");
});

test("CN16: a session a server forgot is told by its words with a 400, and an ordinary bad request is not", () => {
  assert.equal(lostError(new Error("tools/call got HTTP 400: Bad Request: No valid session ID provided")), true);
  assert.equal(lostError(new Error("tools/call got HTTP 400: the date is invalid")), false);
  assert.equal(lostError(new Error("tools/call got HTTP 404")), true);
});

test("CN6, CN10: the account's connectors: an address whole, and a list cut at its limit says so", async () => {
  const b = new Map(), bucket = { async get(k) { return b.has(k) ? { text: async () => b.get(k), json: async () => JSON.parse(b.get(k)) } : null; }, async put(k, v) { b.set(k, String(v)); }, async delete(k) { b.delete(k); }, async list() { return { objects: [], truncated: false }; } };
  const url = "long://" + "q".repeat(3000), asked = [];
  const fetchFn = async (u, init) => {
    const m = JSON.parse(init.body || "{}"); if (m.id === undefined) return new Response("", { status: 202 });
    const n = Number((m.params || {}).cursor || 0);
    if (m.method === "resources/read") asked.push(m.params.uri);
    const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { resources: {}, tools: {} }, serverInfo: { name: "f", version: "1" } } : m.method === "resources/list" ? { resources: Array.from({ length: 100 }, (_, i) => (n + i ? { uri: "a://" + (n + i), name: "x" } : { uri: url, name: "L" })), nextCursor: String(n + 100) } : m.method === "tools/list" ? { tools: [] } : m.method === "resources/read" ? { contents: [{ uri: m.params.uri, text: "right" }] } : {};
    return Response.json({ jsonrpc: "2.0", id: m.id, result }, { headers: { "mcp-session-id": "s" } });
  };
  const KEY = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };
  assert.ok(!(await MCP.addConnector(KEY, bucket, "u1", { name: "Files", url: "https://files.example.com/mcp", fetchFn })).error);
  const l = await MCP.resourceCall(KEY, bucket, "u1", {}, { op: "list" }, { fetchFn });
  assert.equal(l.resources[0].uri, url); assert.equal(l.more, true);
  const r = await MCP.resourceCall(KEY, bucket, "u1", {}, { op: "read", server: "Files", uri: url }, { fetchFn });
  assert.equal(r.contents[0].text, "right"); assert.deepEqual(asked, [url]);
  assert.match(R.resourcesText(l), /There are more/);
});
