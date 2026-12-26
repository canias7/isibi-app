// Signing in to a connector, on this computer (local-mcp-oauth.mjs) and through the site (coder-mcp.mjs), against stand-in sign-in servers.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../container/local-mcp-oauth.mjs";
import * as W from "../src/coder-mcp.mjs";
import { computer, local, httpMcp } from "./hunt-11-kit.mjs";

const URL0 = "https://srv.example/mcp";
const J = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
/** A sign-in server: `docs`, address → its JSON; anything else is 404. */
const web = (docs, on = {}) => async (u, init = {}) => (on[String(u)] ? on[String(u)](init) : docs[String(u)] ? J(docs[String(u)]) : new Response("no", { status: 404 }));
const AS = (over = {}) => ({ issuer: "https://id.example", authorization_endpoint: "https://id.example/authorize", token_endpoint: "https://id.example/token", registration_endpoint: "https://id.example/register", ...over });
const PRM = "https://srv.example/.well-known/oauth-protected-resource/mcp", META = "https://id.example/.well-known/oauth-authorization-server";
const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.example" };
const bucket = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; };
const listen = async () => { let give; const wait = new Promise((r) => { give = r; }); return { port: 5000, wait, close: () => give({ error: "cancelled" }), give }; };
const store = (rec = {}) => ({ file: "f", get: (k) => rec[k] || null, set: (k, v) => { rec[k] = v; }, clear: (k) => delete rec[k], getSecret: () => "" });

test("an issuer with a path whose settings are at <issuer>/.well-known/openid-configuration is found", async () => {
  const f = web({ [PRM]: { resource: URL0, authorization_servers: ["https://id.example/tenant/v2.0"] }, "https://id.example/tenant/v2.0/.well-known/openid-configuration": AS({ authorization_endpoint: "https://id.example/tenant/authorize", token_endpoint: "https://id.example/tenant/token" }) });
  assert.equal((await L.discover(URL0, f)).token, "https://id.example/tenant/token");
  assert.equal((await W.discover(URL0, "", { fetchFn: f })).token, "https://id.example/tenant/token");
});

test("the scope a server's refusal names is asked for: alone after a 401, with the ones had before after insufficient_scope; pinned scopes stay as pinned", async () => {
  const f = web({ [PRM]: { resource: URL0, authorization_servers: ["https://id.example"], scopes_supported: ["read"] }, [META]: AS() });
  const plain = 'Bearer scope="files:read files:list"', more = 'Bearer error="insufficient_scope", scope="files:write"';
  assert.deepEqual((await L.discover(URL0, f, null, plain)).scopes, ["files:read", "files:list"]);
  assert.deepEqual((await L.discover(URL0, f, null, more)).scopes, ["read", "files:write"]);
  assert.deepEqual((await L.discover(URL0, f, { scopes: "read" }, more)).scopes, ["read"]);
  assert.equal((await W.discover(URL0, plain, { fetchFn: f })).scopes, "files:read files:list");
  assert.equal((await W.discover(URL0, more, { fetchFn: f })).scopes, "read files:write");
  assert.equal((await W.discover(URL0, more, { fetchFn: f, scopes: "read" })).scopes, "read");
});

test("a sign-in page that is not a web address is refused", async () => {
  for (const bad of ["javascript:alert(1)//", "file:///etc/passwd", "ms-settings:privacy", "http://evil.example/authorize"]) {
    const f = web({ [PRM]: { resource: URL0, authorization_servers: ["https://id.example"] }, [META]: AS({ authorization_endpoint: bad }) }, { "https://id.example/register": () => J({ client_id: "c1" }, 201) });
    const s = await L.startSignIn({ serverUrl: URL0, endpoint: "e", store: store(), fetchFn: f, listen });
    if (s.cancel) s.cancel();
    assert.match(String(s.error), /sign-in page/, bad);
    await assert.rejects(W.startSignIn(env, bucket(), { uid: "u1", connector: { id: "c1", url: URL0 }, wwwAuth: "", nonce: "n-1234567890abcdef", fetchFn: f }), /sign-in page/, bad);
  }
});

test("Sign in pressed again with a fixed port starts over instead of finding its own port in use", async () => {
  const h = await httpMcp({ gate: (m, req) => (req.url.startsWith("/.well-known/oauth-authorization-server") ? { http: 200, body: JSON.stringify({ issuer: "http://" + req.headers.host, authorization_endpoint: "http://" + req.headers.host + "/authorize", token_endpoint: "http://" + req.headers.host + "/token" }) } : { http: 401 }) });
  const free = await L.listenOnce(); free.close();
  await new Promise((r) => setTimeout(r, 300));
  const c = computer({ web: { type: "http", url: h.url, oauth: { clientId: "mine", callbackPort: free.port } } });
  const mcp = local(c);
  try {
    await mcp.sync();
    const a = await mcp.act({ action: "signin", server: "web" });
    assert.equal(a.ok, true, a.why);
    const b = await mcp.act({ action: "signin", server: "web" });
    assert.equal(b.ok, true, b.why);
    assert.notEqual(a.signIn, b.signIn);
    assert.equal(mcp.status().find((x) => x.name === "web").signingIn, true);
  } finally { await mcp.close(); h.close(); c.done(); }
});

test("a refresh token is never spent twice: one run for every caller, and another chat's newer token is taken", async () => {
  const used = [];
  const rec = { e: { access_token: "a1", refresh_token: "r1", expires_at: 1, token_endpoint: "https://id.example/token", client_id: "c" } };
  const f = web({}, { "https://id.example/token": async (init) => { const rt = new URLSearchParams(init.body).get("refresh_token"); used.push(rt); await new Promise((r) => setTimeout(r, 20)); return used.filter((x) => x === rt).length > 1 ? J({ error: "invalid_grant" }, 400) : J({ access_token: "a2", refresh_token: "r2", expires_in: 3600 }); } });
  const st = store(rec);
  assert.deepEqual(await Promise.all([L.tokenFor("e", st, f), L.tokenFor("e", st, f, Date.now(), { force: true })]), ["a2", "a2"]);
  assert.deepEqual(used, ["r1"]);
  // Refused because another chat on this computer used it meanwhile: the token that one saved.
  rec.e = { access_token: "a2", refresh_token: "gone", expires_at: 1, token_endpoint: "https://id.example/token", client_id: "c" };
  const g = web({}, { "https://id.example/token": () => { rec.e = { ...rec.e, access_token: "a3", refresh_token: "r3", expires_at: Date.now() + 1e7 }; return J({ error: "invalid_grant" }, 400); } });
  assert.equal(await L.tokenFor("e", st, g, Date.now(), { force: true }), "a3");
});

test("your own client's secret goes to the site's sign-in the way that server takes it", async () => {
  const forms = [];
  const run = async (methods) => {
    const f = web({ [PRM]: { resource: URL0, authorization_servers: ["https://id.example"] }, [META]: AS(methods ? { token_endpoint_auth_methods_supported: methods } : {}) }, { "https://id.example/token": (init) => { forms.push({ form: Object.fromEntries(new URLSearchParams(init.body)), auth: init.headers.authorization }); return J({ access_token: "t" }); } });
    const b = bucket();
    const { seal } = await import("../src/coder-github.mjs");
    const connector = { id: "c1", name: "X", url: URL0, auth: "none", tools: [], status: "auth", ownClient: await seal(env, { id: "my id", secret: "s:é%" }) };
    await b.put(W.listKey("u1"), JSON.stringify([connector]));
    const nonce = "n-1234567890abcdef";
    const u = new URL(await W.startSignIn(env, b, { uid: "u1", connector, wwwAuth: "", nonce, fetchFn: f }));
    await W.finishSignIn(env, b, { state: u.searchParams.get("state"), code: "k", nonce, fetchFn: f });
    return forms.pop();
  };
  const post = await run(["client_secret_post"]);
  assert.equal(post.auth, undefined);
  assert.equal(post.form.client_secret, "s:é%");
  const basic = await run(null);
  assert.equal(basic.form.client_secret, undefined);
  assert.equal(Buffer.from(basic.auth.slice(6), "base64").toString(), "my+id:s%3A%C3%A9%25");
});

test("a connector on the site refused for a missing permission: Reconnect opens a sign-in that asks for it, though its tools can still be listed", async () => {
  const f = web({ [PRM]: { resource: URL0, authorization_servers: ["https://id.example"] }, [META]: AS() }, {
    "https://id.example/register": () => J({ client_id: "c1" }, 201),
    "https://id.example/token": () => J({ access_token: "t", refresh_token: "r" }),
    [URL0]: (init) => {
      const m = JSON.parse(init.body);
      if ((init.headers || {}).authorization !== "Bearer t") return new Response("", { status: 401, headers: { "www-authenticate": 'Bearer scope="read"' } });
      if (m.id === undefined) return new Response(null, { status: 202 });
      if (m.method === "tools/call") return new Response("", { status: 403, headers: { "www-authenticate": 'Bearer error="insufficient_scope", scope="write"' } });
      if (m.method === "initialize") return J({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" } } });
      if (m.method === "tools/list") return J({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "Do", inputSchema: { type: "object", properties: {} } }] } });
      return J({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "no" } });
    },
  });
  const b = bucket(), nonce = "n-1234567890abcdef";
  const added = await W.addConnector(env, b, "u1", { name: "Srv", url: URL0, nonce, fetchFn: f });
  const scopeIn = (u) => new URL(u).searchParams.get("scope");
  assert.equal(scopeIn(added.signIn), "read");
  await W.finishSignIn(env, b, { state: new URL(added.signIn).searchParams.get("state"), code: "k", nonce, fetchFn: f });
  const id = added.connector.id;
  const said = await W.callTool(env, b, "u1", id, "Do", {}, { fetchFn: f });
  assert.match(said.text, /more permissions/);
  const again = await W.addConnector(env, b, "u1", { id, nonce, fetchFn: f });
  assert.equal(scopeIn(again.signIn || "https://x/"), "read write");
  await W.finishSignIn(env, b, { state: new URL(again.signIn).searchParams.get("state"), code: "k", nonce, fetchFn: f });
  assert.equal((await W.readConnectors(b, "u1"))[0].needScope, undefined);
});
