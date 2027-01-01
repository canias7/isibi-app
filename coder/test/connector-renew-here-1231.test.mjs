// A SIGN-IN OF A CONNECTOR ON THIS COMPUTER THAT COULD NOT BE RENEWED FOR A MOMENT (2026-12-31): the app's sign-in server was down, too busy or
// not reached. The sign-in is as good as it was: nobody is asked to sign in again, and the connector works as soon as that server does, in this
// chat and in one begun meanwhile. One the server says is over still asks. As over the account (src/coder-mcp.mjs tokenCall). No network.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as L from "../container/local-mcp.mjs";
import { authStore, startSignIn } from "../container/local-mcp-oauth.mjs";

const J = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const APP = "https://app.example/mcp", ID = "https://id.example/token";
/** A computer signed in to one app, whose sign-in has just run out. `w.renew`: the sign-in server's answer to a renewal, or null for a good one. */
async function computer(run) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "rnw-"))), home = join(top, "h"), folder = join(top, "f"), open = []; mkdirSync(home); mkdirSync(folder);
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { board: { type: "http", url: APP } } }));
  const w = { good: new Set(), renew: null, n: 0, ran: 0, auth: authStore(home) };
  w.fetchFn = async (at, init = {}) => {
    if (String(at) === ID) { const r = w.renew && w.renew(); if (r) return r; w.good.add("a" + ++w.n); return J({ access_token: "a" + w.n, refresh_token: "r" + w.n, expires_in: 3600 }); }
    if (String(at) !== APP || init.method !== "POST") return new Response("", { status: 404 });
    if (!w.good.has(String(init.headers.Authorization || "").replace("Bearer ", ""))) return new Response("", { status: 401, headers: { "www-authenticate": "Bearer" } });
    const m = JSON.parse(init.body); if (m.id === undefined) return new Response(null, { status: 202 }); if (m.method === "tools/call") w.ran++;
    return J({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "b", version: "1" } } : m.method === "tools/list" ? { tools: [{ name: "add", description: "add", inputSchema: { type: "object" } }] } : { content: [{ type: "text", text: "added" }] } });
  };
  w.runOut = () => { w.good.clear(); w.auth.set("url:" + APP, { ...(w.auth.get("url:" + APP) || { refresh_token: "r0", token_endpoint: ID, client_id: "c", at: 1 }), access_token: "old", expires_at: Date.now() - 1000 }); };
  w.chat = async () => { const m = L.makeLocalMcp({ home, folder, fetchFn: w.fetchFn, auth: w.auth, choicesFile: join(top, "c.json"), wait: async () => {} }); open.push(m); await m.sync(); return m; };
  try { return await run(w); } finally { for (const m of open) await m.close(); rmSync(top, { recursive: true, force: true }); }
}
const PASSING = { "down": () => new Response("no", { status: 503 }), "too busy": () => J({ error: "slow_down" }, 429), "a page in place of an answer": () => new Response("<h1>back soon</h1>", { headers: { "content-type": "text/html" } }), "a page that stands before it": () => new Response("<h1>Just a moment</h1>", { status: 403, headers: { "content-type": "text/html" } }), "not reached": () => { throw new TypeError("fetch failed"); } };
const row = (m) => m.status()[0], add = (m) => m.call("mcp__board__add", {});

test("a renewal that fails for a trouble that passes asks for no new sign-in, and the next call works", async () => {
  for (const [name, renew] of Object.entries(PASSING)) await computer(async (w) => {
    w.runOut(); const m = await w.chat(); assert.equal(row(m).status, "connected", name);
    w.runOut(); w.renew = renew; const r = await add(m);
    assert.equal(r.isError, true, name); assert.match(r.text, /^error: the sign-in server (refused \(\d{3}\)|could not be reached)$/, name); assert.equal(w.ran, 0, name);
    assert.equal(row(m).status, "connected", name);
    w.renew = null; assert.equal((await add(m)).text, "added", name);
  });
});

test("a chat begun while the sign-in server is down says why, and has the connector's tools with the next message once it is back", async () => {
  for (const [name, renew] of Object.entries(PASSING)) await computer(async (w) => {
    w.runOut(); w.renew = renew; const m = await w.chat();
    assert.equal(row(m).status, "failed", name); assert.match(row(m).why, /^the sign-in server (refused|could not be reached)/, name);
    w.renew = null; await m.sync(); assert.equal(row(m).status, "connected", name); assert.deepEqual(m.tools().map((t) => t.name), ["mcp__board__add"], name);
  });
});

test("a sign-in that the server says is over still asks for a new one; if it works after all, the asking goes", () => computer(async (w) => {
  w.runOut(); const m = await w.chat(); w.runOut(); w.renew = () => J({ error: "invalid_grant" }, 400);
  assert.match((await add(m)).text, /needs you to sign in again/); assert.equal(row(m).status, "needs authentication");
  w.renew = null; assert.equal((await add(m)).text, "added"); assert.equal(row(m).status, "connected");
  for (const no of [() => J({ error: "invalid_grant" }, 400), () => J({ ok: false, error: "invalid_refresh_token" })]) { w.runOut(); w.renew = no; const again = await w.chat(); assert.equal(row(again).status, "needs authentication"); assert.match(row(again).why, /needs you to sign in again/); }
}));

test("Sign in pressed while the sign-in server is down says to try again in a few minutes; one that lets nobody register still says so", async () => {
  const ask = async (down, meta = {}, no = null) => (await startSignIn({ serverUrl: APP, name: "board", endpoint: "e", store: { get: () => null }, fetchFn: async (at) => {
    const u = new URL(String(at)); if (down && down(u)) { if (down.cut) throw new TypeError("fetch failed"); return new Response("no", { status: down.status || 503 }); }
    if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) return J({ resource: APP, authorization_servers: ["https://id.example"] });
    if (u.pathname.startsWith("/.well-known/")) return J({ issuer: "https://id.example", authorization_endpoint: "https://id.example/authorize", token_endpoint: ID, registration_endpoint: "https://id.example/register", ...meta });
    return u.pathname === "/register" && no ? new Response("no", { status: no }) : new Response("", { status: 404 });
  } })).error;
  const id = (u) => u.hostname === "id.example", register = (u) => u.pathname === "/register";
  for (const down of [id, Object.assign((u) => id(u), { cut: true }), Object.assign((u) => id(u), { status: 429 }), register, Object.assign((u) => register(u), { cut: true })])
    assert.equal(await ask(down), "This connector's sign-in could not be found right now, because its sign-in server could not be reached; try again in a few minutes.");
  for (const [meta, no] of [[{}, 403], [{ registration_endpoint: undefined }, null]]) assert.match(await ask(null, meta, no), /^This server does not let Go Farther register for a sign-in/);
});
