// SIGNING IN TO A WEB MCP SERVER FROM THIS COMPUTER (2026-12-09; Claude Code's MCP docs, "Authenticate with remote MCP
// servers": a server that needs it shows "needs authentication" in /mcp, where "Authenticate" opens the browser to sign in,
// "Authentication tokens are stored securely and refreshed automatically", and "Clear authentication" signs out). The MCP
// authorization spec's steps, all from this computer: the server's protected-resource metadata (or its own origin), the
// authorization server's metadata, dynamic client registration, then the code flow with PKCE, its answer caught on
// http://127.0.0.1:<port>/callback. The sign-ins are kept in ~/.coder/mcp-auth.json (only the person can read it), by the
// server's endpoint; never sent to Coder's server.
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

export const SIGNIN_MS = 5 * 60 * 1000;
const b64url = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** The sign-ins file: get(endpoint), set(endpoint, rec), clear(endpoint). */
export function authStore(home) {
  const file = home ? join(home, ".coder", "mcp-auth.json") : "";
  const read = () => { try { if (!file || !existsSync(file)) return {}; const j = JSON.parse(readFileSync(file, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch { return {}; } };
  const write = (j) => { if (!file) return; mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); const tmp = file + ".tmp-" + process.pid; writeFileSync(tmp, JSON.stringify(j, null, 2), { mode: 0o600 }); renameSync(tmp, file); };
  return {
    file,
    get: (ep) => { const r = read()[ep]; return r && typeof r === "object" ? r : null; },
    set: (ep, rec) => { const j = read(); j[ep] = rec; write(j); },
    clear: (ep) => { const j = read(); if (!(ep in j)) return false; delete j[ep]; write(j); return true; },
  };
}

async function getJson(fetchFn, url) {
  try { const r = await fetchFn(url, { headers: { accept: "application/json", "mcp-protocol-version": "2025-06-18" }, signal: AbortSignal.timeout(10_000) }); if (!r.ok) return null; const j = await r.json().catch(() => null); return j && typeof j === "object" ? j : null; } catch { return null; }
}

/** The server's authorization endpoints: { authorize, token, register, scopes, resource } (the spec's fallbacks when its metadata is missing). */
export async function discover(serverUrl, fetchFn = fetch) {
  const u = new URL(serverUrl);
  const path = u.pathname.replace(/\/$/, "");
  const prm = (path && (await getJson(fetchFn, u.origin + "/.well-known/oauth-protected-resource" + path))) || (await getJson(fetchFn, u.origin + "/.well-known/oauth-protected-resource"));
  const issuer = prm && Array.isArray(prm.authorization_servers) && typeof prm.authorization_servers[0] === "string" ? prm.authorization_servers[0] : u.origin;
  const iu = new URL(issuer);
  const ip = iu.pathname.replace(/\/$/, "");
  const meta = (ip && (await getJson(fetchFn, iu.origin + "/.well-known/oauth-authorization-server" + ip))) || (await getJson(fetchFn, iu.origin + "/.well-known/oauth-authorization-server")) || (await getJson(fetchFn, iu.origin + "/.well-known/openid-configuration" + ip)) || {};
  return {
    authorize: String(meta.authorization_endpoint || iu.origin + "/authorize"),
    token: String(meta.token_endpoint || iu.origin + "/token"),
    register: String(meta.registration_endpoint || (meta.authorization_endpoint ? "" : iu.origin + "/register")),
    scopes: Array.isArray(prm && prm.scopes_supported) ? prm.scopes_supported.filter((s) => typeof s === "string") : [],
    resource: String((prm && prm.resource) || serverUrl),
  };
}

/** A small server on 127.0.0.1 that takes the one answer: { port, wait: Promise<{ code, state, error }>, close() }. */
export function listenOnce({ ms = SIGNIN_MS } = {}) {
  return new Promise((ok, no) => {
    let done = null;
    const wait = new Promise((res) => { done = res; });
    const srv = createServer((req, res) => {
      const u = new URL(req.url || "/", "http://127.0.0.1");
      if (u.pathname !== "/callback") { res.writeHead(404); res.end(); return; }
      const error = u.searchParams.get("error") || "";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><meta charset=utf-8><title>Signed in</title><body style=\"font:16px system-ui;padding:40px\">" + (error ? "The sign-in did not finish: " + error.replace(/[<>&"]/g, "") : "Signed in. You can close this tab and go back to Go Farther.") + "</body>");
      done({ code: u.searchParams.get("code") || "", state: u.searchParams.get("state") || "", error });
    });
    const t = setTimeout(() => done({ code: "", state: "", error: "the sign-in took longer than 5 minutes" }), ms);
    wait.finally(() => { clearTimeout(t); setTimeout(() => srv.close(), 200); });
    srv.on("error", no);
    srv.listen(0, "127.0.0.1", () => ok({ port: srv.address().port, wait, close: () => done({ code: "", state: "", error: "cancelled" }) }));
  });
}

/**
 * STARTS A SIGN-IN: → { url } (the page opens it in the browser), and `finished` resolves { ok, why? } once the browser comes
 * back and the code is exchanged (the tokens then saved under `endpoint`).
 */
export async function startSignIn({ serverUrl, name = "", endpoint, store, fetchFn = fetch, listen = listenOnce } = {}) {
  const ep = await discover(serverUrl, fetchFn);
  const cb = await listen();
  const redirect = "http://127.0.0.1:" + cb.port + "/callback";
  let clientId = "", clientSecret = "";
  if (ep.register) {
    try {
      const r = await fetchFn(ep.register, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ client_name: "Go Farther Coder" + (name ? " (" + name + ")" : ""), redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), signal: AbortSignal.timeout(10_000) });
      const j = r.ok ? await r.json().catch(() => null) : null;
      if (j && typeof j.client_id === "string") { clientId = j.client_id; clientSecret = typeof j.client_secret === "string" ? j.client_secret : ""; }
    } catch { /* below */ }
  }
  if (!clientId) { cb.close(); return { error: "This server does not let Go Farther register for a sign-in." }; }
  const verifier = b64url(randomBytes(32));
  const state = b64url(randomBytes(16));
  const au = new URL(ep.authorize);
  au.searchParams.set("response_type", "code");
  au.searchParams.set("client_id", clientId);
  au.searchParams.set("redirect_uri", redirect);
  au.searchParams.set("code_challenge", b64url(createHash("sha256").update(verifier).digest()));
  au.searchParams.set("code_challenge_method", "S256");
  au.searchParams.set("state", state);
  au.searchParams.set("resource", ep.resource);
  if (ep.scopes.length) au.searchParams.set("scope", ep.scopes.join(" "));
  const finished = cb.wait.then(async (got) => {
    if (got.error) return { ok: false, why: got.error };
    if (got.state !== state || !got.code) return { ok: false, why: "the sign-in's answer did not match" };
    const tok = await tokenCall(fetchFn, ep.token, { grant_type: "authorization_code", code: got.code, redirect_uri: redirect, code_verifier: verifier, client_id: clientId, resource: ep.resource, ...(clientSecret ? { client_secret: clientSecret } : {}) });
    if (!tok.access_token) return { ok: false, why: tok.why || "no token came back" };
    store.set(endpoint, { access_token: tok.access_token, refresh_token: tok.refresh_token || "", expires_at: tok.expires_in ? Date.now() + Number(tok.expires_in) * 1000 : 0, token_endpoint: ep.token, client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}), resource: ep.resource, at: Date.now() });
    return { ok: true };
  });
  return { url: au.toString(), finished };
}

async function tokenCall(fetchFn, url, form) {
  try {
    const r = await fetchFn(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(15_000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) return { why: "the token answer was HTTP " + r.status };
    return j;
  } catch (e) { return { why: String((e && e.message) || e) }; }
}

/** The saved access token for an endpoint, refreshed first when it has run out (and a refresh token is there); "" when none. */
export async function tokenFor(endpoint, store, fetchFn = fetch, now = Date.now()) {
  const rec = store && store.get(endpoint);
  if (!rec || !rec.access_token) return "";
  if (!rec.expires_at || rec.expires_at - 60_000 > now) return rec.access_token;
  if (!rec.refresh_token || !rec.token_endpoint) return rec.access_token;
  const tok = await tokenCall(fetchFn, rec.token_endpoint, { grant_type: "refresh_token", refresh_token: rec.refresh_token, client_id: rec.client_id, ...(rec.resource ? { resource: rec.resource } : {}), ...(rec.client_secret ? { client_secret: rec.client_secret } : {}) });
  if (!tok.access_token) return rec.access_token;
  store.set(endpoint, { ...rec, access_token: tok.access_token, refresh_token: tok.refresh_token || rec.refresh_token, expires_at: tok.expires_in ? now + Number(tok.expires_in) * 1000 : 0 });
  return tok.access_token;
}
