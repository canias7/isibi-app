// WHAT THE CONNECTORS PAGE SAYS WHEN AN APP DOESN'T WORK (2026-12-30): plain words that say what to do, for the Mates and for Coder; what helps
// somebody with a server of their own stays on Coder's. The real Worker with storage in memory and a pretend app; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { place } from "./fixtures/mate-apps.mjs";
import { byName } from "../src/coder-mcp.mjs";
import { whyNotWorking, whyNotConnectedCoder } from "../src/mate-connectors.mjs";

const SERVERS = /MCP|\b[45]\d\d\b|busy/;
test("CW1 an app that is down when Reconnect is pressed: what it means and what to do, no server's words, on both sides", async () => {
  const r = await place({}); let down = false; const real = r.deps.fetchFn;
  r.deps.fetchFn = async (u, i = {}) => { if (new URL(String(u)).hostname !== "crm.example.com") return real(u, i); if (down || i.method !== "POST") return new Response("busy", { status: down ? 503 : 404 }); const q = JSON.parse(i.body); return "id" in q ? Response.json({ jsonrpc: "2.0", id: q.id, result: q.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "crm", version: "1" } } : { tools: [{ name: "find", inputSchema: { type: "object" } }] } }) : new Response(null, { status: 202 }); };
  for (const side of ["", "?for=mates"]) {
    down = false; const a = await r.json("connectors" + side, { name: "Crm", url: "https://crm.example.com/mcp" }); assert.equal(a.connector.status, "ok");
    down = true; const b = await r.json("connectors/" + a.connector.id + side, {}); assert.deepEqual([b.status, b.connector.status, b.connector.error], [200, "error", "It isn’t answering right now. Press Reconnect in a few minutes."]);
    const l = (await r.json("connectors" + side)).connectors.find((c) => c.id === a.connector.id); assert.equal(l.error, b.connector.error, "in the list too");
    const n = await r.json("connectors" + side, { name: "Other", url: "https://crm.example.com/other" }); assert.equal(n.status, 400); assert.doesNotMatch(n.error, SERVERS); assert.match(n.error, /Try again later/);
    for (const [url, says] of [["not an address", /It starts with https/], ["https://10.0.0.8/mcp", /private network/], ["https://crm.example.com/mcp", /already in your connectors/]]) { const x = await r.json("connectors" + side, { name: "X", url }); assert.equal(x.status, 400, url); assert.match(x.error, says); assert.doesNotMatch(x.error, SERVERS); assert.match(x.error, /^[A-Z]/); }
  }
});

test("CW2 a server's own words stay for whoever is building one, on Coder's page alone", () => {
  assert.equal(whyNotConnectedCoder(new Error("the MCP server said: bad method")), "The connector’s server said: bad method");
  assert.equal(whyNotConnectedCoder(new Error("this MCP server's sign-in could not be found; it may need a key instead")), "This connector's sign-in could not be found; it may need a key instead");
  // (A wrong address, or a web page that is no connector, is the commonest slip: said as such, with what to do.)
  for (const e of [{ status: 404 }, { status: 410 }, { unreadable: true }]) assert.equal(whyNotConnectedCoder(Object.assign(new Error("the MCP server answered 404: not found"), e)), "There’s no connector at that address. Check it and try again.");
  assert.match(whyNotWorking("the MCP server said: bad method", true), /^Something is wrong on its side\. Press Reconnect/); assert.equal(whyNotWorking("the MCP server said: bad method"), "The connector’s server said: bad method");
  assert.match(whyNotWorking("the MCP server answered 429"), /asked too often/); assert.equal(whyNotWorking(""), ""); assert.equal(whyNotWorking("the key was refused", true), "The key was refused");
});

test("CW3 the lists of connectors come from A to Z by the name that is read, on both sides", async () => {
  const r = await place({}), real = r.deps.fetchFn; // (a pretend app at every address)
  r.deps.fetchFn = async (u, i = {}) => { if (new URL(String(u)).hostname !== "crm.example.com") return real(u, i); if (i.method !== "POST") return new Response("", { status: 405 }); const m = JSON.parse(i.body); return m.id === undefined ? new Response(null, { status: 202 }) : Response.json({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" } } : { tools: [{ name: "get", description: "d", inputSchema: { type: "object" } }] } }); };
  for (const side of ["", "?for=mates"]) {
    for (const [i, name] of ["Zebra", "alpha", "Item 10", "Item 2"].entries()) assert.equal((await r.json("connectors" + side, { name, url: "https://crm.example.com/mcp" + (i ? "/" + i : "") })).status, 200, name);
    assert.deepEqual((await r.json("connectors" + side)).connectors.map((c) => c.name), ["alpha", "Item 2", "Item 10", "Zebra"]);
  }
  assert.deepEqual(byName([{ name: "query" }, { name: "plugin:zoo:Files" }, {}]).map((c) => c.name), [undefined, "plugin:zoo:Files", "query"]);
});
