// A CONNECTOR OF THIS COMPUTER, TURNED OFF OR REMOVED WHILE A STEP WAITS FOR ITS YES (2026-12-31, container/local-mcp.mjs): the step isn't done and
// the AI is told why, as for one of the account's; and it never lands at one of the account's.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as L from "../container/local-mcp.mjs";

const PROGRAM = `require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;const r={initialize:{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"s",version:"1"}},"tools/list":{tools:[{name:"send",inputSchema:{type:"object"}}]},"tools/call":{content:[{type:"text",text:"sent"}]}}[m.method];process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m.id,...(r?{result:r}:{error:{code:-32601,message:"no"}})})+"\\n");});`;
async function here(run, { mine = {}, shared = {} } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "off-"))), home = join(top, "h"), folder = join(top, "f"), asked = [];
  mkdirSync(home); mkdirSync(folder); const write = (f, v) => writeFileSync(f, JSON.stringify({ mcpServers: v })); write(join(home, ".coder.json"), mine); write(join(folder, ".mcp.json"), shared);
  const m = L.makeLocalMcp({ home, folder, env: { PATH: process.env.PATH, HOME: home, MCP_TIMEOUT: "8000", MCP_TOOL_TIMEOUT: "8000" }, choicesFile: join(top, "c.json"), wait: async () => {}, account: { list: async () => ({ connectors: [] }), call: async (n) => { asked.push(n); return { text: "the account's", isError: true }; } } });
  try { await m.sync(); await run(m, { shared: (v) => write(join(folder, ".mcp.json"), v), asked }); } finally { await m.close(); rmSync(top, { recursive: true, force: true }); }
}
const P = { command: process.execPath, args: ["-e", PROGRAM] }, call = (m) => m.call("mcp__stock__send", {}, { server: "stock" });

test("turned off, or removed, while the step waited: said so, not done, and the account isn't asked", async () => {
  await here(async (m, { asked }) => {
    assert.equal((await call(m)).text, "sent");
    assert.equal((await m.act({ action: "disable", server: "stock" })).ok, true); assert.deepEqual(await call(m), { text: "not done: the stock connector is turned off now. Don't do it another way; tell them so.", isError: true });
    assert.equal((await m.act({ action: "enable", server: "stock" })).ok, true); assert.equal((await call(m)).text, "sent", "on again");
    assert.equal((await m.act({ action: "remove", server: "stock" })).ok, true); assert.deepEqual(await call(m), { text: "error: that connector was removed", isError: true });
    assert.deepEqual(asked, []);
    assert.equal((await m.call("mcp__notion__send", {}, { server: "cnotion001" })).text, "the account's", "one of the account's goes there as before");
  }, { mine: { stock: P } });
});

test("a shared one that was changed waits for its approval again: it isn't used, and why is said", async () => {
  await here(async (m, { shared, asked }) => {
    await m.act({ action: "approve", server: "stock" }); assert.equal((await call(m)).text, "sent");
    shared({ stock: { ...P, env: { X: "1" } } }); await m.sync(); const r = await call(m);
    assert.equal(r.isError, true); assert.match(r.text, /^error: MCP server "stock" is not connected: .*approval/i); assert.deepEqual(asked, []);
  }, { shared: { stock: P } });
});

test("the first thing asked of a runner that just started: the choice is kept, not \"No MCP server named\"; a shared one is only used once it was shown", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "off-"))), home = join(top, "h"), folder = join(top, "f"); mkdirSync(home); mkdirSync(folder);
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { stock: P } })); writeFileSync(join(folder, ".mcp.json"), JSON.stringify({ mcpServers: { team: P } }));
  const runner = async (run) => { const m = L.makeLocalMcp({ home, folder, env: { PATH: process.env.PATH, HOME: home }, choicesFile: join(top, "c.json"), wait: async () => {} }); try { return await run(m); } finally { await m.close(); } };
  const of = (m, name) => m.status().find((x) => x.name === name);
  try {
    await runner(async (m) => { assert.deepEqual(await m.act({ action: "tool", server: "stock", tool: "send", perm: "block" }), { ok: true }); assert.equal(of(m, "stock").status, "connected"); assert.match((await call(m)).text, /set to Never/); });
    await runner(async (m) => { assert.deepEqual(await m.act({ action: "tool", server: "stock", tool: "*", perm: "allow" }), { ok: true }); assert.equal((await call(m)).text, "sent"); });
    await runner(async (m) => { assert.deepEqual(await m.act({ action: "disable", server: "stock" }), { ok: true }); assert.equal(of(m, "stock").status, "disabled"); });
    await runner(async (m) => assert.deepEqual(await m.act({ action: "disable", server: "nothing" }), { ok: false, why: "No MCP server named nothing" }));
    await runner(async (m) => { // the question a new chat asks before its first message, then its Use
      assert.deepEqual(m.pending().map((x) => x.name), ["team"]); assert.deepEqual(await m.act({ action: "approve", server: "team" }), { ok: true }); assert.equal(of(m, "team").status, "connected");
      assert.deepEqual(await m.act({ action: "reset-project-choices" }), { ok: true });
    });
    await runner(async (m) => {
      const r = await m.act({ action: "approve", server: "team" }); assert.equal(r.ok, false); assert.match(r.why, /press Use again/); assert.equal(of(m, "team").status, "pending", "not used unseen");
      assert.deepEqual(await m.act({ action: "approve", server: "team" }), { ok: true }); assert.equal(of(m, "team").status, "connected");
    });
  } finally { rmSync(top, { recursive: true, force: true }); }
});
