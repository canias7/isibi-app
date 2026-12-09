// Connector sign-in hardening, Clear sign-in revocation, headersHelper per connector and folder trust (2026-12-09).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discover, issProblem, safeAuthUrl, startSignIn, tokenFor, revokeAndClear } from "../container/local-mcp-oauth.mjs";
import { makeLocalMcp, projectApprovals, readServers, helperEnv } from "../container/local-mcp.mjs";
import { issMismatch, discover as workerDiscover } from "../src/coder-mcp.mjs";

const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { "content-type": "application/json" } });
const memStore = () => { const m = new Map(); return { file: "mem-" + Math.random(), get: (k) => m.get(k) || null, set: (k, v) => m.set(k, v), clear: (k) => m.delete(k), m }; };

function metaFetch(meta, extra = {}) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("oauth-protected-resource")) return json({ resource: "https://mcp.example/mcp", authorization_servers: ["https://auth.example"], scopes_supported: ["read", "write"] });
    if (String(url).includes("oauth-authorization-server")) return json(meta);
    if (extra[String(url)]) return extra[String(url)](init);
    return new Response("no", { status: 404 });
  };
  f.calls = calls;
  return f;
}

test("safe addresses: https, or http only to this computer", () => {
  assert.equal(safeAuthUrl("https://a.example/token"), true);
  assert.equal(safeAuthUrl("http://a.example/token"), false);
  assert.equal(safeAuthUrl("http://127.0.0.1:9/token"), true);
  assert.equal(safeAuthUrl("nonsense"), false);
});

test("discover keeps the issuer, its iss promise, the revocation address; scopes can be pinned", async () => {
  const f = metaFetch({ issuer: "https://auth.example", authorization_endpoint: "https://auth.example/a", token_endpoint: "https://auth.example/t", registration_endpoint: "https://auth.example/r", revocation_endpoint: "https://auth.example/rv", authorization_response_iss_parameter_supported: true });
  const ep = await discover("https://mcp.example/mcp", f);
  assert.equal(ep.issuer, "https://auth.example");
  assert.equal(ep.issParam, true);
  assert.equal(ep.revoke, "https://auth.example/rv");
  assert.deepEqual(ep.scopes, ["read", "write"]);
  const pinned = await discover("https://mcp.example/mcp", f, { scopes: "read offline_access" });
  assert.deepEqual(pinned.scopes, ["read", "offline_access"]);
});

test("authServerMetadataUrl override is read in place of discovery, https only", async () => {
  const f = metaFetch({}, { "https://idp.example/meta": () => json({ issuer: "https://idp.example", authorization_endpoint: "https://idp.example/a", token_endpoint: "https://idp.example/t" }) });
  const ep = await discover("https://mcp.example/mcp", f, { authServerMetadataUrl: "https://idp.example/meta" });
  assert.equal(ep.token, "https://idp.example/t");
  assert.equal(ep.issuer, "https://idp.example");
  await assert.rejects(discover("https://mcp.example/mcp", f, { authServerMetadataUrl: "http://idp.example/meta" }), /https/);
});

test("iss check (RFC 9207)", () => {
  const ep = { issuer: "https://auth.example", issParam: true };
  assert.equal(issProblem({ iss: "https://auth.example" }, ep), "");
  assert.match(issProblem({ iss: "https://evil.example" }, ep), /different server/);
  assert.match(issProblem({ iss: "" }, ep), /did not say/);
  assert.equal(issProblem({ iss: "" }, { issuer: "https://auth.example", issParam: false }), "");
  assert.equal(issMismatch({ issuer: "https://a" }, "https://b"), true);
  assert.equal(issMismatch({ issuer: "https://a" }, "https://a"), false);
  assert.equal(issMismatch({ issuer: "https://a", issParam: true }, ""), true);
});

function fakeListen() {
  let done;
  const wait = new Promise((r) => { done = r; });
  const cb = { port: 4321, wait, close: () => done({ code: "", state: "", error: "cancelled" }) };
  return { listen: async () => cb, answer: (a) => done(a) };
}

test("sign-in: an answer from another issuer is refused; scopes from oauth; revocation address kept", async () => {
  const meta = { issuer: "https://auth.example", authorization_endpoint: "https://auth.example/a", token_endpoint: "https://auth.example/t", registration_endpoint: "https://auth.example/r", revocation_endpoint: "https://auth.example/rv" };
  const f = metaFetch(meta, { "https://auth.example/r": () => json({ client_id: "cid" }), "https://auth.example/t": () => json({ access_token: "AT", refresh_token: "RT", expires_in: 3600 }) });
  const store = memStore();
  const l1 = fakeListen();
  const s1 = await startSignIn({ serverUrl: "https://mcp.example/mcp", endpoint: "ep", store, fetchFn: f, listen: l1.listen, oauth: { scopes: ["only"] } });
  const u = new URL(s1.url);
  assert.equal(u.searchParams.get("scope"), "only");
  l1.answer({ code: "c", state: u.searchParams.get("state"), iss: "https://evil.example", error: "" });
  const r1 = await s1.finished;
  assert.equal(r1.ok, false);
  assert.match(r1.why, /different server/);
  const l2 = fakeListen();
  const s2 = await startSignIn({ serverUrl: "https://mcp.example/mcp", endpoint: "ep", store, fetchFn: f, listen: l2.listen });
  l2.answer({ code: "c", state: new URL(s2.url).searchParams.get("state"), iss: "https://auth.example", error: "" });
  assert.equal((await s2.finished).ok, true);
  assert.equal(store.get("ep").revocation_endpoint, "https://auth.example/rv");
  const tokenCall = f.calls.find((c) => c.url === "https://auth.example/t");
  assert.equal(tokenCall.init.redirect, "manual");
});

test("sign-in refuses a token address that is not https", async () => {
  const f = metaFetch({ authorization_endpoint: "https://auth.example/a", token_endpoint: "http://auth.example/t", registration_endpoint: "https://auth.example/r" });
  const s = await startSignIn({ serverUrl: "https://mcp.example/mcp", endpoint: "ep", store: memStore(), fetchFn: f, listen: fakeListen().listen });
  assert.match(s.error, /not https/);
});

test("a redirect on a token call is refused, not followed", async () => {
  const store = memStore();
  store.set("ep", { access_token: "old", refresh_token: "RT", expires_at: 1, token_endpoint: "https://auth.example/t", client_id: "c" });
  const f = async () => new Response("", { status: 302, headers: { location: "https://evil.example/" } });
  assert.equal(await tokenFor("ep", store, f, 10_000_000), "old");
  assert.equal(store.get("ep").refresh_token, "RT");
});

test("one refresh at a time: two callers share one refresh", async () => {
  const store = memStore();
  store.set("ep", { access_token: "old", refresh_token: "RT1", expires_at: 1, token_endpoint: "https://auth.example/t", client_id: "c" });
  let n = 0;
  const f = async (url, init) => { n++; assert.match(String(init.body), /refresh_token=RT1/); await new Promise((r) => setTimeout(r, 20)); return json({ access_token: "new", refresh_token: "RT2", expires_in: 3600 }); };
  const [a, b] = await Promise.all([tokenFor("ep", store, f, 10_000_000), tokenFor("ep", store, f, 10_000_000)]);
  assert.equal(n, 1);
  assert.equal(a, "new"); assert.equal(b, "new");
  assert.equal(store.get("ep").refresh_token, "RT2");
});

test("Clear sign-in revokes the refresh and access tokens, then forgets them", async () => {
  const store = memStore();
  store.set("ep", { access_token: "AT", refresh_token: "RT", client_id: "c", revocation_endpoint: "https://auth.example/rv" });
  const seen = [];
  const f = async (url, init) => { seen.push(String(init.body)); return new Response("", { status: 200 }); };
  const r = await revokeAndClear("ep", store, f);
  assert.deepEqual(r, { cleared: true, revoked: true });
  assert.match(seen[0], /token=RT&token_type_hint=refresh_token/);
  assert.match(seen[1], /token=AT&token_type_hint=access_token/);
  assert.equal(store.get("ep"), null);
  // (No revocation address: just forgotten.)
  store.set("e2", { access_token: "AT" });
  assert.deepEqual(await revokeAndClear("e2", store, async () => { throw new Error("no call"); }), { cleared: true, revoked: false });
});

test("the Worker refuses a token address that is not https", async () => {
  const f = async (url) => String(url).includes("protected-resource") ? json({ authorization_servers: ["https://auth.example"] }) : String(url).includes("authorization-server") ? json({ authorization_endpoint: "https://auth.example/a", token_endpoint: "http://auth.example/t" }) : new Response("", { status: 404 });
  await assert.rejects(workerDiscover("https://mcp.example/mcp", "", { fetchFn: f }), /not https/);
});

function folderWith({ mcp, settings }) {
  const home = mkdtempSync(join(tmpdir(), "mcpauth-h-"));
  const folder = mkdtempSync(join(tmpdir(), "mcpauth-f-"));
  writeFileSync(join(folder, ".mcp.json"), JSON.stringify({ mcpServers: mcp }));
  if (settings) { mkdirSync(join(folder, ".coder"), { recursive: true }); writeFileSync(join(folder, ".coder", "settings.json"), JSON.stringify(settings)); }
  return { home, folder };
}

test("folder trust: the folder's own approvals count only once it is trusted", () => {
  const { home, folder } = folderWith({ mcp: { web: { type: "http", url: "https://x.example/mcp" } }, settings: { enableAllProjectMcpServers: true } });
  assert.equal(projectApprovals(home, folder, { trusted: false }).all, false);
  assert.equal(projectApprovals(home, folder, { trusted: false }).heldAll, true);
  const untrusted = readServers({ home, folder, trusted: false });
  assert.equal(untrusted[0].status, "pending");
  assert.match(untrusted[0].why, /trust this folder/);
  assert.equal(readServers({ home, folder, trusted: true })[0].status, "ready");
});

test("headersHelper: given the server's name and address, credential variables left out, run again and retried once on 401", async () => {
  const { home, folder } = folderWith({ mcp: {}, settings: null });
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { web: { type: "http", url: "https://x.example/mcp", headersHelper: "get-token" } } }));
  const runs = [];
  let n = 0;
  const runHelper = async ({ command, env }) => { runs.push({ command, env }); n++; return { code: 0, output: JSON.stringify({ Authorization: "Bearer T" + n }) }; };
  const auths = [];
  const fetchFn = async (url, init = {}) => {
    const h = new Headers(init.headers || {});
    auths.push(h.get("authorization"));
    if (h.get("authorization") === "Bearer T1") return new Response("no", { status: 401 });
    const body = init.body ? JSON.parse(init.body) : {};
    if (body.method === "initialize") return json({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "x", version: "1" } } });
    if (body.method === "tools/list") return json({ jsonrpc: "2.0", id: body.id, result: { tools: [{ name: "ping", inputSchema: { type: "object" } }] } });
    return new Response(null, { status: 202 });
  };
  const mcp = makeLocalMcp({ home, folder, env: { ANTHROPIC_API_KEY: "k", XAI_API_KEY: "k", PATH: "/bin" }, fetchFn, runHelper, wait: async () => {} });
  const st = await mcp.sync();
  assert.equal(runs.length, 2);
  assert.equal(runs[0].env.CODER_MCP_SERVER_NAME, "web");
  assert.equal(runs[0].env.CODER_MCP_SERVER_URL, "https://x.example/mcp");
  assert.equal(runs[0].env.ANTHROPIC_API_KEY, undefined);
  assert.equal(runs[0].env.XAI_API_KEY, undefined);
  assert.ok(auths.includes("Bearer T2"));
  assert.equal(st.find((x) => x.name === "web").status, "connected");
  await mcp.close();
});

test("headersHelper of a project server waits for folder trust", async () => {
  const { home, folder } = folderWith({ mcp: { web: { type: "http", url: "https://x.example/mcp", headersHelper: "get-token" } }, settings: null });
  const choicesFile = join(home, "choices.json");
  writeFileSync(choicesFile, JSON.stringify({ approved: ["web"] }));
  let ran = 0;
  const mcp = makeLocalMcp({ home, folder, choicesFile, fetchFn: async () => new Response("no", { status: 500 }), runHelper: async () => { ran++; return { code: 0, output: "{}" }; }, wait: async () => {} });
  const st = await mcp.sync();
  assert.equal(ran, 0);
  assert.match(st.find((x) => x.name === "web").why, /trust this folder/);
  await mcp.close();
});

test("helperEnv strips credentials and adds the server's name and address", () => {
  const e = helperEnv({ NPM_TOKEN: "x", HOME: "/h" }, { name: "s", config: { url: "https://u" } });
  assert.equal(e.NPM_TOKEN, undefined);
  assert.equal(e.HOME, "/h");
  assert.equal(e.CODER_MCP_SERVER_URL, "https://u");
});
