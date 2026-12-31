// A LOCAL CHAT'S MCP SERVERS AND PLUGINS (2026-12-02; Claude Code's mcp.md, desktop.md and commands.md): the person's own MCP
// configuration on their computer (local, project and user scopes, precedence, .mcp.json approvals, disabled servers, ${VAR}
// expansion, credential variables read as empty, reserved names, sdk/ws/empty-url servers), stdio servers started from the
// folder with CLAUDE_PROJECT_DIR and stopped on close, http and sse servers reached from the computer, /mcp's status and its
// Approve, Reject, Enable, Disable and Reconnect; the tools asking as Coder's other tools do (allow rules, the mode); the
// person's installed plugins (skills, commands, agents, hooks, MCP servers, bin/); and the account's connectors through the
// Worker with the desktop app's credential. No paid call is made: the model is a stub.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn as nodeSpawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as M from "../container/local-mcp.mjs";
import * as P from "../container/local-plugins.mjs";
import * as RUN from "../container/coder-local.mjs";
import { pluginPathOk, setLocalPluginHomes } from "../container/coder-pluginpath.mjs";
import { connectorTools } from "../container/coder-agent.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const DESKTOP = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");
const WORKER = readFileSync(new URL("../worker.js", import.meta.url), "utf8");

// A tiny stdio MCP server: one JSON-RPC message per line; `echo` answers its text and the server's CLAUDE_PROJECT_DIR and MY_VAR.
const SERVER_JS = `
const rl = require("readline").createInterface({ input: process.stdin });
const out = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
process.on("SIGINT", () => { require("fs").writeFileSync(process.env.STOP_FILE || "/dev/null", "SIGINT"); process.exit(0); });
rl.on("line", (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.method === "initialize") out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" }, instructions: "ECHO-SERVER-INSTRUCTIONS-551" } });
  else if (m.method === "tools/list") out({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "Echo", description: "Echo text back", inputSchema: { type: "object", properties: { text: { type: "string" } } } }] } });
  else if (m.method === "tools/call") out({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "echo:" + m.params.arguments.text + " dir=" + process.env.CLAUDE_PROJECT_DIR + " var=" + (process.env.MY_VAR || "") }] } });
  else if (m.id !== undefined) out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "nope" } });
});
`;

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lmcp1202-")));
  const home = join(top, "home"), proj = join(top, "proj"), other = join(top, "other");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(proj, { recursive: true }); mkdirSync(other, { recursive: true });
  const server = join(top, "server.cjs");
  writeFileSync(server, SERVER_JS);
  return { top, home, proj, other, server, done: () => rmSync(top, { recursive: true, force: true }) };
}
const env0 = (c) => ({ PATH: process.env.PATH, HOME: c.home, API_KEY: "k-123", ANTHROPIC_API_KEY: "never-sent", MY_VAR: "from-env" });

test("MC1 the scopes and their precedence: local over project over user by name, plugins by endpoint; the same name twice is said", () => {
  const c = computer();
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({
      mcpServers: { shared: { type: "http", url: "https://user.example/mcp" }, onlyuser: { command: "node", args: ["x.js"] } },
      projects: { [c.proj]: { mcpServers: { shared: { type: "http", url: "https://local.example/mcp" } } }, [c.other]: { mcpServers: { elsewhere: { command: "x" } } } },
    }));
    writeFileSync(join(c.proj, ".mcp.json"), JSON.stringify({ mcpServers: { shared: { type: "http", url: "https://project.example/mcp" }, team: { type: "streamable-http", url: "https://team.example/mcp" } } }));
    const rows = M.readServers({ home: c.home, folder: c.proj, env: {}, plugins: [{ plugin: "p1", id: "p1@m", root: "/r", data: "/d", servers: { dup: { type: "http", url: "https://TEAM.example:443/mcp/" }, own: { command: "${CLAUDE_PLUGIN_ROOT}/bin/srv", args: ["${CLAUDE_PROJECT_DIR}"] } } }] });
    const by = Object.fromEntries(rows.map((r) => [r.name, r]));
    assert.equal(by.shared.scope, "local");
    assert.equal(by.shared.config.url, "https://local.example/mcp");
    assert.ok(by.shared.warnings.some((w) => /Also defined in project scope/.test(w)) && by.shared.warnings.some((w) => /Also defined in user scope/.test(w)));
    assert.equal(rows.filter((r) => r.name === "shared").length, 1, "connected once");
    assert.equal(by.onlyuser.scope, "user");
    assert.equal(by.elsewhere, undefined, "another project's local server");
    assert.equal(by.team.type, "http", "streamable-http is http");
    assert.equal(by.team.status, "pending", "a .mcp.json server waits for approval");
    assert.equal(by["plugin:p1:dup"].status, "ready", "until the folder's is approved, the plugin's goes on");
    const yes = M.readServers({ home: c.home, folder: c.proj, env: {}, plugins: [{ plugin: "p1", id: "p1@m", root: "/r", data: "/d", servers: { dup: { type: "http", url: "https://TEAM.example:443/mcp/" } } }], choices: { approved: ["team"], rejected: [], disabled: [], enabled: [] } });
    assert.equal(yes.find((r) => r.name === "plugin:p1:dup").status, "skipped", "a plugin's server with the same endpoint is a duplicate");
    assert.equal(by["plugin:p1:own"].config.command, "/r/bin/srv");
    assert.deepEqual(by["plugin:p1:own"].config.args, [c.proj]);
    assert.equal(by["plugin:p1:own"].key, "plugin_p1_own");
  } finally { c.done(); }
});

test("MC2 .mcp.json approvals: enableAllProjectMcpServers, enabledMcpjsonServers, disabledMcpjsonServers, and Coder's own record", () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, ".mcp.json"), JSON.stringify({ mcpServers: { a: { command: "a" }, b: { command: "b" }, d: { command: "d" }, e: { command: "e" } } }));
    mkdirSync(join(c.proj, ".coder"));
    writeFileSync(join(c.proj, ".coder", "settings.local.json"), JSON.stringify({ enabledMcpjsonServers: ["a"], disabledMcpjsonServers: ["b"] }));
    let st = Object.fromEntries(M.readServers({ home: c.home, folder: c.proj }).map((r) => [r.name, r.status]));
    assert.deepEqual(st, { a: "ready", b: "rejected", d: "pending", e: "pending" });
    st = Object.fromEntries(M.readServers({ home: c.home, folder: c.proj, choices: { approved: ["d", "b"], rejected: ["e"], disabled: [], enabled: [] } }).map((r) => [r.name, r.status]));
    assert.equal(st.d, "ready");
    assert.equal(st.b, "rejected", "a disabledMcpjsonServers entry in any settings file still rejects the server");
    assert.equal(st.e, "rejected");
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ enableAllProjectMcpServers: true }));
    st = Object.fromEntries(M.readServers({ home: c.home, folder: c.proj }).map((r) => [r.name, r.status]));
    assert.equal(st.e, "ready");
    assert.equal(st.b, "rejected");
  } finally { c.done(); }
});

test("MC3 ${VAR} expansion, credential names read as empty toward a remote server, missing variables and hidden whitespace warned; reserved, sdk, ws and empty-url servers", () => {
  const missing = new Set();
  assert.equal(M.expandVars("${A}/${B:-dflt}/${C}", { A: "x" }, { missing }), "x/dflt/${C}");
  assert.deepEqual([...missing], ["C"]);
  assert.equal(M.expandVars("${E:-d}", { E: "" }), "", "an empty variable counts as set");
  assert.equal(M.expandVars("Bearer ${ANTHROPIC_API_KEY:-x}", { ANTHROPIC_API_KEY: "s" }, { remote: true }), "Bearer ", "a covered name reads as empty, its default ignored");
  assert.equal(M.expandVars("${ANTHROPIC_API_KEY}", { ANTHROPIC_API_KEY: "s" }), "s", "not toward a remote server");
  const c = computer();
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: {
      api: { type: "http", url: "${BASE:-https://api.example.com}/mcp", headers: { Authorization: "Bearer ${API_KEY}", "X-Other": "${ANTHROPIC_API_KEY}", "X-Missing": "${NOPE}" } },
      ws1: { type: "http", url: " https://x.example/mcp\n" },
      workspace: { command: "x" }, sdk1: { type: "sdk" }, sock: { type: "ws", url: "wss://x" }, empty: { type: "http", url: "" },
    } }));
    const by = Object.fromEntries(M.readServers({ home: c.home, folder: c.proj, env: env0(c) }).map((r) => [r.name, r]));
    assert.equal(by.api.config.url, "https://api.example.com/mcp");
    assert.equal(by.api.config.headers.Authorization, "Bearer k-123");
    assert.equal(by.api.config.headers["X-Other"], "");
    assert.ok(by.api.warnings.includes("Missing environment variable: NOPE"));
    assert.equal(by.api.shown, "${BASE:-https://api.example.com}/mcp", "/mcp shows a reference by name");
    assert.ok(by.ws1.warnings.some((w) => w === "Leading or trailing whitespace in: url"));
    assert.equal(by.workspace.status, "skipped");
    assert.match(by.sdk1.why, /declares type "sdk", which only an SDK host application can register/);
    assert.equal(by.sock.status, "ready", "a ws server is started since 2026-12-03");
    assert.equal(by.empty.status, "not configured");
    assert.equal(by.empty.why, "No URL configured for this server");
  } finally { c.done(); }
});

test("MC4 a stdio server runs on the computer from the folder: its tools in Coder's form, a call, its instructions, /mcp's status and choices, and SIGINT when it ends", async () => {
  const c = computer();
  const stop = join(c.top, "stopped.txt");
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ projects: { [c.proj]: { mcpServers: { "My.Echo": { command: process.execPath, args: [c.server], env: { MY_VAR: "${MY_VAR}", STOP_FILE: stop } } } } } }));
    writeFileSync(join(c.proj, ".mcp.json"), JSON.stringify({ mcpServers: { teamecho: { command: process.execPath, args: [c.server] } } }));
    const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env: env0(c), choicesFile: join(c.top, "choices.json") });
    const st = await mcp.sync();
    const echo = st.find((x) => x.name === "My.Echo");
    assert.equal(echo.status, "connected", JSON.stringify(st));
    assert.equal(echo.tools, 1);
    assert.equal(st.find((x) => x.name === "teamecho").status, "pending");
    const tools = connectorTools(mcp.tools());
    assert.deepEqual(tools.map((t) => t.name), ["mcp__my_echo__Echo"], "server name characters as _, lower case; the tool keeps its case (2026-12-15)");
    assert.equal(tools[0].perm, "mode", "asks as Coder's other tools do");
    assert.equal(tools[0].label, "My.Echo: Echo");
    const r = await mcp.call("mcp__my_echo__Echo", { text: "hi" });
    assert.equal(r.text, "echo:hi dir=" + c.proj + " var=from-env");
    assert.deepEqual(mcp.notes(), [{ name: "My.Echo", instructions: "ECHO-SERVER-INSTRUCTIONS-551" }]);
    // /mcp: approve the project's server, disable and enable one, reconnect all.
    assert.equal((await mcp.act({ action: "approve", server: "teamecho" })).ok, true);
    assert.equal(mcp.status().find((x) => x.name === "teamecho").status, "connected");
    assert.deepEqual(JSON.parse(readFileSync(join(c.top, "choices.json"), "utf8")).approved, ["teamecho"], "kept in Coder's own file");
    assert.equal((await mcp.act({ action: "disable", server: "My.Echo" })).ok, true);
    assert.equal(mcp.status().find((x) => x.name === "My.Echo").status, "disabled");
    assert.equal(readFileSync(stop, "utf8"), "SIGINT", "stopped with SIGINT first");
    assert.equal(mcp.tools().some((t) => t.name === "mcp__my_echo__Echo"), false);
    await mcp.act({ action: "enable", server: "My.Echo" });
    assert.equal(mcp.status().find((x) => x.name === "My.Echo").status, "connected");
    assert.equal((await mcp.act({ action: "reconnect", server: "all" })).ok, true);
    assert.equal(mcp.status().filter((x) => x.status === "connected").length, 2);
    assert.equal((await mcp.act({ action: "reconnect", server: "nope" })).ok, false);
    await mcp.close();
  } finally { c.done(); }
});

test("MC5 a server that fails is said, with its reason, and not started again before each message; a disabledMcpServers entry in ~/.coder.json", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { broken: { command: join(c.top, "no-such-program") }, off: { command: "x" } }, projects: { [c.proj]: { disabledMcpServers: ["off"] } } }));
    let n = 0;
    const spawn = (...a) => { n++; return nodeSpawn(...a); };
    const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env: { ...env0(c), MCP_TIMEOUT: "3000" }, spawn });
    const st = await mcp.sync();
    assert.equal(st.find((x) => x.name === "broken").status, "failed");
    assert.ok(mcp.failed().some((f) => f.name === "broken" && f.error));
    assert.equal(st.find((x) => x.name === "off").status, "disabled");
    await mcp.sync();
    assert.equal(n, 1, "not tried again before each message");
    await mcp.act({ action: "reconnect", server: "broken" });
    assert.equal(n, 2, "Reconnect tries again");
    await mcp.close();
  } finally { c.done(); }
});

/** A streamable-http MCP server and an older HTTP+SSE one, on this computer. */
function mcpHttp() {
  const answer = (m) => (m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {} } : m.method === "tools/list" ? { tools: [{ name: "add", description: "Add", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }] } : m.method === "tools/call" ? { content: [{ type: "text", text: "sum=" + (m.params.arguments.a + m.params.arguments.b) }] } : {});
  const sse = new Set();
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = ""; req.on("data", (d) => { body += d; });
    req.on("end", () => {
      seen.push({ url: req.url, auth: req.headers.authorization || "" });
      if (req.url === "/mcp" && req.method === "POST") { const m = JSON.parse(body); if (m.id === undefined) { res.writeHead(202); return res.end(); } res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: answer(m) })); }
      if (req.url === "/mcp" && req.method === "DELETE") { res.writeHead(200); return res.end(); }
      if (req.url === "/sse" && req.method === "GET") { res.writeHead(200, { "content-type": "text/event-stream" }); res.write("event: endpoint\ndata: /messages?s=1\n\n"); sse.add(res); return; }
      if (req.url.startsWith("/messages") && req.method === "POST") { const m = JSON.parse(body); res.writeHead(202); res.end(); if (m.id !== undefined) for (const s of sse) s.write("event: message\ndata: " + JSON.stringify({ jsonrpc: "2.0", id: m.id, result: answer(m) }) + "\n\n"); return; }
      res.writeHead(404); res.end();
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: "http://127.0.0.1:" + srv.address().port, seen, close: () => { for (const s of sse) s.end(); srv.closeAllConnections && srv.closeAllConnections(); srv.close(); } })));
}

test("MC6 http (http:// on this computer too) and sse servers, with their headers expanded", async () => {
  const c = computer();
  const s = await mcpHttp();
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { calc: { type: "http", url: s.url + "/mcp", headers: { Authorization: "Bearer ${API_KEY}" } }, old: { type: "sse", url: s.url + "/sse" } } }));
    const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env: env0(c) });
    const st = await mcp.sync();
    assert.deepEqual(st.map((x) => x.status), ["connected", "connected"], JSON.stringify(st));
    assert.equal((await mcp.call("mcp__calc__add", { a: 2, b: 3 })).text, "sum=5");
    assert.equal((await mcp.call("mcp__old__add", { a: 4, b: 5 })).text, "sum=9");
    assert.ok(s.seen.some((x) => x.url === "/mcp" && x.auth === "Bearer k-123"));
    assert.equal(connectorTools(mcp.tools()).every((t) => t.perm === "mode"), true, "even a read-only tool asks by the mode");
    await mcp.close();
  } finally { s.close(); c.done(); }
});

/** An installed plugin on the person's computer, as Claude Code records it. */
function plugin(c, { id = "kit@market", scope = "user", projectPath = undefined, on = true } = {}) {
  const root = join(c.home, ".coder", "plugins", "cache", "market", id.split("@")[0], "1.0.0");
  mkdirSync(join(root, ".claude-plugin"), { recursive: true });
  mkdirSync(join(root, "skills", "lint-it"), { recursive: true });
  mkdirSync(join(root, "commands"), { recursive: true });
  mkdirSync(join(root, "agents"), { recursive: true });
  mkdirSync(join(root, "hooks"), { recursive: true });
  mkdirSync(join(root, "bin"), { recursive: true });
  writeFileSync(join(root, ".claude-plugin", "plugin.json"), JSON.stringify({ name: id.split("@")[0], version: "1.0.0" }));
  writeFileSync(join(root, "skills", "lint-it", "SKILL.md"), "---\nname: lint-it\ndescription: PLUGIN-SKILL-6610 lints the code\n---\nRun ${CLAUDE_PLUGIN_ROOT}/bin/lint.\n");
  writeFileSync(join(root, "commands", "ship.md"), "---\ndescription: PLUGIN-COMMAND-7720 ships it\n---\nShip it.\n");
  writeFileSync(join(root, "agents", "reviewer.md"), "---\nname: reviewer\ndescription: PLUGIN-AGENT-8830 reviews code\n---\nYou review.\n");
  writeFileSync(join(root, "hooks", "hooks.json"), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo \"$CLAUDE_PLUGIN_ROOT\" > \"$HOME/plugin-hook.txt\"" }] }] } }));
  writeFileSync(join(root, "bin", "kit-tool"), "#!/bin/sh\necho KIT-BIN-9940\n"); chmodSync(join(root, "bin", "kit-tool"), 0o755);
  writeFileSync(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { echo: { command: process.execPath, args: [c.server, "--from-plugin"] } } }));
  const f = join(c.home, ".coder", "plugins", "installed_plugins.json");
  const j = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { version: 2, plugins: {} };
  j.plugins[id] = [{ scope, installPath: root, version: "1.0.0", ...(projectPath ? { projectPath } : {}) }];
  writeFileSync(f, JSON.stringify(j));
  const sf = join(c.home, ".coder", "settings.json");
  const s = existsSync(sf) ? JSON.parse(readFileSync(sf, "utf8")) : {};
  s.enabledPlugins = { ...(s.enabledPlugins || {}), [id]: on };
  writeFileSync(sf, JSON.stringify(s));
  return root;
}

test("MC7 the person's installed plugins: enabled ones only (the project's settings over the user's), a project install only in its project; skills, commands, agents, hooks, MCP servers and bin/", () => {
  const c = computer();
  try {
    const root = plugin(c);
    plugin(c, { id: "offkit@market", on: false });
    plugin(c, { id: "elsewhere@market", scope: "project", projectPath: c.other });
    const got = P.localPlugins(c.home, c.proj);
    assert.deepEqual(got.plugins.map((p) => p.id), ["kit@market"]);
    assert.deepEqual(got.ownerSkills.map((s) => s.name), ["kit:lint-it", "kit:ship"]);
    assert.equal(got.ownerSkills[0].dir, join(root, "skills", "lint-it"));
    assert.ok(got.ownerSkills[0].body.includes(root + "/bin/lint"), "${CLAUDE_PLUGIN_ROOT} in its text");
    assert.equal(got.pluginAgents[0].plugin, "kit");
    assert.equal(got.pluginHooks[0].root, root);
    assert.equal(got.pluginHooks[0].data, join(c.home, ".coder", "plugins", "data", "kit-market"));
    assert.ok(existsSync(got.pluginHooks[0].data), "its data folder, made on first use");
    assert.deepEqual(Object.keys(got.plugins[0].servers), ["echo"]);
    // The project turns it off.
    mkdirSync(join(c.proj, ".coder"));
    writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ enabledPlugins: { "kit@market": false, "offkit@market": true } }));
    assert.deepEqual(P.localPlugins(c.home, c.proj).plugins.map((p) => p.id), ["offkit@market"]);
    // Its folder is accepted as a plugin folder in this chat, nothing else outside /opt/coder-plugins.
    setLocalPluginHomes(got.roots);
    assert.equal(pluginPathOk(root), true);
    assert.equal(pluginPathOk(root + "/../../../../etc"), false);
    assert.equal(pluginPathOk("/etc/passwd"), false);
    assert.equal(pluginPathOk("/opt/coder-plugins/cache/a/b/1"), true);
    setLocalPluginHomes([]);
  } finally { c.done(); }
});

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
async function runner(c, steps) {
  const sent = [];
  let i = 0;
  const send = async (req) => { sent.push(JSON.stringify(req)); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", MY_VAR: "from-env", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  return { r, sent };
}
async function turn(r, body, { answer = "yes" } = {}) {
  const project = "local-mcp1";
  const t = await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  const cards = [], seen = new Set();
  for (let k = 0; k < 600 && !(st && st.result); k++) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    for (const e of (st && st.events) || []) if (e.type === "permission" && e.pid && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); await r.call("POST", "/answer", { project, pid: e.pid, choice: answer }); }
    await new Promise((ok) => setTimeout(ok, 25));
  }
  return { st, cards };
}

test("MC8 a local turn: the plugin's skills, the servers' tools and instructions reach Coder; an MCP call asks in Manual and runs once allowed; an allow rule skips the ask; /mcp answers", async () => {
  const c = computer();
  try {
    plugin(c);
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { echo: { command: process.execPath, args: [c.server], env: { MY_VAR: "${MY_VAR}" } } } }));
    const { r, sent } = await runner(c, [callTool("mcp__echo__Echo", { text: "one" }), say("Done.")]);
    try {
      const { st, cards } = await turn(r, { text: "use echo", mode: "default" });
      assert.ok(st.result, "the turn ended");
      const prompt = sent[0];
      assert.match(prompt, /mcp__echo__Echo/, "the user server's tool");
      assert.match(prompt, /mcp__plugin_kit_echo__Echo/, "the plugin's server's tool");
      assert.match(prompt, /ECHO-SERVER-INSTRUCTIONS-551/, "its instructions");
      assert.match(prompt, /kit:lint-it/, "the plugin's skill");
      assert.match(prompt, /PLUGIN-AGENT-8830|reviewer/, "the plugin's agent");
      assert.equal(cards.length, 1, "asked once, in Manual");
      assert.match(String(cards[0].why || ""), /Coder wants to use mcp__echo__Echo/);
      const out = st.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n");
      assert.match(out, new RegExp("echo:one dir=" + c.proj.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " var=from-env"));
      assert.equal(readFileSync(join(c.home, "plugin-hook.txt"), "utf8").trim().length > 0, true, "the plugin's hook ran");
      // An allow rule on the server: no card.
      const again = await (async () => { const rr = await runner(c, [callTool("mcp__echo__Echo", { text: "two" }), say("Done.")]); try { return await turn(rr.r, { text: "again", mode: "default", rules: { allow: ["mcp__echo__*"] } }); } finally { await rr.r.close(); } })();
      assert.equal(again.cards.length, 0, "allowed by mcp__echo__*");
      // /mcp
      const m = await r.call("GET", "/mcp");
      assert.equal(m.status, 200);
      assert.deepEqual(m.body.servers.map((x) => [x.name, x.scope, x.status]), [["echo", "user", "connected"], ["plugin:kit:echo", "plugin", "connected"]]);
      const d = await r.call("POST", "/mcp", { action: "disable", server: "plugin:kit:echo" });
      assert.equal(d.body.servers.find((x) => x.name === "plugin:kit:echo").status, "disabled");
    } finally { await r.close(); }
  } finally { c.done(); }
});

test("MC9 the account's connectors in a local chat: the Worker's /api/coder/mcp with the desktop app's credential (no Origin, a local chat of this account), listed and called there", async () => {
  const m = new Map();
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef";
  const deps = (user = { id: uid, email: "me@x.y" }) => ({ authUser: async () => user, coderAllowed: R.coderAllowed });
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps());
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/a/p", computer: "Mac", computerId: INSTALL })));
  await bucket.put("coder/" + uid + "/cloud-1/meta.json", JSON.stringify({ id: "cloud-1", repo: "a/b" }));
  const req = (body, h = {}, chat = "local-abc1") => new Request("https://gofarther.dev/api/coder/mcp", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json", ...h }, body: JSON.stringify(body) });
  assert.equal((await L.handleLocalMcp(req({ list: true }, { origin: "https://gofarther.dev" }), env, deps())).status, 403, "a page");
  assert.equal((await L.handleLocalMcp(req({ list: true }, { [L.DESKTOP_HEADER]: "" }), env, deps())).status, 403, "no credential");
  assert.equal((await L.handleLocalMcp(req({ list: true }, {}, "cloud-1"), env, deps())).status, 403, "a cloud chat");
  assert.equal((await L.handleLocalMcp(req({ list: true }), env, deps(null))).status, 401);
  const ok = await L.handleLocalMcp(req({ list: true }), env, deps());
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), {}, "no connectors on this account");
  const call = await L.handleLocalMcp(req({ tool: "mcp__x__y", args: {} }), env, deps());
  assert.equal(call.status, 403, "only the chat's own connector tools");
  assert.match(WORKER, /request\.headers\.get\(DESKTOP_HEADER\) !== null \? await handleLocalMcp\(/);
  // The runner's side: accountConnectors posts { list: true } to /api/coder/mcp with the AI call's headers.
  let seen = null;
  const a = M.accountConnectors({ url: "https://gofarther.dev/api/coder/model", headers: { authorization: "Bearer t", "x-coder-desktop": "c" } }, async (u, init) => { seen = { u, init }; return new Response(JSON.stringify({ connectors: [{ name: "mcp__linear__find", label: "Linear: find", perm: "ask" }], connectorsWaiting: ["Notion"] }), { status: 200 }); });
  const list = await a.list();
  assert.equal(seen.u, "https://gofarther.dev/api/coder/mcp");
  assert.deepEqual(JSON.parse(seen.init.body), { list: true });
  assert.equal(seen.init.headers["x-coder-desktop"], "c");
  const mcp = M.makeLocalMcp({ home: "/nonexistent-home", folder: "/nonexistent", account: { list: async () => list, call: async (n) => ({ text: "called " + n }) } });
  await mcp.sync();
  assert.deepEqual(mcp.tools().map((t) => t.name), ["mcp__linear__find"]);
  assert.equal((await mcp.call("mcp__linear__find", {})).text, "called mcp__linear__find");
  assert.deepEqual(mcp.status().map((x) => [x.name, x.scope, x.status]), [["Linear", "account", "connected"], ["Notion", "account", "needs sign-in"]]);
});

test("MC10 the desktop app lets /mcp through; the page's /mcp: in the / list, its panel from the runner, its reconnect, enable and disable; no product names shown", () => {
  assert.ok(RUN.LOCAL_PATHS.has("/mcp"));
  assert.match(DESKTOP, /"\/memory", "\/mcp",/);
  assert.match(PUBLIC, /\['\/mcp', 'Manage this chat’s connectors/);
  assert.match(PUBLIC, /if \(!GLOOPY && \/\^\\\/mcp\(\?:\\s\|\$\)\/i\.test\(text\)\) \{ boxEmpty\(\); mcpCmd\(/);
  assert.match(PUBLIC, /localCall\('GET', '\/mcp'\)/);
  assert.match(PUBLIC, /\/\^\(reconnect\|enable\|disable\)\\s\+\(\.\+\)\$\/i/);
  assert.match(CSS, /#gfApp \.cd-mcp-wrap \{/);
  assert.match(DARK, /\.cd-mcp/, "the dark stylesheet rebuilt");
  const block = PUBLIC.slice(PUBLIC.indexOf("const MCP_STATUS"), PUBLIC.indexOf("(document.getElementById('gfApp') || document.body).append(wrap);", PUBLIC.indexOf("const MCP_STATUS")));
  assert.equal(/Claude|Anthropic/.test(block), false);
});
