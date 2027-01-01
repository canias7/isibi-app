// LOCAL CONNECTORS' SIGN-IN, THE WAY CLAUDE CODE DOES IT (2026-12-15; Claude Code's mcp.md "Authenticate with remote MCP
// servers", "Use a fixed OAuth callback port", "Use pre-configured OAuth credentials", "Restrict OAuth scopes", errors.md "MCP
// server needs you to sign in again", and the changelog's MCP OAuth bullets). docs/future-changes.md, "Local connectors: 13
// gaps", items 5 to 9:
//  LO5 your own OAuth client: `clientId` (and `callbackPort`) saved in the config's `oauth`, the secret in ~/.coder/mcp-auth.json
//      only; used in place of registration; the secret sent as Basic or in the form, as the sign-in server takes it; kept
//      through Clear sign-in, gone with Remove; `/mcp add --client-id --client-secret --callback-port`
//  LO6 the redirect is http://localhost:<port>/callback; a fixed port is used, and one already in use says so
//  LO7 staying signed in: a 401 refreshes and retries once; with no refresh token, once without it (and the token is dropped
//      when that works); offline_access added when the sign-in server lists it; a 403 insufficient_scope's "needs additional
//      permissions" message and the server needing sign-in again
//  LO8 discovery from a 401's WWW-Authenticate resource_metadata, before the well-known addresses
//  LO9 the browser's address pasted when its redirect fails: checked against the sign-in's state, then finished
//  LO13 pinned scopes (Claude Code's oauth.scopes, "Restrict OAuth scopes"): a Scopes field for local and web connectors,
//      asked for in place of the discovered ones (plus offline_access when offered); a 403 for a scope they leave out says to
//      add it
//  LO10-LO12 real Chromium: the Add local connector pop-up's new fields under Advanced, the sign-in pop-up's paste box, and
//      `/mcp add … --client-secret` asking in a masked box. Screenshots (light) to docs/screens/ with LOAUTH_SHOTS=1.
// No paid calls: no model is asked; the sign-in server and the MCP server are faked; the browser's answer is a real request to
// this computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { request } from "node:http";
import { createServer as netServer } from "node:net";
import { createRequire } from "node:module";
import * as M from "../container/local-mcp-manage.mjs";
import * as O from "../container/local-mcp-oauth.mjs";
import * as L from "../container/local-mcp.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const PUB = join(here, "..", "public") + "/";
const SHOTS = join(here, "..", "..", "docs", "screens");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const EP = "url:https://srv.dev/mcp";

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lo1215-")));
  const home = join(top, "home"), folder = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(folder);
  return { top, home, folder, choicesFile: join(top, "mem", "mcp-choices.json"), done: () => rmSync(top, { recursive: true, force: true }) };
}
const lower = (h) => Object.fromEntries(Object.entries(h || {}).map(([k, v]) => [k.toLowerCase(), v]));
const NO = (status = 404) => new Response("", { status });

/**
 * A fake sign-in server (https://auth.dev) and a fake MCP server (https://srv.dev/mcp) that takes only the tokens the sign-in
 * server handed out. `o`: register (false: no registration), authMethods, asScopes, prmScopes, noWellKnown, prmAt (the
 * resource_metadata its 401 names), anonymousOk, refreshRefused, scopeOk.
 */
function world(o = {}) {
  const log = [];
  const good = new Set(o.good || []);
  let n = 0;
  const fetchFn = async (url, init = {}) => {
    const u = new URL(String(url)); const h = lower(init.headers);
    if (u.origin === "https://auth.dev") {
      if (u.pathname === "/.well-known/oauth-authorization-server") return Response.json({ issuer: "https://auth.dev", authorization_endpoint: "https://auth.dev/authorize", token_endpoint: "https://auth.dev/token", revocation_endpoint: "https://auth.dev/revoke", ...(o.register === false ? {} : { registration_endpoint: "https://auth.dev/register" }), ...(o.asScopes ? { scopes_supported: o.asScopes } : {}), ...(o.authMethods ? { token_endpoint_auth_methods_supported: o.authMethods } : {}) });
      if (u.pathname === "/register") { log.push(["register", JSON.parse(init.body)]); return Response.json({ client_id: "dcr-1" }); }
      if (u.pathname === "/revoke") { log.push(["revoke", Object.fromEntries(new URLSearchParams(init.body)), h.authorization || ""]); return new Response("", { status: 200 }); }
      if (u.pathname === "/token") {
        const f = Object.fromEntries(new URLSearchParams(init.body));
        log.push(["token", f, h.authorization || ""]);
        if (f.grant_type === "refresh_token" && o.refreshRefused) return Response.json({ error: "invalid_grant" }, { status: 400 });
        const t = "tok-" + (++n); good.add(t);
        return Response.json({ access_token: t, ...(f.grant_type === "authorization_code" ? { refresh_token: "r-" + n } : {}), expires_in: 3600 });
      }
      return NO();
    }
    if (u.origin === "https://meta.dev") { if (u.pathname === "/custom-prm") { log.push(["custom-prm"]); return Response.json({ resource: "https://srv.dev/mcp", authorization_servers: ["https://auth.dev"], scopes_supported: ["custom"] }); } return NO(); }
    if (u.origin === "https://srv.dev") {
      if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) { log.push(["well-known", u.pathname]); return o.noWellKnown ? NO() : Response.json({ resource: "https://srv.dev/mcp", authorization_servers: ["https://auth.dev"], scopes_supported: o.prmScopes || ["read"] }); }
      if (u.pathname.startsWith("/.well-known")) return NO();
      const tok = String(h.authorization || "").replace(/^Bearer /, "");
      log.push(["mcp", tok, init.method || "GET"]);
      if (init.method === "DELETE") return NO(200);
      if (!(good.has(tok) || (o.anonymousOk && !tok))) return new Response("no", { status: 401, headers: { "www-authenticate": "Bearer resource_metadata=\"" + (o.prmAt || "https://srv.dev/.well-known/oauth-protected-resource/mcp") + "\"" } });
      if (o.shut) return new Response("no", { status: 403 });
      const msg = JSON.parse(init.body);
      if (!("id" in msg)) return NO(202);
      if (msg.method === "tools/call" && msg.params.name === "write_thing" && !o.scopeOk) return new Response("", { status: 403, headers: { "www-authenticate": "Bearer error=\"insufficient_scope\", scope=\"write\", resource_metadata=\"https://srv.dev/.well-known/oauth-protected-resource/mcp\"" } });
      const result = msg.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } }
        : msg.method === "tools/list" ? { tools: [{ name: "read_thing", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }, { name: "write_thing", inputSchema: { type: "object" } }] }
        : { content: [{ type: "text", text: "ran " + msg.params.name }] };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }), { headers: { "content-type": "application/json" } });
    }
    return NO();
  };
  return { fetchFn, log, good };
}

/** The browser's visit to the sign-in's callback (plain http to localhost, no proxy). */
const visit = (u) => new Promise((ok, no) => { request(u, (res) => { res.resume(); res.on("end", () => ok(res.statusCode)); }).on("error", no).end(); });
const freePort = () => new Promise((ok) => { const s = netServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const statusOf = (mcp, name) => mcp.status().find((x) => x.name === name);
async function until(f, ms = 3000) { for (let i = 0; i < ms / 20 && !f(); i++) await sleep(20); return f(); }
const coderJson = (c) => JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8"));
const authJson = (c) => JSON.parse(readFileSync(join(c.home, ".coder", "mcp-auth.json"), "utf8"));
/** Signs in by visiting the redirect with the sign-in's own state, as the browser would. */
async function signInVia(mcp, name, code = "abc") {
  const r = await mcp.act({ action: "signin", server: name });
  assert.ok(r.ok, r.why);
  const au = new URL(r.signIn);
  assert.equal(await visit(au.searchParams.get("redirect_uri") + "?code=" + code + "&state=" + au.searchParams.get("state")), 200);
  assert.ok(await until(() => statusOf(mcp, name).status === "connected"), JSON.stringify(statusOf(mcp, name)));
  return au;
}

// ── LO5 YOUR OWN OAUTH CLIENT ───────────────────────────────────────────────────────────────────────

test("LO5a own client from the form: ID and port in the config, the secret only in mcp-auth.json, no registration, Basic when the server takes it", async () => {
  const c = computer();
  const w = world({ register: false, authMethods: ["client_secret_basic", "client_secret_post"] });
  const port = await freePort();
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    const a = await mcp.act({ action: "add", name: "slack", kind: "web", url: "https://srv.dev/mcp", scope: "user", clientId: "my-app", clientSecret: "s3cret", callbackPort: String(port) });
    assert.ok(a.ok, a.why);
    assert.deepEqual(coderJson(c).mcpServers.slack, { type: "http", url: "https://srv.dev/mcp", oauth: { clientId: "my-app", callbackPort: port } });
    assert.doesNotMatch(readFileSync(join(c.home, ".coder.json"), "utf8"), /s3cret/, "never in the settings file");
    assert.equal(authJson(c)["client-secret " + EP].client_secret, "s3cret");
    assert.equal(statSync(join(c.home, ".coder", "mcp-auth.json")).mode & 0o077, 0);
    let s = statusOf(mcp, "slack");
    assert.equal(s.status, "needs authentication"); assert.equal(s.ownClient, true); assert.equal(s.callbackPort, port);
    const au = await signInVia(mcp, "slack");
    assert.equal(au.searchParams.get("client_id"), "my-app");
    assert.equal(au.searchParams.get("redirect_uri"), "http://localhost:" + port + "/callback");
    assert.ok(!w.log.some((x) => x[0] === "register"), "not registered");
    const tok = w.log.find((x) => x[0] === "token");
    assert.equal(tok[2], "Basic " + Buffer.from("my-app:s3cret").toString("base64"), "client_secret_basic");
    assert.equal(tok[1].client_secret, undefined); assert.equal(tok[1].redirect_uri, "http://localhost:" + port + "/callback");
    // A refresh uses the same client and method.
    w.good.clear();
    const out = await mcp.call(mcp.tools().find((t) => t.tool === "read_thing").name, {});
    assert.match(out.text, /ran read_thing/);
    const ref = w.log.filter((x) => x[0] === "token").pop();
    assert.equal(ref[1].grant_type, "refresh_token"); assert.match(ref[2], /^Basic /);
    // Clear sign-in keeps the secret; Remove takes it away.
    assert.ok((await mcp.act({ action: "signout", server: "slack" })).ok);
    assert.equal(authJson(c)["client-secret " + EP].client_secret, "s3cret");
    assert.match(w.log.find((x) => x[0] === "revoke")[2], /^Basic /, "the revoke call says who it is the same way");
    assert.ok((await mcp.act({ action: "remove", server: "slack" })).ok);
    assert.equal(authJson(c)["client-secret " + EP], undefined);
  } finally { await mcp.close(); c.done(); }
});

test("LO5b the secret in the form for a server that takes only client_secret_post; a public client with no secret", async () => {
  const c = computer();
  const w = world({ register: false, authMethods: ["client_secret_post"] });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    assert.ok((await mcp.act({ action: "add", name: "p1", kind: "web", url: "https://srv.dev/mcp", scope: "user", clientId: "post-app", clientSecret: "pp" })).ok);
    await signInVia(mcp, "p1");
    const tok = w.log.find((x) => x[0] === "token");
    assert.equal(tok[1].client_secret, "pp"); assert.equal(tok[1].client_id, "post-app"); assert.equal(tok[2], "");
    assert.ok((await mcp.act({ action: "remove", server: "p1" })).ok);
    // A public client: the ID only.
    assert.ok((await mcp.act({ action: "add", name: "p2", kind: "web", url: "https://srv.dev/mcp", scope: "user", clientId: "public-app" })).ok);
    assert.equal(authJson(c)["client-secret " + EP], undefined);
    await signInVia(mcp, "p2");
    const t2 = w.log.filter((x) => x[0] === "token").pop();
    assert.equal(t2[1].client_id, "public-app"); assert.equal(t2[1].client_secret, undefined); assert.equal(t2[2], "");
  } finally { await mcp.close(); c.done(); }
});

test("LO5c without registration and without your own client, the sign-in says what to do", async () => {
  const c = computer();
  const w = world({ register: false });
  // (An authorize address but no registration address: the spec's /register fallback is not tried.)
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    assert.ok((await mcp.act({ action: "add", name: "s", kind: "web", url: "https://srv.dev/mcp", scope: "user" })).ok);
    const r = await mcp.act({ action: "signin", server: "s" });
    assert.equal(r.ok, false);
    assert.match(r.why, /does not let Go Farther register/); assert.match(r.why, /your own OAuth client/); assert.match(r.why, /--client-id/);
    assert.doesNotMatch(r.why, /Claude|Anthropic/);
  } finally { await mcp.close(); c.done(); }
});

test("LO5d /mcp add --client-id --client-secret --callback-port: parsed as Claude Code's; the secret from the page's box or MCP_CLIENT_SECRET", async () => {
  const p = M.parseMcpAdd("--client-id app --client-secret --callback-port 8080 --scope user slack https://mcp.slack.com/mcp");
  assert.deepEqual(p, { name: "slack", scope: "user", kind: "web", url: "https://mcp.slack.com/mcp", keys: {}, transport: "http", clientId: "app", clientSecret: true, callbackPort: "8080" });
  assert.match(M.parseMcpAdd("--client-secret=abc s https://x.dev/mcp").error, /takes no value/);
  assert.match(M.parseMcpAdd("--callback-port abc s https://x.dev/mcp").error, /1 to 65535/);
  assert.match(M.parseMcpAdd("--client-id app s node server.js").error, /web address only/);
  assert.match(M.checkServer({ name: "s", kind: "web", url: "https://x.dev/mcp", callbackPort: "70000" }).error, /1 to 65535/);
  assert.match(M.checkServer({ name: "s", kind: "web", url: "https://x.dev/mcp", clientId: "two words" }).error, /one word/);
  assert.match(M.checkServer({ name: "s", kind: "computer", command: "node", clientId: "x" }).error, /web address only/);
  assert.deepEqual(M.checkServer({ name: "s", kind: "web", url: "https://x.dev/mcp", clientId: " id ", callbackPort: "" }).config.oauth, { clientId: "id" });
  assert.equal(M.checkServer({ name: "s", kind: "web", url: "https://x.dev/mcp" }).config.oauth, undefined, "no oauth object when nothing is set");
  const c = computer();
  const w = world({ register: false });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, env: { MCP_CLIENT_SECRET: "from-env" } });
  const bare = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    assert.match((await bare.act({ action: "add", line: "--client-id a --client-secret --scope user s1 https://srv.dev/mcp" })).why, /box that opens/);
    assert.ok((await bare.act({ action: "add", line: "--client-id a --client-secret --callback-port 8123 --scope user s1 https://srv.dev/mcp", clientSecret: "from-box" })).ok);
    assert.deepEqual(coderJson(c).mcpServers.s1.oauth, { clientId: "a", callbackPort: 8123 });
    assert.equal(authJson(c)["client-secret " + EP].client_secret, "from-box");
    assert.ok((await bare.act({ action: "remove", server: "s1" })).ok);
    assert.ok((await mcp.act({ action: "add", line: "--client-id a --client-secret --scope user s2 https://srv.dev/mcp" })).ok);
    assert.equal(authJson(c)["client-secret " + EP].client_secret, "from-env");
    assert.match((await mcp.act({ action: "add", name: "s3", kind: "web", url: "https://other.dev/mcp", scope: "user", clientSecret: "x" })).why, /goes with its Client ID/);
  } finally { await mcp.close(); await bare.close(); c.done(); }
});

// ── LO6 THE SIGN-IN'S PORT ──────────────────────────────────────────────────────────────────────────

test("LO6 redirect http://localhost:<port>/callback: any free port, or the fixed one; a fixed port in use says so", async () => {
  const c = computer();
  const w = world();
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  const busy = netServer();
  try {
    assert.ok((await mcp.act({ action: "add", name: "any", kind: "web", url: "https://srv.dev/mcp", scope: "user" })).ok);
    const au = await signInVia(mcp, "any");
    assert.match(au.searchParams.get("redirect_uri"), /^http:\/\/localhost:\d+\/callback$/);
    assert.deepEqual(w.log.find((x) => x[0] === "register")[1].redirect_uris, [au.searchParams.get("redirect_uri")]);
    assert.ok((await mcp.act({ action: "remove", server: "any" })).ok);
    // The fixed port, registered with it (Claude Code: --callback-port with dynamic client registration).
    const port = await freePort();
    assert.ok((await mcp.act({ action: "add", name: "fixed", kind: "web", url: "https://srv.dev/mcp", scope: "user", callbackPort: String(port) })).ok);
    assert.deepEqual(coderJson(c).mcpServers.fixed.oauth, { callbackPort: port });
    const au2 = await signInVia(mcp, "fixed");
    assert.equal(au2.searchParams.get("redirect_uri"), "http://localhost:" + port + "/callback");
    assert.deepEqual(w.log.filter((x) => x[0] === "register").pop()[1].redirect_uris, ["http://localhost:" + port + "/callback"]);
    // In use (once the finished sign-in's own listener has closed).
    await sleep(500);
    await new Promise((ok) => busy.listen(port, "127.0.0.1", ok));
    await mcp.act({ action: "signout", server: "fixed" });
    const r = await mcp.act({ action: "signin", server: "fixed" });
    assert.equal(r.ok, false);
    assert.match(r.why, new RegExp("sign-in port " + port + " is already in use"));
    // The listener itself on a given port, answering on localhost.
    busy.close();
    const port2 = await freePort();
    const cb = await O.listenOnce({ port: port2 });
    assert.equal(cb.port, port2);
    assert.equal(await visit("http://localhost:" + port2 + "/callback?code=1&state=s"), 200);
    assert.deepEqual(await cb.wait, { code: "1", state: "s", iss: "", error: "" });
  } finally { try { busy.close(); } catch { /* closed */ } await mcp.close(); c.done(); }
});

// ── LO7 STAYING SIGNED IN ───────────────────────────────────────────────────────────────────────────

const stored = (c, rec) => { const s = O.authStore(c.home); s.set(EP, { token_endpoint: "https://auth.dev/token", client_id: "cid", resource: "https://srv.dev/mcp", expires_at: Date.now() + 3_600_000, ...rec }); return s; };
const addSrv = (c, extra = {}) => writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { srv: { type: "http", url: "https://srv.dev/mcp", ...extra } } }));

test("LO7a a 401 to a stored token that has not run out: refreshed, and the request tried once more", async () => {
  const c = computer();
  const w = world();
  addSrv(c);
  const store = stored(c, { access_token: "stale", refresh_token: "r-old" });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
  try {
    await mcp.sync();
    const s = statusOf(mcp, "srv");
    assert.equal(s.status, "connected", s.why); assert.equal(s.signedIn, true);
    const fresh = store.get(EP).access_token;
    assert.match(fresh, /^tok-/); assert.equal(store.get(EP).refresh_token, "r-old", "the refresh token kept when none new comes");
    const sent = w.log.filter((x) => x[0] === "mcp").map((x) => x[1]);
    assert.equal(sent[0], "stale"); assert.equal(sent[1], fresh, "the same request again with the new token");
    assert.equal(w.log.filter((x) => x[0] === "token").length, 1);
    // Mid-session: the server stops taking it; the call refreshes and goes through once.
    w.good.delete(fresh);
    const t = mcp.tools().find((x) => x.tool === "read_thing");
    const out = await mcp.call(t.name, {});
    assert.match(out.text, /ran read_thing/);
    assert.equal(w.log.filter((x) => x[0] === "token").length, 2);
    assert.equal(statusOf(mcp, "srv").status, "connected");
  } finally { await mcp.close(); c.done(); }
});

test("LO7b no refresh token: once without the token; the server answers, so its tools work signed out and the token is dropped", async () => {
  const c = computer();
  const w = world({ anonymousOk: true });
  addSrv(c);
  const store = stored(c, { access_token: "stale", refresh_token: "" });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
  try {
    await mcp.sync();
    assert.equal(statusOf(mcp, "srv").status, "connected");
    assert.equal(store.get(EP), null, "the rejected token deleted");
    assert.equal(statusOf(mcp, "srv").signedIn, false);
  } finally { await mcp.close(); c.done(); }
});

test("LO7c a refused refresh: needs authentication, \"needs you to sign in again\" (at connect and mid-call)", async () => {
  const c = computer();
  const w = world({ refreshRefused: true });
  addSrv(c);
  let store = stored(c, { access_token: "stale", refresh_token: "r-old" });
  let mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
  try {
    await mcp.sync();
    let s = statusOf(mcp, "srv");
    assert.equal(s.status, "needs authentication");
    assert.match(s.why, /^"srv" needs you to sign in again\. Press Sign in on its page \(Plugins, then Connectors\), or in \/mcp\.$/);
    await mcp.close();
    // Mid-call.
    w.good.add("live");
    store = stored(c, { access_token: "live", refresh_token: "r-old" });
    mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
    await mcp.sync();
    assert.equal(statusOf(mcp, "srv").status, "connected");
    w.good.delete("live");
    const out = await mcp.call(mcp.tools().find((x) => x.tool === "read_thing").name, {});
    assert.equal(out.isError, true);
    assert.match(out.text, /^error: "srv" needs you to sign in again/);
    s = statusOf(mcp, "srv");
    assert.equal(s.status, "needs authentication"); assert.match(s.why, /needs you to sign in again/);
  } finally { await mcp.close(); c.done(); }
});

test("LO7c2 signed in, and it says no to the whole account (a 403 with no permission named): said as that, not a sign-in asked for again each time; with no sign-in yet it still asks", async () => {
  const c = computer(), o = { good: ["live"], shut: true }, w = world(o);
  addSrv(c);
  let store = stored(c, { access_token: "live", refresh_token: "r" }), mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
  try {
    await mcp.sync(); let s = statusOf(mcp, "srv");
    assert.equal(s.status, "failed"); assert.match(s.why, /^You’re signed in, but it says no to this account/); assert.equal(s.signedIn, true); assert.ok(store.get(EP), "the sign-in is kept");
    o.shut = false; await mcp.act({ action: "reconnect", server: "srv" }); assert.ok(await until(() => statusOf(mcp, "srv").status === "connected"));
    // (Its time is over and nothing renews it: it may have ended, so it asks.)
    await mcp.close(); o.shut = true; store = stored(c, { access_token: "live", refresh_token: "", expires_at: Date.now() - 1000 }); mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
    await mcp.sync(); assert.equal(statusOf(mcp, "srv").status, "needs authentication");
    await mcp.close();
    const c2 = computer(); addSrv(c2); mcp = L.makeLocalMcp({ home: c2.home, folder: c2.folder, choicesFile: c2.choicesFile, fetchFn: async (u, i = {}) => (String(u) === "https://srv.dev/mcp" ? new Response("no", { status: 403 }) : w.fetchFn(u, i)) });
    await mcp.sync(); assert.equal(statusOf(mcp, "srv").status, "needs authentication"); c2.done();
  } finally { await mcp.close(); c.done(); }
});

test("LO7d offline_access added when the sign-in server lists it: to the server's scopes and to pinned ones", async () => {
  const w = world({ asScopes: ["read", "write", "offline_access"] });
  assert.deepEqual((await O.discover("https://srv.dev/mcp", w.fetchFn)).scopes, ["read", "offline_access"]);
  assert.deepEqual((await O.discover("https://srv.dev/mcp", w.fetchFn, { scopes: "a b" })).scopes, ["a", "b", "offline_access"]);
  assert.deepEqual((await O.discover("https://srv.dev/mcp", w.fetchFn, { scopes: "a offline_access" })).scopes, ["a", "offline_access"], "not twice");
  const w2 = world({ asScopes: ["read"] });
  assert.deepEqual((await O.discover("https://srv.dev/mcp", w2.fetchFn)).scopes, ["read"], "not when it is not listed");
  assert.deepEqual((await O.discover("https://srv.dev/mcp", world({ asScopes: ["offline_access"], prmScopes: [] }).fetchFn)).scopes, ["offline_access"], "no permission is named, and it lists no other");
  assert.deepEqual((await O.discover("https://srv.dev/mcp", world({ asScopes: ["email", "offline_access"], prmScopes: [] }).fetchFn)).scopes, []);
  // In the sign-in's address.
  const c = computer();
  addSrv(c);
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    await mcp.sync();
    const r = await mcp.act({ action: "signin", server: "srv" });
    assert.equal(new URL(r.signIn).searchParams.get("scope"), "read offline_access");
    assert.equal(new URL(r.signIn).searchParams.get("prompt"), "consent", "OpenID ignores it without");
  } finally { await mcp.close(); c.done(); }
});

test("LO7e a 403 insufficient_scope on a tool call: \"needs additional permissions (scope: …)\", and the server needs sign-in again", async () => {
  const c = computer();
  const w = world({ good: ["live"] });
  addSrv(c, { oauth: { scopes: "read" } });
  const store = stored(c, { access_token: "live", refresh_token: "r" });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: store });
  try {
    await mcp.sync();
    assert.equal(statusOf(mcp, "srv").status, "connected");
    const out = await mcp.call(mcp.tools().find((x) => x.tool === "write_thing").name, {});
    assert.equal(out.isError, true);
    assert.equal(out.text, "error: MCP server \"srv\" needs additional permissions (scope: \"write\"). Its pinned scopes (oauth.scopes) leave out \"write\": add it there, then sign in again from /mcp or the Connectors page.");
    const s = statusOf(mcp, "srv");
    assert.equal(s.status, "needs authentication"); assert.match(s.why, /needs additional permissions \(scope: "write"\)/);
    assert.equal(w.log.filter((x) => x[0] === "token").length, 0, "no silent refresh for a missing scope");
    assert.ok(store.get(EP), "the working sign-in is kept until a new one succeeds");
    // Sign in again from there.
    const r = await mcp.act({ action: "signin", server: "srv" });
    assert.ok(r.ok, r.why);
  } finally { await mcp.close(); c.done(); }
});

// ── LO8 WWW-AUTHENTICATE ────────────────────────────────────────────────────────────────────────────

test("LO8 the 401's resource_metadata leads discovery, before the well-known addresses", async () => {
  assert.equal(O.resourceMetadataOf("Bearer realm=\"x\", resource_metadata=\"https://meta.dev/custom-prm\""), "https://meta.dev/custom-prm");
  assert.equal(O.resourceMetadataOf("Bearer resource_metadata=\"http://evil.dev/prm\""), "", "https only (or this computer)");
  assert.deepEqual(O.insufficientScopeOf("Bearer error=\"insufficient_scope\", scope=\"files:write\""), { scope: "files:write" });
  assert.equal(O.insufficientScopeOf("Bearer error=\"invalid_token\""), null);
  const c = computer();
  const w = world({ noWellKnown: true, prmAt: "https://meta.dev/custom-prm" });
  addSrv(c);
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    await mcp.sync();
    assert.equal(statusOf(mcp, "srv").status, "needs authentication");
    const r = await mcp.act({ action: "signin", server: "srv" });
    assert.ok(r.ok, r.why);
    const au = new URL(r.signIn);
    assert.equal(au.origin + au.pathname, "https://auth.dev/authorize");
    assert.equal(au.searchParams.get("scope"), "custom", "the scopes of the metadata the header named");
    assert.ok(w.log.some((x) => x[0] === "custom-prm"));
    assert.ok(!w.log.some((x) => x[0] === "well-known"), "the well-known address not needed");
  } finally { await mcp.close(); c.done(); }
});

// ── LO9 PASTE THE CALLBACK ADDRESS ──────────────────────────────────────────────────────────────────

test("LO9 the browser's address pasted: another path or another sign-in's state refused (still waiting), this one finishes it", async () => {
  const c = computer();
  const w = world();
  addSrv(c);
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    await mcp.sync();
    assert.match((await mcp.act({ action: "signin-paste", server: "srv", url: "http://localhost:1/callback?code=a&state=b" })).why, /No sign-in to srv is waiting/);
    const r = await mcp.act({ action: "signin", server: "srv" });
    const au = new URL(r.signIn);
    const redirect = au.searchParams.get("redirect_uri"), state = au.searchParams.get("state");
    assert.equal(r.redirect, redirect);
    assert.match((await mcp.act({ action: "signin-paste", server: "srv", url: "not an address" })).why, /not a web address/);
    assert.match((await mcp.act({ action: "signin-paste", server: "srv", url: "https://evil.dev/callback?code=a&state=" + state })).why, /not this sign-in's address/);
    assert.match((await mcp.act({ action: "signin-paste", server: "srv", url: redirect + "?code=a&state=other" })).why, /different sign-in/);
    assert.match((await mcp.act({ action: "signin-paste", server: "srv", url: redirect + "?state=" + state })).why, /no sign-in code/);
    assert.equal(statusOf(mcp, "srv").signingIn, true, "still waiting");
    const ok = await mcp.act({ action: "signin-paste", server: "srv", url: redirect + "?code=pasted&state=" + state });
    assert.ok(ok.ok, ok.why);
    const s = statusOf(mcp, "srv");
    assert.equal(s.status, "connected"); assert.equal(s.signedIn, true); assert.equal(s.signingIn, false);
    assert.equal(w.log.find((x) => x[0] === "token")[1].code, "pasted");
    // The listener is closed: the redirect no longer answers.
    await sleep(300);
    await assert.rejects(visit(redirect + "?code=x&state=" + state));
    // An error the sign-in server put in the address ends it with that error.
    await mcp.act({ action: "signout", server: "srv" });
    const r2 = await mcp.act({ action: "signin", server: "srv" });
    const au2 = new URL(r2.signIn);
    const bad = await mcp.act({ action: "signin-paste", server: "srv", url: au2.searchParams.get("redirect_uri") + "?error=access_denied&state=" + au2.searchParams.get("state") });
    assert.equal(bad.ok, false); assert.match(bad.why, /access_denied/);
  } finally { await mcp.close(); c.done(); }
});

// ── LO13 PINNED SCOPES ──────────────────────────────────────────────────────────────────────────────

test("LO13 pinned scopes: saved as oauth.scopes, asked for in place of the discovered ones (offline_access added when offered), for web connectors too; a 403 names a scope they leave out", async () => {
  assert.deepEqual(M.checkServer({ name: "s", kind: "web", url: "https://x.dev/mcp", scopes: " a   b:c " }).config.oauth, { scopes: "a b:c" });
  assert.match(M.checkServer({ name: "s", kind: "web", url: "https://x.dev/mcp", scopes: "a \"b\"" }).error, /words separated by spaces/);
  assert.match(M.checkServer({ name: "s", kind: "computer", command: "node", scopes: "a" }).error, /web address only/);
  const c = computer();
  const w = world({ asScopes: ["read", "admin", "offline_access"], prmScopes: ["read", "admin"] });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  try {
    assert.ok((await mcp.act({ action: "add", name: "srv", kind: "web", url: "https://srv.dev/mcp", scope: "user", scopes: "read" })).ok);
    assert.deepEqual(coderJson(c).mcpServers.srv.oauth, { scopes: "read" });
    assert.equal(statusOf(mcp, "srv").scopes, "read");
    const r = await mcp.act({ action: "signin", server: "srv" });
    assert.equal(new URL(r.signIn).searchParams.get("scope"), "read offline_access", "pinned, not the server's read admin");
  } finally { await mcp.close(); c.done(); }
  // A 403 for a scope already pinned: just sign in again.
  const c2 = computer();
  const w2 = world({ good: ["live"] });
  addSrv(c2, { oauth: { scopes: "read write" } });
  const store = stored(c2, { access_token: "live", refresh_token: "r" });
  const mcp2 = L.makeLocalMcp({ home: c2.home, folder: c2.folder, choicesFile: c2.choicesFile, fetchFn: w2.fetchFn, auth: store });
  try {
    await mcp2.sync();
    const out = await mcp2.call(mcp2.tools().find((x) => x.tool === "write_thing").name, {});
    assert.equal(out.text, "error: MCP server \"srv\" needs additional permissions (scope: \"write\"). Sign in again from /mcp or the Connectors page.");
  } finally { await mcp2.close(); c2.done(); }
  // Web connectors (the Worker): the same pinned scopes and words.
  const W = await import("../src/coder-mcp.mjs");
  const meta = async (u) => String(u).includes("protected-resource") ? Response.json({ resource: "https://m.dev/mcp", authorization_servers: ["https://a.dev"], scopes_supported: ["read", "admin"] }) : String(u).includes("authorization-server") ? Response.json({ authorization_endpoint: "https://a.dev/a", token_endpoint: "https://a.dev/t", scopes_supported: ["read", "admin", "offline_access"] }) : new Response("", { status: 404 });
  assert.equal((await W.discover("https://m.dev/mcp", "", { fetchFn: meta, scopes: "read" })).scopes, "read offline_access");
  assert.equal((await W.discover("https://m.dev/mcp", "", { fetchFn: meta })).scopes, "read admin offline_access", "unpinned as before");
  assert.equal(W.cleanScopes(" a  b "), "a b");
  assert.equal(W.scopeWhy({ scopes: "read" }, "write"), "needs additional permissions (scope: \"write\"), which its pinned Scopes leave out: remove it and add it again with that scope in Scopes, then sign in");
  assert.equal(W.scopeWhy({}, ""), "needs more permissions: reconnect it to give them");
  assert.equal(new W.NeedsSignIn("Bearer error=\"insufficient_scope\", scope=\"files:write\"").needed, "files:write");
  const routes = readFileSync(join(here, "..", "src", "coder-routes.mjs"), "utf8");
  assert.match(routes, /scopes: side === "mates" \? "" : typeof body\.scopes === "string" \? body\.scopes : ""/);
  const mcpSrc = readFileSync(join(here, "..", "src", "coder-mcp.mjs"), "utf8");
  assert.match(mcpSrc, /discover\(connector\.url, wwwAuth, \{ fetchFn, scopes: connector\.scopes \|\| "", had \}\)/);
});

// ── THE PAGE IN REAL CHROMIUM ──────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const CID = "11111111-2222-4333-8444-555555555555", FOLDER = "/Users/ana/shop";
const authJs = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, start: async () => {}, init: async () => true, onChange: () => {} };";
const chatOf = (id) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const BRIDGE = `(() => {
  window.__opened = [];
  window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }), onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) },
    scheduled: { list: async () => [], ready: async () => true, onRun: () => () => {} } };
})();`;

function runnerFor(mcp) {
  const calls = [];
  const handler = async (o) => {
    if (o.op !== "call") return { ok: true };
    const [p, qs] = String(o.path || "").split("?");
    calls.push([o.method, o.path, o.body]);
    if (p === "/mcp") {
      if (/pending=1/.test(qs || "")) return { status: 200, body: { pending: [] } };
      if (o.method === "POST") { const r = await mcp.act(o.body || {}); return { status: r.ok ? 200 : 400, body: { ...r, servers: mcp.status() } }; }
      return { status: 200, body: { servers: await mcp.sync() } };
    }
    if (p === "/state") return { status: 200, body: { running: false, events: [], next: 0, background: [] } };
    if (p === "/git/changes") return { status: 200, body: { ok: true, repo: false } };
    if (p === "/bgstate") return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
    return { status: 200, body: { ok: true } };
  };
  return { handler, calls };
}

async function site(browser, runner) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light", userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], posts = [];
  await ctx.exposeBinding("__runner", (_s, o) => runner(o));
  const chat = { meta: chatOf("local-shop1"), events: [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
    if (u.pathname.startsWith("/api/")) {
      if (u.pathname === "/api/coder/projects/local-shop1") return j({ ok: true, project: chat.meta, events: chat.events, messages: [], queue: [] });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/projects/local-shop1/local-save") return j({ ok: true, project: chat.meta });
      if (m === "POST" && u.pathname === "/api/coder/connectors") { const b = JSON.parse(req.postData() || "{}"); posts.push(b); return j({ connector: { id: "c1", name: "acme", url: b.url, auth: "none", status: "auth", tools: [], ...(b.scopes ? { scopes: b.scopes } : {}) } }); }
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { cloudPaused: true, projects: [{ ...chat.meta }] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [], catalog: [], later: [] },
        "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors, posts };
}
const withBrowser = async (f) => { const b = await chromium.launch(); try { await f(b); } finally { await b.close(); } };
const shot = async (p, name, sel) => { if (!process.env.LOAUTH_SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const el = sel ? await p.$(sel) : null; await (el || p).screenshot({ path: join(SHOTS, name) }); };
const openChat = async (p) => { await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await sleep(250); };
const toConnectors = async (p) => { await p.evaluate(() => { history.pushState(null, "", "/plugins/connectors"); dispatchEvent(new PopStateEvent("popstate")); }); await p.waitForSelector(".mcx-row[data-row]", { timeout: 15000 }); };

test("LO10 Add local connector, Advanced: your own OAuth client and the sign-in port (Web only), saved as Claude Code saves them", skip, async () => {
  const c = computer();
  const w = world({ register: false });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  const run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      const { ctx, p, errors, posts } = await site(browser, run.handler);
      await openChat(p); await toConnectors(p);
      await p.click(".cx-add"); await p.click('.cx-addmenu [data-cx="local"]');
      await p.waitForSelector(".cx-lmadd");
      await p.fill("#lmUrl", "https://srv.dev/mcp");
      await p.click(".cx-lmadd .cx-adv2 summary");
      assert.match(await p.textContent(".cx-lmadd .cx-adv2 summary"), /Advanced: name, keys, sign-in, save for/);
      assert.ok(await p.isVisible("#lmCid")); assert.ok(await p.isVisible("#lmCsec")); assert.ok(await p.isVisible("#lmPort"));
      assert.equal(await p.getAttribute("#lmCsec", "type"), "password");
      assert.equal(await p.textContent("#lmCb"), "http://localhost:PORT/callback");
      await p.fill("#lmName", "slack");
      await p.fill("#lmCid", "my-app"); await p.fill("#lmCsec", "s3cret"); await p.fill("#lmPort", "8080");
      assert.ok(await p.isVisible("#lmScopes"));
      await p.fill("#lmScopes", "channels:read  chat:write");
      assert.equal(await p.textContent("#lmCb"), "http://localhost:8080/callback");
      const text = await p.textContent(".cx-lmadd");
      assert.doesNotMatch(text, /Claude|Anthropic/);
      await p.evaluate(() => { const d = document.querySelector(".cx-lmadd .cx-adv2"); d.scrollIntoView(); });
      await shot(p, "loauth-1215-add-advanced-light.png", ".cx-lmadd");
      // Command: the fields are for a web address only.
      await p.click('.cx-lmadd [data-kind="computer"]');
      assert.equal(await p.isVisible("#lmCid"), false); assert.equal(await p.isVisible("#lmPort"), false);
      await p.click('.cx-lmadd [data-kind="web"]');
      await p.click(".cx-lmadd [type=submit]");
      await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
      const cj = coderJson(c).projects[c.folder].mcpServers.slack;
      assert.deepEqual(cj, { type: "http", url: "https://srv.dev/mcp", oauth: { clientId: "my-app", callbackPort: 8080, scopes: "channels:read chat:write" } });
      assert.equal(authJson(c)["client-secret " + EP].client_secret, "s3cret");
      const sent = run.calls.find(([m, , b]) => m === "POST" && b && b.action === "add")[2];
      assert.equal(sent.clientId, "my-app"); assert.equal(sent.callbackPort, "8080");
      // A wrong port is said in the pop-up.
      await p.click(".cx-add"); await p.click('.cx-addmenu [data-cx="local"]');
      await p.fill("#lmUrl", "https://srv.dev/other"); await p.click(".cx-lmadd .cx-adv2 summary"); await p.fill("#lmName", "other"); await p.fill("#lmPort", "99999");
      await p.click(".cx-lmadd [type=submit]");
      await p.waitForSelector(".cx-lmadd .cx-addnote:has-text('1 to 65535')"); assert.ok(await p.evaluate(() => document.querySelector(".cx-lmadd").contains(document.activeElement)), "the window still has the keys");
      await p.keyboard.press("Escape");
      // Its detail says so.
      // (The list is drawn again every few seconds while it settles: clicked in the page, not waited on as "stable".)
      await p.waitForSelector('.mcx-row[data-row^="local:"]:has-text("slack")');
      await p.evaluate(() => document.querySelector('.mcx-row[data-row="local:slack"] .mcx-n').click());
      await p.waitForSelector("text=your own OAuth client");
      assert.match(await p.textContent(".mcx"), /sign-in port 8080/);
      assert.match(await p.textContent(".mcx"), /scopes: channels:read chat:write/);
      // The web pop-up has the same Scopes field (LO13).
      await p.evaluate(() => document.querySelector(".mks-page .cd-page-back").click());
      await p.waitForSelector(".cx-add");
      await p.evaluate(() => document.querySelector(".cx-add").click());
      await p.waitForSelector('.cx-addmenu [data-cx="custom"]');
      await p.evaluate(() => document.querySelector('.cx-addmenu [data-cx="custom"]').click());
      await p.waitForSelector(".mcx-add");
      await p.fill("#mcxUrl", "https://mcp.acme.dev/mcp");
      await p.click(".mcx-add .cx-adv2 summary");
      assert.match(await p.textContent(".mcx-add .cx-adv2 summary"), /what it may do/);
      await p.fill("#mcxScopes", "read write");
      await shot(p, "loauth-1215-web-scopes-light.png", ".mcx-add");
      await p.click(".mcx-add [type=submit]");
      await p.waitForFunction(() => !document.querySelector(".mcx-add"));
      assert.equal(posts[0].scopes, "read write");
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  } finally { await mcp.close(); c.done(); }
});

test("LO19 Escape shuts these two windows and never the page under them, also when nothing in the window has the keyboard", skip, async () => {
  const c = computer(); addSrv(c);
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: world().fetchFn }), run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      const { p, errors } = await site(browser, run.handler); await openChat(p); await toConnectors(p); await p.waitForSelector('.mcx-row[data-row^="local:"] [data-cx="l-signin"]', { timeout: 15000 });
      for (const [win, open] of [[".cx-lmadd", async () => { await p.click(".cx-add"); await p.click('.cx-addmenu [data-cx="local"]'); }], [".cx-lmsign", () => p.click('.mcx-row[data-row^="local:"] [data-cx="l-signin"]')]]) for (const away of [false, true]) {
        await open(); await p.waitForSelector(win); if (away) await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press("Escape"); await sleep(200);
        assert.equal(await p.locator(win).count(), 0, win + (away ? ", away" : "")); assert.equal(await p.locator(".mcx-row[data-row^='local:']").count(), 1, "the page stays"); assert.equal(await p.evaluate(() => location.pathname), "/plugins/connectors");
      }
      assert.deepEqual(errors, []);
    });
  } finally { await mcp.close(); c.done(); }
});

test("LO11 the sign-in pop-up: the browser's address pasted when its redirect fails (a wrong one said in the pop-up), then signed in", skip, async () => {
  const c = computer();
  const w = world();
  addSrv(c);
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  const run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      const { ctx, p, errors } = await site(browser, run.handler);
      await openChat(p); await toConnectors(p);
      await p.waitForSelector('.mcx-row[data-row^="local:"] [data-cx="l-signin"]', { timeout: 15000 });
      await p.click('.mcx-row[data-row^="local:"] [data-cx="l-signin"]');
      await p.waitForSelector(".cx-lmsign");
      const opened = await p.evaluate(() => window.__opened[0]);
      const au = new URL(opened);
      assert.equal(au.origin + au.pathname, "https://auth.dev/authorize");
      const t = await p.textContent(".cx-lmsign");
      assert.match(t, /Sign in to srv/); assert.match(t, /Open the sign-in page again/); assert.match(t, /address bar/);
      assert.doesNotMatch(t, /Claude|Anthropic/);
      // Open again.
      await p.click(".cx-lmsign [data-again]");
      assert.equal(await p.evaluate(() => window.__opened.length), 2);
      // A wrong address: said, and the pop-up stays.
      await p.fill("#lmPaste", au.searchParams.get("redirect_uri") + "?code=x&state=not-this-one");
      await p.click(".cx-lmsign [type=submit]");
      await p.waitForSelector(".cx-lmsign .cx-addnote:has-text('different sign-in')");
      await p.fill("#lmPaste", au.searchParams.get("redirect_uri") + "?code=pasted&state=" + au.searchParams.get("state"));
      await shot(p, "loauth-1215-paste-light.png", ".cx-lmsign");
      await p.click(".cx-lmsign [type=submit]");
      await p.waitForFunction(() => !document.querySelector(".cx-lmsign"));
      await p.waitForSelector("text=srv is signed in and connected.");
      assert.equal(statusOf(mcp, "srv").signedIn, true);
      assert.equal(w.log.find((x) => x[0] === "token")[1].code, "pasted");
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  } finally { await mcp.close(); c.done(); }
});

// (2026-12-31: “No” pressed at the app. One whose sign-in from before had ended was then called signed in; a new one's box waited on without a word.)
const sayNo = (url) => { const au = new URL(url); return visit(au.searchParams.get("redirect_uri") + "?error=access_denied&state=" + au.searchParams.get("state")); };
test("LO11b a sign-in that ends without one is known to have: never taken for the one from before, and forgotten at the next press", async () => {
  for (const before of [false, true]) {
    const c = computer(), w = world({ refreshRefused: true }); addSrv(c);
    const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, ...(before ? { auth: stored(c, { access_token: "stale", refresh_token: "r-old" }) } : {}) }), now = () => { const s = statusOf(mcp, "srv"); return [s.signedIn, s.signingIn, s.signInFailed === true]; };
    try {
      await mcp.sync(); assert.deepEqual(now(), [before, false, false]);
      let r = await mcp.act({ action: "signin", server: "srv" }); assert.deepEqual(now(), [before, true, false]); await sayNo(r.signIn); assert.ok(await until(() => !statusOf(mcp, "srv").signingIn)); assert.deepEqual(now(), [before, false, true]);
      // (Pressed again while one waits: that one is only given up for the new one.)
      r = await mcp.act({ action: "signin", server: "srv" }); assert.deepEqual(now(), [before, true, false]); await mcp.act({ action: "signin", server: "srv" }); await sleep(50); assert.deepEqual(now(), [before, true, false]);
      await signInVia(mcp, "srv"); assert.deepEqual(now(), [true, false, false]);
    } finally { await mcp.close(); c.done(); }
  }
});
test("LO11c “No” at the app closes the sign-in pop-up and says so on the page, with Sign in there again; a pasted address's own answer stays to be read", skip, async () => {
  const c = computer(), w = world({ refreshRefused: true }); addSrv(c); const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: stored(c, { access_token: "stale", refresh_token: "r-old" }) }), run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      const { ctx, p, errors } = await site(browser, run.handler), press = '.mcx-row[data-row^="local:"] [data-cx="l-signin"]'; await openChat(p); await toConnectors(p);
      await p.waitForSelector(press, { timeout: 15000 }); await p.click(press); await p.waitForSelector(".cx-lmsign"); await sayNo(await p.evaluate(() => window.__opened[0]));
      await p.waitForFunction(() => !document.querySelector(".cx-lmsign"), null, { timeout: 15000 }); await p.waitForSelector("text=The sign-in did not finish. Try again."); assert.doesNotMatch(await p.innerText(".mcx"), /signed in/);
      await p.click(press); await p.waitForSelector(".cx-lmsign"); const au = new URL(await p.evaluate(() => window.__opened[1])), at = (q) => au.searchParams.get("redirect_uri") + "?" + q + "&state=" + au.searchParams.get("state");
      await p.fill("#lmPaste", at("error=server_error")); await p.click(".cx-lmsign [type=submit]"); await p.waitForSelector(".cx-lmsign .cx-addnote:has-text('did not finish: server_error')"); await p.waitForTimeout(4000); assert.match(await p.innerText(".cx-lmsign .cx-addnote"), /server_error/);
      assert.deepEqual(errors, []); await ctx.close();
    });
  } finally { await mcp.close(); c.done(); }
});

test("LO12 /mcp add … --client-secret asks for the secret in a masked box, never in the chat; /mcp's Sign in opens the same pop-up", skip, async () => {
  const c = computer();
  const w = world({ register: false });
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn });
  const run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      const { ctx, p, errors } = await site(browser, run.handler);
      await openChat(p);
      await p.fill("#cdIn", "/mcp add --client-id my-app --client-secret --callback-port 8181 slack https://srv.dev/mcp"); await p.press("#cdIn", "Enter");
      await p.waitForSelector(".cx-lmsecret", { timeout: 15000 });
      assert.equal(await p.getAttribute("#lmSecret", "type"), "password");
      await p.fill("#lmSecret", "typed-secret");
      await p.click(".cx-lmsecret [type=submit]");
      await p.waitForSelector("text=Added slack", { timeout: 15000 });
      assert.deepEqual(coderJson(c).projects[c.folder].mcpServers.slack.oauth, { clientId: "my-app", callbackPort: 8181 });
      assert.equal(authJson(c)["client-secret " + EP].client_secret, "typed-secret");
      assert.doesNotMatch(await p.textContent("body"), /typed-secret/);
      // /mcp's Sign in: the browser and the same pop-up.
      await p.fill("#cdIn", "/mcp"); await p.press("#cdIn", "Enter");
      await p.waitForSelector('.cd-mcp [data-mcpa="signin"]', { timeout: 15000 });
      await p.click('.cd-mcp [data-mcpa="signin"]');
      await p.waitForSelector(".cx-lmsign");
      const au = new URL(await p.evaluate(() => window.__opened[0]));
      assert.equal(au.searchParams.get("client_id"), "my-app"); assert.equal(au.searchParams.get("redirect_uri"), "http://localhost:8181/callback");
      await p.click(".cx-lmsign .cd-sure-no");
      await p.waitForFunction(() => !document.querySelector(".cx-lmsign"));
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  } finally { await mcp.close(); c.done(); }
});

test("LO12b what a press in the /mcp window could not do is said in it, and so is a sign-in that did not finish; the next press takes the words away", skip, async () => {
  const c = computer(), o = { register: false }, w = world(o); addSrv(c); const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn }), run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      const { ctx, p, errors } = await site(browser, run.handler), press = '.cd-mcp [data-mcpa="signin"]', says = (t) => p.waitForFunction((x) => (((document.querySelector('.cd-mcp [role="status"]') || {}).textContent) || "").includes(x), t, { timeout: 15000 });
      await openChat(p); await p.fill("#cdIn", "/mcp"); await p.press("#cdIn", "Enter"); await p.waitForSelector(press, { timeout: 15000 }); assert.equal(await p.locator('.cd-mcp [role="status"]').count(), 0);
      const why = (await mcp.act({ action: "signin", server: "srv" })).why; assert.ok(why); await p.click(press); await says(why.slice(0, 60)); assert.equal(await p.locator(".cx-lmsign").count(), 0);
      addSrv(c, { oauth: { clientId: "my-app" } }); await mcp.sync(); await p.click(press); await p.waitForSelector(".cx-lmsign"); assert.equal(await p.locator('.cd-mcp [role="status"]').count(), 0);
      await sayNo(await p.evaluate(() => window.__opened[0])); await says("The sign-in did not finish. Try again."); assert.equal(await p.locator(".cx-lmsign").count(), 0); await shot(p, "loauth-1215-mcp-said-light.png", ".cd-mcp");
      assert.deepEqual(errors, []); await ctx.close();
    });
  } finally { await mcp.close(); c.done(); }
});
