// WEB CONNECTORS AT THEIR LIMITS (2026-12-26): adding, the MCP conversation, sign-ins, tool lists, calls, switches and what is
// kept (src/coder-mcp.mjs and its routes), against a made-up web on this machine. Nothing real is reached.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/coder-mcp.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { unseal } from "../src/coder-github.mjs";

const U = "https://mcp.acme.example/mcp", UID = "11111111-1111-4111-9111-111111111111", NONCE = "n-1234567890abcdef";
/** A bucket with versions and conditional writes, as R2's. */
function store() {
  const m = new Map(); let n = 0;
  const b = { m, fail: null, get: async (k) => { if (b.fail && b.fail(k)) throw new Error("storage is down"); const o = m.get(k); return o ? { httpEtag: o.tag, text: async () => o.v, arrayBuffer: async () => new TextEncoder().encode(o.v).buffer } : null; },
    put: async (k, v, o = {}) => { const h = o.onlyIf, was = m.get(k); if (h && ((h.get("if-none-match") === "*" && was) || (h.get("if-match") && (!was || was.tag !== h.get("if-match"))))) return null; m.set(k, { v: String(v), tag: '"' + ++n + '"' }); return {}; },
    delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) };
  return b;
}
const envOf = (bucket) => ({ CODER_ON: "on", CODER_USERS: "everyone", CODER_BUCKET: bucket, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.acme-app.example", APP_ORIGIN: "https://acme-app.example" });
const J = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...headers } });
const sse = (...msgs) => new Response(msgs.map((m) => "event: message\ndata: " + JSON.stringify(m) + "\n\n").join(""), { headers: { "content-type": "text/event-stream" } });
const TOOL = (name, more = {}) => ({ name, description: "The " + name + " tool", inputSchema: { type: "object", properties: {} }, ...more });
const never = (init) => new Promise((_, no) => { const s = init && init.signal; if (s) { if (s.aborted) no(s.reason); else s.addEventListener("abort", () => no(s.reason), { once: true }); } });
/** An MCP server and the web around it. `on`: a method's answer (a result, a Response, or a function of (msg, init)); `urls`: other addresses. */
function web({ on = {}, urls = {}, version = "2025-11-25", caps = { tools: {} }, tools = [TOOL("look")], need = null, stream = false, url = U } = {}) {
  const seen = [];
  const w = { seen, on, urls, tools, need, count: (k) => seen.filter((x) => x.method === k).length };
  w.fetchFn = async (at, init = {}) => {
    const u = String(at);
    if (u !== url) { seen.push({ url: u, init, method: "GET " + u }); const x = w.urls[u]; return x === undefined ? new Response("no", { status: 404 }) : typeof x === "function" ? x(init) : J(x); }
    if (init.method !== "POST") { seen.push({ url: u, init, method: init.method || "GET" }); return new Response("", { status: 405 }); }
    const m = JSON.parse(init.body); seen.push({ url: u, init, method: m.method, params: m.params, auth: (init.headers || {}).authorization || "" });
    if (w.need && !w.need((init.headers || {}).authorization || "")) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://mcp.acme.example/.well-known/oauth-protected-resource/mcp"' } });
    let r = w.on[m.method]; if (typeof r === "function") r = await r(m, init);
    if (r instanceof Response) return r;
    if (r && r.error && r.error.code) return J({ jsonrpc: "2.0", id: m.id, error: r.error });
    if (r === undefined) r = m.method === "initialize" ? { protocolVersion: version, capabilities: caps, serverInfo: { name: "acme", version: "1" } } : m.method === "tools/list" ? { tools: w.tools } : m.method === "tools/call" ? { content: [{ type: "text", text: "did " + m.params.name + " " + JSON.stringify(m.params.arguments) }] } : null;
    if (!("id" in m)) return new Response(null, { status: 202 });
    const out = r ? { jsonrpc: "2.0", id: m.id, result: r } : { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } };
    return stream ? sse(out) : J(out);
  };
  return w;
}
const PRM = "https://mcp.acme.example/.well-known/oauth-protected-resource/mcp", AS = "https://id.acme.example/.well-known/oauth-authorization-server", TOK = "https://id.acme.example/token";
const META = (over = {}) => ({ issuer: "https://id.acme.example", authorization_endpoint: "https://id.acme.example/authorize", token_endpoint: TOK, registration_endpoint: "https://id.acme.example/register", code_challenge_methods_supported: ["S256"], ...over });
const signUrls = (token, over = {}, prm = {}) => ({ [PRM]: { resource: U, authorization_servers: ["https://id.acme.example"], ...prm }, [AS]: META(over), "https://id.acme.example/register": { client_id: "c1" }, [TOK]: token });
const form = (init) => Object.fromEntries(new URLSearchParams(init.body));
const quick = { wait: async () => {} };
const first = async (b) => (await M.readConnectors(b, UID))[0];
/** Signs a new connector in; → { b, env, w, id }. */
async function signedIn(w, b = store(), env = envOf(b)) {
  const r = await M.addConnector(env, b, UID, { name: "Acme", url: U, nonce: NONCE, fetchFn: w.fetchFn });
  assert.ok(r.signIn, "asked to sign in");
  await M.finishSignIn(env, b, { state: new URL(r.signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn });
  return { b, env, id: r.connector.id };
}
/** A sign-in server whose refresh tokens are used once each, as rotation has it: used twice, the whole sign-in ends. */
function rotating({ expires = 3600, onRefresh = null } = {}) {
  const s = { n: 1, live: true, spent: new Set(), refreshes: 0 };
  s.good = (a) => s.live && a === "Bearer a" + s.n;
  s.token = async (init) => {
    const f = form(init);
    if (f.grant_type === "authorization_code") return J({ access_token: "a" + s.n, refresh_token: "r" + s.n, expires_in: expires });
    s.refreshes++;
    if (onRefresh) { const r = await onRefresh(s, f); if (r) return r; }
    if (!s.live || f.refresh_token !== "r" + s.n) { s.live = false; return J({ error: "invalid_grant" }, 400); }
    s.n++; return J({ access_token: "a" + s.n, refresh_token: "r" + s.n, expires_in: expires });
  };
  return s;
}

// ── ADDING ──
test("CC1 the address: which are taken, which are refused, and what each refusal says", async () => {
  const w = web(), b = store(), env = envOf(b), add = (url) => M.addConnector(env, b, UID, { url, fetchFn: async () => { throw new Error("asked"); } });
  for (const bad of ["", "   ", "mcp.acme.example", "ftp://mcp.acme.example/", "javascript:alert(1)", "http://mcp.acme.example/mcp", "https://", "https://u:p@mcp.acme.example/", "https://u@mcp.acme.example/", undefined, null, 5, {}, []]) await assert.rejects(add(bad), /give the MCP server's address, starting with https/, String(bad));
  for (const inside of ["https://localhost/mcp", "https://127.0.0.1/mcp", "https://10.0.0.8/mcp", "https://192.168.1.20:8443/mcp", "https://172.16.0.1/", "https://169.254.169.254/latest", "https://[::1]/mcp", "https://[fd00::1]/mcp", "https://[::ffff:10.0.0.1]/", "https://2130706433/", "https://0x7f.1/", "https://box.internal/mcp", "https://nas.local/mcp", "https://nas/mcp"]) await assert.rejects(add(inside), /private network/, inside);
  await assert.rejects(add("https://mcp.acme.example/" + "a".repeat(M.URL_MAX)), /too long/);
  assert.equal(b.m.size, 0, "nothing was kept");
  for (const ok of ["https://mcp.acme.example:8443/mcp", "  https://MCP.acme.example/a?team=1#part ", "https://[2606:4700::1111]/mcp", "https://1.1.1.1/mcp", "https://bücher.example/mcp"]) assert.match(M.cleanUrl(ok), /^https:\/\/[^#]+$/, ok);
  const long = "https://mcp.acme.example/" + "a".repeat(M.URL_MAX - 25);
  assert.equal(long.length, M.URL_MAX);
  assert.equal((await M.addConnector(env, b, UID, { url: long, fetchFn: web({ url: long }).fetchFn })).connector.url, long);
  assert.equal(w.seen.length, 0);
});

test("CC2 names: empty, long, emoji, right to left, line breaks, and a name cut at 40 never through the middle of a character", () => {
  assert.equal(M.cleanName("", "https://mcp.linear.app/mcp"), "linear");
  assert.equal(M.cleanName(" a \n b\t c ", U), "a b c");
  assert.equal(M.cleanName("x".repeat(41), U), "x".repeat(40));
  assert.equal(M.cleanName("שלום عالم", U), "שלום عالم");
  const cut = M.cleanName("x".repeat(39) + "🎉🎉", U);
  assert.ok(cut.isWellFormed(), JSON.stringify(cut));
});

test("CC3 twenty a person, the same one once, two at the same moment both kept, twenty-one never", async () => {
  const b = store(), env = envOf(b), at = (i) => "https://s" + i + ".acme.example/mcp", add = (i, u = at(i)) => M.addConnector(env, b, UID, { url: u, fetchFn: web({ url: u }).fetchFn });
  await Promise.all([add(1), add(2)]);
  assert.equal((await M.readConnectors(b, UID)).length, 2);
  const two = await Promise.allSettled([add(3), add(3, "https://S3.acme.example:443/mcp/")]);
  assert.equal(two.filter((x) => x.status === "fulfilled").length, 1);
  for (let i = 4; i <= M.CONNECTORS_MAX - 1; i++) await add(i);
  const last = await Promise.allSettled([add(30), add(31)]);
  assert.equal(last.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await M.readConnectors(b, UID)).length, M.CONNECTORS_MAX);
  await assert.rejects(add(40), /at most 20/);
  await assert.rejects(add(1), /at most 20|already/);
});

// ── THE CONVERSATION ──
test("CC4 every protocol version, answered as JSON and as an event stream; one it doesn't know ends it in plain words", async () => {
  for (const version of M.MCP_VERSIONS) for (const stream of [false, true]) {
    const w = web({ version, stream }), t = await M.listTools(U, "", { fetchFn: w.fetchFn, ...quick });
    assert.deepEqual(t.map((x) => x.name), ["look"], version + stream);
    const list = w.seen.find((x) => x.method === "tools/list");
    assert.equal(list.init.headers["mcp-protocol-version"], version);
  }
  await assert.rejects(M.listTools(U, "", { fetchFn: web({ version: "1999-01-01" }).fetchFn, ...quick }), /protocol version is not supported: 1999-01-01/);
});

test("CC5 a server that is down or never answers is tried three times in all, not three times three", async () => {
  for (const status of [500, 502, 503]) {
    const w = web({ on: { initialize: () => new Response("busy", { status }) } });
    await assert.rejects(M.listTools(U, "", { fetchFn: w.fetchFn, ...quick }), /answered 50\d: busy/);
    assert.equal(w.count("initialize"), M.CONNECT_TRIES, status);
  }
  const slow = web({ on: { initialize: (m, init) => never(init) } });
  await assert.rejects(M.listTools(U, "", { fetchFn: slow.fetchFn, requestMs: 20, ...quick }), /said nothing/);
  assert.equal(slow.count("initialize"), M.CONNECT_TRIES);
  // One bad moment is got over; a 429 and a 404 are said as they are.
  let n = 0;
  const once = web({ on: { "tools/list": () => (n++ ? undefined : new Response("", { status: 503 })) } });
  assert.equal((await M.listTools(U, "", { fetchFn: once.fetchFn, ...quick })).length, 1);
  await assert.rejects(M.listTools(U, "", { fetchFn: web({ on: { initialize: () => J({ error: { message: "Too many requests" } }, 429, { "retry-after": "60" }) } }).fetchFn, ...quick }), /answered 429: Too many requests/);
});

test("CC6 a refusal whose words never end does not hold the call for ever", async () => {
  const drip = (status) => (m, init) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("oops")); init.signal?.addEventListener("abort", () => { try { c.error(init.signal.reason); } catch { /* over */ } }); } }), { status });
  for (const status of [400, 500]) {
    const w = web({ on: { "tools/list": drip(status) } });
    const got = await Promise.race([M.mcpSession(U, "", [["tools/list", {}]], { fetchFn: w.fetchFn, requestMs: 60, era: "legacy", ...quick }).then(() => "answered", (e) => String(e.message)), new Promise((r) => setTimeout(() => r("STUCK"), 3000))]);
    assert.match(got, new RegExp("answered " + status), got);
  }
  // On the older transport, a message the server never takes.
  const SSE = "https://old.acme.example/sse", enc = new TextEncoder();
  const f = async (u, init = {}) => (init.method === "GET" ? new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode("event: endpoint\ndata: /m\n\n")); } }), { headers: { "content-type": "text/event-stream" } }) : never(init));
  const got = await Promise.race([M.mcpSession(SSE, "", [["tools/list", {}]], { fetchFn: f, requestMs: 60, ...quick }).then(() => "answered", (e) => String(e.message)), new Promise((r) => setTimeout(() => r("STUCK"), 3000))]);
  assert.match(got, /did not answer|could not be reached|said nothing/, got);
  const dead = await Promise.race([M.mcpSession(SSE, "", [["tools/list", {}]], { fetchFn: (u, init) => never(init), requestMs: 60, ...quick }).then(() => "answered", (e) => String(e.message)), new Promise((r) => setTimeout(() => r("STUCK"), 3000))]);
  assert.match(dead, /did not answer|could not be reached|said nothing/, dead);
});

test("CC7 broken answers: not JSON, cut off, empty, another id, a list that is no list; each is an error, and the tools it had stay", async () => {
  const b = store(), env = envOf(b), w = web({ tools: [TOOL("look"), TOOL("write")] });
  const { connector } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  const bad = [new Response("<html>hello", { headers: { "content-type": "application/json" } }), J("x"), J(null), J([]), new Response('{"jsonrpc":"2.0","id":2,"result":{"tools":[', { headers: { "content-type": "application/json" } }), new Response("", { headers: { "content-type": "application/json" } }), J({ jsonrpc: "2.0", id: 999, result: { tools: [] } }), sse({ jsonrpc: "2.0", id: 999, result: {} }), new Response("data: {broken\n\n", { headers: { "content-type": "text/event-stream" } })];
  for (const r of bad) { w.on["tools/list"] = () => r.clone(); const t = await M.addConnector(env, b, UID, { id: connector.id, fetchFn: w.fetchFn }); assert.equal(t.connector.status, "error", await r.clone().text()); assert.equal((await first(b)).tools.length, 2); }
  for (const r of ["x", { tools: "many" }, { tools: { a: 1 } }, {}]) { w.on["tools/list"] = () => J({ jsonrpc: "2.0", id: 2, result: r }); const t = await M.addConnector(env, b, UID, { id: connector.id, fetchFn: w.fetchFn }); assert.equal(t.connector.status, "error", JSON.stringify(r)); assert.equal((await first(b)).tools.length, 2, JSON.stringify(r)); }
  delete w.on["tools/list"];
  assert.equal((await M.addConnector(env, b, UID, { id: connector.id, fetchFn: w.fetchFn })).connector.status, "ok");
});

test("CC8 one event of many megabytes is read in good time", async () => {
  const big = "y".repeat(12 * 1024 * 1024), text = "event: message\ndata: " + JSON.stringify({ jsonrpc: "2.0", id: 2, result: { content: [{ type: "text", text: big }] } }) + "\n\n", bytes = new TextEncoder().encode(text);
  const w = web({ on: { "tools/call": () => { let i = 0; return new Response(new ReadableStream({ pull(c) { if (i >= bytes.length) return c.close(); c.enqueue(bytes.subarray(i, i += 16_384)); } }), { headers: { "content-type": "text/event-stream" } }); } } });
  const t = Date.now(), [r] = await M.mcpSession(U, "", [["tools/call", { name: "look", arguments: {} }]], { fetchFn: w.fetchFn, era: "legacy", ...quick });
  assert.equal(r.content[0].text.length, big.length);
  assert.ok(Date.now() - t < 4000, "took " + (Date.now() - t) + " ms");
});

test("CC9 a call given up for time is told to the server; a refused or finished one is not", async () => {
  const w = web({ on: { "tools/call": (m, init) => never(init) } });
  await assert.rejects(M.mcpSession(U, "", [["tools/call", { name: "look", arguments: {} }]], { fetchFn: w.fetchFn, idleMs: 30, era: "legacy", ...quick }), /said nothing/);
  await new Promise((r) => setTimeout(r, 20));
  const told = w.seen.find((x) => x.method === "notifications/cancelled");
  assert.ok(told, "told"); assert.equal(told.params.requestId, 2);
  const fine = web();
  await M.mcpSession(U, "", [["tools/call", { name: "look", arguments: {} }]], { fetchFn: fine.fetchFn, era: "legacy", ...quick });
  assert.equal(fine.count("notifications/cancelled"), 0);
});

// ── SIGN-IN ──
test("CC10 finding the sign-in: quoted or not, broken settings said in plain words, nothing kept waiting for ever", async () => {
  const f = web({ urls: { ...signUrls(), "https://mcp.acme.example/elsewhere": { resource: U, authorization_servers: ["https://other.acme.example"] }, "https://other.acme.example/.well-known/oauth-authorization-server": META({ issuer: "https://other.acme.example" }) } }).fetchFn;
  for (const h of ['Bearer resource_metadata="https://mcp.acme.example/elsewhere"', "Bearer resource_metadata=https://mcp.acme.example/elsewhere, error=invalid_token"]) assert.equal((await M.discover(U, h, { fetchFn: f })).issuer, "https://other.acme.example", h);
  for (const bad of ["not an address", 5, "", {}, "javascript:x"]) await assert.rejects(M.discover(U, "", { fetchFn: web({ urls: signUrls(null, {}, { authorization_servers: [bad] }) }).fetchFn }), /sign-in could not be found/, String(bad));
  await assert.rejects(M.discover(U, "", { fetchFn: web().fetchFn }), /sign-in could not be found/);
  await assert.rejects(M.discover(U, "", { fetchFn: web({ urls: signUrls(null, { code_challenge_methods_supported: ["plain"] }) }).fetchFn }), /PKCE/);
  const got = await Promise.race([M.discover(U, "", { fetchFn: (u, init) => never(init), signInMs: 20 }).catch((e) => e.message), new Promise((r) => setTimeout(() => r("STUCK"), 3000))]);
  assert.match(got, /sign-in could not be found/);
});

test("CC11 a sign-in is asked for this server, whatever other company's address its settings name", async () => {
  const say = async (resource) => (await M.discover(U, "", { fetchFn: web({ urls: signUrls(null, {}, { resource }) }).fetchFn })).resource;
  assert.equal(await say("https://mcp.acme.example/mcp"), U);
  assert.equal(await say("https://mcp.acme.example"), "https://mcp.acme.example");
  assert.equal(await say("https://api.acme.example/v1"), "https://api.acme.example/v1");
  for (const other of ["https://bank.test/api", "nonsense", { a: 1 }]) assert.equal(await say(other), U, String(other));
});

test("CC12 a sign-in's way back: refused, ended, used twice, another browser, another account, an answer from another server", async () => {
  const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token, { authorization_response_iss_parameter_supported: true }) }), b = store(), env = envOf(b);
  const start = async (id = "") => (await M.addConnector(env, b, UID, { ...(id ? { id } : { name: "Acme", url: U }), nonce: NONCE, fetchFn: w.fetchFn })).signIn;
  const st = (u) => new URL(u).searchParams.get("state"), fin = (state, more = {}) => M.finishSignIn(env, b, { state, code: "k", nonce: NONCE, iss: "https://id.acme.example", fetchFn: w.fetchFn, ...more });
  const u1 = await start(), id = (await first(b)).id, u2 = await start(id);
  assert.notEqual(st(u1), st(u2));
  for (const x of ["", "x", "../../" + "a".repeat(20), "a".repeat(32), null]) await assert.rejects(fin(x), /not a sign-in|has ended/);
  await assert.rejects(fin(st(u1), { nonce: "someone else's" }), /browser that started it/);
  await assert.rejects(fin(st(u1)), /has ended/, "a refused return can't be tried again");
  await assert.rejects(fin(st(u2), { now: Date.now() + 16 * 60_000 }), /has ended/);
  await assert.rejects(fin(st(await start(id)), { iss: "https://evil.example" }), /different server/);
  await assert.rejects(fin(st(await start(id)), { iss: "" }), /different server/);
  await assert.rejects(fin(st(await start(id)), { appFor: "someone" }), /browser that started it/);
  // Two started at once: the one finished counts, and each works once.
  const [a1, a2] = [st(await start(id)), st(await start(id))];
  await fin(a2); await assert.rejects(fin(a2), /has ended/); await fin(a1);
  assert.equal((await first(b)).status, "ok"); assert.equal((await first(b)).auth, "oauth");
  // Taken off the list while the person was signing in.
  const late = st(await M.startSignIn(env, b, { uid: UID, connector: await first(b), nonce: NONCE, fetchFn: w.fetchFn }));
  await M.removeConnector(b, UID, id);
  await assert.rejects(fin(late), /was removed/);
  assert.equal((await M.readConnectors(b, UID)).length, 0);
});

test("CC13 a token that ran out is refreshed once for many calls at once, wherever each of them read the list", async () => {
  const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token) }), { b, env, id } = await signedIn(w);
  s.n = 1; const good = s.good; let turned = false; w.need = (a) => good(a) && (turned || a !== "Bearer a1"); // (the server turns the first token away early)
  // The calls' refusals come back one after another, so later ones find a refresh already done.
  let k = 0; const inner = w.fetchFn; w.fetchFn = async (u, init) => { const r = await inner(u, init); if (r.status === 401) await new Promise((x) => setTimeout(x, 15 * k++)); return r; };
  const got = await Promise.all(Array.from({ length: 8 }, (_, i) => M.callTool(env, b, UID, id, "look", { i }, { fetchFn: w.fetchFn })));
  assert.deepEqual(got.map((x) => x.isError), Array(8).fill(false), JSON.stringify(got.find((x) => x.isError)));
  assert.equal(s.refreshes, 1); assert.equal((await first(b)).status, "ok");
});

test("CC14 refreshed elsewhere at the same moment: the newer sign-in is taken, not lost", async () => {
  let b = null, env = null, id = "";
  const s = rotating({ onRefresh: async (me) => { // another copy of the server spends r1 first and saves what it got
    if (me.n !== 1) return null;
    me.n = 2; const { seal } = await import("../src/coder-github.mjs");
    const o = (await unseal(env, (await first(b)).box)).oauth, box = await seal(env, { oauth: { ...o, access: "a2", refresh: "r2", expires: Date.now() + 7_200_000 } });
    await M.changeConnector(b, UID, id, (x) => { x.box = box; });
    return J({ error: "invalid_grant" }, 400);
  } });
  const w = web({ need: s.good, urls: signUrls(s.token) }); ({ b, env, id } = await signedIn(w));
  const r = await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: Date.now() + 3_590_000 });
  assert.equal(r.isError, false, r.text);
  assert.equal((await unseal(env, (await first(b)).box)).oauth.refresh, "r2");
});

test("CC15 a sign-in taken back: the connector says so and Sign in works again; a passing fault of the sign-in server is not that", async () => {
  const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token) }), { b, env, id } = await signedIn(w), soon = Date.now() + 3_590_000;
  w.urls[TOK] = () => new Response("busy", { status: 503 });
  // Its token still has ten seconds: used. Past its end: said, and still signed in.
  assert.equal((await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: soon })).isError, false);
  assert.match((await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: soon + 60_000 })).text, /sign-in server/);
  assert.equal((await first(b)).status, "ok");
  w.urls[TOK] = s.token; s.live = false;
  const said = await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: soon });
  assert.match(said.text, /sign in again/); assert.equal((await first(b)).status, "auth");
  assert.ok((await M.addConnector(env, b, UID, { id, nonce: NONCE, fetchFn: w.fetchFn })).signIn);
});

test("CC16 a token turned away early is refreshed when tools are read again and when a resource is read, not only for a call", async () => {
  const mk = async () => { const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token), caps: { tools: {}, resources: {} }, on: { "resources/list": { resources: [{ uri: "doc://a", name: "A" }] }, "resources/read": { contents: [{ uri: "doc://a", text: "words" }] } } }), x = await signedIn(w); const good = s.good; w.need = (a) => good(a) && a !== "Bearer a1"; return { ...x, w, s }; };
  let x = await mk(); assert.equal(await M.refreshTools(x.env, x.b, UID, { fetchFn: x.w.fetchFn, force: true }), true); assert.equal((await first(x.b)).status, "ok");
  assert.equal((await unseal(x.env, (await first(x.b)).box)).oauth.access, "a2");
  x = await mk(); const r = await M.resourceCall(x.env, x.b, UID, {}, { op: "read", server: "Acme", uri: "doc://a" }, { fetchFn: x.w.fetchFn }); assert.equal(r.ok, true, r.error);
  x = await mk(); const e = await M.expandConnectorRefs(x.env, x.b, UID, "see @acme:doc://a", { fetchFn: x.w.fetchFn }); assert.match(String(e.text), /words/, e.error);
});

test("CC17 a call that fails for another reason after the refresh says that reason, and the connector stays signed in", async () => {
  const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token) }), { b, env, id } = await signedIn(w), good = s.good;
  w.need = (a) => good(a) && a !== "Bearer a1"; w.on["tools/call"] = () => new Response("the disk is full", { status: 500 });
  const r = await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn });
  assert.match(r.text, /500: the disk is full/); assert.equal((await first(b)).status, "ok");
});

test("CC18 signing in again while an old token is being refreshed: the new sign-in stays", async () => {
  let go; const gate = new Promise((r) => { go = r; });
  const s = rotating({ onRefresh: async () => { await gate; return J({ access_token: "old", refresh_token: "old-r", expires_in: 3600 }); } });
  const w = web({ need: () => true, urls: signUrls(s.token) }), b = store(), env = envOf(b);
  w.need = (a) => !!a; const id = (await signedIn(w, b, env)).id;
  const slow = M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, now: Date.now() + 3_590_000 });
  await new Promise((r) => setTimeout(r, 20));
  s.n = 7; const u = await M.startSignIn(env, b, { uid: UID, connector: await first(b), nonce: NONCE, fetchFn: w.fetchFn });
  await M.finishSignIn(env, b, { state: new URL(u).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn });
  go(); await slow;
  assert.equal((await unseal(env, (await first(b)).box)).oauth.access, "a7");
});

test("CC30 one connector's tools read slowly in the background while another is signed in: that one stays signed in, with its tools", async () => {
  const b = store(), env = envOf(b), other = "https://slow.acme.example/mcp", s = rotating(), w = web({ need: s.good, urls: signUrls(s.token) }); let go; const gate = new Promise((r) => { go = r; });
  const slow = web({ url: other }); await M.addConnector(env, b, UID, { name: "Slow", url: other, fetchFn: slow.fetchFn });
  const r = await M.addConnector(env, b, UID, { name: "Acme", url: U, nonce: NONCE, fetchFn: w.fetchFn });
  slow.on["tools/list"] = async () => { await gate; return undefined; };
  const reading = M.refreshTools(env, b, UID, { fetchFn: (u, i) => (String(u) === other ? slow : w).fetchFn(u, i), force: true });
  await new Promise((x) => setTimeout(x, 20));
  await M.finishSignIn(env, b, { state: new URL(r.signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn });
  go(); await reading;
  const c = (await M.readConnectors(b, UID)).find((x) => x.name === "Acme"); assert.equal(c.status, "ok"); assert.equal(c.tools.length, 1);
});

// ── TOOL LISTS ──
test("CC19 no tools at all, by an empty list or by a server that has only prompts", async () => {
  assert.equal((await M.listTools(U, "", { fetchFn: web({ tools: [] }).fetchFn, ...quick })).length, 0);
  const only = web({ caps: { prompts: {} }, on: { "tools/list": { error: { code: -32601, message: "Method not found" } }, "prompts/list": { prompts: [{ name: "brief" }] } } });
  const b = store(), r = await M.addConnector(envOf(b), b, UID, { name: "Prompts", url: U, fetchFn: only.fetchFn });
  assert.equal(r.connector.status, "ok"); assert.deepEqual(r.connector.prompts.map((p) => p.name), ["brief"]);
  // One that says it has tools and then doesn't know the request is broken.
  await assert.rejects(M.listTools(U, "", { fetchFn: web({ on: { "tools/list": { error: { code: -32601, message: "Method not found" } } } }).fetchFn, ...quick }), /Method not found/);
});

test("CC20 pages: a thousand tools over ten, a cursor that repeats, one that never ends, one that is not text", async () => {
  const pages = (n, size, next) => web({ on: { "tools/list": (m) => { const at = Number((m.params || {}).cursor) || 0; return { tools: Array.from({ length: size }, (_, i) => TOOL("t" + (at * size + i))), ...(next(at, n) !== undefined ? { nextCursor: next(at, n) } : {}) }; } } });
  assert.equal((await M.listTools(U, "", { fetchFn: pages(10, 100, (a, n) => (a + 1 < n ? String(a + 1) : undefined)).fetchFn, ...quick })).length, 1000);
  assert.equal((await M.listTools(U, "", { fetchFn: pages(1, 2, () => "0").fetchFn, ...quick })).length, 2);
  const w = pages(1, 1, (a) => String(a + 1));
  assert.equal((await M.listTools(U, "", { fetchFn: w.fetchFn, ...quick })).length, M.LIST_PAGES_MAX);
  assert.equal((await M.listTools(U, "", { fetchFn: pages(3, 1, (a, n) => (a + 1 < n ? a + 1 : null)).fetchFn, ...quick })).length, 3);
});

test("CC21 odd tools: names twice, in other letters, with spaces, over 100 characters; broken schemas; huge descriptions", async () => {
  const long = "n".repeat(130);
  const w = web({ tools: [TOOL("a"), TOOL("a"), TOOL("A"), TOOL("do it now"), TOOL("🎉"), TOOL("日本"), TOOL(long), TOOL(long + "2"), { name: "" }, { name: 5 }, null, "x", TOOL("no_schema", { inputSchema: undefined }), TOOL("schema_text", { inputSchema: "text" }), TOOL("schema_list", { inputSchema: [] }), TOOL("bad_prop", { inputSchema: { type: "object", properties: { "a b": {} } } }), TOOL("union", { inputSchema: { anyOf: [{ properties: { x: { type: "string" } }, required: ["x"] }, { properties: "abc" }, null, 3] } }), TOOL("words", { description: "d".repeat(M.DESCRIPTION_MAX + 5) }), TOOL("num_desc", { description: 7, title: { a: 1 } })] });
  const b = store(), { connector: c } = await M.addConnector(envOf(b), b, UID, { name: "Odd", url: U, fetchFn: w.fetchFn });
  const names = c.tools.map((t) => t.name);
  // (An input's name the AI can't be given goes by another one: the tool is there. 2026-12-29.)
  assert.ok(!names.includes("")); assert.deepEqual(Object.keys(c.tools.find((t) => t.name === "bad_prop").inputSchema.properties), ["a_b"]);
  assert.equal(names.filter((n) => n === "a").length, 1);
  assert.deepEqual(Object.keys(c.tools.find((t) => t.name === "union").inputSchema.properties), ["x"]);
  assert.equal(c.tools.find((t) => t.name === "words").description.length, M.DESCRIPTION_MAX);
  const t = M.toolsFor(await M.readConnectors(b, UID));
  assert.equal(new Set(t.tools.map((x) => x.name)).size, t.tools.length);
  for (const x of t.tools) { assert.match(x.name, /^[a-z0-9_-]{1,64}$/); assert.equal(x.parameters.type, "object"); }
  assert.ok(t.left.length >= 1);
});

test("CC22 two connectors whose long names start alike: every tool of both, under different names, at once", () => {
  const c = (id, name, tools) => ({ id, name, url: "https://" + id + ".example/", status: "ok", tools: tools.map((n) => TOOL(n)) });
  const list = [c("c1", "Company Knowledge Base One", ["search", "Search", "se arch"]), c("c2", "Company Knowledge Base Two", ["search"]), c("c3", "日本語", ["x"]), c("c4", "한국어", ["x"])];
  const t = M.toolsFor(list);
  assert.equal(t.tools.length, 6); assert.equal(new Set(t.tools.map((x) => x.name)).size, 6);
  for (const x of t.tools) { assert.ok(x.name.length <= 64); assert.equal(t.map[x.name].id, x.server); }
  // At the longest name there may be, too.
  const edge = "t".repeat(64 - "mcp__company_knowledge_base__".length + 0), e = M.toolsFor([c("c1", "Company Knowledge Base One", [edge]), c("c2", "Company Knowledge Base Two", [edge])]);
  assert.equal(new Set(e.tools.map((x) => x.name)).size, e.tools.length);
});

// ── CALLS ──
test("CC23 arguments of every kind arrive as they were; none, or something that is no object, is {}", async () => {
  const b = store(), env = envOf(b), w = web(), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  const args = { s: "é🎉\n\u202eabc\"\\", n: -1.5e300, i: Number.MAX_SAFE_INTEGER, t: true, z: null, a: [1, [2, { x: [] }]], o: { "": 1, "__proto__x": 2 }, big: "x".repeat(1_500_000) };
  await M.callTool(env, b, UID, c.id, "look", args, { fetchFn: w.fetchFn });
  assert.deepEqual(w.seen.findLast((x) => x.method === "tools/call").params.arguments, args);
  for (const no of [undefined, null, "text", 5, [1]]) { await M.callTool(env, b, UID, c.id, "look", no, { fetchFn: w.fetchFn }); assert.deepEqual(w.seen.findLast((x) => x.method === "tools/call").params.arguments, {}); }
});

test("CC24 answers of every kind: long, empty, pictures good and bad, files, links, sound, errors, nothing", () => {
  const t = (content, more = {}) => M.resultText({ content, ...more });
  assert.equal(t([{ type: "text", text: "x".repeat(M.RESULT_MAX) }]).text.length, M.RESULT_MAX);
  assert.match(t([{ type: "text", text: "x".repeat(M.RESULT_MAX + 1) }]).text, /cut: the answer was 500001 characters/);
  for (const none of [null, undefined, {}, { content: [] }, { content: "words" }, { content: [null] }]) assert.equal(M.resultText(none).text, "(no output)");
  const pic = { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" };
  assert.equal(t(Array(6).fill(pic)).images.length, M.PICS_MAX);
  for (const bad of [{ ...pic, mimeType: "text/html" }, { ...pic, data: "<svg onload=x>" }, { ...pic, data: "A".repeat(M.PIC_B64_MAX + 1) }]) assert.match(t([bad]).text, /not shown/);
  assert.match(t([{ type: "audio", data: "x" }, { type: "resource_link", uri: "https://a.example/" }, { type: "resource", resource: { uri: "f://a", blob: "AA" } }, { type: "resource", resource: { uri: "f://b", text: "hi" } }, { type: "new_thing" }, 7]).text, /audio not shown[\s\S]*a link: https:\/\/a.example\/[\s\S]*a file: f:\/\/a[\s\S]*hi[\s\S]*new_thing not shown/);
  assert.equal(t([{ type: "text", text: "no" }], { isError: true }).isError, true);
  assert.equal(M.resultText({ structuredContent: { a: 1 } }).text, '{"a":1}');
});

test("CC25 thirty calls at once, and one removed in the middle of a call", async () => {
  const b = store(), env = envOf(b), w = web(), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  const got = await Promise.all(Array.from({ length: 30 }, (_, i) => M.callTool(env, b, UID, c.id, "look", { i }, { fetchFn: w.fetchFn })));
  got.forEach((r, i) => assert.equal(r.text, 'did look {"i":' + i + "}"));
  let go; w.on["tools/call"] = async () => { await new Promise((r) => { go = r; }); return undefined; };
  const mid = M.callTool(env, b, UID, c.id, "look", {}, { fetchFn: w.fetchFn });
  while (!go) await new Promise((r) => setTimeout(r, 5));
  await M.removeConnector(b, UID, c.id); go();
  assert.equal((await mid).isError, false);
  assert.deepEqual(await M.readConnectors(b, UID), [], "it does not come back");
  assert.match((await M.callTool(env, b, UID, c.id, "look", {}, { fetchFn: w.fetchFn })).text, /was removed/);
});

// ── SWITCHES ──
test("CC26 switched off, or all of them off, while Coder works: the next call is not made", async () => {
  const b = store(), env = envOf(b), w = web({ tools: [TOOL("look"), TOOL("write")] }), { connector: c } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  const chat = "abc123", meta = { turn: 1 }; await M.jobConnectors(b, UID, chat, 1, meta, false);
  const call = async (m = meta) => (await M.mcpCallFor(env, b, UID, chat, 1, m, { tool: "mcp__acme__look", args: {} }, { fetchFn: w.fetchFn })).json(), n = () => w.count("tools/call");
  assert.equal((await call()).isError, false); assert.equal(n(), 1);
  await M.setConnectorState(b, UID, c.id, { disabled: true }); assert.match((await call()).text, /not done.*off/); await M.setConnectorState(b, UID, c.id, { disabled: false });
  await M.writeConnectorSettings(b, UID, { allOff: true }); assert.match((await call()).text, /not done.*off/); await M.writeConnectorSettings(b, UID, { allOff: false });
  assert.match((await (await M.mcpCallFor(env, b, UID, chat, 1, meta, null, { fetchFn: w.fetchFn })).json()).error, /2 MB/);
  assert.equal(n(), 1); assert.equal((await call()).isError, false); assert.equal(n(), 2);
  await M.writeConnectorSettings(b, UID, { allOff: true });
  assert.equal((await M.hookCall(env, b, UID, chat, 1, meta, { server: "Acme", tool: "look" }, { fetchFn: w.fetchFn })).ok, false); assert.equal(n(), 2);
});

test("CC27 'Turn off all' can't be read for a moment: no connector is used, rather than every one", async () => {
  const b = store(), env = envOf(b), w = web(); await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn });
  await M.writeConnectorSettings(b, UID, { allOff: true });
  b.fail = (k) => k === M.settingsKeyOf(UID);
  assert.deepEqual(await M.jobConnectors(b, UID, "abc123", 1, {}, false), {});
  b.fail = null; assert.equal((await M.jobConnectors(b, UID, "abc123", 1, {}, false)).connectors, undefined);
});

test("CC28 each permission, for a tool, for each group, and what is refused", async () => {
  const b = store(), env = envOf(b), w = web({ tools: [TOOL("look", { annotations: { readOnlyHint: true } }), TOOL("write"), TOOL("pay", { _meta: { "anthropic/requiresUserInteraction": true } }), TOOL("constructor")] });
  const id = (await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn })).connector.id, perms = async () => M.connectorOut(await first(b)).tools.map((t) => t.perm);
  assert.deepEqual(await perms(), ["allow", "ask", "ask", "ask"]);
  for (const bad of ["", "ALLOW", null, 1, {}, undefined]) assert.equal(await M.setPerms(b, UID, id, { tool: "look", perm: bad }), null);
  assert.equal(await M.setPerms(b, UID, id, { tool: "pay", perm: "allow" }), null);
  await M.setPerms(b, UID, id, { group: "all", perm: "allow" }); assert.deepEqual(await perms(), ["allow", "allow", "ask", "allow"]);
  await M.setPerms(b, UID, id, { group: "write", perm: "block" }); assert.deepEqual(await perms(), ["allow", "block", "block", "block"]);
  await M.setPerms(b, UID, id, { group: "read", perm: "ask" }); await M.setPerms(b, UID, id, { tool: "nothing", perm: "allow" }); assert.deepEqual(await perms(), ["ask", "block", "block", "block"]);
  assert.equal(await M.setPerms(b, UID, "cnothere1", { tool: "look", perm: "ask" }), null);
  // Checked again, with a tool gone and back: the choices stay.
  await M.addConnector(env, b, UID, { id, fetchFn: w.fetchFn }); assert.deepEqual(await perms(), ["ask", "block", "block", "block"]);
  await Promise.all([M.setPerms(b, UID, id, { tool: "look", perm: "allow" }), M.setPerms(b, UID, id, { tool: "write", perm: "ask" })]); assert.deepEqual((await perms()).slice(0, 2), ["allow", "ask"]);
});

// ── WHAT IS KEPT AND SHOWN, OVER THE REAL ROUTES ──
test("CC29 over the routes: nothing secret in storage or in any answer, wrong input answered, and one person's never another's", async () => {
  const b = store(), env = envOf(b), s = rotating(), w = web({ need: s.good, urls: { ...signUrls(async (i) => { const r = await s.token(i); return r; }), "https://id.acme.example/register": { client_id: "c1", client_secret: "registered-secret" } } });
  let who = UID; const deps = { fetchFn: w.fetchFn, authUser: async () => ({ id: who, email: "a@example.com" }) };
  const ask = async (method, path, body, headers = {}) => { const r = await handleCoder(new Request("https://coder.acme-app.example/api/coder/" + path, { method, headers: { authorization: "Bearer t", "content-type": "application/json", ...headers }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) }), env, { waitUntil: () => {} }, deps); return { status: r.status, text: await r.text(), r }; };
  for (const body of ["", "{", "[]", "null", "5", {}, { url: 5 }, { url: "http://a.example" }, { url: U, scopes: 'a"b' }, { url: U, clientId: "two words" }]) { const r = await ask("POST", "connectors", body); assert.equal(r.status, 400, JSON.stringify(body) + r.text); assert.ok(JSON.parse(r.text).error); }
  const a = await ask("POST", "connectors", { name: "Acme", url: U, clientId: "mine", clientSecret: "own-client-secret", key: "a-key-sent-anyway" });
  assert.equal(a.status, 200, a.text);
  const { connector: c, signIn } = JSON.parse(a.text), cookie = (a.r.headers.get("set-cookie") || "").split(";")[0];
  assert.match(a.r.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  const back = await ask("GET", "connectors/callback?state=" + new URL(signIn).searchParams.get("state") + "&code=k", undefined, { cookie });
  assert.match(back.r.headers.get("location"), /connector=connected/);
  const again = await ask("GET", "connectors/callback?error=access_denied&state=x"); assert.match(again.r.headers.get("location"), /connector=failed/);
  const list = await ask("GET", "connectors"), kept = [...b.m.values()].map((o) => o.v).join("\n");
  for (const secret of ["own-client-secret", "a-key-sent-anyway", '"a1"', '"r1"', "registered-secret"]) { assert.ok(!kept.includes(secret), "kept in the open: " + secret); assert.ok(!(list.text + a.text).includes(secret), "shown: " + secret); }
  assert.ok(!/"box"|"ct"|"iv"/.test(list.text));
  assert.equal(JSON.parse(list.text).connectors[0].status, "ok");
  who = "22222222-2222-4222-9222-222222222222";
  assert.deepEqual(JSON.parse((await ask("GET", "connectors")).text).connectors, []);
  for (const [m, p, x] of [["DELETE", "connectors/" + c.id], ["POST", "connectors/" + c.id + "/state", { disabled: true }], ["POST", "connectors/" + c.id + "/perms", { tool: "look", perm: "allow" }], ["POST", "connectors/" + c.id, {}]]) assert.ok((await ask(m, p, x)).status >= 400, m + p);
  who = UID;
  for (const id of ["../x", "c", "C123456789", "__proto__"]) assert.equal((await ask("DELETE", "connectors/" + encodeURIComponent(id))).status, 404, id);
  assert.equal((await ask("PUT", "connectors", {})).status, 405);
  assert.equal((await ask("DELETE", "connectors/" + c.id)).status, 200); assert.equal((await ask("DELETE", "connectors/" + c.id)).status, 404);
});

// ── CODER'S AND THE MATES' (one sign-in under both, or each its own) ──
const both = (b) => M.changeConnectors(b, UID, (l) => { for (const c of l) delete c.mates; }), as = async (b, side) => (await M.readConnectors(b, UID, side))[0];

test("CC31 one sign-in under Coder's and the Mates' copies: calls of both at once share one refresh, and one that ended is 'sign in again' on both", async () => {
  const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token) }), { b, env, id } = await signedIn(w), good = s.good; await both(b); await M.setPerms(b, UID, id, { tool: "look", perm: "allow", side: "mates" });
  let turned = false; w.need = (a) => good(a) && (turned || a !== "Bearer a1"); let k = 0; const inner = w.fetchFn; w.fetchFn = async (u, init) => { const r = await inner(u, init); if (r.status === 401) await new Promise((x) => setTimeout(x, 15 * k++)); return r; };
  const go = (side, i = 0) => M.callTool(env, b, UID, id, "look", { i }, { fetchFn: w.fetchFn, side }), got = await Promise.all(Array.from({ length: 8 }, (_, i) => go(M.SIDES[i % 2], i)));
  assert.deepEqual(got.map((x) => x.isError), Array(8).fill(false)); assert.equal(s.refreshes, 1); turned = true; for (const side of M.SIDES) assert.equal((await go(side)).isError, false);
  for (const by of M.SIDES) {
    s.live = false; assert.match((await go(by)).text, /sign in again/); for (const side of M.SIDES) assert.equal((await as(b, side)).status, "auth", by + " said it, " + side + " shows it");
    // Signing in again on either side serves both.
    const r = await M.addConnector(env, b, UID, { id, nonce: NONCE, side: by, fetchFn: w.fetchFn }); s.live = true; await M.finishSignIn(env, b, { state: new URL(r.signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn });
    for (const side of M.SIDES) { assert.equal((await as(b, side)).status, "ok"); assert.equal((await go(side)).isError, false); }
  }
});

test("CC32 the Mates' own: refreshed once for many calls, the newer sign-in taken, and still good after Coder disconnects its copy, also in the middle of a refresh", async () => {
  const mk = async (o) => { const s = rotating(o), w = web({ need: s.good, urls: signUrls(s.token) }), b = store(), env = envOf(b), r = await M.addConnector(env, b, UID, { name: "Acme", url: U, nonce: NONCE, side: "mates", fetchFn: w.fetchFn }); await M.finishSignIn(env, b, { state: new URL(r.signIn).searchParams.get("state"), code: "k", nonce: NONCE, fetchFn: w.fetchFn }); return { s, w, b, env, id: r.connector.id }; };
  const x = await mk(), good = x.s.good; assert.equal((await M.readConnectors(x.b, UID)).length, 0); x.w.need = (a) => good(a) && a !== "Bearer a1";
  let k = 0; const inner = x.w.fetchFn; x.w.fetchFn = async (u, init) => { const r = await inner(u, init); if (r.status === 401) await new Promise((y) => setTimeout(y, 15 * k++)); return r; };
  const got = await Promise.all(Array.from({ length: 8 }, () => M.callTool(x.env, x.b, UID, x.id, "look", {}, { fetchFn: x.w.fetchFn, side: "mates" }))); assert.deepEqual(got.map((r) => r.isError), Array(8).fill(false)); assert.equal(x.s.refreshes, 1);
  // One both had, let go of by Coder while a Mate's call refreshes it.
  let b, id; const s = rotating({ onRefresh: async (me) => { if (me.n === 1) await M.removeConnector(b, UID, id, "coder"); return null; } }), w = web({ need: s.good, urls: signUrls(s.token) }), y = await signedIn(w); ({ b, id } = y); await both(b);
  const late = { fetchFn: w.fetchFn, side: "mates", now: Date.now() + 3_590_000 }; assert.equal((await M.callTool(y.env, b, UID, id, "look", {}, late)).isError, false); assert.equal(await as(b, "coder"), undefined);
  assert.equal((await unseal(y.env, (await as(b, "mates")).box)).oauth.refresh, "r2", "the refreshed one is what the Mates keep"); assert.equal((await M.callTool(y.env, b, UID, id, "look", {}, { ...late, now: Date.now() + 7_190_000 })).isError, false);
});

test("CC33 its sign-in found to be over when its tools are read again is shown as such, on both sides; one signed in again meanwhile stays signed in", async () => {
  const s = rotating(), w = web({ need: s.good, urls: signUrls(s.token) }), { b, env, id } = await signedIn(w); await both(b); s.live = false;
  await M.refreshTools(env, b, UID, { fetchFn: w.fetchFn, force: true, side: "mates" }); for (const side of M.SIDES) assert.equal((await as(b, side)).status, "auth", side);
  await M.changeConnector(b, UID, id, (c) => { c.status = "ok"; }); w.urls[TOK] = async () => { await M.changeConnector(b, UID, id, (c) => { c.box = { ...c.box, ct: "newer" }; }); return J({ error: "invalid_grant" }, 400); };
  await M.refreshTools(env, b, UID, { fetchFn: w.fetchFn, force: true }); assert.equal((await as(b, "coder")).status, "ok");
});

test("CC34 what changed in its tools is noted for each side since that side looked; the switches that can't be read stop the Mates' too", async () => {
  const w = web({ tools: [TOOL("look")] }), b = store(), env = envOf(b), { connector } = await M.addConnector(env, b, UID, { name: "Acme", url: U, fetchFn: w.fetchFn }), id = connector.id; await both(b);
  const read = (side) => M.refreshTools(env, b, UID, { fetchFn: w.fetchFn, force: true, side }), added = async (side) => (((await as(b, side)).changes || {}).added || []).join();
  w.tools = [...w.tools, TOOL("one")]; await read("coder"); assert.deepEqual([await added("coder"), await added("mates")], ["one", "one"]);
  await M.setConnectorState(b, UID, id, { seen: true, side: "mates" }); w.tools = [...w.tools, TOOL("two")]; await read("mates"); assert.deepEqual([await added("coder"), await added("mates")], ["one,two", "two"]);
  await M.addConnector(env, b, UID, { id, side: "mates", fetchFn: w.fetchFn }); assert.deepEqual([await added("coder"), await added("mates")], ["one,two", "two"]);
  b.fail = (k) => /settings\.json$/.test(k); const n = w.count("tools/call"); for (const side of M.SIDES) { await assert.rejects(M.readConnectorSettings(b, UID, side)); assert.equal((await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, side })).isError, true); }
  b.fail = (k) => k === M.matesSettingsKey(UID); assert.equal((await M.callTool(env, b, UID, id, "look", {}, { fetchFn: w.fetchFn, side: "mates" })).isError, true); assert.equal(w.count("tools/call"), n);
  const { privateView, LOCAL_MCP_TURN } = await import("../src/coder-local.mjs"); assert.equal(await M.jobTool(privateView(b, UID, "p1", "mates"), UID, "p1", LOCAL_MCP_TURN, "mcp__acme__look"), null);
});
