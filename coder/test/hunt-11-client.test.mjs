// The local MCP client: what a server's own answer means, and what goes out with each request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computer, local, httpMcp, stdioMcp } from "./hunt-11-kit.mjs";

const stateOf = (mcp, name) => mcp.status().find((x) => x.name === name);

test("a server's own error answer that speaks of a refused connection leaves the server connected, and is told as it is", async () => {
  const c = computer();
  c.save({ db: stdioMcp(c, { error: { code: -32000, message: "connect ECONNREFUSED 127.0.0.1:5432" } }) });
  const mcp = local(c);
  try {
    await mcp.sync();
    const r = await mcp.call("mcp__db__Do", {});
    assert.equal(r.isError, true);
    assert.equal(r.text, "error: connect ECONNREFUSED 127.0.0.1:5432");
    assert.equal(stateOf(mcp, "db").status, "connected");
  } finally { await mcp.close(); c.done(); }
});

test("a tool whose own result speaks of HTTP 401 does not mark its connector as needing sign-in; the server's real 401 does", async () => {
  let real = false;
  const h = await httpMcp({ gate: (m) => (real && m && m.method === "tools/call" ? { http: 401 } : null), call: () => ({ isError: true, content: [{ type: "text", text: "GET https://x.example got HTTP 401 Unauthorized" }] }) });
  const c = computer({ web: { type: "http", url: h.url } });
  const mcp = local(c);
  try {
    await mcp.sync();
    const r = await mcp.call("mcp__web__Do", {});
    assert.match(r.text, /got HTTP 401 Unauthorized/);
    assert.equal(stateOf(mcp, "web").status, "connected");
    real = true;
    assert.match((await mcp.call("mcp__web__Do", {})).text, /needs you to sign in again/);
    assert.equal(stateOf(mcp, "web").status, "needs authentication");
  } finally { await mcp.close(); h.close(); c.done(); }
});

test("the protocol version header: none on initialize, then the version the server chose", async () => {
  const h = await httpMcp({ init: { protocolVersion: "2025-03-26" } });
  const c = computer({ web: { type: "http", url: h.url } });
  const mcp = local(c);
  try {
    await mcp.sync();
    await mcp.call("mcp__web__Do", {});
    const v = (method) => h.seen.find((x) => x.method === method).headers["mcp-protocol-version"];
    assert.equal(v("initialize"), undefined);
    assert.equal(v("notifications/initialized"), "2025-03-26");
    assert.equal(v("tools/list"), "2025-03-26");
    assert.equal(v("tools/call"), "2025-03-26");
  } finally { await mcp.close(); h.close(); c.done(); }
});

test("a time limit too long for a timer waits, instead of ending the call at once", async () => {
  const h = await httpMcp({ call: async () => { await new Promise((r) => setTimeout(r, 60)); return { content: [{ type: "text", text: "slow but fine" }] }; } });
  const c = computer({ web: { type: "http", url: h.url, timeout: 9999999999 } });
  const mcp = local(c, { env: { MCP_TIMEOUT: "9999999999" } });
  try {
    await mcp.sync();
    assert.equal((await mcp.call("mcp__web__Do", {})).text, "slow but fine");
  } finally { await mcp.close(); h.close(); c.done(); }
});
