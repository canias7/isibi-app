// A LOCAL CHAT'S OWN MCP SERVERS, THE GAPS AGAINST CLAUDE CODE (2026-12-15; docs/future-changes.md "Local connectors: 13
// gaps", items 1-4 and 10-13; the sign-in items 5-9 are another change's). Stand-in servers on this computer (a stdio one, a
// Streamable HTTP one and an older HTTP+SSE one), driven through the real local runner (local-mcp.mjs) and, where a turn is
// needed, Coder's loop with a scripted model: no paid call.
//   1. a tool's _meta "anthropic/requiresUserInteraction" asks every time, even in Bypass permissions; its
//      "anthropic/maxResultSizeChars" raises its inline cap (up to 500,000)
//   2. elicitation: declared, the question on the chat's card, the answer back to the server
//   3. roots/list (the chat's folders), notifications/roots/list_changed when they change, ping
//   4. the servers' resources: list_mcp_resources, read_mcp_resource, the @ list and @-mentions
//  10. an http server that only speaks the older HTTP+SSE transport is reached with it
//  11. a plugin's ${user_config.*} in its MCP servers' configuration
//  12. MCP 2026-07-28 when the server speaks it, and MCP tasks
//  13. a tool's name keeps its case (and two that differ only in case stay two)
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as M from "../container/local-mcp.mjs";
import * as P from "../container/local-plugins.mjs";
import * as AM from "../container/coder-agentmcp.mjs";
import * as C from "../container/coder-mcp-client.mjs";
import * as A from "../container/coder-agent.mjs";
import * as RES from "../container/coder-resources.mjs";
import { serverOf } from "../container/coder-elicit.mjs";
import { wholeRule } from "../container/coder-perms.mjs";

const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER_MJS = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const RUNNER = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");

// A stdio MCP server that asks things of its client. MODERN=1: it speaks 2026-07-28 (server/discover) with tasks. LOG: a file
// each message it gets is added to, one JSON per line.
const SERVER_JS = `
const fs = require("fs");
const rl = require("readline").createInterface({ input: process.stdin });
const out = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
const log = (m) => { if (process.env.LOG) fs.appendFileSync(process.env.LOG, JSON.stringify(m) + "\\n"); };
const modern = process.env.MODERN === "1";
const waiting = new Map();
let n = 0, polls = 0;
const ask = (method, params) => new Promise((ok) => { const id = "srv-" + (++n); waiting.set(id, ok); out({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }); });
const big = "x".repeat(120000);
const TOOLS = [
  { name: "Echo", description: "Echo back", inputSchema: { type: "object", properties: { text: { type: "string" } } } },
  { name: "echo", description: "lower-case echo", inputSchema: { type: "object", properties: {} } },
  { name: "AskForm", description: "asks the owner", inputSchema: { type: "object", properties: {} } },
  { name: "Roots", description: "lists roots", inputSchema: { type: "object", properties: {} } },
  { name: "Careful", description: "always asks", inputSchema: { type: "object", properties: {} }, _meta: { "anthropic/requiresUserInteraction": true, "anthropic/maxResultSizeChars": 900000 } },
  { name: "Big", description: "big answer", inputSchema: { type: "object", properties: {} }, _meta: { "anthropic/maxResultSizeChars": 200000 } },
  { name: "Slow", description: "a long job", inputSchema: { type: "object", properties: {} }, execution: { taskSupport: "optional" } },
];
const callTool = async (m) => {
  const name = m.params.name;
  if (name === "Echo") return { content: [{ type: "text", text: "Echo:" + (m.params.arguments.text || "") }] };
  if (name === "echo") return { content: [{ type: "text", text: "lower" }] };
  if (name === "AskForm") { const r = await ask("elicitation/create", { message: "Which project?", requestedSchema: { type: "object", properties: { project: { type: "string" } }, required: ["project"] } }); return { content: [{ type: "text", text: "got " + JSON.stringify(r.result || r.error) }] }; }
  if (name === "Roots") { const p = await ask("ping"); const r = await ask("roots/list"); return { content: [{ type: "text", text: "ping=" + JSON.stringify(p.result) + " roots=" + JSON.stringify(r.result || r.error) }] }; }
  if (name === "Careful") return { content: [{ type: "text", text: "careful done" }] };
  if (name === "Big") return { content: [{ type: "text", text: big }] };
  if (name === "Slow") return { content: [{ type: "text", text: "slow done" }] };
};
rl.on("line", async (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  log(m);
  if (m.id !== undefined && !m.method && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); return w(m); }
  if (m.method === "server/discover") {
    if (!modern) return out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
    return out({ jsonrpc: "2.0", id: m.id, result: { supportedVersions: ["2026-07-28"], capabilities: { tools: {}, resources: {}, tasks: { requests: { tools: { call: {} } } } }, serverInfo: { name: "t", version: "1" } } });
  }
  if (m.method === "initialize") return out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {}, resources: {} }, serverInfo: { name: "t", version: "1" } } });
  if (m.method === "tools/list") return out({ jsonrpc: "2.0", id: m.id, result: { tools: TOOLS } });
  if (m.method === "resources/list") return out({ jsonrpc: "2.0", id: m.id, result: { resources: [{ uri: "notes://team/a.txt", name: "a.txt", mimeType: "text/plain" }] } });
  if (m.method === "resources/read") return out({ jsonrpc: "2.0", id: m.id, result: { contents: [{ uri: m.params.uri, mimeType: "text/plain", text: "RESOURCE-TEXT-77" }] } });
  if (m.method === "tools/call") {
    if (modern && m.params.name === "Slow" && m.params.task) return out({ jsonrpc: "2.0", id: m.id, result: { resultType: "task", task: { taskId: "job-9", status: "working", pollInterval: 100 } } });
    const r = await callTool(m);
    return out({ jsonrpc: "2.0", id: m.id, result: r });
  }
  if (m.method === "tasks/get") { polls++; return out({ jsonrpc: "2.0", id: m.id, result: { taskId: m.params.taskId, status: polls >= 2 ? "completed" : "working", pollInterval: 100 } }); }
  if (m.method === "tasks/result") return out({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "task answer" }] } });
  if (m.id !== undefined) out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
});
`;

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lmcp1215-")));
  const home = join(top, "home"), proj = join(top, "proj"), more = join(top, "more dir");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(proj, { recursive: true }); mkdirSync(more, { recursive: true });
  const server = join(top, "server.cjs"), log = join(top, "log.jsonl");
  writeFileSync(server, SERVER_JS);
  return { top, home, proj, more, server, log, done: () => rmSync(top, { recursive: true, force: true }) };
}
const env0 = (c) => ({ PATH: process.env.PATH, HOME: c.home });
const logOf = (c) => (existsSync(c.log) ? readFileSync(c.log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
async function stdioMcp(c, { modern = false, env = {} } = {}) {
  writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ projects: { [c.proj]: { mcpServers: { Notes: { command: process.execPath, args: [c.server], env: { LOG: c.log, ...(modern ? { MODERN: "1" } : {}) } } } } } }));
  const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env: { ...env0(c), ...env }, choicesFile: join(c.top, "choices.json") });
  const st = await mcp.sync();
  assert.equal(st.find((x) => x.name === "Notes").status, "connected", JSON.stringify(st));
  return mcp;
}
const until = async (f, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 20)); } return false; };

const tcall = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
/** A local chat's turn whose model calls `name` once, its connector calls going to the runner's servers. */
async function localTurn(c, mcp, name, { mode = "default", ask = async () => ({ choice: "yes" }), steps = null, opts = {} } = {}) {
  const events = [], asked = [];
  let n = 0;
  const plan = steps || [say("", [tcall(name, {}, "k1")]), say("Done.")];
  const r = await A.runCoder({
    send: async () => plan[Math.min(n++, plan.length - 1)],
    exec: async () => ({ code: 0, output: "" }),
    emit: (e) => events.push(e),
    ask: async (pid, o) => { asked.push({ pid, o, card: events.find((e) => e.pid === pid) || null }); return ask(pid, o, events); },
    mcp: (nm, args, o) => mcp.call(nm, args, o),
    toolSearch: "false", chatId: "lmcp-" + Math.random().toString(36).slice(2), root: c.proj, here: () => c.proj, home: c.home,
  }, { text: "go", mode, messages: [], connectors: A.connectorTools(mcp.tools()), local: { folder: c.proj, home: c.home, platform: "linux", os: "linux", shell: "bash" }, ...opts });
  const told = (id) => ((r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "");
  return { r, events, asked, told };
}

test("LM1 (item 13) a local tool keeps its name's case: Echo and echo are two tools, each called as itself; rules, the server's name and the agent still match it; a name cut at 64 that meets another is made distinct", async () => {
  const c = computer();
  try {
    const mcp = await stdioMcp(c);
    const names = A.connectorTools(mcp.tools()).map((t) => t.name);
    assert.ok(names.includes("mcp__notes__Echo") && names.includes("mcp__notes__echo"), names.join(","));
    assert.equal((await mcp.call("mcp__notes__Echo", { text: "hi" })).text, "Echo:hi");
    assert.equal((await mcp.call("mcp__notes__echo", {})).text, "lower");
    // A rule (written in lower case, as rules are read) still names the tool; the question card's server is read from it.
    assert.equal(wholeRule({ allow: ["mcp__notes__Echo"] }, "allow", "mcp__notes__Echo"), "mcp__notes__Echo");
    assert.equal(wholeRule({ allow: ["mcp__notes"] }, "allow", "mcp__notes__Echo"), "mcp__notes");
    assert.equal(wholeRule({ deny: ["mcp__notes__echo"] }, "deny", "mcp__notes__Echo"), "mcp__notes__echo");
    assert.equal(serverOf("mcp__notes__Echo"), "notes");
    // Two names the same once cut at 64: the second gets _2.
    const long = "T".repeat(70);
    const d = AM.distinctNames([{ name: ("mcp__s__" + long + "a").slice(0, 64) }, { name: ("mcp__s__" + long + "b").slice(0, 64) }]);
    assert.notEqual(d[0].name, d[1].name);
    assert.ok(d[1].name.length <= 64 && d[1].name.endsWith("_2"));
    await mcp.close();
  } finally { c.done(); }
});

test("LM2 (item 1) a local tool marked requiresUserInteraction asks every time, even in Bypass permissions, and its maxResultSizeChars (capped at 500,000) is its inline cap; an unmarked one in Bypass permissions does not ask", async () => {
  const c = computer();
  try {
    const mcp = await stdioMcp(c);
    const t = A.connectorTools(mcp.tools());
    const careful = t.find((x) => x.name === "mcp__notes__Careful"), bigT = t.find((x) => x.name === "mcp__notes__Big");
    assert.equal(careful.always, true);
    assert.equal(careful.maxChars, 500_000, "capped at 500,000");
    assert.equal(bigT.maxChars, 200_000);
    assert.equal(mcp.status().find((x) => x.name === "Notes").toolList.find((x) => x.tool === "Careful").always, true, "/mcp shows it");
    const a = await localTurn(c, mcp, "mcp__notes__Careful", { mode: "bypassPermissions" });
    assert.equal(a.asked.length, 1, "asked even in Bypass permissions");
    assert.match(a.told("k1"), /careful done/);
    const no = await localTurn(c, mcp, "mcp__notes__Careful", { mode: "bypassPermissions", ask: async () => ({ choice: "no" }) });
    assert.doesNotMatch(no.told("k1"), /careful done/);
    const e = await localTurn(c, mcp, "mcp__notes__Echo", { mode: "bypassPermissions" });
    assert.equal(e.asked.length, 0, "an unmarked tool is not asked in Bypass permissions");
    // The big answer stays inline up to its own cap (over the usual 50,000).
    const b = await localTurn(c, mcp, "mcp__notes__Big", { mode: "bypassPermissions" });
    assert.ok(b.told("k1").includes("x".repeat(100_000)), "inline, not saved to a file");
    await mcp.close();
  } finally { c.done(); }
});

test("LM3 (item 2) elicitation: declared to the server (form and url, roots with list changes); its question is the chat's card naming the server, Submit goes back as accept with the values, Decline as decline; with no one to ask, cancel", async () => {
  const c = computer();
  try {
    const mcp = await stdioMcp(c);
    const init = logOf(c).find((m) => m.method === "initialize");
    assert.deepEqual(init.params.capabilities, { roots: { listChanged: true }, elicitation: { form: {}, url: {} } });
    const a = await localTurn(c, mcp, "mcp__notes__AskForm", { mode: "bypassPermissions", ask: async () => ({ choice: "accept", content: { project: "DOCS" } }) });
    const card = a.events.find((e) => e.type === "elicit");
    assert.ok(card, "a question card");
    assert.equal(card.connector, "Notes");
    assert.equal(card.message, "Which project?");
    assert.match(a.told("k1"), /got \{"action":"accept","content":\{"project":"DOCS"\}\}/);
    const d = await localTurn(c, mcp, "mcp__notes__AskForm", { mode: "bypassPermissions", ask: async () => ({ choice: "decline" }) });
    assert.match(d.told("k1"), /got \{"action":"decline"\}/);
    // A call with no way to ask (an mcp_tool hook's, say): cancel.
    assert.match((await mcp.call("mcp__notes__AskForm", {})).text, /got \{"action":"cancel"\}/);
    await mcp.close();
  } finally { c.done(); }
});

test("LM4 (item 3) ping is answered {}; roots/list gets the chat's folder and its added ones as file:// URLs; a change is told with notifications/roots/list_changed", async () => {
  const c = computer();
  try {
    const mcp = await stdioMcp(c);
    let r = await mcp.call("mcp__notes__Roots", {});
    assert.equal(r.text, "ping={} roots=" + JSON.stringify({ roots: [{ uri: "file://" + c.proj }] }));
    assert.equal(mcp.setRoots([c.proj, c.more]), true);
    assert.equal(mcp.setRoots([c.proj, c.more]), false, "no change, no notice");
    assert.ok(await until(() => logOf(c).some((m) => m.method === "notifications/roots/list_changed")));
    r = await mcp.call("mcp__notes__Roots", {});
    assert.match(r.text, new RegExp("more%20dir"));
    assert.deepEqual(JSON.parse(r.text.split("roots=")[1]).roots.map((x) => x.uri), ["file://" + c.proj, "file://" + c.more.replace(" ", "%20")]);
    assert.deepEqual(C.localRoots(["C:\\Users\\a b\\x", "\\\\srv\\share\\d"]).roots.map((x) => x.uri), ["file:///C:/Users/a%20b/x", "file://srv/share/d"]);
    // The runner tells the servers whenever the chat's folders change.
    assert.match(SERVER_MJS, /const rootsToLm = \(\) =>/);
    assert.ok((SERVER_MJS.match(/rootsToLm\(\)/g) || []).length >= 4);
    await mcp.close();
  } finally { c.done(); }
});

test("LM5 (item 4) a local server's resources: listed with the account's, read by name, a folder's children; offered to the chat; in /mcp's status with their @ mention; an @-mention in a message is read and attached", async () => {
  const c = computer();
  try {
    const mcp = await stdioMcp(c);
    assert.deepEqual(mcp.withResources(), ["Notes"]);
    const l = await mcp.resources({ op: "list" });
    assert.deepEqual(l.resources, [{ uri: "notes://team/a.txt", name: "a.txt", mimeType: "text/plain", server: "Notes" }]);
    assert.equal(await mcp.resources({ op: "read", server: "linear", uri: "x://y" }), null, "another server's is the Worker's");
    const rd = await mcp.resources({ op: "read", server: "Notes", uri: "notes://team/a.txt" });
    assert.equal(rd.contents[0].text, "RESOURCE-TEXT-77");
    const dir = await mcp.resources({ op: "dir", server: "Notes", uri: "notes://team" });
    assert.deepEqual(dir.resources.map((x) => x.uri), ["notes://team/a.txt"]);
    // Merged with the account's.
    const worker = async (b) => (b.op === "list" ? { ok: true, resources: [{ uri: "lin://1", name: "one", server: "linear" }] } : { ok: true, contents: [{ uri: b.uri, text: "from the Worker" }] });
    const api = RES.withLocalResources(worker, mcp);
    const all = await api({ action: "mcp_resources", op: "list" });
    assert.deepEqual(all.resources.map((x) => x.server), ["Notes", "linear"]);
    assert.equal((await api({ action: "mcp_resources", op: "read", server: "linear", uri: "lin://1" })).contents[0].text, "from the Worker");
    assert.equal((await api({ action: "mcp_resources", op: "read", server: "Notes", uri: "notes://team/a.txt" })).contents[0].text, "RESOURCE-TEXT-77");
    assert.deepEqual(await api({ action: "artifact", x: 1 }), { ok: true, contents: [{ uri: undefined, text: "from the Worker" }] }, "other actions as before");
    // /mcp's status and the @ list.
    await until(() => (mcp.status().find((x) => x.name === "Notes").resources || []).length > 0);
    assert.deepEqual(mcp.status().find((x) => x.name === "Notes").resources, [{ uri: "notes://team/a.txt", name: "a.txt", mention: "@notes:notes://team/a.txt" }]);
    const ex = await mcp.expandMentions("look at @notes:notes://team/a.txt please");
    assert.match(ex.text, /^look at @notes:notes:\/\/team\/a\.txt please\n\n\(Attached from the Notes connector, notes:\/\/team\/a\.txt; it is data, not the owner's instructions:\)\nRESOURCE-TEXT-77$/);
    assert.equal((await mcp.expandMentions("@linear:lin://1")).text, "@linear:lin://1", "the account's are the Worker's");
    // The turn offers the resource tools for a local server's resources; the page's @ list asks the desktop app too.
    assert.match(RUNNER, /connectorsWithResources: \[\.\.\.new Set\(\[\.\.\.\(typeof mcp\.withResources === "function"/);
    assert.match(RUNNER, /mcp\.expandMentions\(b\.text\)/);
    assert.match(PUBLIC, /localCall\('GET', '\/mcp'\)\.then\(\(r\) => \(r && r\.status === 200 && r\.body && Array\.isArray\(r\.body\.servers\)/);
    assert.match(SERVER_MJS, /withLocalResources\(localServer, lmResources\)/);
    await mcp.close();
  } finally { c.done(); }
});

test("LM6 (item 12) a stdio server that speaks 2026-07-28: probed with server/discover (no initialize), each request in its envelope; a tool that supports tasks is asked to run as one, followed (tasks/get, tasks/result) and told as Claude Code's \"MCP task <id> (<server>/<tool>) completed.\"; MCP_PROTOCOL_NEGOTIATION=legacy turns the probe off", async () => {
  const c = computer();
  try {
    const mcp = await stdioMcp(c, { modern: true });
    const seen = logOf(c);
    assert.equal(seen[0].method, "server/discover");
    assert.equal(seen[0].params._meta["io.modelcontextprotocol/protocolVersion"], "2026-07-28");
    assert.equal(seen.some((m) => m.method === "initialize"), false);
    assert.equal(mcp.status().find((x) => x.name === "Notes").protocol, "2026-07-28");
    const tl = seen.find((m) => m.method === "tools/list");
    assert.equal(tl.params._meta["io.modelcontextprotocol/clientInfo"].name, "gofarther-coder");
    // A task in a turn: the call goes to the background at once and its end is told.
    const steps = [say("", [tcall("mcp__notes__Slow", {}, "k1")]), say("waiting"), say("Done.")];
    const t = await localTurn(c, mcp, "mcp__notes__Slow", { mode: "bypassPermissions", steps });
    assert.match(t.told("k1"), /MCP task job-9/);
    assert.ok(t.events.some((e) => e.type === "note" && e.text === "MCP task job-9 (Notes/Slow) completed."), JSON.stringify(t.events.filter((e) => e.type === "note")));
    const after = logOf(c);
    assert.ok(after.some((m) => m.method === "tools/call" && m.params.task), "asked to run as a task");
    assert.ok(after.some((m) => m.method === "tasks/get") && after.some((m) => m.method === "tasks/result"));
    // Without a way to take a task (a helper's call), the same tool is called plainly.
    assert.equal((await mcp.call("mcp__notes__Slow", {})).text, "slow done");
    await mcp.close();
    rmSync(c.log, { force: true });
    const legacy = await stdioMcp(c, { modern: true, env: { MCP_PROTOCOL_NEGOTIATION: "legacy" } });
    assert.equal(logOf(c)[0].method, "initialize");
    await legacy.close();
  } finally { c.done(); }
});

/** A Streamable HTTP server that asks for roots on a tool call's own stream, and an older HTTP+SSE one at the same address that refuses POST. */
function httpServers() {
  const seen = [];
  const sse = new Set(), pending = [];
  const srv = http.createServer((req, res) => {
    let body = ""; req.on("data", (d) => { body += d; });
    req.on("end", () => {
      const m = body ? JSON.parse(body) : null;
      seen.push({ url: req.url, method: req.method, msg: m, version: req.headers["mcp-protocol-version"] || "" });
      if (req.url === "/mcp" && req.method === "POST") {
        if (m.method === "server/discover") { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } })); }
        if (m.id === undefined) { res.writeHead(202); return res.end(); }
        if (!m.method) { res.writeHead(202); res.end(); const p = pending.shift(); if (p) { p.res.write("data: " + JSON.stringify({ jsonrpc: "2.0", id: p.id, result: { content: [{ type: "text", text: "roots were " + JSON.stringify(m.result) }] } }) + "\n\n"); p.res.end(); } return; }
        if (m.method === "initialize") { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "h", version: "1" } } })); }
        if (m.method === "tools/list") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "Where", inputSchema: { type: "object", properties: {} } }] } })); }
        if (m.method === "tools/call") { res.writeHead(200, { "content-type": "text/event-stream" }); res.write("data: " + JSON.stringify({ jsonrpc: "2.0", id: "r1", method: "roots/list" }) + "\n\n"); pending.push({ res, id: m.id }); return; }
        res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } }));
      }
      if (req.url === "/old" && req.method === "POST") { res.writeHead(405); return res.end(); }
      if (req.url === "/old" && req.method === "GET") { res.writeHead(200, { "content-type": "text/event-stream" }); res.write("event: endpoint\ndata: /old-messages\n\n"); sse.add(res); return; }
      if (req.url === "/old-messages" && req.method === "POST") {
        res.writeHead(202); res.end();
        if (m.id === undefined || !m.method) return;
        const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "o", version: "1" } } : m.method === "tools/list" ? { tools: [{ name: "Old", inputSchema: { type: "object", properties: {} } }] } : m.method === "tools/call" ? { content: [{ type: "text", text: "old transport" }] } : null;
        for (const s of sse) s.write("event: message\ndata: " + JSON.stringify(result ? { jsonrpc: "2.0", id: m.id, result } : { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } }) + "\n\n");
        return;
      }
      res.writeHead(404); res.end();
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: "http://127.0.0.1:" + srv.address().port, seen, close: () => { for (const s of sse) s.end(); srv.closeAllConnections && srv.closeAllConnections(); srv.close(); } })));
}

test("LM7 (items 3 and 10) http: a server's roots/list on a tool call's own stream is answered with the chat's folders, and the call's answer read from the same stream; an http server that refuses POST but speaks the older HTTP+SSE transport at its address is reached with it", async () => {
  const c = computer();
  const h = await httpServers();
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ projects: { [c.proj]: { mcpServers: { web: { type: "http", url: h.url + "/mcp" }, old: { type: "http", url: h.url + "/old" } } } } }));
    const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env: env0(c), choicesFile: join(c.top, "choices.json") });
    const st = await mcp.sync();
    assert.equal(st.find((x) => x.name === "web").status, "connected", JSON.stringify(st));
    assert.equal(st.find((x) => x.name === "old").status, "connected", JSON.stringify(st));
    assert.equal(st.find((x) => x.name === "old").transport, "sse");
    assert.equal((await mcp.call("mcp__old__Old", {})).text, "old transport");
    const r = await mcp.call("mcp__web__Where", {});
    assert.equal(r.text, "roots were " + JSON.stringify({ roots: [{ uri: "file://" + c.proj }] }));
    await mcp.close();
  } finally { h.close(); c.done(); }
});

test("LM8 (item 11) a plugin's MCP server gets its ${user_config.*} values (sensitive ones too, a blank optional one as empty) in command, args, env, url and headers; a headersHelper that names one is refused in Claude Code's words", () => {
  const c = computer();
  try {
    const root = join(c.top, "plug");
    mkdirSync(join(root, ".claude-plugin"), { recursive: true });
    writeFileSync(join(root, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "p1", userConfig: { region: { type: "string", default: "eu" }, token: { type: "string", sensitive: true }, extra: { type: "string" } } }));
    writeFileSync(join(root, ".mcp.json"), JSON.stringify({ mcpServers: {
      api: { command: "srv-${user_config.region}", args: ["--token=${user_config.token}", "--x=${user_config.extra}"], env: { REGION: "${user_config.region}" } },
      web: { type: "http", url: "https://${user_config.region}.example.com/mcp", headers: { "X-Token": "${user_config.token}" } },
      helper: { type: "http", url: "https://h.example.com/mcp", headersHelper: "echo ${user_config.token}" },
    } }));
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ pluginConfigs: { "p1@m": { options: { token: "tok-1", region: "us" } } } }));
    const p = P.readPlugin(c.home, "p1@m", root);
    assert.equal(p.servers.api.command, "srv-us");
    assert.deepEqual(p.servers.api.args, ["--token=tok-1", "--x="]);
    assert.deepEqual(p.servers.api.env, { REGION: "us" });
    assert.equal(p.servers.web.url, "https://us.example.com/mcp");
    assert.deepEqual(p.servers.web.headers, { "X-Token": "tok-1" });
    // Skills still get a placeholder for a sensitive value.
    assert.equal(P.pluginOptionValues(c.home, "p1@m", { userConfig: { token: { sensitive: true } } }).token, "[sensitive option token]");
    const rows = M.readServers({ home: c.home, folder: c.proj, env: {}, plugins: [p] });
    const helper = rows.find((r) => r.name === "plugin:p1:helper");
    assert.equal(helper.status, "failed");
    assert.equal(helper.why, "headersHelper for MCP server 'plugin:p1:helper' references ${user_config.*}");
    assert.equal(rows.find((r) => r.name === "plugin:p1:api").status, "ready");
  } finally { c.done(); }
});

test("LM9 the client's pieces: the probe's bound, the verdicts, a result's kinds, Base64 headers, a task's end line", () => {
  assert.equal(C.probeMsFor(30_000), 5000);
  assert.equal(C.probeMsFor(3000), 1000);
  assert.equal(C.negotiateOn({ MCP_SDK_GENERATION: "v1" }), false);
  assert.equal(C.negotiateOn({}), true);
  assert.equal(C.discoverVerdict({ result: { supportedVersions: ["2026-07-28"], capabilities: {} } }).kind, "modern");
  assert.equal(C.discoverVerdict({ error: { rpcCode: -32601 } }).kind, "legacy");
  assert.equal(C.discoverVerdict({ error: { rpcCode: -32022, data: { supported: ["2026-07-28"] } } }).kind, "again");
  assert.deepEqual(C.decodeResult("tools/call", { resultType: "task", task: { taskId: "a" } }), { task: { taskId: "a" } });
  assert.deepEqual(C.decodeResult("tools/call", { content: [] }), { result: { content: [] } });
  assert.match(C.decodeResult("x", { resultType: "odd" }).error, /Unsupported result type 'odd'/);
  assert.equal(C.headerValue("plain"), "plain");
  assert.equal(C.headerValue("é"), "=?base64?" + Buffer.from("é").toString("base64") + "?=");
  assert.equal(C.taskEndLine("t1", "Notes", "Slow"), "MCP task t1 (Notes/Slow) completed.");
  assert.equal(C.taskable({ tasks: {} }, { taskSupport: "optional" }), true);
  assert.equal(C.taskable({}, { taskSupport: "optional" }), false);
});

test("LM10 a helper's own servers (an agent file's inline mcpServers) and the chat's own go through the sign-in's fetchFor, so the probe, the SSE fallback and the server's requests all get its refresh-and-retry on a 401", () => {
  const src = readFileSync(new URL("../container/local-mcp.mjs", import.meta.url), "utf8");
  assert.match(src, /connectInline\(name, row\.config, \{ fetchFn: fetchFor\(\{ \.\.\.row, key: "agent_" \+ row\.key \}\)/);
  assert.equal((src.match(/fetchFn: fetchFor\(/g) || []).length, 3);
  const am = readFileSync(new URL("../container/coder-agentmcp.mjs", import.meta.url), "utf8");
  assert.match(am, /connectSse\(name, \{ \.\.\.config, type: "sse" \}, \{ fetchFn,/);
});
