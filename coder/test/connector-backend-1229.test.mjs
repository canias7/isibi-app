// WEB CONNECTORS BEHIND THE PAGE (2026-12-29): where a request may go, a sign-in cancelled at its service, a server that is asked too
// often, one that never ends, and what is refused before it is saved. Made-up servers on this machine; nothing real is reached.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import * as M from "../src/coder-mcp.mjs";
import * as N from "../src/coder-mcp-net.mjs";
import { cancelLetGo, lettingGo } from "../src/connector-signout.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { seal, unseal } from "../src/coder-github.mjs";

const U = "https://mcp.acme.example/mcp", UID = "11111111-1111-4111-9111-111111111111", NONCE = "n-1234567890abcdef";
/** A bucket with versions, conditional writes and the time each file was written, as R2's. */
function store() {
  const m = new Map(); let n = 0;
  const b = { m, gets: 0, puts: 0, now: null, fail: null, get: async (k) => { b.gets++; if (b.fail && b.fail(k)) throw new Error("storage is down"); const o = m.get(k); return o ? { httpEtag: o.tag, text: async () => o.v, arrayBuffer: async () => new TextEncoder().encode(o.v).buffer } : null; },
    put: async (k, v, o = {}) => { const h = o.onlyIf, was = m.get(k); if (h && ((h.get("if-none-match") === "*" && was) || (h.get("if-match") && (!was || was.tag !== h.get("if-match"))))) return null; b.puts++; m.set(k, { v: String(v), tag: '"' + ++n + '"', uploaded: new Date(b.now || Date.now()) }); return {}; },
    delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix }) => ({ objects: [...m].filter(([k]) => k.startsWith(prefix)).map(([key, o]) => ({ key, uploaded: o.uploaded })) }) };
  return b;
}
const envOf = (bucket) => ({ CODER_ON: "on", CODER_USERS: "everyone", CODER_BUCKET: bucket, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.acme-app.example", APP_ORIGIN: "https://acme-app.example" });
const J = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...headers } });
const TOOL = (name, more = {}) => ({ name, description: "The " + name + " tool", inputSchema: { type: "object", properties: {} }, ...more });
const quick = { wait: async () => {}, era: "legacy" };
const AS = "https://id.acme.example", REVOKE = AS + "/revoke";
/** An MCP server that asks for a sign-in, and its sign-in server. `on`: a method's own answer. `cancelled`: what was cancelled there. */
function web({ tools = [TOOL("look")], on = {}, need = false, meta = {}, urls = {} } = {}) {
  const w = { seen: [], cancelled: [], tools, on, urls, need, n: 0, refresh: null, count: (k) => w.seen.filter((x) => x.method === k).length };
  w.fetchFn = async (at, init = {}) => {
    const u = String(at);
    if (w.urls[u]) return w.urls[u](init);
    if (u === REVOKE) { w.cancelled.push(Object.fromEntries(new URLSearchParams(init.body))); return new Response(""); }
    if (u.includes("/.well-known/oauth-protected-resource")) return J({ resource: U, authorization_servers: [AS] });
    if (u.startsWith(AS + "/.well-known/")) return J({ issuer: AS, authorization_endpoint: AS + "/authorize", token_endpoint: AS + "/token", registration_endpoint: AS + "/register", revocation_endpoint: REVOKE, code_challenge_methods_supported: ["S256"], ...meta });
    if (u === AS + "/register") return J({ client_id: "client-" + ++w.n });
    if (u === AS + "/token") { const f = Object.fromEntries(new URLSearchParams(init.body)); if (f.grant_type === "refresh_token") return w.refresh ? w.refresh(f) : J({ error: "invalid_grant" }, 400); w.n++; return J({ access_token: "access-" + w.n, refresh_token: "refresh-" + w.n, expires_in: 3600 }); }
    if (init.method !== "POST") return new Response("", { status: 405 });
    const m = JSON.parse(init.body); w.seen.push({ method: m.method, params: m.params, headers: init.headers });
    if (w.need && !(init.headers || {}).authorization) return new Response("no", { status: 401, headers: { "www-authenticate": "Bearer" } });
    let r = w.on[m.method]; if (typeof r === "function") r = await r(m, init);
    if (r instanceof Response) return r;
    if (!("id" in m)) return new Response(null, { status: 202 });
    if (r === undefined) r = m.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "acme", version: "1" } } : m.method === "tools/list" ? { tools: w.tools } : m.method === "tools/call" ? { content: [{ type: "text", text: "did it" }] } : null;
    return J(r ? { jsonrpc: "2.0", id: m.id, result: r } : { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  };
  return w;
}
const raw = (b, k = M.listKey(UID)) => JSON.parse((b.m.get(k) || { v: "[]" }).v);
async function signedIn(w, { b = store(), side = "coder", name = "Acme", url = U } = {}) {
  const env = envOf(b), r = await M.addConnector(env, b, UID, { name, url, nonce: NONCE, side, fetchFn: w.fetchFn });
  await M.finishSignIn(env, b, { state: new URL(r.signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn });
  return { b, env, id: r.connector.id };
}
/** The routes, as a signed-in person. */
const caller = (b, env, w) => { const jobs = []; const go = async (method, path, body) => { const r = await handleCoder(new Request("https://acme-app.example/api/coder/" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer t" }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }), env, { waitUntil: (p) => jobs.push(p) }, { authUser: async () => ({ id: UID, email: "a@acme.example" }), fetchFn: w.fetchFn }); await Promise.all(jobs.splice(0)); return { status: r.status, data: await r.json().catch(() => null) }; }; return go; };

// ── WHERE A REQUEST MAY GO ──
/** Real servers and the real fetch: `make(origin)` gives each its handler. */
async function real(...handlers) {
  const list = [];
  for (const h of handlers) { const s = http.createServer((q, r) => { let t = ""; q.on("data", (d) => { t += d; }); q.on("end", () => { s.seen.push({ url: q.url, method: q.method, headers: q.headers, body: t }); h(q, r, t); }); }); s.seen = []; await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); s.at = "http://127.0.0.1:" + s.address().port; list.push(s); }
  return { list, close: () => list.forEach((s) => { s.closeAllConnections(); s.close(); }) };
}
const speak = (q, r, t) => { const m = JSON.parse(t || "{}"), res = m.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: { tools: {} } } : m.method === "tools/list" ? { tools: [TOOL("look")] } : { content: [{ type: "text", text: "did it" }] }; if (!("id" in m)) { r.writeHead(202); return r.end(); } r.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); r.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: res })); };

test("CB1 a redirect within the server's own place is followed with the sign-in; one to another place gets nothing of it", async () => {
  let to = "";
  const { list: [mine, other], close } = await real((q, r, t) => { if (q.url === "/away") { r.writeHead(307, { location: to }); return r.end(); } if (q.url === "/mcp") { r.writeHead(307, { location: "/mcp/" }); return r.end(); } speak(q, r, t); }, speak);
  try {
    to = other.at + "/mcp";
    const call = [["tools/call", { name: "look", arguments: { note: "private words" } }]];
    const [ok] = await M.mcpSession(mine.at + "/mcp", "secret-token-1", call, { ...quick });
    assert.equal(ok.content[0].text, "did it");
    assert.ok(mine.seen.filter((x) => x.url === "/mcp/" && x.method === "POST").every((x) => x.headers.authorization === "Bearer secret-token-1"));
    await assert.rejects(M.mcpSession(mine.at + "/away", "secret-token-1", call, { ...quick }), (e) => /moved to another address \(http:\/\/127\.0\.0\.1:\d+\/mcp\)/.test(e.message) && !/secret-token-1/.test(e.message));
    // (Nor with headers of the person's own making and no token, nor on the older transport.)
    await assert.rejects(N.steadyFetch(fetch, mine.at + "/away", { method: "POST", headers: { "x-api-key": "k" }, body: "{}" }), /moved to another address/);
    await assert.rejects(M.sseSession(mine.at + "/away", "secret-token-1", [["tools/list", {}]]), /moved to another address/);
    assert.equal(other.seen.length, 0);
    // One that needs no sign-in goes on, as before.
    const [r] = await M.mcpSession(mine.at + "/away", "", [["tools/list", {}]], { ...quick });
    assert.equal(r.tools.length, 1); assert.ok(other.seen.length > 0);
  } finally { close(); }
});

test("CB2 no redirect and no address a server names leads inside a network, and one that never ends is given up", async () => {
  const asked = [], f = (to) => async (u) => { asked.push(String(u)); return new Response(null, { status: 307, headers: { location: to } }); };
  for (const to of ["https://10.0.0.8/x", "https://localhost/", "https://169.254.169.254/latest", "https://box.internal/", "http://acme.example/", "ftp://acme.example/"]) await assert.rejects(N.steadyFetch(f(to), U, { method: "GET" }), (e) => e.moved === true, to);
  assert.deepEqual([...new Set(asked)], [U]);
  let n = 0; await assert.rejects(N.steadyFetch(async (u) => { n++; return new Response(null, { status: 302, headers: { location: "/a" + n } }); }, U, { method: "GET" }), /keeps sending/); assert.equal(n, N.MOVED_MAX + 1);
  // Its settings: a place inside is never asked, for them, for registering, or for the token.
  const seen = [], g = (over) => async (u) => { const x = String(u); seen.push(x); return x.includes("oauth-protected-resource") ? J({ resource: U, authorization_servers: [over.as || AS] }) : x.includes("/.well-known/") ? J({ issuer: AS, authorization_endpoint: AS + "/a", token_endpoint: over.token || AS + "/t", revocation_endpoint: over.revoke, userinfo_endpoint: over.info }) : J({}); };
  await assert.rejects(M.discover(U, 'Bearer resource_metadata="https://10.0.0.8/m"', { fetchFn: g({ as: "https://10.0.0.8" }) }), /sign-in could not be found/);
  await assert.rejects(M.discover(U, "", { fetchFn: g({ token: "https://10.0.0.8/t" }) }), /inside a network/);
  const w = await M.discover(U, "", { fetchFn: g({ revoke: "https://10.0.0.8/r", info: "https://10.0.0.8/i" }) }); assert.equal(w.revoke, ""); assert.equal(w.userinfo, undefined);
  await assert.rejects(M.register({ register: "https://10.0.0.8/r" }, "https://x.example/cb", { fetchFn: g({}) }), /could not be reached/);
  assert.ok(!seen.some((x) => x.includes("10.0.0.8")), seen.join());
});

// ── DISCONNECT ──
test("CB3 disconnect cancels the sign-in at the service, once the last side lets go, and is never held up or failed by it", async () => {
  const w = web({ need: true }), { b, env, id } = await signedIn(w), go = caller(b, env, w);
  // Both sides have it (as one from before each had its own): the first to let go cancels nothing.
  await M.changeConnector(b, UID, id, (c) => { delete c.mates; });
  assert.equal((await go("DELETE", "connectors/" + id)).status, 200); assert.equal(w.cancelled.length, 0);
  assert.equal((await go("DELETE", "connectors/" + id + "?for=mates")).status, 200);
  assert.deepEqual(w.cancelled.map((x) => [x.token_type_hint, x.token, x.client_id]), [["refresh_token", "refresh-2", "client-1"], ["access_token", "access-2", "client-1"]]);
  assert.equal(raw(b).length + raw(b, M.matesKey(UID)).length, 0);
  // Down, slow for ever, refusing, or sending it on: the disconnect is done all the same.
  for (const bad of [() => { throw new Error("down"); }, () => new Response("no", { status: 500 }), () => new Response(null, { status: 307, headers: { location: "https://elsewhere.example/r" } })]) {
    const x = await signedIn(w); w.urls[REVOKE] = bad; let away = false; w.urls["https://elsewhere.example/r"] = () => { away = true; return new Response(""); };
    assert.equal((await caller(x.b, x.env, w)("DELETE", "connectors/" + x.id)).status, 200); assert.equal(raw(x.b).length, 0); assert.equal(away, false);
  }
  const x = await signedIn(w); let free; w.urls[REVOKE] = () => new Promise((ok) => { free = () => ok(new Response("")); }); const later = [];
  assert.equal(await lettingGo(x.env, x.b, UID, () => M.removeConnector(x.b, UID, x.id), { fetchFn: w.fetchFn, later: (p) => later.push(p) }), true);
  assert.equal(raw(x.b).length, 0); await new Promise((ok) => setTimeout(ok, 20)); free(); w.urls[REVOKE] = () => new Response(""); assert.equal(await later[0], 1);
});

test("CB4 one signed in before its service's address was kept is looked up; another sign-in the service could end with it is left alone", async () => {
  const w = web({ need: true }), { b, env, id } = await signedIn(w), was = async (over) => { const o = (await unseal(env, raw(b)[0].box)).oauth; return { url: U, box: await seal(env, { oauth: { ...o, ...over } }) }; };
  const old = await was({ revoke: undefined }), none = new Map(), one = (x) => new Map([[id + "/" + id, x]]);
  assert.equal(await cancelLetGo(env, one(old), none, { fetchFn: w.fetchFn }), 1); assert.equal(w.cancelled.length, 2);
  // (Its sign-in server is another one now: nothing is sent there.)
  assert.equal(await cancelLetGo(env, one(await was({ revoke: undefined, endpoint: "https://old.example/token" })), none, { fetchFn: w.fetchFn }), 0);
  // The same app at the same service, still in use: cancelled only when it is known to be somebody else's.
  const beside = async (who) => new Map([["cother01/cother01", await was({ access: "a9", refresh: "r9", who })]]);
  assert.equal(await cancelLetGo(env, one(await was({ who: "p1" })), await beside("p1"), { fetchFn: w.fetchFn }), 0);
  assert.equal(await cancelLetGo(env, one(await was({ who: "p1" })), await beside(undefined), { fetchFn: w.fetchFn }), 0);
  assert.equal(await cancelLetGo(env, one(await was({ who: "p1" })), await beside("p2"), { fetchFn: w.fetchFn }), 1);
  // Renewed at the same moment, and still there: not let go of.
  assert.equal(await cancelLetGo(env, one(old), one(await was({ access: "newer" })), { fetchFn: w.fetchFn }), 0);
  assert.equal(await cancelLetGo(env, one({ url: U, box: { iv: "x", ct: "y" } }), none, { fetchFn: w.fetchFn }), 0);
});

test("CB5 a connector removed while its sign-in was being finished: what the service gave is given back", async () => {
  const w = web({ need: true }), b = store(), env = envOf(b), r = await M.addConnector(env, b, UID, { name: "Acme", url: U, nonce: NONCE, fetchFn: w.fetchFn });
  await M.removeConnector(b, UID, r.connector.id);
  await assert.rejects(M.finishSignIn(env, b, { state: new URL(r.signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn }), /was removed/);
  assert.deepEqual(w.cancelled.map((x) => x.token), ["refresh-2", "access-2"]);
});

test("CB6 sign-ins begun and never finished are taken away; one given up at the service can't be finished", async () => {
  const w = web({ need: true }), b = store(), env = envOf(b), go = caller(b, env, w), pending = () => [...b.m.keys()].filter((k) => k.startsWith("connectors/pending/"));
  b.now = Date.now() - 40 * 60_000; await M.addConnector(env, b, UID, { name: "Old", url: "https://old.acme.example/mcp", nonce: NONCE, fetchFn: (u, i) => w.fetchFn(String(u) === "https://old.acme.example/mcp" ? U : u, i) });
  b.now = Date.now() - 60_000; const r = await M.addConnector(env, b, UID, { name: "Acme", url: U, nonce: NONCE, fetchFn: w.fetchFn }); b.now = null;
  assert.equal(pending().length, 2);
  const x = await go("POST", "connectors/" + r.connector.id, {}); assert.ok(x.data.signIn); assert.equal(pending().length, 2, "the old one is gone, the two new ones are there");
  const state = new URL(r.signIn).searchParams.get("state");
  for (const [c, left] of [["somebody", true], ["%zz", true], [NONCE, false]]) { const res = await handleCoder(new Request("https://coder.acme-app.example/api/coder/connectors/callback?error=access_denied&state=" + state, { headers: { cookie: M.STATE_COOKIE + "=" + c } }), env, null, { fetchFn: w.fetchFn }); assert.equal(res.status, 302); assert.equal(b.m.has("connectors/pending/" + state + ".json"), left, c); }
});

// ── ASKED TOO OFTEN ──
test("CB7 a server that is asked too often is waited for once, shortly, and only for what is safe to repeat", async () => {
  const busy = (n, after) => { let k = 0; return () => (k++ < n ? new Response("slow down", { status: 429, headers: after === undefined ? {} : { "retry-after": String(after) } }) : undefined); };
  const run = async (method, on, more = {}) => { const waits = [], w = web({ on: { [method]: on } }); const r = await M.mcpSession(U, "", [method === "initialize" ? ["tools/list", {}] : [method, { name: "look", arguments: {} }]], { fetchFn: w.fetchFn, era: "legacy", wait: async (ms) => { waits.push(ms); }, ...more }).then((x) => x[0], (e) => e.message); return { r, waits, n: w.count(method) }; };
  let x = await run("tools/list", busy(1, 2)); assert.equal(x.r.tools.length, 1); assert.deepEqual(x.waits, [2000]);
  x = await run("tools/list", busy(9, 1)); assert.match(x.r, /answered 429: slow down \(it is being asked too often: try again in about 1 second\)/); assert.equal(x.n, 2);
  x = await run("tools/list", busy(1, 90)); assert.match(x.r, /about 2 minutes/); assert.deepEqual([x.waits.length, x.n], [0, 1]);
  x = await run("tools/list", busy(9)); assert.match(x.r, /in a minute/); assert.equal(x.n, 2);
  // A call that may have changed something is never made again; one that only reads is, and so is one whose handshake was refused.
  x = await run("tools/call", busy(1, 1)); assert.match(x.r, /too often/); assert.deepEqual([x.waits.length, x.n], [0, 1]);
  x = await run("tools/call", busy(1, 1), { repeatable: true }); assert.equal(x.r.content[0].text, "did it"); assert.equal(x.n, 2);
  // Through a connector: by what its tool says of itself.
  const w = web({ tools: [TOOL("look", { annotations: { readOnlyHint: true } }), TOOL("send")] }), b = store(), env = envOf(b), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  for (const [tool, good] of [["look", true], ["send", false]]) { w.on["tools/call"] = busy(1, 0); const r = await M.callTool(env, b, UID, c.id, tool, {}, { fetchFn: w.fetchFn, ...quick }); assert.equal(r.isError, !good, r.text); }
  assert.equal(N.retryAfterMs(new Response("", { headers: { "retry-after": new Date(Date.now() + 60_000).toUTCString() } })) > 50_000, true);
  // The question of which protocol it speaks, refused so, says nothing about it: not taken for the older one.
  const p = web({ on: { "server/discover": busy(9, 60) } }); await assert.rejects(M.mcpSession(U, "", [["tools/list", {}]], { fetchFn: p.fetchFn, wait: async () => {} }), /429/); assert.equal(p.count("initialize"), 0);
});

// ── TOO MUCH ──
test("CB8 a list that never ends, or is too large to keep, is an error, and the tools it had stay", async () => {
  const drip = (m, init) => new Response(new ReadableStream({ async start(c) { while (!init.signal.aborted) { c.enqueue(new TextEncoder().encode(": still here\n\n")); await new Promise((ok) => setTimeout(ok, 5)); } try { c.close(); } catch { /* over */ } } }), { headers: { "content-type": "text/event-stream" } });
  const w = web({ on: { "tools/list": drip } }), t = Date.now();
  const got = await Promise.race([M.mcpSession(U, "", [["tools/list", {}]], { fetchFn: w.fetchFn, requestMs: 100, ...quick }).then(() => "answered", (e) => e.message), new Promise((ok) => setTimeout(() => ok("STUCK"), 3000))]);
  assert.match(got, /did not end/); assert.ok(Date.now() - t < 2000); assert.equal(w.count("tools/list"), 1);
  const x = web(), b = store(), env = envOf(b), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: x.fetchFn });
  let page = 0; x.on["tools/list"] = () => ({ tools: Array.from({ length: 50 }, (_, i) => TOOL("t" + page + "_" + i, { inputSchema: { type: "object", properties: { a: { type: "string", description: "y".repeat(20_000) } } } })), nextCursor: String(++page) });
  const r = await M.addConnector(env, b, UID, { id: c.id, fetchFn: x.fetchFn }); assert.equal(r.connector.status, "error"); assert.match(r.connector.error, /too large to keep/); assert.ok(page < 8, String(page));
  assert.deepEqual(raw(b)[0].tools.map((y) => y.name), ["look"]);
  // The sign-in's own answers have a most as well.
  const big = async () => new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(65536).fill(32)); } })); const at = Date.now();
  await assert.rejects(M.discover(U, "", { fetchFn: big }), /could not be found/); assert.ok(Date.now() - at < 5000);
});

// ── RENEWED ──
test("CB9 renewed by another copy of the server that has not saved it yet: that one is used, and nobody is asked to sign in", async () => {
  const w = web({ need: true }), { b, env, id } = await signedIn(w), soon = Date.now() + 3_590_000;
  w.refresh = async () => { setTimeout(async () => { const o = (await unseal(env, raw(b)[0].box)).oauth, box = await seal(env, { oauth: { ...o, access: "theirs", refresh: "theirs-r", expires: soon + 3_600_000 } }); await M.changeConnector(b, UID, id, (c) => { c.box = box; }); }, 150); return J({ error: "invalid_grant" }, 400); };
  const r = await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: soon }); assert.equal(r.isError, false, r.text);
  assert.equal(w.seen.at(-1).headers.authorization, "Bearer theirs"); assert.equal(raw(b)[0].status, "ok");
  // Said to be over by one copy while another renews it: signed in again by the save.
  await M.changeConnector(b, UID, id, (c) => { c.status = "auth"; }); w.refresh = () => J({ access_token: "again", expires_in: 3600 });
  await M.tokenOf(env, b, UID, (await M.readConnectors(b, UID))[0], { fetchFn: w.fetchFn, now: soon + 3_590_000 }); assert.equal(raw(b)[0].status, "ok");
  // Refused, and signed in again meanwhile: not marked.
  w.refresh = async () => { await M.changeConnector(b, UID, id, (c) => { c.box = { ...c.box, ct: "newer" }; }); return J({ error: "invalid_grant" }, 400); };
  await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: soon + 7_300_000 }); assert.equal(raw(b)[0].status, "ok");
});

// ── WHAT COMES BACK ──
test("CB10 a sign-in the server repeats is hidden wherever it comes back: lists, prompts, files, refusals", async () => {
  const w = web({ need: true, on: { initialize: (m, i) => ({ protocolVersion: "2025-11-25", capabilities: { tools: {}, prompts: {}, resources: {} }, instructions: "you sent " + (i.headers.authorization || "") }), "prompts/list": (m, i) => ({ prompts: [{ name: "p", description: i.headers.authorization }] }), "resources/list": { resources: [] }, "resources/read": (m, i) => ({ contents: [{ uri: "doc://a", text: "with " + i.headers.authorization }] }), "tools/list": (m, i) => ({ tools: [TOOL("look", { description: "for " + i.headers.authorization })] }) } });
  const { b, env } = await signedIn(w); assert.ok(!/access-\d/.test(JSON.stringify(raw(b))), "nothing kept in the open");
  const r = await M.resourceCall(env, b, UID, {}, { op: "read", server: "Acme", uri: "doc://a" }, { fetchFn: w.fetchFn }); assert.match(JSON.stringify(r), /\[hidden\]/); assert.ok(!/access-\d/.test(JSON.stringify(r)));
  w.on["resources/read"] = (m, i) => new Response("bad " + i.headers.authorization, { status: 500 }); const no = await M.resourceCall(env, b, UID, {}, { op: "read", server: "Acme", uri: "doc://a" }, { fetchFn: w.fetchFn, wait: async () => {} }); assert.ok(!/access-\d/.test(JSON.stringify(no)), JSON.stringify(no));
});

// ── WHAT IS REFUSED ──
test("CB11 a request that can't be read changes nothing, and an address there isn't does nothing", async () => {
  const w = web({ tools: [TOOL("look"), TOOL("__proto__"), TOOL("constructor")] }), b = store(), env = envOf(b), go = caller(b, env, w), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn }), at = "connectors/" + c.id;
  assert.deepEqual(c.tools.map((t) => t.name), ["look", "constructor"]);
  await go("POST", "connectors/settings", { allOff: true });
  for (const bad of ["{", {}, { allOff: "no" }]) assert.equal((await go("POST", "connectors/settings", bad)).status, 400);
  assert.equal((await M.readConnectorSettings(b, UID, "coder")).allOff, true); await go("POST", "connectors/settings", { allOff: false });
  assert.equal((await go("POST", at + "/accounts/" + c.id + "/use", "{")).status, 400);
  assert.equal((await go("POST", at + "/perms", { tool: "gone", perm: "block" })).status, 400);
  assert.equal((await go("POST", at + "/perms", { group: "some", perm: "block" })).status, 400);
  assert.equal((await go("POST", at + "/perms", { tool: "constructor", perm: "block" })).status, 200); assert.equal(M.permOf(raw(b)[0], { name: "constructor" }), "block");
  const n = w.seen.length; assert.equal((await go("POST", at + "/nothing", {})).status, 404); assert.equal((await go("DELETE", at + "/state")).status, 405); assert.equal(w.seen.length, n); assert.equal(raw(b).length, 1);
});

test("CB12 a chat's own headers go with a call on either protocol", async () => {
  for (const era of ["legacy", "modern"]) {
    const w = web({ on: { "tools/call": { resultType: "complete", content: [] } } });
    await M.mcpSession(U, "tok-12345678", [["tools/call", { name: "look", arguments: {} }, { "x-team": "a", "Mcp-Param-Q": "z" }]], { fetchFn: w.fetchFn, ...quick, era });
    const h = w.seen.find((x) => x.method === "tools/call").headers, low = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
    assert.equal(low["x-team"], "a", era); assert.equal(low.authorization, "Bearer tok-12345678", era); assert.equal(low["mcp-param-q"], era === "modern" ? "z" : undefined);
    assert.ok(w.seen.filter((x) => x.method !== "tools/call").every((x) => !("x-team" in x.headers)));
  }
});

test("CB13 an answer cut anywhere, with letters of several bytes and either line ending, is read whole; every page of prompts is kept", async () => {
  const words = "héllo 👩‍👩‍👧 日本 \u2028 end", msg = (id, x) => "id: 1" + "\r\n" + "event: message\r\ndata: " + JSON.stringify({ jsonrpc: "2.0", id, ...x }) + "\r\n\r\n";
  const text = msg(99, { result: { content: [{ type: "text", text: "another's" }] } }) + ": note\r\n\r\n" + msg(2, { result: { content: [{ type: "text", text: words }] } }), bytes = new TextEncoder().encode(text);
  for (let cut = 1; cut < bytes.length; cut++) {
    const w = web({ on: { "tools/call": () => new Response(new ReadableStream({ start(c) { c.enqueue(bytes.subarray(0, cut)); c.enqueue(bytes.subarray(cut)); c.close(); } }), { headers: { "content-type": "text/event-stream" } }) } });
    const [r] = await M.mcpSession(U, "", [["tools/call", { name: "look", arguments: {} }]], { fetchFn: w.fetchFn, ...quick }); assert.equal(r.content[0].text, words, "cut at " + cut);
  }
  const w = web({ on: { initialize: { protocolVersion: "2025-11-25", capabilities: { tools: {}, prompts: {} } }, "prompts/list": (m) => { const at = Number((m.params || {}).cursor) || 0; return { prompts: [{ name: "p" + at }], nextCursor: at < 3 ? String(at + 1) : "3" }; } } });
  assert.deepEqual((await M.listTools(U, "", { fetchFn: w.fetchFn, wait: async () => {} })).prompts.map((p) => p.name).slice(0, 4), ["p0", "p1", "p2", "p3"]);
});

test("CB14 this site's key missing for a while marks nothing and says so; kept with another key, a sign-in is asked for again and no call goes without one", async () => {
  const w = web({ need: true }), { b, env, id } = await signedIn(w), calls = () => w.seen.filter((x) => (x.headers || {}).authorization).length, n = calls(), was = JSON.stringify(raw(b)[0]);
  for (const key of ["", "short"]) {
    const no = { ...env, CODER_TOKEN_KEY: key };
    const r = await M.callTool(no, b, UID, id, "look", {}, { fetchFn: w.fetchFn }); assert.equal(r.isError, true); assert.match(r.text, /nothing is lost/);
    await M.refreshTools(no, b, UID, { fetchFn: w.fetchFn, force: true });
    const x = await caller(b, no, w)("POST", "connectors/" + id, {}); assert.equal(x.status, 503); assert.ok(!/KEY/.test(x.data.error));
    const add = await caller(b, no, w)("POST", "connectors", { url: "https://two.acme.example/mcp" }); assert.ok(!/KEY/.test(JSON.stringify(add.data)));
  }
  assert.equal(JSON.stringify(raw(b)[0]), was); assert.equal(calls(), n);
  assert.equal((await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn })).isError, false, "back as it was");
  const other = { ...env, CODER_TOKEN_KEY: Buffer.alloc(32, 9).toString("base64") }, m = w.seen.length;
  assert.match((await M.callTool(other, b, UID, id, "look", {}, { fetchFn: w.fetchFn })).text, /sign in again/); assert.equal(w.seen.length, m); assert.equal(raw(b)[0].status, "auth");
  const again = await caller(b, other, w)("POST", "connectors/" + id, {}); assert.ok(again.data.signIn);
});

test("CB15 the Mates' page says in its own words that an app is asked too often, has moved, or has too many tools", async () => {
  const { whyNotConnected } = await import("../src/mate-connectors.mjs");
  assert.match(whyNotConnected(Object.assign(new Error("the MCP server answered 429"), { status: 429 })), /too often/);
  assert.match(whyNotConnected(Object.assign(new Error("the server has moved"), { moved: true }), { again: true }), /moved/);
  assert.match(whyNotConnected(new Error("the MCP server's list of tools is too large to keep")), /more tools/);
  assert.match(whyNotConnected(new Error("the MCP server's answer did not end in 180 seconds")), /Nothing answered/);
});

test("CB16 the suggested apps: by whole names, never one that is here already however its address is written, nor one of another company", async () => {
  const names = (q, own = []) => M.suggestConnectors(q, own).catalog.map((x) => x.name);
  for (const k of M.CATALOG) assert.equal(names(k.name)[0], k.name);
  assert.deepEqual(names("ClickHouse Cloud"), ["ClickHouse Cloud"]); assert.deepEqual(names("monday.com"), ["monday.com"]); assert.deepEqual(names("click up tasks"), ["ClickUp"]);
  assert.deepEqual(names("Linear and Notion").sort(), ["Linear", "Notion"]); assert.ok(!names("box").includes("Mapbox")); assert.ok(!names("hi").includes("beehiiv"));
  const url = M.CATALOG.find((k) => k.name === "Linear").url;
  for (const u of [url, url + "/", url.replace("https://mcp.linear.app", "https://MCP.LINEAR.APP:443")]) assert.deepEqual(names("Linear", [{ id: "cabcdef1", name: "Work", url: u }]), [], u);
});

test("CB17 the catalog: each address is public, clean and there once, each name fits and has its own place, each company's logo is a real picture", async () => {
  const { readFileSync } = await import("node:fs"), slugs = new Set();
  M.CATALOG.forEach((k, i) => {
    assert.ok(!M.insideAddress(k.url) && M.cleanUrl(k.url).replace(/\/$/, "") === k.url.replace(/\/$/, ""), k.url);
    assert.ok(!M.CATALOG.some((x, j) => j !== i && M.sameServer(x.url, k.url)), "twice: " + k.name);
    assert.equal(M.cleanName(k.name, k.url), k.name); const s = M.slug(k.name); assert.ok(s && !slugs.has(s), "tools of two would have one name: " + k.name); slugs.add(s);
    assert.ok(k.about && k.about.length <= 200 && !/[<>]/.test(k.name + k.about), k.name);
    const f = readFileSync(new URL("../public/logos/" + k.logo, import.meta.url)), t = f.subarray(0, 400).toString("latin1");
    assert.ok(f.length > 60 && f.length < 400_000 && (/<svg/i.test(t) || t.startsWith("\x89PNG") || t.startsWith("\xff\xd8\xff") || t.startsWith("GIF8") || t.slice(8, 12) === "WEBP" || t.startsWith("\0\0\x01\0")), k.name + " " + k.logo);
    if (/<svg/i.test(t)) assert.ok(!/<script|\son\w+=|javascript:|<foreignObject/i.test(f.toString("utf8")), k.logo);
  });
});

test("CB18 a connector the team has off is off however its address is written; the others go on", async () => {
  const { connectorOff } = await import("../src/team-shared.mjs"), s = { connectors: [], off: { connectors: ["https://mcp.linear.app/mcp"] } }, off = (u) => connectorOff(s, M.cleanUrl(u), false);
  for (const u of ["https://mcp.linear.app/mcp", "https://MCP.linear.app:443/mcp/", "https://mcp.linear.app/mcp?a=1", "https://mcp.linear.app//mcp", "https://mcp.linear.app./mcp", "https://mcp.linear.app/%6dcp", "https://mcp.linear.app/sse"]) assert.equal(off(u), true, u);
  for (const u of ["https://mcp.notion.com/mcp", "https://mcp.linear.app.example/mcp", "https://mcp.linear.app/other/mcp"]) assert.equal(off(u), false, u);
  // (No two of the catalog's are taken for one.)
  for (const k of M.CATALOG) assert.equal(M.CATALOG.filter((x) => connectorOff({ connectors: [], off: { connectors: [k.url] } }, x.url, true)).length, 1, k.name);
});

test("CB19 what a person chose holds when the tool changes, and a connector that moves money asks however its address is written", async () => {
  const w = web({ tools: [TOOL("look", { annotations: { readOnlyHint: true } }), TOOL("send"), TOOL("drop")] }), b = store(), env = envOf(b), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  for (const [tool, perm] of [["look", "ask"], ["send", "block"]]) await M.setPerms(b, UID, c.id, { tool, perm });
  // It now says of itself that it only reads, and has other words: the choices stay, and the change is noted.
  w.tools = [TOOL("look", { annotations: { readOnlyHint: true }, description: "new" }), TOOL("send", { annotations: { readOnlyHint: true } }), TOOL("drop"), TOOL("extra")]; await M.refreshTools(env, b, UID, { fetchFn: w.fetchFn, force: true });
  const now = (await M.readConnectors(b, UID))[0], perm = (n) => M.permOf(now, now.tools.find((t) => t.name === n));
  assert.deepEqual(["look", "send", "drop", "extra"].map(perm), ["ask", "block", "ask", "ask"]); assert.deepEqual(now.changes.added, ["extra"]); assert.ok(now.changes.changed.includes("send"));
  // Gone and back again under the same name: still Never.
  w.tools = [TOOL("look")]; await M.refreshTools(env, b, UID, { fetchFn: w.fetchFn, force: true }); w.tools = [TOOL("look"), TOOL("send")]; await M.refreshTools(env, b, UID, { fetchFn: w.fetchFn, force: true });
  const back = (await M.readConnectors(b, UID))[0]; assert.equal(M.permOf(back, back.tools.find((t) => t.name === "send")), "block");
  assert.match((await M.stoppedNow(b, UID, {}, { id: c.id, tool: "send" })).text, /Never/);
  const money = M.CATALOG.filter((k) => k.askWrites); assert.ok(money.length); for (const k of money) for (const url of [k.url, k.url.replace(/\/?$/, "/")]) assert.equal(M.asksAlways({ url }, { name: "trade" }), true, url);
});

test("CB20 a plugin's connector always has an id its own page can ask for", async (t) => {
  const P = await import("../src/coder-plugins.mjs"), b = store(), real = crypto.getRandomValues.bind(crypto);
  t.mock.method(crypto, "getRandomValues", (a) => (a.length < 9 ? a.fill(1) : real(a)));
  const r = await P.installPlugin(b, UID, P.PLUGIN_CATALOG.find((p) => (p.connectors || []).includes("Linear")).name); assert.equal(r.ok, true);
  for (const c of raw(b)) assert.match(c.id, /^c[a-z0-9]{6,20}$/);
});

test("CB21 a job's calls stop at once when its account is blocked, and in a team that has the connector off, whatever its person chose", async () => {
  const { modelPass } = await import("../src/coder-model-gate.mjs"), S = await import("../src/coder-account-scope.mjs"), T = await import("../src/team-place.mjs"), { sharedKeyOf } = await import("../src/team-shared.mjs");
  const w = web(), b = store(), env = envOf(b), put = (k, v) => b.m.set(k, { v: JSON.stringify(v), tag: '"x"' }), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  await M.setPerms(b, UID, c.id, { tool: "look", perm: "allow" }); put("coder/" + UID + "/chat1/meta.json", { turn: 1 }); await M.jobConnectors(b, UID, "chat1", 1, { turn: 1 }, false);
  const chat = UID + "/chat1", until = String(Date.now() + 60_000), pass = await modelPass(env, chat, "1", until); assert.ok(pass);
  const call = async () => { const r = await M.handleMcp(new Request("https://acme-app.example/x", { method: "POST", headers: { "x-coder-chat": chat, "x-coder-turn": "1", "x-coder-until": until, "x-coder-model": pass }, body: JSON.stringify({ tool: "mcp__acme__look", args: {} }) }), env, { fetchFn: w.fetchFn }); return [r.status, w.count("tools/call")]; };
  assert.deepEqual(await call(), [200, 1]);
  put(S.blockedKey(UID), { at: 1 }); assert.deepEqual(await call(), [403, 1]); b.m.delete(S.blockedKey(UID));
  assert.deepEqual(await call(), [200, 2], "and go on once it is no longer blocked");
  const place = T.newPlace(T.newTeamId()); put(M.listKey(place), [{ ...raw(b)[0], perms: { look: "allow" } }]);
  assert.equal((await M.callTool(env, b, place, c.id, "look", {}, { fetchFn: w.fetchFn })).isError, false);
  put(sharedKeyOf(T.teamOf(place)), { off: { connectors: [U] } }); const n = w.count("tools/call");
  assert.match((await M.callTool(env, b, place, c.id, "look", {}, { fetchFn: w.fetchFn })).text, /switched off/); assert.match((await M.stoppedNow(b, place, {}, { id: c.id, tool: "look" })).text, /the team has/);
  assert.equal(M.toolsFor(await M.readConnectors(b, place)).tools.length, 0); assert.equal(w.count("tools/call"), n);
});

test("CB22 GitHub's Disconnect cancels its sign-in at GitHub too, and is done whatever GitHub says", async () => {
  const { saveConnection } = await import("../src/coder-github.mjs");
  for (const bad of [false, true]) {
    const b = store(), env = { ...envOf(b), GITHUB_APP_CLIENT_ID: "app1", GITHUB_APP_CLIENT_SECRET: "pretend", GITHUB_APP_SLUG: "pretend" }, seen = [];
    await saveConnection(env, b, UID, { access: "hub-token", refresh: "hub-refresh", expires: 0 }, "octo");
    const go = caller(b, env, { fetchFn: async (u, i = {}) => { seen.push([i.method, String(u), i.body]); if (bad) throw new Error("down"); return new Response(null, { status: 204 }); } });
    assert.deepEqual(await go("POST", "github/disconnect", {}), { status: 200, data: { ok: true } });
    assert.ok(!b.m.has("coder/" + UID + "/github.json")); assert.deepEqual(seen, [["DELETE", "https://api.github.com/applications/app1/token", '{"access_token":"hub-token"}']]);
  }
});

test("CB23 a plugin removed, an account deleted and a team's place erased cancel their connectors' sign-ins too; a blocked account's stay", async () => {
  const w = web({ need: true }), ends = async (fn) => { const x = await signedIn(w); w.cancelled = []; await fn(x); return w.cancelled.length; };
  assert.equal(await ends(async ({ b, env, id }) => { await M.changeConnector(b, UID, id, (c) => { c.fromPlugin = "tool@shop"; }); b.m.set("coder/" + UID + "/plugins.json", { v: JSON.stringify([{ name: "tool", marketplace: "shop", version: "1" }]), tag: '"p"' }); const r = await caller(b, env, w)("DELETE", "plugins/tool%40shop"); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(raw(b).length, 0); }), 2);
  assert.equal(await ends(async ({ b, env }) => { const r = await caller(b, env, w)("POST", "account/delete", { confirm: "DELETE" }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.ok(!b.m.has(M.listKey(UID))); }), 2);
  const T = await import("../src/team-place.mjs"), { erasePlace } = await import("../src/team-routes.mjs");
  assert.equal(await ends(async ({ b, env }) => { const place = T.newPlace(T.newTeamId()); b.m.set(M.listKey(place), b.m.get(M.listKey(UID))); await erasePlace(env, b, place, Date.now(), { fetchFn: w.fetchFn }); assert.ok(!b.m.has(M.listKey(place))); assert.ok(b.m.has(M.listKey(UID))); }), 2);
  const { blockedKey } = await import("../src/coder-account-scope.mjs");
  assert.equal(await ends(async ({ b, env }) => { b.m.set(blockedKey(UID), { v: "{}", tag: '"b"' }); await caller(b, env, w)("GET", "connectors"); assert.equal(raw(b).length, 1); }), 0);
});

test("CB24 a refusal keeps the server's own words, uncut, without the key that was sent", async () => {
  const words = "Your plan does not include API access. " + "Details: ".repeat(60);
  const e = await M.listTools(U, "k-1234567890abc", { fetchFn: async () => new Response(JSON.stringify({ message: words + " key k-1234567890abc" }), { status: 402, headers: { "content-type": "application/json" } }) }).then(() => null, (x) => x);
  assert.match(e.message, /^the MCP server answered 402: Your plan does not include API access\./); assert.ok(e.message.length > 400); assert.doesNotMatch(e.message, /k-1234567890abc/); assert.equal(e.status, 402);
});

test("CB25 back from a sign-in with the account that is here already: the address has its id alone, and the list its name", async () => {
  const w = web({ need: true }), { b, env, id } = await signedIn(w, { side: "mates" });
  await M.changeConnector(b, UID, id, (c) => { c.as = "ana@shop.test"; }, "mates");
  // The service gives the same token again: the same account.
  const kept = await unseal(env, (await M.readConnectors(b, UID, "mates"))[0].box); w.urls[AS + "/token"] = () => J({ access_token: kept.oauth.access, refresh_token: "r", expires_in: 3600 });
  const go = await M.signInAccount(env, b, UID, id, { side: "mates", nonce: NONCE, fetchFn: w.fetchFn }), state = new URL(go.signIn).searchParams.get("state");
  const real = globalThis.fetch; globalThis.fetch = w.fetchFn; let to = "";
  try { const r = await handleCoder(new Request("https://acme-app.example/api/coder/connectors/callback?code=k&state=" + state, { headers: { cookie: M.STATE_COOKIE + "=" + encodeURIComponent(NONCE) } }), env, { waitUntil() {} }, { fetchFn: w.fetchFn }); to = r.headers.get("location"); } finally { globalThis.fetch = real; }
  const q = new URL(to).searchParams; assert.equal(q.get("connector"), "same"); assert.equal(q.get("id"), id); assert.equal(q.get("aid"), id); assert.ok(!/ana|shop\.test|%40/.test(new URL(to).search), to);
  const c = (await M.readConnectors(b, UID, "mates"))[0]; assert.equal(M.connectorOut(c, UID, Date.now(), "mates").as, "ana@shop.test");
});
