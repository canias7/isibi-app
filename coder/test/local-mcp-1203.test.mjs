// A LOCAL CHAT'S MCP GAPS CLOSED (2026-12-03; Claude Code's mcp.md, hooks.md): WebSocket servers, reconnect after a lost
// remote server, idle window, "needs authentication", mcp_tool hooks on the computer's servers then the account's
// connectors, permission rules matched to MCP tool names without regard to case, and plugin.json's own component paths.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as M from "../container/local-mcp.mjs";
import * as P from "../container/local-plugins.mjs";
import { connectWs } from "../container/coder-agentmcp.mjs";
import { parseRule } from "../container/coder-perms.mjs";

// A fake WebSocket: answers initialize, tools/list and tools/call (echo).
class FakeWS {
  constructor(url, opts) { this.url = url; this.opts = opts; this.l = {}; FakeWS.last = this; setTimeout(() => this.emit("open", {}), 1); }
  addEventListener(k, f) { (this.l[k] ||= []).push(f); }
  emit(k, e) { for (const f of this.l[k] || []) f(e); }
  send(s) {
    const m = JSON.parse(s); if (m.id === undefined) return;
    const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "f", version: "1" } }
      : m.method === "tools/list" ? { tools: [{ name: "Echo", description: "echo", inputSchema: { type: "object" } }] }
      : { content: [{ type: "text", text: "said " + (m.params.arguments.t || "") }] };
    setTimeout(() => this.emit("message", { data: JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) }), 1);
  }
  close() { this.emit("close", {}); }
}

test("MW1: a ws server connects, lists its tools and answers a call; headers are sent", async () => {
  const s = await connectWs("w", { type: "ws", url: "wss://x.example/mcp", headers: { "X-Key": "v" } }, { wsCtor: FakeWS, server: "w" });
  assert.ok(!s.error, s.error);
  assert.equal(FakeWS.last.opts.headers["X-Key"], "v");
  const out = await s.call("mcp__w__Echo", { t: "hi" });
  assert.equal(out.text, "said hi");
  await s.close();
});

test("MW2: a ws:// url only where allowed; wss always", async () => {
  assert.match((await connectWs("w", { url: "ws://localhost:1" }, { wsCtor: FakeWS })).error, /wss url/);
  assert.match((await connectWs("w", { url: "http://x" }, { wsCtor: FakeWS, allowWs: true })).error, /ws or wss/);
});

test("MW3: transient and auth errors, idle window", () => {
  assert.ok(M.transientError("got HTTP 503"));
  assert.ok(!M.transientError("got HTTP 401"));
  assert.ok(M.authError("got HTTP 401"));
  assert.equal(M.idleMsFor({ type: "http" }, {}), 300_000);
  assert.equal(M.idleMsFor({ type: "stdio" }, {}), 1_800_000);
  assert.equal(M.idleMsFor({ type: "http" }, { CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "0" }), 0);
  assert.equal(M.idleMsFor({ type: "http", timeout: 900_000 }, { CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "1000" }), 900_000);
});

test("MW4: a ws server in the person's config starts; mcp_tool hooks reach it, else the account's", async () => {
  const home = mkdtempSync(join(tmpdir(), "mw4-")), folder = join(home, "p");
  mkdirSync(folder);
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { sock: { type: "ws", url: "wss://x.example/mcp" } } }));
  const seen = [];
  const lm = M.makeLocalMcp({ home, folder, wsCtor: FakeWS, accountHook: async (x) => { seen.push(x.server); return { ok: true, body: "acct" }; } });
  try {
    await lm.sync();
    const st = lm.status();
    const row = (st.list || st).find ? (st.list || st).find((r) => r.name === "sock") : null;
    assert.equal(row && row.status, "connected");
    assert.deepEqual(await lm.hook({ server: "sock", tool: "Echo", args: { t: "a" } }), { ok: true, body: "said a" });
    assert.match((await lm.hook({ server: "sock", tool: "Nope", args: {} })).error, /not found/);
    assert.deepEqual(await lm.hook({ server: "github", tool: "x", args: {} }), { ok: true, body: "acct" });
    assert.deepEqual(seen, ["github"]);
  } finally { await lm.close(); rmSync(home, { recursive: true, force: true }); }
});

test("MW5: permission rules name MCP tools without regard to case", () => {
  assert.equal(parseRule("mcp__MyServer__Get").tool, "mcp__myserver__get");
  assert.equal(parseRule("mcp__MyServer").tool, "mcp__myserver");
  assert.equal(parseRule("mcp__My*").tool, "mcp__my*");
});

test("MW6: plugin.json's own component paths, inside the plugin only; commands and agents replace their default folders (Claude Code's rule, 2026-12-15)", () => {
  const root = mkdtempSync(join(tmpdir(), "mw6-"));
  try {
    mkdirSync(join(root, ".claude-plugin")); mkdirSync(join(root, "extra-cmds")); mkdirSync(join(root, "more", "s1"), { recursive: true }); mkdirSync(join(root, "commands"));
    writeFileSync(join(root, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "pp", commands: ["./extra-cmds", "../outside.md"], skills: "./more", agents: "./a1.md", hooks: "./h.json", mcpServers: "./servers.json" }));
    writeFileSync(join(root, "commands", "one.md"), "---\ndescription: one\n---\nx");
    writeFileSync(join(root, "extra-cmds", "two.md"), "---\ndescription: two\n---\ny");
    writeFileSync(join(root, "more", "s1", "SKILL.md"), "---\nname: s1\ndescription: s\n---\nz");
    writeFileSync(join(root, "a1.md"), "---\nname: a1\n---\nagent");
    writeFileSync(join(root, "h.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "true" }] }] } }));
    writeFileSync(join(root, "servers.json"), JSON.stringify({ mcpServers: { s: { command: "node" } } }));
    const p = P.readPlugin(root, "pp@m", root);
    assert.deepEqual(p.skills.map((s) => s.name).sort(), ["pp:s1", "pp:two"]);
    assert.ok(p.issues.includes("Default commands/ folder is ignored because the manifest sets \"commands\""), p.issues.join("|"));
    assert.ok(p.issues.includes("commands path escapes plugin directory: ../outside.md"), p.issues.join("|"));
    assert.deepEqual(p.agents.map((a) => a.file), ["a1.md"]);
    assert.ok(p.hooks.Stop.length === 1);
    assert.ok(p.servers.s);
    assert.deepEqual(P.manifestPaths(root, "../x"), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
