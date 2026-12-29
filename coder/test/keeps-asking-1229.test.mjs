// A CONNECTOR'S TOOL THAT ASKS GOES ON ASKING UNTIL THE PERSON CHANGES IT (src/coder-mcp.mjs keepAsking), whatever its server says of it later.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/coder-mcp.mjs";
import { makeLocalMcp } from "../container/local-mcp.mjs";
import { connectorTools } from "../container/coder-agent.mjs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const U = "https://mcp.acme.example/mcp", UID = "11111111-1111-4111-9111-111111111111", NONCE = "n-1234567890abcdef", AS = "https://id.acme.example";
const J = (v, status = 200, h = {}) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...h } });
/** Tools by name: "r" only reads, "w" changes things, "a" its server wants asked every time. */
const T = (o) => Object.entries(o).map(([name, k]) => ({ name, description: name, inputSchema: { type: "object" }, annotations: { readOnlyHint: k !== "w" }, ...(k === "a" ? { _meta: { "anthropic/requiresUserInteraction": true } } : {}) }));
function rig(tools, { need = false } = {}) {
  const m = new Map(); let n = 0;
  const r = { tools: T(tools), n: 0, who: "", calls: 0, b: { m, get: async (k) => { const o = m.get(k); return o ? { httpEtag: o.t, text: async () => o.v } : null; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async () => ({ objects: [] }),
    put: async (k, v, o = {}) => { const h = o.onlyIf, was = m.get(k); if (h && ((h.get("if-none-match") === "*" && was) || (h.get("if-match") && (!was || was.t !== h.get("if-match"))))) return null; m.set(k, { v: String(v), t: '"' + ++n + '"' }); return {}; } } };
  r.env = { CODER_BUCKET: r.b, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.acme-app.example" };
  r.fetchFn = async (at, init = {}) => {
    const u = String(at);
    if (u.includes("oauth-protected-resource")) return J({ resource: U, authorization_servers: [AS] });
    if (u.startsWith(AS + "/.well-known/")) return J({ issuer: AS, authorization_endpoint: AS + "/authorize", token_endpoint: AS + "/token", registration_endpoint: AS + "/register", code_challenge_methods_supported: ["S256"] });
    if (u === AS + "/register") return J({ client_id: "c1" });
    if (u === AS + "/token") return J({ access_token: "a" + ++r.n, refresh_token: "r" + r.n, expires_in: 3600 });
    if (init.method !== "POST") return new Response("", { status: 405 });
    if (need && !(init.headers || {}).authorization) return new Response("no", { status: 401, headers: { "www-authenticate": "Bearer" } });
    const q = JSON.parse(init.body); if (!("id" in q)) return new Response(null, { status: 202 });
    const a = q.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: { tools: {} } } : q.method === "tools/list" ? { tools: r.tools } : q.method === "tools/call" ? (r.calls++, { content: [{ type: "text", text: "did it" }] }) : null;
    return J(a ? { jsonrpc: "2.0", id: q.id, result: a } : { jsonrpc: "2.0", id: q.id, error: { code: -32601, message: "no" } });
  };
  r.add = async (side = "coder") => { const x = await M.addConnector(r.env, r.b, UID, { name: "Acme", url: U, nonce: NONCE, side, fetchFn: r.fetchFn }); r.id = x.connector.id; if (x.signIn) await r.finish(x.signIn); return r; };
  r.finish = (signIn) => M.finishSignIn(r.env, r.b, { state: new URL(signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: r.fetchFn });
  r.list = async (o) => { r.tools = T(o); await M.refreshTools(r.env, r.b, UID, { fetchFn: r.fetchFn, force: true }); return r.perms(); };
  r.one = async (side = "coder") => (await M.readConnectors(r.b, UID, side)).find((c) => c.id === r.id);
  r.perms = async () => { const c = await r.one(); return Object.fromEntries(c.tools.map((t) => [t.name, M.permOf(c, t)])); };
  r.set = (o, side) => M.setPerms(r.b, UID, r.id, { ...o, side });
  return r;
}

test("KA1 on Ask it stays there when it is marked as only reading; marked the other way it asks at once; a new one goes by its mark", async () => {
  const r = await rig({ send: "w", look: "r", pick: "a" }).add(); assert.deepEqual(await r.perms(), { send: "ask", look: "allow", pick: "allow" });
  assert.deepEqual(await r.list({ send: "r", look: "w", pick: "r", fresh: "r", other: "w" }), { send: "ask", look: "ask", pick: "ask", fresh: "allow", other: "ask" });
  // Once it has asked it goes on, however often its mark turns.
  assert.deepEqual(await r.list({ send: "r", look: "r", pick: "r", fresh: "r", other: "r" }), { send: "ask", look: "ask", pick: "ask", fresh: "allow", other: "ask" });
  // The same everywhere it counts: what a job is given, a call made without asking, the pages.
  const c = await r.one(), t = (n) => M.toolsFor([c]).tools.find((x) => x.tool === n); assert.equal(t("send").perm, "ask"); assert.equal(connectorTools([t("send")])[0].perm, "ask"); assert.equal(t("fresh").perm, "allow");
  assert.equal((await M.stoppedNow(r.b, UID, {}, { id: r.id, tool: "send" }, { free: true })).perm, "ask"); assert.equal(await M.stoppedNow(r.b, UID, {}, { id: r.id, tool: "fresh" }, { free: true }), null);
  assert.deepEqual(M.connectorOut(c).tools.filter((x) => x.perm === "ask").map((x) => x.name), ["send", "look", "pick", "other"]);
});

test("KA2 gone and back, no tools for a while, checked again, signed in again: it still asks, and the answer to Check again says so", async () => {
  const r = await rig({ send: "w", look: "r" }, { need: true }).add();
  await r.list({ look: "r" }); await r.list({}); assert.deepEqual(await r.list({ look: "r", send: "r" }), { look: "allow", send: "ask" });
  const s = await rig({ send: "w" }, { need: true }).add(); s.tools = T({ send: "r" });
  const again = await M.addConnector(s.env, s.b, UID, { id: s.id, fetchFn: s.fetchFn }); assert.equal(M.connectorOut(again.connector).tools[0].perm, "ask"); assert.deepEqual(await s.perms(), { send: "ask" });
  const u = await rig({ send: "w" }, { need: true }).add(); u.tools = T({ send: "r" }); await u.finish((await M.signInAccount(u.env, u.b, UID, u.id, { aid: u.id, nonce: NONCE, fetchFn: u.fetchFn })).signIn); assert.deepEqual(await u.perms(), { send: "ask" });
  // One more account of it: the same tools and permissions, so the same answer.
  await u.finish((await M.signInAccount(u.env, u.b, UID, u.id, { nonce: NONCE, fetchFn: u.fetchFn })).signIn); assert.equal((await u.one()).every.length, 2); assert.deepEqual(await u.perms(), { send: "ask" });
  await M.removeAccount(u.b, UID, u.id, u.id); assert.deepEqual(await u.perms(), { send: "ask" });
});

test("KA3 the person's own choice ends it, on the tool or on its group; a connector removed and added again starts anew", async () => {
  for (const how of [{ tool: "send" }, { group: "read" }, { group: "all" }]) for (const perm of ["allow", "ask", "block"]) {
    const r = await rig({ send: "w" }).add(); assert.equal((await r.list({ send: "r" })).send, "ask"); await r.set({ ...how, perm }); assert.equal((await r.perms()).send, perm); assert.equal((await r.one()).asks, undefined); assert.equal((await r.list({ send: "w" })).send, perm); assert.equal((await r.list({ send: "r" })).send, perm);
  }
  const r = await rig({ send: "w", drop: "w" }).add(); await r.list({ send: "r", drop: "r" }); await r.set({ tool: "drop", perm: "allow" }); assert.deepEqual(await r.perms(), { send: "ask", drop: "allow" }, "the other one goes on asking");
  await M.removeConnector(r.b, UID, r.id); await r.add(); assert.deepEqual(await r.perms(), { send: "allow", drop: "allow" });
});

test("KA4 a connector from before is compared with the list it had, and the Mates are given nothing of it", async () => {
  const r = rig({ send: "r", look: "r" }), old = (name, readOnly) => ({ name, title: "", description: name, inputSchema: { type: "object" }, readOnly }); r.id = "cold000001";
  r.b.m.set(M.listKey(UID), { v: JSON.stringify([{ id: r.id, name: "Acme", url: U, auth: "none", status: "ok", at: 1, toolsAt: 1, tools: [old("send", false), old("look", true)] }]), t: '"0"' });
  assert.deepEqual(await r.perms(), { send: "ask", look: "allow" }); assert.deepEqual(await r.list({ send: "r", look: "r" }), { send: "ask", look: "allow" });
  assert.ok((await r.one()).asks); assert.equal((await r.one("mates")).asks, undefined);
  // Taken off Coder's list, the Mates' goes on without it; a choice in Mates ends nothing in Coder.
  await r.set({ tool: "send", perm: "allow" }, "mates"); assert.equal((await r.perms()).send, "ask"); await M.removeConnector(r.b, UID, r.id); assert.ok(!r.b.m.get(M.matesKey(UID)).v.includes('"asks"'));
});

test("KA5 names that come and go do not pile up, and one that is in the list is never let go", async () => {
  const r = await rig({ stay: "w" }).add(); await r.list({ stay: "r" });
  for (let k = 0; k < 3; k++) { await r.list({ stay: "r", ...Object.fromEntries(Array.from({ length: 900 }, (_, i) => ["t" + k + "x" + i, "w"])) }); await r.list({ stay: "r" }); }
  assert.equal((await r.one()).asks.length, M.ASKS_MAX); assert.equal((await r.perms()).stay, "ask");
});

test("KA6 a connector on the computer: its tools ask by the chat's mode, whatever they are marked", async () => {
  const home = mkdtempSync(join(tmpdir(), "ka6-")), r = rig({ send: "w" }); let mcp = null;
  try {
    mkdirSync(join(home, ".coder"), { recursive: true }); writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { acme: { type: "http", url: "http://127.0.0.1:9/mcp" } } }));
    for (const k of ["w", "r"]) { r.tools = T({ send: k }); mcp = makeLocalMcp({ home, folder: home, choicesFile: join(home, "choices.json"), fetchFn: r.fetchFn, trusted: true }); await mcp.sync({ account: false }); await mcp.settled(5000); const t = mcp.tools().find((x) => x.tool === "send"); assert.equal(t.readOnly, k === "r"); assert.equal(connectorTools([t])[0].perm, "mode"); assert.equal(mcp.status().find((x) => x.name === "acme").toolList[0].perm, "ask"); await mcp.close(); mcp = null; }
  } finally { if (mcp) await mcp.close(); rmSync(home, { recursive: true, force: true }); }
});

test("KA7 a page is given one that goes on asking as one that changes things: when it is published, and at each call", async () => {
  const r = await rig({ send: "w", look: "r" }).add(), env = { ...r.env, CODER_ON: "on", CODER_USERS: "everyone", APP_ORIGIN: "https://acme-app.example" }, ran = []; await r.list({ send: "r", look: "r" });
  const publish = (tools, write) => artifactNow(env, r.b, UID, {}, { html: "<!doctype html><title>P</title><p>hi</p>", title: "P", capabilities: { mcp: { servers: [{ server: "Acme", tools, ...(write ? { write } : {}) }] } } }, { chat: "c" });
  assert.match((await publish(["send"])).error, /Acme\/send/); assert.equal((await publish(["look"])).ok, true); const p = await publish(["send", "look"], true); assert.equal(p.ok, true, JSON.stringify(p));
  const op = async (pg, name, args) => { const url = new URL("https://acme-app.example/api/coder/page-cap/" + pg.pageLink.split("/page/")[1]), q = await pageLiveRoute(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cap: "mcp", op: name, args }) }), env, r.b, url.pathname.replace("/api/coder/", "").split("/"), url, { who: async () => ({ id: UID, email: "ana@shop.test" }), callTool: async (...a) => { ran.push(a[4]); return { text: "{}" }; } }); return (await q.json()).code || "done"; };
  // (A page published without write while the tool was on Allow by choice: it may call it then, and not when it is on Ask.)
  await r.set({ tool: "send", perm: "allow" }); const page = await publish(["send", "look"]); assert.equal(page.ok, true, JSON.stringify(page)); for (const tool of ["send", "look"]) await op(page, "approve", { server: "Acme", tool });
  assert.equal(await op(page, "call", { server: "Acme", tool: "send" }), "done"); await M.changeConnector(r.b, UID, r.id, (c) => { delete c.perms.send; c.asks = ["send"]; });
  assert.equal(await op(page, "call", { server: "Acme", tool: "send" }), "blocked_by_policy"); assert.equal(await op(page, "call", { server: "Acme", tool: "look" }), "done"); assert.deepEqual(ran, ["send", "look"]);
});
