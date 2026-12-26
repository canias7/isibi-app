// Stand-in MCP servers and a throw-away computer for the hunt-11 tests: nothing here leaves this machine.
import http from "node:http";
import { deflateRawSync } from "node:zlib";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as M from "../container/local-mcp.mjs";

/** A home and a folder, removed by done(). `servers`: the person's own servers. */
export function computer(servers = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "hunt11-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(home); mkdirSync(proj);
  const save = (s) => writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: s }));
  save(servers);
  return { top, home, proj, save, env: { PATH: process.env.PATH, HOME: home, MCP_PROTOCOL_NEGOTIATION: "legacy" }, done: () => rmSync(top, { recursive: true, force: true }) };
}
export const local = (c, opts = {}) => M.makeLocalMcp({ home: c.home, folder: c.proj, env: { ...c.env, ...(opts.env || {}) }, choicesFile: join(c.top, "choices.json"), wait: async () => {}, ...Object.fromEntries(Object.entries(opts).filter(([k]) => k !== "env")) });

const TOOLS = [{ name: "Do", inputSchema: { type: "object", properties: {} } }];
/**
 * A Streamable HTTP server. `call(m, req)` answers tools/call and `gate(m, req)` anything first: a result, { rpcError }, or
 * { http, headers, body }. `init` is added to initialize's result. seen: every request.
 */
export function httpMcp({ call = () => ({ content: [{ type: "text", text: "done" }] }), gate = () => null, init = {}, tools = TOOLS, more = {} } = {}) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = ""; req.on("data", (d) => { body += d; });
    req.on("end", async () => {
      const m = body ? JSON.parse(body) : null;
      seen.push({ http: req.method, method: m && m.method, headers: req.headers, params: m && m.params, url: req.url });
      const send = (a) => {
        if (a && a.http) { res.writeHead(a.http, a.headers || {}); return res.end(a.body || ""); }
        res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(a && a.rpcError ? { error: a.rpcError } : { result: a }) }));
      };
      const g = await gate(m, req);
      if (g) return send(g);
      if (req.method !== "POST") return send({ http: 405 });
      if (m.id === undefined || !m.method) return send({ http: 202 });
      if (m.method === "initialize") return send({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" }, ...init });
      if (m.method === "tools/list") return send({ tools });
      if (m.method === "tools/call") return send(await call(m, req));
      if (more[m.method]) return send(await more[m.method](m, req));
      send({ rpcError: { code: -32601, message: "Method not found" } });
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => { const origin = "http://127.0.0.1:" + srv.address().port; ok({ origin, url: origin + "/mcp", seen, close: () => { srv.closeAllConnections(); srv.close(); } }); }));
}
/** A command server whose tools/call answers `answer` (a JSON-RPC result or error object). → { command, args }. */
export function stdioMcp(c, answer, name = "srv.cjs", extra = "") {
  const f = join(c.top, name);
  writeFileSync(f, `
const rl = require("readline").createInterface({ input: process.stdin });
const out = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
rl.on("line", (l) => { const m = JSON.parse(l); if (m.id === undefined) return;
  ${extra}
  if (m.method === "initialize") return out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" } } });
  if (m.method === "tools/list") return out({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "Do", inputSchema: { type: "object", properties: {} } }] } });
  if (m.method === "tools/call") return out({ jsonrpc: "2.0", id: m.id, ...(${JSON.stringify(answer)}) });
  out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "no" } });
});`);
  return { command: process.execPath, args: [f] };
}
export const read = (f) => JSON.parse(readFileSync(f, "utf8"));

/** A zip as GitHub's archive gives it: every file under one top folder, the commit as the zip's comment. */
export function zip(files, comment = "") {
  const local = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), comp = deflateRawSync(raw), nb = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, nb, comp); central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), cm = Buffer.from(comment), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); e.writeUInt16LE(cm.length, 20);
  return new Uint8Array(Buffer.concat([...local, cd, e, cm]));
}
