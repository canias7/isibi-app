// A STAND-IN CONNECTOR (MCP SERVER) FOR THE CONNECTORS TESTS (2026-12-22; docs/tool-by-tool.md, section 22). One set of tools and
// resources, spoken over each transport Coder supports: stdio (this file run as a program: `node connectors-standin.mjs <spec.json>`),
// streamable HTTP, the older HTTP + SSE, and WebSocket (started inside the test). Nothing real is reached: it listens on this
// machine only. What it was told (cancellations, headers, methods) is kept in `seen`, and written to spec.log when given.
//
// spec: { name, tools: [names from TOOLS] , extraTools: [raw tools], resources: [...], pageSize, pageTools, log, startMs (answers
//   initialize after this), noInit (never answers it), exit (code: ends at once, printing spec.says), instructions, prompts,
//   listenGet (HTTP: keeps a notification stream), needToken (HTTP: 401 without it), badSession (HTTP: 400 for an unknown session),
//   failLists (tools/list fails this many times), cap: extra capabilities }
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PNG = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mP8z8BQz0AEYBxVSF+FAKq3BAFVY7wrAAAAAElFTkSuQmCC";
export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n").toString("base64");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const obj = (properties = {}, required = []) => ({ type: "object", properties, ...(required.length ? { required } : {}) });
const N = { type: "number" }, S = { type: "string" };
const text = (t, more = {}) => ({ content: [{ type: "text", text: t }], ...more });
/** Every tool: its description, schema, marks and what it answers. `x`: { note(method, params), seen, state, progress(p) }. */
export const TOOLS = {
  echo: { schema: obj({ q: S }), run: (a) => text("echo: " + (a.q ?? JSON.stringify(a))) },
  look: { schema: obj({ q: S }), annotations: { readOnlyHint: true }, run: (a) => text("looked: " + (a.q || "")) },
  long: { schema: obj({ n: N }), run: (a) => text("START" + "x".repeat(Math.max(0, a.n - 8)) + "END") },
  fail: { schema: obj({ n: N }), run: (a) => text(a.n ? "HEAD" + "e".repeat(a.n - 8) + "TAIL" : "it did not work", { isError: true }) },
  fail_parts: { schema: obj(), run: () => ({ content: [{ type: "text", text: "first part" }, { type: "text", text: "second part" }], isError: true }) },
  rpcfail: { schema: obj(), run: () => { const e = new Error("bad input for rpcfail"); e.code = -32602; throw e; } },
  nothing: { schema: obj(), run: () => ({ content: [] }) },
  structured: { schema: obj(), run: () => ({ content: [], structuredContent: { rows: [1, 2, 3] } }) },
  both: { schema: obj(), run: () => ({ content: [{ type: "text", text: "in words" }], structuredContent: { rows: 7 } }) },
  picture: { schema: obj(), run: () => ({ content: [{ type: "text", text: "a picture:" }, { type: "image", data: PNG, mimeType: "image/png" }] }) },
  pictures: { schema: obj({ n: N }), run: (a) => ({ content: Array.from({ length: a.n }, () => ({ type: "image", data: PNG, mimeType: "image/png" })) }) },
  svg: { schema: obj(), run: () => ({ content: [{ type: "image", data: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString("base64"), mimeType: "image/svg+xml" }] }) },
  sound: { schema: obj(), run: () => ({ content: [{ type: "audio", data: Buffer.from("RIFF0000WAVE").toString("base64"), mimeType: "audio/wav" }] }) },
  pdf: { schema: obj(), run: () => ({ content: [{ type: "resource", resource: { uri: "file:///out/report.pdf", mimeType: "application/pdf", blob: PDF } }] }) },
  inline_text: { schema: obj(), run: () => ({ content: [{ type: "resource", resource: { uri: "note://1", mimeType: "text/plain", text: "the note's text" } }] }) },
  link: { schema: obj(), run: () => ({ content: [{ type: "resource_link", uri: "https://example.com/a", name: "A page" }] }) },
  secret: { schema: obj(), run: (a, x) => text("the key was " + (x.key || "none"), { isError: true }) },
  env: { schema: obj({ name: S }), run: (a) => text(a.name + "=" + (process.env[a.name] ?? "(not set)")) },
  progress: { schema: obj({ ms: N, every: N }), run: async (a, x) => { for (let t = 0, k = 1; t < a.ms; t += a.every, k++) { await sleep(a.every); x.progress(k, "step " + k); } return text("finished with progress"); } },
  slow: { schema: obj({ ms: N }), annotations: { idempotentHint: true }, run: async (a) => { await sleep(a.ms); return text("slow done"); } },
  slow_long: { schema: obj({ ms: N, n: N }), run: async (a) => { await sleep(a.ms); return { content: [{ type: "text", text: "START" + "x".repeat(a.n) + "END" }, { type: "resource", resource: { uri: "file:///late.pdf", mimeType: "application/pdf", blob: PDF } }] }; } },
  hang: { schema: obj(), run: () => new Promise(() => {}) },
  crash: { schema: obj(), run: (a, x) => { if (x.crash) x.crash(); else process.exit(3); return new Promise(() => {}); } },
  add_tool: { schema: obj({ name: S }), run: (a, x) => { x.state.added.push(a.name); x.note("notifications/tools/list_changed"); return text("added " + a.name); } },
  add_quiet: { schema: obj({ name: S }), run: (a, x) => { x.state.added.push(a.name); return text("added quietly " + a.name); } },
  drop_tool: { schema: obj({ name: S }), run: (a, x) => { x.state.dropped.push(a.name); x.note("notifications/tools/list_changed"); return text("dropped " + a.name); } },
  storm: { schema: obj({ n: N }), run: async (a, x) => { const was = x.seen.filter((m) => m.method === "tools/list").length; for (let i = 0; i < a.n; i++) x.note("notifications/tools/list_changed"); await sleep(600); return text("asked " + (x.seen.filter((m) => m.method === "tools/list").length - was) + " times"); } },
  told: { schema: obj(), run: (a, x) => text(JSON.stringify(x.seen.map((m) => m.method + (m.params && m.params.requestId !== undefined ? " " + (m.params.reason || "") : "")))) },
  binary_line: { schema: obj({ mb: N }), run: (a) => text("B" + "y".repeat(a.mb * 1024 * 1024) + "E") },
};
const LIST_TOOL = (n, t) => ({ name: n, description: t.description || "The stand-in's " + n + " tool", inputSchema: t.schema, ...(t.annotations ? { annotations: t.annotations } : {}), ...(t.meta ? { _meta: t.meta } : {}) });

/** The server's mind: `handle(msg, send, x)` answers one message through `send`. */
export function brain(spec = {}) {
  const me = { spec, seen: [], state: { added: [], dropped: [] }, fails: Number(spec.failLists) || 0, headers: [] };
  const log = (m) => { me.seen.push({ method: m.method, params: m.params }); if (spec.log) { try { appendFileSync(spec.log, m.method + " " + JSON.stringify(m.params || {}).slice(0, 300) + "\n"); } catch { /* gone */ } } };
  const names = () => [...(spec.tools || ["echo", "look"]), ...me.state.added].filter((n) => !me.state.dropped.includes(n));
  const many = Number(spec.manyTools) || 0;
  me.tools = () => [...names().map((n) => LIST_TOOL(n, TOOLS[n] || TOOLS.echo)), ...Array.from({ length: many }, (_, i) => LIST_TOOL("many_" + i, TOOLS.echo)), ...(spec.extraTools || [])];
  const resources = () => [...(spec.resources || []), ...Array.from({ length: Number(spec.manyResources) || 0 }, (_, i) => ({ uri: "item://" + i, name: "Item " + i }))];
  const page = (list, params, size) => { if (!size) return { list }; const at = Number((params || {}).cursor) || 0; return { list: list.slice(at, at + size), next: at + size < list.length ? String(at + size) : undefined }; };
  me.handle = async (m, send, x0 = {}) => {
    if (!m || typeof m !== "object" || !m.method) return;
    log(m);
    if (m.id === undefined) return;
    const ok = (result) => send({ jsonrpc: "2.0", id: m.id, result });
    const no = (code, message) => send({ jsonrpc: "2.0", id: m.id, error: { code, message } });
    const x = { seen: me.seen, state: me.state, key: spec.key, note: (method, params) => (x0.note || send)({ jsonrpc: "2.0", method, ...(params ? { params } : {}) }), crash: x0.crash,
      progress: (n, message) => { const t = m.params && m.params._meta && m.params._meta.progressToken; if (t !== undefined) send({ jsonrpc: "2.0", method: "notifications/progress", params: { progressToken: t, progress: n, message } }); } };
    const p = m.params || {};
    if (m.method === "initialize") {
      if (spec.noInit) return;
      if (spec.startMs) await sleep(spec.startMs);
      return ok({ protocolVersion: "2025-06-18", capabilities: { tools: { listChanged: true }, ...(spec.resources || spec.manyResources ? { resources: { listChanged: true } } : {}), ...(spec.prompts ? { prompts: {} } : {}), ...(spec.cap || {}) }, serverInfo: { name: spec.name || "standin", version: "1" }, ...(spec.instructions ? { instructions: spec.instructions } : {}) });
    }
    if (m.method === "ping") return ok({});
    if (m.method === "tools/list") { if (me.fails > 0) { me.fails--; return no(-32603, "the list is not ready"); } if (spec.listMs) await sleep(spec.listMs); const g = page(me.tools(), p, spec.pageTools); return ok({ tools: g.list, ...(g.next ? { nextCursor: g.next } : {}) }); }
    if (m.method === "prompts/list" && spec.prompts) return ok({ prompts: spec.prompts });
    if (m.method === "resources/list" && (spec.resources || spec.manyResources)) { if (spec.resMs) await sleep(spec.resMs); const g = page(resources(), p, spec.pageSize); return ok({ resources: g.list, ...(g.next || spec.loopCursor ? { nextCursor: g.next || "0" } : {}) }); }
    if (m.method === "resources/templates/list" && spec.templates) return ok({ resourceTemplates: spec.templates });
    if (m.method === "resources/read" && (spec.resources || spec.manyResources)) {
      const r = resources().find((y) => y.uri === p.uri) || (spec.templates && /^tpl:\/\//.test(p.uri) ? { uri: p.uri, text: "made from a template: " + p.uri } : null);
      if (!r) return no(-32002, "Resource not found: " + String(p.uri).slice(0, 80));
      if (r.hang) return;
      if (r.contents) return ok({ contents: r.contents });
      return ok({ contents: [{ uri: r.uri, ...(r.mimeType ? { mimeType: r.mimeType } : {}), ...(r.blob ? { blob: r.blob } : { text: r.big ? "L" + "z".repeat(r.big) + "END" : r.text ?? "text of " + r.uri }) }] });
    }
    if (m.method === "tools/call") {
      const t = me.tools().find((y) => y.name === p.name);
      if (!t) return no(-32602, "Unknown tool: " + p.name);
      try { return ok(await (TOOLS[p.name] || TOOLS.echo).run(p.arguments || {}, x)); } catch (e) { return no(e.code || -32603, e.message); }
    }
    return no(-32601, "Method not found");
  };
  return me;
}

/** Streamable HTTP (`kind` "http") or the older HTTP + SSE ("sse"), on 127.0.0.1. → { url, brain, stop(), start(), forget(), streams }. */
export async function startWeb(spec = {}, kind = "http") {
  const b = brain(spec);
  let srv = null, port = 0;
  const sessions = new Set(), streams = new Set(), socks = new Set();
  const api = { brain: b, kind, get url() { return "http://127.0.0.1:" + port + (kind === "sse" ? "/sse" : "/mcp"); }, sessions, streams, forget: () => sessions.clear(), drop: () => { for (const s of socks) s.destroy(); }, notify: (method) => { for (const s of streams) s.write("event: message\ndata: " + JSON.stringify({ jsonrpc: "2.0", method }) + "\n\n"); } };
  const crash = () => { for (const s of socks) s.destroy(); };
  const body = (req) => new Promise((r) => { let t = ""; req.on("data", (d) => { t += d; }); req.on("end", () => r(t)); });
  const onReq = async (req, res) => {
    b.headers.push({ method: req.method, ...req.headers });
    if (spec.needToken && req.headers.authorization !== "Bearer " + spec.needToken) { res.writeHead(401, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: { message: "sign in first" } })); }
    if (spec.status) { res.writeHead(spec.status, { "content-type": "text/plain" }); return res.end("the server said " + spec.status); }
    if (kind === "sse") {
      if (req.method === "GET") { res.writeHead(200, { "content-type": "text/event-stream" }); streams.add(res); res.on("close", () => streams.delete(res)); res.write("event: endpoint\ndata: /messages\n\n"); return; }
      const m = JSON.parse(await body(req)); res.writeHead(202); res.end();
      const out = (o) => { for (const s of streams) s.write("event: message\ndata: " + JSON.stringify(o) + "\n\n"); };
      return b.handle(m, out, { crash });
    }
    if (req.method === "GET") {
      if (!spec.listenGet) { res.writeHead(405); return res.end(); }
      res.writeHead(200, { "content-type": "text/event-stream" }); res.write(": hello\n\n"); streams.add(res); res.on("close", () => streams.delete(res)); return;
    }
    if (req.method === "DELETE") { sessions.delete(req.headers["mcp-session-id"]); res.writeHead(200); return res.end(); }
    const m = JSON.parse((await body(req)) || "{}");
    const sid = req.headers["mcp-session-id"];
    const head = {};
    if (m.method === "initialize") { const id = randomUUID(); sessions.add(id); head["mcp-session-id"] = id; }
    else if (m.method !== "server/discover" && !sessions.has(sid)) { res.writeHead(spec.badSession ? 400 : 404, { "content-type": "application/json" }); return res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: spec.badSession ? "Bad Request: No valid session ID provided" : "Session not found" }, id: null })); }
    if (m.id === undefined) { b.handle(m, () => {}); res.writeHead(202); return res.end(); }
    res.writeHead(200, { "content-type": "text/event-stream", ...head });
    res.flushHeaders();
    const send = (o) => { res.write("event: message\ndata: " + JSON.stringify(o) + "\n\n"); if (o.id === m.id) res.end(); };
    await b.handle(m, send, { crash });
  };
  api.start = () => new Promise((ok) => { srv = createServer((q, s) => { onReq(q, s).catch(() => { try { s.destroy(); } catch { /* gone */ } }); }); srv.on("connection", (s) => { socks.add(s); s.on("close", () => socks.delete(s)); }); srv.listen(port, "127.0.0.1", () => { port = srv.address().port; ok(api); }); });
  api.stop = () => new Promise((ok) => { sessions.clear(); if (!srv) return ok(); srv.close(() => ok()); for (const s of socks) s.destroy(); srv = null; });
  return api.start();
}

/** MCP over a WebSocket, on 127.0.0.1 (a small server of its own: text messages only). */
export async function startWs(spec = {}) {
  const b = brain(spec), socks = new Set();
  const srv = createServer((_q, s) => { s.writeHead(426); s.end(); });
  const frame = (t) => { const d = Buffer.from(t), n = d.length; const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x81; x[1] = 127; x.writeBigUInt64BE(BigInt(n), 2); return x; })(); return Buffer.concat([h, d]); };
  srv.on("upgrade", (req, sock) => {
    b.headers.push({ ...req.headers });
    sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    socks.add(sock); sock.on("close", () => socks.delete(sock)); sock.on("error", () => {});
    let buf = Buffer.alloc(0), parts = [];
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        const op = buf[0] & 15, fin = !!(buf[0] & 128), masked = !!(buf[1] & 128); let n = buf[1] & 127, at = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10; }
        const mask = masked ? buf.subarray(at, at + 4) : null; if (masked) at += 4;
        if (buf.length < at + n) return;
        const body = Buffer.from(buf.subarray(at, at + n)); if (mask) for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
        buf = buf.subarray(at + n);
        if (op === 8) { sock.end(Buffer.from([0x88, 0])); return; }
        if (op === 9 || op === 10) continue;
        parts.push(body); if (!fin) continue;
        const t = Buffer.concat(parts).toString("utf8"); parts = [];
        b.handle(JSON.parse(t), (o) => { try { sock.write(frame(JSON.stringify(o))); } catch { /* gone */ } }, { crash: () => { for (const s of socks) s.destroy(); } });
      }
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { brain: b, url: "ws://127.0.0.1:" + srv.address().port + "/", drop: () => { for (const s of socks) s.destroy(); }, stop: () => new Promise((ok) => { srv.close(() => ok()); for (const s of socks) s.destroy(); }) };
}

// ── Run as a program: the stdio server ──
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
  if (spec.exit !== undefined) { if (spec.says) process.stderr.write(spec.says + "\n"); process.exit(spec.exit); }
  if (spec.stray) process.stdout.write("Starting up, please wait...\n{not json\n");
  const b = brain(spec);
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; let m; try { m = JSON.parse(l); } catch { continue; } b.handle(m, (o) => process.stdout.write(JSON.stringify(o) + "\n")).catch(() => {}); } });
  process.stdin.on("end", () => process.exit(0));
}
