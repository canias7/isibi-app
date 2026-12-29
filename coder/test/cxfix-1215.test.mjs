// SIX CONNECTOR FIXES, "MATCH CLAUDE CODE" (the owner approved them, 2026-12-15), and connector pictures:
//   CX1  why a command connector wouldn't start: the end of what it printed on its error output, credentials hidden
//   CX2  "Connected, tools didn't load" on the Connectors page; tools/list retried after a transient error
//   CX3  a connector's error keeps the server's own words, credentials hidden, and the first and last 5,000 characters
//   CX4  a tool whose full name is over Grok's 64 characters is left out and said why, never cut
//   CX5  a connector that finishes connecting mid-message: its tools are offered in the same turn
//   CX6  a helper's own connectors (its agent file's inline mcpServers) connect as the chat's own do: http://localhost,
//        the owner's sign-in to the same address, commands
//   CX7  connector pictures: PNG, JPEG, GIF and WebP kept; each original saved to a file; a GIF shown as its first frame
// coder/container/coder-mcperr.mjs, coder-agentmcp.mjs, local-mcp.mjs, coder-agent.mjs, src/coder-mcp.mjs. No model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as E from "../container/coder-mcperr.mjs";
import { connectStdio, connectInline, connectAgentServers, DISCOVERY, discoveryTransient } from "../container/coder-agentmcp.mjs";
import * as L from "../container/local-mcp.mjs";
import { toolsFor } from "../src/coder-mcp.mjs";
import { runCoder, connectorTools, connectorPictures } from "../container/coder-agent.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const LIST = readFileSync(new URL("../public/coder-connectors.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

/** A fake streamable-HTTP MCP server: `tools`, and `onList(n)` to answer the n-th tools/list differently. */
function fakeServer({ tools = [{ name: "ping", inputSchema: { type: "object" } }], onList = null, status = 200, body = "", seen = [] } = {}) {
  let lists = 0;
  return async (url, init = {}) => {
    seen.push({ url: String(url), headers: init.headers || {}, method: init.method });
    if (status !== 200) return new Response(body, { status, headers: { "content-type": "application/json" } });
    if (init.method === "DELETE") return new Response("", { status: 200 });
    const m = JSON.parse(init.body || "{}");
    if (m.id === undefined) return new Response("", { status: 202 });
    if (m.method === "initialize") return Response.json({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "f", version: "1" } } });
    if (m.method === "tools/list") { lists++; const r = onList ? onList(lists) : null; if (r) return r; return Response.json({ jsonrpc: "2.0", id: m.id, result: { tools } }); }
    if (m.method === "tools/call") return Response.json({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "pong" }] } });
    return Response.json({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  };
}

// ── CX1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("CX1 a command connector that exits at start: the end of what it printed is kept, its own secrets hidden, and said with the failure", async () => {
  const p = new EventEmitter(); p.stdin = new PassThrough(); p.stdout = new PassThrough(); p.stderr = new PassThrough(); p.pid = 0; p.exitCode = null; p.kill = () => {};
  setTimeout(() => { p.stderr.write("Error: GITHUB_TOKEN ghp_abcdefghijklmnopqrstuvwxyz0123 is not valid\nsecret value: myownsecret99\n"); setTimeout(() => { p.exitCode = 1; p.emit("exit", 1); }, 5); }, 5);
  const s = await connectStdio("gh", { command: "npx", args: ["gh-mcp"], env: { MY_KEY: "myownsecret99" } }, { spawnFn: () => p, timeoutMs: 2000 });
  assert.match(s.error, /the server exited with code 1/);
  assert.match(s.printed, /is not valid/);
  assert.doesNotMatch(s.printed, /ghp_abcdefghijklmnopqrstuvwxyz0123|myownsecret99/);
  assert.match(s.printed, /\[hidden\]/);
  // (The runner's error output is read, so a server that prints a lot never fills its pipe.)
  const tail = E.stderrTail(100);
  for (let i = 0; i < 50; i++) tail.add("line " + i + " " + "x".repeat(20) + "\n");
  assert.ok(tail.text().length <= 101 && tail.text().startsWith("…") && tail.text().endsWith("x"), tail.text());
});

test("CX1 the runner pipes a command connector's error output, and the failure under 'Not working', in Manage and in /mcp, carries it", () => {
  const src = readFileSync(new URL("../container/local-mcp.mjs", import.meta.url), "utf8");
  assert.match(src, /windowsHide: true, [^\n]*stdio: \["pipe", "pipe", "pipe"\] \}\);/);
  assert.match(src, /if \(s\.error && s\.printed\) s\.error \+= "\\n\\nWhat it printed:\\n" \+ s\.printed;/);
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /detached: true, stdio: \["pipe", "pipe", "pipe"\] \};/);
  // The page: the reason, then what it printed in its own box; the label's tooltip has its last lines.
  assert.match(PAGE, /const mcpWhyHTML = \(why, cls\) =>/);
  assert.match(LIST, /'Not working', lm\.whyTitle\(x\.why\)\]/);
  assert.match(LIST, /\(x\.why && x\.status !== 'connected' \? lm\.whyHTML\(x\.why, 'cx-warnbox'\) : ''\)/);
  assert.match(PAGE, /\(x\.why && x\.status !== 'connected' \? mcpWhyHTML\(x\.why, 'cd-mcp-why'\) : ''\)/);
  assert.match(CSS, /\.cx-printed \{[^}]*max-height: 220px;[^}]*white-space: pre-wrap;/);
});

test("CX1 a real command connector that fails: /mcp's status says what it printed", { skip: process.platform === "win32" }, async () => {
  const home = mkdtempSync(join(tmpdir(), "cx1-")), folder = mkdtempSync(join(tmpdir(), "cx1f-"));
  try {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { broken: { command: process.execPath, args: ["-e", "console.error('Missing API key: set WIDGET_KEY'); process.exit(3)"] } } }));
    const mcp = L.makeLocalMcp({ home, folder, env: { PATH: process.env.PATH || "" }, auth: { get: () => null, set() {}, clear() {} } });
    const st = await mcp.sync();
    const row = st.find((x) => x.name === "broken");
    assert.equal(row.status, "failed");
    assert.match(row.why, /^This computer's connector failed to start: the server exited with code 3\n\nWhat it printed:\nMissing API key: set WIDGET_KEY$/);
    assert.match(mcp.failed()[0].error, /Missing API key/);
    await mcp.close();
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(folder, { recursive: true, force: true }); }
});

// ── CX2 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("CX2 the Connectors page says 'Tools didn’t load' with Reconnect, not Connected", () => {
  assert.match(LIST, /if \(at === 'connected' && x\.toolsFailed\) return \[\['warn', 'Tools didn’t load', 'Connected, but its tools didn’t load\. ' \+ String\(x\.toolsFailed\)\.slice\(0, 600\)\], btn\('reconnect', x, 'Reconnect'\)\];/);
  assert.match(LIST, /<b>Connected, but its tools didn’t load\.<\/b> /);
});

test("CX2 tools/list is retried up to three times after a transient error (a 5xx, a dropped connection), never after a 4xx or a timeout", async () => {
  const was = { ...DISCOVERY };
  DISCOVERY.backoffMs = 1;
  try {
    // Two 503s, then the list: connected with its tools.
    const ok = await connectInline("f", { type: "http", url: "https://f.example/mcp" }, { fetchFn: fakeServer({ onList: (n) => (n <= 2 ? new Response("upstream busy", { status: 503 }) : null) }) });
    assert.equal(ok.error, undefined);
    assert.equal(ok.toolsFailed, "");
    assert.deepEqual(ok.tools.map((t) => t.name), ["mcp__f__ping"]);
    // Always 503: three retries (four asks), then "tools didn't load" with the server's words.
    let asked = 0;
    const bad = await connectInline("f", { type: "http", url: "https://f.example/mcp" }, { fetchFn: fakeServer({ onList: () => { asked++; return new Response(JSON.stringify({ error: { message: "database is down" } }), { status: 503 }); } }) });
    assert.equal(asked, 4);
    assert.equal(bad.toolsFailed, "tools/list got HTTP 503: database is down");
    // A 404 is not retried.
    let asked4 = 0;
    const nf = await connectInline("f", { type: "http", url: "https://f.example/mcp" }, { fetchFn: fakeServer({ onList: () => { asked4++; return new Response("no", { status: 400 }); } }) });
    assert.equal(asked4, 1);
    assert.match(nf.toolsFailed, /^tools\/list got HTTP 400: no$/);
    assert.equal(discoveryTransient(new Error("tools/list got no answer")), false);
    assert.equal(discoveryTransient(new Error("fetch failed: ECONNRESET")), true);
  } finally { Object.assign(DISCOVERY, was); }
});

// ── CX3 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("CX3 error text: credentials hidden, and over about 11,000 characters only the first and last 5,000 kept, with how many were left out", () => {
  const long = "A".repeat(6000) + "M".repeat(3000) + "Z".repeat(6000);
  const t = E.headTail(long);
  assert.ok(t.startsWith("A".repeat(5000) + "\n… [5,000 characters left out] …\n"));
  assert.ok(t.endsWith("Z".repeat(5000)));
  assert.equal(E.headTail("short"), "short");
  const r = E.redact("401: Authorization: Bearer abcdefghijklmnopqrstu token: expired {\"access_token\":\"zz-secret-zz\"} https://ana:pw@api.x.dev/ key xai-AAAAAAAAAAAAAAAAAAAAAAAA", ["mine-1234567"]);
  assert.doesNotMatch(r, /abcdefghijklmnopqrstu|zz-secret-zz|ana:pw|xai-AAAA/);
  assert.match(r, /token: expired/, "a plain word stays readable");
  assert.equal(E.wordsOf('{"error":"invalid_token","error_description":"The access token expired"}'), "invalid_token: The access token expired");
  assert.equal(E.wordsOf('{"jsonrpc":"2.0","error":{"code":-32000,"message":"Rate limited"}}'), "Rate limited");
  assert.equal(E.wordsOf("<html><body><h1>502 Bad Gateway</h1></body></html>"), "502 Bad Gateway");
});

test("CX3 a web server's failure keeps its own words: local connectors and the account's web connectors alike, no 200/300-character cut", async () => {
  const words = "Your plan does not include API access. " + "Details: ".repeat(60);
  const s = await connectInline("f", { type: "http", url: "https://f.example/mcp", headers: { "X-Api-Key": "k-1234567890abc" } }, { fetchFn: fakeServer({ status: 402, body: JSON.stringify({ message: words + " key k-1234567890abc" }) }) });
  assert.match(s.error, /^the server f could not be reached: initialize got HTTP 402: Your plan does not include API access\./);
  assert.ok(s.error.length > 400, "not cut at 200");
  assert.doesNotMatch(s.error, /k-1234567890abc/);
  // The Worker's side (src/coder-mcp.mjs): its "answered N" carries the server's words, and errors are no longer cut short.
  const web = readFileSync(new URL("../src/coder-mcp.mjs", import.meta.url), "utf8");
  const { listTools } = await import("../src/coder-mcp.mjs");
  const e = await listTools("https://f.example/mcp", "k-1234567890abc", { fetchFn: fakeServer({ status: 402, body: JSON.stringify({ message: words + " key k-1234567890abc" }) }) }).then(() => null, (x) => x);
  assert.match(e.message, /^the MCP server answered 402: Your plan does not include API access\./); assert.ok(e.message.length > 400, "not cut"); assert.doesNotMatch(e.message, /k-1234567890abc/);
  assert.doesNotMatch(web, /return \{ text: "error: " \+ String\(e\.message \|\| e\)\.slice\(0, 300\), isError: true \};/);
  const agentmcp = readFileSync(new URL("../container/coder-agentmcp.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(agentmcp, /\.slice\(0, 200\) \}; \}|why\.slice\(0, 300\)/);
});

// ── CX4 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("CX4 a local tool whose full name is over 64 characters is left out and said why; the server's other tools still work", async () => {
  const longName = "get_the_quarterly_revenue_report_for_every_region_in_detail";
  const s = await connectInline("analytics-database", { type: "http", url: "https://a.example/mcp" }, { fetchFn: fakeServer({ tools: [{ name: "q", inputSchema: { type: "object" } }, { name: longName, inputSchema: { type: "object" } }] }) });
  assert.deepEqual(s.tools.map((t) => t.name), ["mcp__analytics-database__q"]);
  assert.equal(s.skipped.length, 1);
  assert.equal(s.skipped[0].tool, longName);
  assert.match(s.skipped[0].why, /^its full name mcp__analytics-database__get_the_quarterly.* has 84 characters and Grok takes at most 64: give the server a shorter name/);
  // Two long names that would have been the same once cut are both left out; none is called by mistake.
  const two = await connectInline("x", { type: "http", url: "https://a.example/mcp" }, { fetchFn: fakeServer({ tools: [{ name: "a".repeat(70) + "1" }, { name: "a".repeat(70) + "2" }] }) });
  assert.equal(two.tools.length, 0);
  assert.equal(two.skipped.length, 2);
});

test("CX4 the account's web connectors: a tool over 64 characters is left out, named in connectorsLeftOut, never cut", () => {
  const list = [{ id: "c1", name: "Linear", status: "ok", tools: [{ name: "ok_tool" }, { name: "x".repeat(70) }, { name: "x".repeat(70) + "y" }] }];
  const r = toolsFor(list);
  assert.deepEqual(r.tools.map((t) => t.name), ["mcp__linear__ok_tool"]);
  assert.equal(r.left.length, 2);
  assert.match(r.left[0].why, /has 83 characters and Grok takes at most 64/);
  assert.deepEqual(Object.keys(r.map), ["mcp__linear__ok_tool"]);
  // A local chat merges them into what the model is told (CONNECTOR TOOLS LEFT OUT).
  const src = readFileSync(new URL("../container/local-mcp.mjs", import.meta.url), "utf8");
  assert.match(src, /\.\.\.\(Array\.isArray\(acct\.connectorsLeftOut\) \? acct\.connectorsLeftOut : \[\]\)/);
});

// ── CX5 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const offered = (req) => [...req.tools.map((x) => x.function.name), ...req.messages.filter((m) => m && m.toolsAnnounced).flatMap((m) => m.toolsAnnounced.added)];
async function midTurn({ toolSearch }) {
  const first = connectorTools([{ name: "mcp__linear__list_issues", label: "Linear: list_issues", readOnly: true, perm: "allow", parameters: { type: "object", properties: {} } }]);
  const later = connectorTools([{ name: "mcp__notion__search", label: "notion: search", connector: "notion", readOnly: true, perm: "allow", parameters: { type: "object", properties: {} } }]);
  let connected = false, n = 0;
  const seen = [], calls = [];
  const steps = [say("", [call("mcp__linear__list_issues", {}, "a1")]), say("", [call("mcp__notion__search", {}, "a2")]), say("done")];
  await runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async () => ({ code: 0, output: "" }), emit: () => {}, sleep: async () => {},
    here: () => "/work/shop", root: "/work/shop", home: "/home/dev", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async () => ({ choice: "yes" }),
    toolSearch,
    // (Notion's sign-in finishes while the first call runs.)
    mcp: async (name) => { calls.push(name); connected = true; return { text: "ok " + name, isError: false }; },
    connectorsNow: () => (connected ? [...first, ...later] : first),
  }, { text: "go", mode: "acceptEdits", connectors: first, connectorsWaiting: ["notion"] });
  return { seen, calls };
}
test("CX5 a connector that connects mid-message: its tools are offered on the next request of the same turn (tool search on: named in its note)", async () => {
  const { seen, calls } = await midTurn({ toolSearch: "true" });
  assert.ok(!offered(seen[0]).includes("mcp__notion__search"));
  assert.ok(offered(seen[1]).includes("mcp__notion__search"), "named on the very next request");
  assert.deepEqual(calls, ["mcp__linear__list_issues", "mcp__notion__search"]);
});
test("CX5 the same with tool search off: sent from the next request on, with a note naming them", async () => {
  const { seen, calls } = await midTurn({ toolSearch: "false" });
  assert.ok(!seen[0].tools.some((t) => t.function.name === "mcp__notion__search"));
  assert.ok(seen[1].tools.some((t) => t.function.name === "mcp__notion__search"));
  assert.ok(seen[1].messages.some((m) => m && m.role === "user" && /a connector finished connecting while you worked\. Its tools are yours from now on in this turn: mcp__notion__search/.test(String(m.content))));
  assert.deepEqual(calls, ["mcp__linear__list_issues", "mcp__notion__search"]);
  // A local chat's runner gives the agent the chat's connector tools as they are now.
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /\.\.\.\(lm \? \{ connectorsNow: \(\) => lm\.tools\(\) \} : \{\}\),/);
});

// ── CX6 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("CX6 a helper's inline server in a local chat: an http://localhost address, and the owner's sign-in to the same address reused", async () => {
  const seen = [];
  const url = "http://localhost:4123/mcp";
  const ep = L.endpointOf({ type: "http", url });
  const auth = { get: (e) => (e === ep ? { access_token: "tok-signed-in-123" } : null), set() {}, clear() {} };
  const home = mkdtempSync(join(tmpdir(), "cx6-"));
  try {
    const mcp = L.makeLocalMcp({ home, folder: home, env: {}, auth, fetchFn: fakeServer({ seen }) });
    const s = await mcp.connectInlineServer("local-api", { type: "http", url });
    assert.equal(s.error, undefined, s.error);
    assert.deepEqual(s.tools.map((t) => t.name), ["mcp__local-api__ping"]);
    assert.equal(seen[0].url, url);
    assert.equal(seen[0].headers.Authorization, "Bearer tok-signed-in-123");
    // ${VAR} is expanded as in .mcp.json.
    const s2 = await L.makeLocalMcp({ home, folder: home, env: { PORT: "4123" }, auth, fetchFn: fakeServer({ seen }) }).connectInlineServer("x", { type: "http", url: "http://localhost:${PORT}/mcp" });
    assert.equal(s2.error, undefined);
    await s.close(); await s2.close();
    // An unknown type is refused with why.
    assert.match((await mcp.connectInlineServer("bad", { type: "grpc", url })).error, /unknown type "grpc"/);
  } finally { rmSync(home, { recursive: true, force: true }); }
  // Without the local way (a cloud chat's, paused): as before, https only.
  const cloud = await connectAgentServers([{ local: { type: "http", url } }], { trusted: true, fetchFn: fakeServer() });
  assert.match(cloud.notes[0], /has no https url/);
});

test("CX6 connectAgentServers uses the chat's way to connect, and closes them when the helper finishes; a failure carries what it printed", async () => {
  let closed = 0;
  const made = [];
  const connectFn = async (name, config) => {
    made.push([name, config.type || "stdio"]);
    if (name === "broken") return { error: "This computer's connector failed to start: the server exited with code 1", printed: "no such module" };
    return { tools: [{ name: "mcp__" + name + "__t" }], call: async () => ({ text: "ok" }), close: async () => { closed++; } };
  };
  const a = await connectAgentServers([{ web: { type: "http", url: "http://127.0.0.1:9/mcp" } }, { pw: { command: "npx", args: ["-y", "@playwright/mcp"] } }, { broken: { command: "nope" } }, "github"], { trusted: true, connectFn, connected: ["github"] });
  assert.deepEqual(made, [["web", "http"], ["pw", "stdio"], ["broken", "stdio"]]);
  assert.deepEqual(a.tools.map((t) => t.name), ["mcp__web__t", "mcp__pw__t"]);
  assert.equal(a.notes.length, 1);
  assert.match(a.notes[0], /exited with code 1\n\nWhat it printed:\nno such module/);
  await a.close();
  assert.equal(closed, 2);
  // Not trusted: none of them, as before.
  const b = await connectAgentServers([{ web: { type: "http", url: "http://127.0.0.1:9/mcp" } }], { trusted: false, connectFn });
  assert.equal(b.tools.length, 0);
  assert.match(b.notes[0], /skipped/);
  // The agent passes the runner's way on.
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /\.\.\.\(typeof deps\.agentMcpConnect === "function" \? \{ connectFn: deps\.agentMcpConnect \} : \{\}\)/);
});

// ── CX7 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("CX7 connector pictures: PNG, JPEG, GIF and WebP kept; each original saved and its path told; a GIF shown as its first frame as a PNG", async () => {
  const saved = [];
  const r = await connectorPictures([
    { type: "image/png", data: "iVBORw0KGgo=" },
    { type: "image/webp", data: "UklGRg==" },
    { type: "image/gif", data: "R0lGODlh" },
  ], { base: "mcp-shots-c9", save: async (name, data) => { saved.push([name, data]); return ".coder/uploads/" + name; }, convert: async (buf, kind) => (kind === "gif" && buf.length ? { type: "image/png", data: "UE5HRlJBTUU=" } : { why: "no" }) });
  assert.deepEqual(saved.map((x) => x[0]), ["mcp-shots-c9-1.png", "mcp-shots-c9-2.webp", "mcp-shots-c9-3.gif"]);
  assert.equal(saved[2][1], "R0lGODlh", "the original GIF, as it came");
  assert.deepEqual(r.urls, ["data:image/png;base64,iVBORw0KGgo=", "data:image/webp;base64,UklGRg==", "data:image/png;base64,UE5HRlJBTUU="]);
  assert.ok(r.notes.includes("Picture 3 is a GIF: you are shown its first frame as a PNG."));
  assert.ok(r.notes.includes("Picture 1's original (image/png, full size) is saved at .coder/uploads/mcp-shots-c9-1.png: open or convert it there when you need it whole."));
  // A GIF that can't be opened is said, not sent.
  const bad = await connectorPictures([{ type: "image/gif", data: "R0lG" }], { convert: async () => ({ why: "this computer has no ImageMagick to turn a GIF into a PNG" }) });
  assert.deepEqual(bad.urls, []);
  assert.match(bad.notes[0], /it is not shown to you, as this computer has no ImageMagick/);
});
