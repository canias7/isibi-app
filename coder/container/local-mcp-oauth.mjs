// SIGNING IN TO A WEB MCP SERVER FROM THIS COMPUTER (2026-12-09; Claude Code's MCP docs, "Authenticate with remote MCP
// servers": a server that needs it shows "needs authentication" in /mcp, where "Authenticate" opens the browser to sign in,
// "Authentication tokens are stored securely and refreshed automatically", and "Clear authentication" signs out). The MCP
// authorization spec's steps, all from this computer: the server's protected-resource metadata (or its own origin), the
// authorization server's metadata, dynamic client registration, then the code flow with PKCE, its answer caught on
// http://localhost:<port>/callback. The sign-ins are kept in ~/.coder/mcp-auth.json (only the person can read it), by the
// server's endpoint; never sent to Coder's server.
// (2026-12-15, Claude Code's mcp.md "Use a fixed OAuth callback port", "Use pre-configured OAuth credentials", "Restrict
// OAuth scopes" and the paste-the-callback-URL tip: the connector's own `oauth.clientId` (its secret kept in this same file,
// never in the settings file) in place of registration, `oauth.callbackPort` for the answer's port, `offline_access` added to
// the scopes when the sign-in server offers it, discovery from a 401's WWW-Authenticate `resource_metadata`, and `paste` for
// the browser's address when its redirect to this computer fails.)
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { renameSync } from "node:fs";
import { join } from "node:path";
import { askedScopes } from "./coder-mcperr.mjs";
import { sameSite, issuerOf } from "./mcp-site.mjs";
import { readObj, writeWhole, inTurn, oneAtATime } from "./keep-json.mjs";

export const SIGNIN_MS = 5 * 60 * 1000;
const b64url = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** The sign-ins file: get(endpoint), set(endpoint, rec), clear(endpoint); and a connector's own client secret (Claude Code:
 * "stored securely in your system keychain (macOS) or a credentials file, not in your config"): getSecret, setSecret,
 * clearSecret. The secret stays through Clear sign-in and goes with Remove.
 * (WHOSE IT IS, 2026-12-29: two connectors may be the same app at one address, each with an account of its own. A sign-in or secret at the
 * address alone says whose it is in `for` (signInsOf below); another connector's there is kept at the address with its name after it.
 * `mark(ep, patch)` adds that to one saved by an earlier version, `markSecret` the same for a secret, `secretRec` the whole record.) */
const secretKey = (ep) => "client-secret " + ep;
export function authStore(home) {
  const file = home ? join(home, ".coder", "mcp-auth.json") : "";
  const read = () => (file && readObj(file)) || {};
  // (Changed in turn with the other chats' runners; a file that can't be read is put aside as <name>.damaged, never written over. 2026-12-29.)
  const change = (fn) => {
    if (!file) return false;
    return inTurn(file, () => {
      let j = readObj(file);
      if (!j) { try { renameSync(file, file + ".damaged"); } catch { /* the write says why */ } j = {}; }
      if (fn(j) === false) return false;
      writeWhole(file, JSON.stringify(j, null, 2));
      return true;
    });
  };
  const own = (j, k) => (Object.hasOwn(j, k) && j[k] && typeof j[k] === "object" ? j[k] : null);
  return {
    file,
    get: (ep) => own(read(), ep),
    set: (ep, rec) => { change((j) => { j[ep] = rec; }); },
    clear: (ep) => change((j) => { if (!(ep in j)) return false; delete j[ep]; }),
    getSecret: (ep) => { const r = own(read(), secretKey(ep)); return r && typeof r.client_secret === "string" ? r.client_secret : ""; },
    mark: (ep, patch) => change((j) => { const r = own(j, ep); if (!r || r.for || r.shared) return false; j[ep] = { ...r, ...patch }; }),
    markSecret: (ep, patch) => change((j) => { const r = own(j, secretKey(ep)); if (!r || r.for || r.shared) return false; j[secretKey(ep)] = { ...r, ...patch }; }),
    secretRec: (ep) => own(read(), secretKey(ep)),
    setSecret: (ep, secret, more = {}) => { change((j) => { if (secret) j[secretKey(ep)] = { client_secret: String(secret), ...more }; else if (secretKey(ep) in j) delete j[secretKey(ep)]; else return false; }); },
    clearSecret: (ep) => change((j) => { if (!(secretKey(ep) in j)) return false; delete j[secretKey(ep)]; }),
  };
}

/**
 * EACH CONNECTOR'S OWN SIGN-IN (2026-12-29). Until then a sign-in was kept by the server's address alone, so an app added twice, one for
 * work and one for home, used whichever account signed in last. `who` is the connector, { id, ep }: `id` its name and where it is saved,
 * `ep` its address (local-mcp.mjs). `others(who, secret)`: how many other connectors on this computer are at that address (`secret`: with
 * an OAuth client of their own), or "same" when all of those have this one's client.
 * One saved by an earlier version goes on when it can only be this connector's; when it may be another's, nobody gets it (`shared`) and
 * each is asked to sign in again. It stays at its old place, where a chat still open with the earlier version looks for it.
 */
export function signInsOf(auths, others) {
  const at = (who) => who.ep + " " + who.id;
  const mark = (fn, ep, patch) => { if (typeof fn === "function") try { fn(ep, patch); } catch { /* asked again the next time */ } };
  /** Where this connector's sign-in is saved, or "" when it has none. */
  const key = (who) => {
    if (auths.get(at(who))) return at(who);
    const old = auths.get(who.ep);
    if (!old || old.shared) return "";
    if (old.for) return old.for === who.id ? who.ep : "";
    if (others(who, false)) { mark(auths.mark, who.ep, { shared: true }); return ""; }
    mark(auths.mark, who.ep, { for: who.id });
    return who.ep;
  };
  const secretKeyOf = (who) => {
    if (typeof auths.secretRec !== "function") return who.ep;
    if (auths.secretRec(at(who))) return at(who);
    const old = auths.secretRec(who.ep);
    if (!old || old.shared) return "";
    if (old.for) return old.for === who.id ? who.ep : "";
    const n = others(who, true);
    if (n === "same") return who.ep;
    mark(auths.markSecret, who.ep, n ? { shared: true } : { for: who.id });
    return n ? "" : who.ep;
  };
  const get = (who) => { const k = key(who); return k ? auths.get(k) : null; };
  const set = (who, rec) => { const old = auths.get(who.ep); auths.set(auths.get(at(who)) || (old && !old.shared && old.for !== who.id) ? at(who) : who.ep, { ...rec, for: who.id }); };
  const secret = (who) => { const k = secretKeyOf(who); return (k && typeof auths.getSecret === "function" && auths.getSecret(k)) || ""; };
  return {
    key, get, secret,
    /** Whether an earlier sign-in at its address may be another connector's, so it must sign in again. */
    unsure: (who) => { if (key(who)) return false; const old = auths.get(who.ep); return !!(old && old.shared); },
    /** The store a new sign-in of this connector is given: it is saved as this one's, wherever its address was already used. */
    storeOf: (who) => ({ ...auths, get: () => get(who), set: (_ep, rec) => set(who, rec), clear: () => { const k = key(who); return k ? auths.clear(k) : false; }, getSecret: () => secret(who) }),
    setSecret: (who, value) => { const old = auths.secretRec(who.ep), own = auths.secretRec(at(who)); if (value) auths.setSecret(own || (old && !old.shared && old.for !== who.id) ? at(who) : who.ep, value, { for: who.id }); else { const k = secretKeyOf(who); if (k) auths.clearSecret(k); } },
    clearSecret: (who) => { const old = auths.secretRec(who.ep), k = secretKeyOf(who); if (k && !(k === who.ep && old && !old.for && others(who, true))) auths.clearSecret(k); else if (old && old.shared) auths.clearSecret(who.ep); },
    /** Forgets its sign-in, and one nobody can say whose it is. */
    forget: async (who, fetchFn) => {
      const old = auths.get(who.ep), k = key(who) || (old && old.shared ? who.ep : "");
      if (k) await revokeAndClear(k, auths, fetchFn).catch(() => auths.clear(k));
    },
  };
}

// (`busy`: told when it gave no answer, or said it can't answer now: that is not the same as having none. 2026-12-31, as src/coder-mcp.mjs getMeta.)
const isBusy = (r) => r.status === 429 || r.status >= 500;
async function getJson(fetchFn, url, busy = () => {}) {
  try { const r = await fetchFn(url, { headers: { accept: "application/json", "mcp-protocol-version": "2025-06-18" }, signal: AbortSignal.timeout(10_000) }); if (isBusy(r)) busy(); if (!r.ok) return null; const j = await r.json().catch(() => null); return j && typeof j === "object" ? j : null; } catch { busy(); return null; }
}

/**
 * SAFE ADDRESSES FOR THE SIGN-IN'S SECRETS (2026-12-09; the reference app's OAuth hardening: "HTTPS-only token endpoints",
 * no redirects on token calls): https, or http only to this computer itself (127.0.0.1, ::1, localhost).
 */
export function safeAuthUrl(url) {
  try { const u = new URL(String(url)); if (u.protocol === "https:") return true; return u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname.toLowerCase()); } catch { return false; }
}

/** A 401's `WWW-Authenticate: Bearer resource_metadata="…"` (RFC 9728 §5.1): the address, or "". */
export function resourceMetadataOf(header) {
  const m = /resource_metadata="([^"]+)"/i.exec(String(header || ""));
  return m && safeAuthUrl(m[1]) ? m[1] : "";
}
/** A 403's `WWW-Authenticate: Bearer error="insufficient_scope", scope="…"` (RFC 6750 §3.1): { scope } or null. */
export function insufficientScopeOf(header) {
  const h = String(header || "");
  if (!/error="?insufficient_scope/i.test(h)) return null;
  const m = /scope="([^"]*)"/i.exec(h);
  return { scope: m ? m[1].trim() : "" };
}

/**
 * The server's authorization endpoints: { authorize, token, register, revoke, issuer, issParam, scopes, resource, authMethods }
 * (the spec's fallbacks when its metadata is missing). `oauth`: the connector's own `oauth` settings, `scopes` (a string or a
 * list: pinned, used in place of the server's) and `authServerMetadataUrl` (an https address of the authorization server's
 * metadata, read in place of discovery; its scopes_supported then used when none are pinned). `wwwAuth`: the
 * WWW-Authenticate of the server's 401, whose resource_metadata is read before the well-known addresses (Claude Code: "A
 * custom server that returns a WWW-Authenticate header pointing to its authorization server gets the same automatic
 * discovery"). `offline_access` is added to the scopes when the sign-in server lists it (mcp.md: "If the authorization server
 * advertises offline_access in scopes_supported, Claude Code appends it to the pinned scopes").
 */
export async function discover(serverUrl, fetchFn = fetch, oauth = null, wwwAuth = "", had = "") {
  const o = oauth && typeof oauth === "object" ? oauth : {};
  let busy = false; const ask = (u) => getJson(fetchFn, u, () => { busy = true; });
  const u = new URL(serverUrl);
  const path = u.pathname.replace(/\/$/, "");
  const hinted = resourceMetadataOf(wwwAuth);
  const prm = (hinted && (await ask(hinted))) || (path && (await ask(u.origin + "/.well-known/oauth-protected-resource" + path))) || (await ask(u.origin + "/.well-known/oauth-protected-resource"));
  let issuer = prm && Array.isArray(prm.authorization_servers) && typeof prm.authorization_servers[0] === "string" ? prm.authorization_servers[0] : u.origin;
  let meta = null;
  const override = typeof o.authServerMetadataUrl === "string" ? o.authServerMetadataUrl.trim() : "";
  if (override) {
    if (!/^https:\/\//i.test(override)) throw new Error("oauth.authServerMetadataUrl must be an https address");
    meta = await ask(override);
    if (!meta) throw new Error("the sign-in settings at oauth.authServerMetadataUrl could not be read");
    if (typeof meta.issuer === "string" && meta.issuer) issuer = meta.issuer;
  }
  const iu = new URL(issuer);
  const ip = iu.pathname.replace(/\/$/, "");
  // (An issuer with a path has its own settings there: every place of its own first, the site's root last, as the Worker's discover. 2026-12-30.)
  if (!meta) meta = (ip && (await ask(iu.origin + "/.well-known/oauth-authorization-server" + ip))) || (ip && ((await ask(iu.origin + "/.well-known/openid-configuration" + ip)) || (await ask(iu.origin + ip + "/.well-known/openid-configuration")))) || (await ask(iu.origin + "/.well-known/oauth-authorization-server")) || (!ip && (await ask(iu.origin + "/.well-known/openid-configuration"))) || {};
  const pinned = Array.isArray(o.scopes) ? o.scopes.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()) : typeof o.scopes === "string" ? o.scopes.split(/\s+/).filter(Boolean) : [];
  const listed = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === "string" && s) : []);
  const scopes = pinned.length ? pinned : override && listed(meta.scopes_supported).length ? listed(meta.scopes_supported) : askedScopes(listed(prm && prm.scopes_supported), wwwAuth, had);
  // (Alone only where that leaves nothing else out: src/coder-mcp.mjs, discover.)
  const lists = listed(meta.scopes_supported);
  if (lists.includes("offline_access") && !scopes.includes("offline_access") && (scopes.length || lists.every((x) => x === "openid" || x === "offline_access"))) scopes.push("offline_access");
  // (MCP: no sign-in with a server whose settings say it has no S256.)
  if (Array.isArray(meta.code_challenge_methods_supported) && !meta.code_challenge_methods_supported.includes("S256")) throw new Error("this MCP server's sign-in does not support PKCE (S256), so Go Farther will not sign in to it");
  // (The sign-in is for this server: a `resource` on another company's site is not it, so this server's own address is asked for,
  // as the Worker's discover does, src/coder-mcp.mjs. 2026-12-29.)
  const named = prm && typeof prm.resource === "string" ? prm.resource : "";
  return {
    authorize: String(meta.authorization_endpoint || iu.origin + "/authorize"),
    token: String(meta.token_endpoint || iu.origin + "/token"),
    register: String(meta.registration_endpoint || (meta.authorization_endpoint ? "" : iu.origin + "/register")),
    revoke: typeof meta.revocation_endpoint === "string" ? meta.revocation_endpoint : "",
    // (RFC 9207: the issuer the sign-in's answer must name, and whether it promised to name it.)
    issuer: issuerOf(meta, issuer),
    issParam: meta.authorization_response_iss_parameter_supported === true,
    scopes,
    resource: named && sameSite(named, serverUrl) ? named : String(serverUrl),
    authMethods: listed(meta.token_endpoint_auth_methods_supported),
    // (Client ID Metadata Documents: the server reads Go Farther's client document by its address, so nothing is registered.)
    cimd: meta.client_id_metadata_document_supported === true,
    // (Whether its sign-in page may be asked for the person's yes: startSignIn.)
    consent: !Array.isArray(meta.prompt_values_supported) || meta.prompt_values_supported.includes("consent"),
    // (No settings read, and one of its places gave no answer: it may well have them.)
    busy: busy && !meta.authorization_endpoint,
  };
}

/** RFC 9207: the answer's `iss` must be the issuer; one that promised to send it must. → "" or why not. */
export function issProblem(got, ep) {
  const iss = String((got && got.iss) || "");
  if (iss && iss !== ep.issuer) return "the sign-in's answer came from a different server (" + iss.slice(0, 100) + ")";
  if (!iss && ep.issParam) return "the sign-in's answer did not say which server it came from";
  return "";
}

/** The page the browser ends on: a heading, and what to do now. */
const backPage = (title, text) => {
  const t = (s) => String(s).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  return "<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content=\"width=device-width\"><title>" + t(title) + "</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui;margin:0 auto;padding:40px 24px;max-width:520px;overflow-wrap:anywhere}</style><body>" + t(text) + "</body></html>";
};
/**
 * THE SIGN-IN'S ANSWER ON THIS COMPUTER: a small server that takes the one answer at /callback, on 127.0.0.1 and ::1 (the
 * redirect names `localhost`, which a browser may reach at either): { port, wait: Promise<{ code, state, iss, error }>,
 * close(), give(answer) }. `port`: the connector's fixed port (Claude Code's `--callback-port`), else any free one; a fixed port
 * already in use is an error that says so. `give`: an answer pasted from the browser's address bar. `expect(state)` (2026-12-29): only
 * that sign-in's answer counts, any other visit ends nothing, and the browser's page waits for `say({ ok, why })`, so it says Signed in
 * only when that is so.
 */
export function listenOnce({ ms = SIGNIN_MS, port = 0 } = {}) {
  return new Promise((ok, no) => {
    let done = null, state = "", held = null, said = null;
    const show = (res, r) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8", connection: "close" }); res.end(r.ok ? backPage("Signed in", "Signed in. You can close this tab and go back to Go Farther.") : backPage("Not signed in", "The sign-in did not finish: " + String(r.why || "no reason was given").slice(0, 500) + (/[.!?]$/.test(String(r.why)) ? "" : ".") + " Go back to Go Farther to try again.")); };
    const say = (r) => { said = r; if (held) { show(held, r); held = null; } };
    const wait = new Promise((res) => { done = res; });
    const answer = (req, res) => {
      const u = new URL(req.url || "/", "http://localhost");
      if (u.pathname !== "/callback") { res.writeHead(404); res.end(); return; }
      const error = u.searchParams.get("error") || "", got = { code: u.searchParams.get("code") || "", state: u.searchParams.get("state") || "", iss: u.searchParams.get("iss") || "", error };
      // (A sign-in server that leaves the state out of its refusal: still this one's, as nothing else is waiting here.)
      if (state && ((got.state !== state && !(error && !got.state)) || (!got.code && !error))) { res.writeHead(400, { "content-type": "text/html; charset=utf-8", connection: "close" }); res.end(backPage("Not this sign-in", "This page is not from the sign-in Go Farther is waiting for. Go back to Go Farther, and sign in from there.")); return; }
      if (!state) show(res, error ? { ok: false, why: error } : { ok: true }); else if (said) show(res, said); else held = res;
      done(got);
    };
    const v4 = createServer(answer), v6 = createServer(answer);
    const t = setTimeout(() => done({ code: "", state: "", error: "the sign-in took longer than 5 minutes" }), ms);
    // (Its port is free again at once; the browser's page, being answered, still gets its answer. 2026-12-26.)
    wait.finally(() => { clearTimeout(t); v4.close(); try { v6.close(); } catch { /* not open */ } const end = (n) => setTimeout(() => { if (held && n < 60) return end(n + 1); v4.closeAllConnections(); v6.closeAllConnections(); }, 1000).unref(); end(0); });
    v4.on("error", (e) => {
      clearTimeout(t);
      no(port && e && e.code === "EADDRINUSE" ? new Error("The sign-in port " + port + " is already in use on this computer. Close the program using it, or pick another sign-in port.") : e);
    });
    v4.listen(port, "127.0.0.1", () => {
      const got = v4.address().port;
      const ready = () => ok({ port: got, wait, close: () => done({ code: "", state: "", error: "cancelled" }), give: (a) => done(a), expect: (s) => { state = String(s); }, say });
      v6.on("error", ready); // (No ::1 on this computer, or that port taken there: 127.0.0.1 alone.)
      v6.listen(got, "::1", ready);
    });
  });
}

/** The client's credentials on a token, refresh or revoke call: in the form (client_secret_post) or as Basic (client_secret_basic, RFC 6749 §2.3.1's default). */
function clientAuth(form, { client_id = "", client_secret = "", auth_method = "" } = {}) {
  if (!client_secret) return { form: { ...form, client_id }, headers: {} };
  // (A sign-in saved before 2026-12-15 names no method: the secret went in the form, as it still does.)
  if (auth_method !== "client_secret_basic") return { form: { ...form, client_id, client_secret }, headers: {} };
  const enc = (x) => encodeURIComponent(x).replace(/%20/g, "+");
  return { form, headers: { authorization: "Basic " + Buffer.from(enc(client_id) + ":" + enc(client_secret)).toString("base64") } };
}
/** How the sign-in server takes a client secret: post only when it lists post and not basic (Claude Code sends the secret for servers requiring client_secret_post). */
const authMethodOf = (methods) => (methods.includes("client_secret_post") && !methods.includes("client_secret_basic") ? "client_secret_post" : "client_secret_basic");

/** The sign-in's redirect address: http://localhost:<port>/callback (Claude Code's form; a server that matches it exactly needs it so). */
export const redirectFor = (port) => "http://localhost:" + port + "/callback";

/**
 * STARTS A SIGN-IN: → { url } (the page opens it in the browser), `finished` resolves { ok, why? } once the browser comes
 * back and the code is exchanged (the tokens then saved under `endpoint`), and `paste(address)` finishes it with the address
 * the browser shows when its redirect to this computer fails ({ ok, why? }; a different sign-in's address is refused and the
 * sign-in keeps waiting); `cancel()` ends the wait. `oauth.clientId` (with its secret from the store) is used in place of registration;
 * `oauth.callbackPort` fixes the answer's port. With no `oauth.clientId`, a server that reads Client ID Metadata Documents gets
 * `clientDocUrl` (Go Farther's local client document) as the id; otherwise the app registers on the fly as before.
 */
export async function startSignIn({ serverUrl, name = "", endpoint, store, fetchFn = fetch, listen = listenOnce, oauth = null, wwwAuth = "", clientDocUrl = "" } = {}) {
  const o = oauth && typeof oauth === "object" ? oauth : {};
  const last = store && typeof store.get === "function" ? store.get(endpoint) : null;
  const ep = await discover(serverUrl, fetchFn, o, wwwAuth, last && last.scope);
  if (!safeAuthUrl(ep.token)) return { error: "This server's token address is not https, so Go Farther will not sign in to it." };
  if (!safeAuthUrl(ep.authorize)) return { error: "This server's sign-in page is not an https address, so Go Farther will not open it." };
  const fixed = Number(o.callbackPort);
  let cb;
  try { cb = await listen({ port: Number.isInteger(fixed) && fixed > 0 && fixed < 65536 ? fixed : 0 }); } catch (e) { return { error: String((e && e.message) || e) }; }
  const redirect = redirectFor(cb.port);
  let clientId = typeof o.clientId === "string" ? o.clientId.trim() : "", clientSecret = "", authMethod = "";
  if (clientId) { clientSecret = (store && typeof store.getSecret === "function" && store.getSecret(endpoint)) || ""; authMethod = clientSecret ? authMethodOf(ep.authMethods) : ""; }
  else if (ep.cimd && /^https:\/\//i.test(String(clientDocUrl || ""))) clientId = String(clientDocUrl).replace(/\.json$/, "/" + b64url(randomBytes(16)) + ".json"); // (No secret: the document says "none". An address of its own for each sign-in: a service that keeps one for a person and an app id ended the one on their other computer. 2027-01-01.)
  let busy = ep.busy === true;
  if (!clientId && !(o.clientId && String(o.clientId).trim()) && ep.register && safeAuthUrl(ep.register)) {
    try {
      const r = await fetchFn(ep.register, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ client_name: "Go Farther Coder" + (name ? " (" + name + ")" : ""), application_type: "native", redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), signal: AbortSignal.timeout(10_000) });
      if (isBusy(r)) busy = true;
      const j = r.ok ? await r.json().catch(() => null) : null;
      if (j && typeof j.client_id === "string") { clientId = j.client_id; clientSecret = typeof j.client_secret === "string" ? j.client_secret : ""; authMethod = clientSecret ? (typeof j.token_endpoint_auth_method === "string" && j.token_endpoint_auth_method.startsWith("client_secret_") ? j.token_endpoint_auth_method : authMethodOf(ep.authMethods)) : ""; }
    } catch { busy = true; }
  }
  // (Down for a moment is not "it doesn't let us": that sent people off to register an app of their own. 2026-12-31.)
  if (!clientId && busy) { cb.close(); return { error: "This connector's sign-in could not be found right now, because its sign-in server could not be reached; try again in a few minutes." }; }
  if (!clientId) { cb.close(); return { error: "This server does not let Go Farther register for a sign-in. Add it with your own OAuth client: register an app on the server, then put its Client ID and secret under Advanced (or /mcp add --client-id … --client-secret)." }; }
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
  // (OpenID Connect ignores `offline_access` without it: the sign-in could not be renewed then. As the account's, src/coder-mcp.mjs. 2027-01-01.)
  if (ep.scopes.includes("offline_access") && ep.consent) au.searchParams.set("prompt", "consent");
  const client = { client_id: clientId, client_secret: clientSecret, auth_method: authMethod };
  if (cb.expect) cb.expect(state);
  const finished = cb.wait.then(async (got) => {
    if (got.error) return { ok: false, why: got.error };
    if (got.state !== state || !got.code) return { ok: false, why: "the sign-in's answer did not match" };
    const bad = issProblem(got, ep);
    if (bad) return { ok: false, why: bad };
    const tok = await tokenCall(fetchFn, ep.token, { grant_type: "authorization_code", code: got.code, redirect_uri: redirect, code_verifier: verifier, resource: ep.resource }, client);
    if (!tok.access_token) return { ok: false, why: tok.why || "no token came back" };
    try { store.set(endpoint, { access_token: tok.access_token, refresh_token: tok.refresh_token || "", expires_at: tok.expires_in ? Date.now() + Number(tok.expires_in) * 1000 : 0, token_endpoint: ep.token, client_id: clientId, ...(clientSecret ? { client_secret: clientSecret, auth_method: authMethod } : {}), resource: ep.resource, ...(ep.scopes.length ? { scope: ep.scopes.join(" ") } : {}), ...(ep.revoke && safeAuthUrl(ep.revoke) ? { revocation_endpoint: ep.revoke } : {}), at: Date.now() }); } catch { return { ok: false, why: "the sign-in could not be saved on this computer (~/.coder/mcp-auth.json)" }; }
    return { ok: true };
  }).then((r) => { if (cb.say) cb.say(r); return r; });
  // PASTE THE CALLBACK ADDRESS (Claude Code's mcp.md: "If the browser redirect fails with a connection error after
  // authenticating, paste the full callback URL from your browser's address bar"): checked against this sign-in's state.
  const paste = async (raw) => {
    let u;
    try { u = new URL(String(raw || "").trim()); } catch { return { ok: false, why: "That is not a web address. Copy the whole address from the browser's address bar and paste it here." }; }
    if (u.pathname !== "/callback" || !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname.toLowerCase())) return { ok: false, why: "That is not this sign-in's address. It starts with " + redirect.replace(/\/callback$/, "/callback?") };
    const got = { code: u.searchParams.get("code") || "", state: u.searchParams.get("state") || "", iss: u.searchParams.get("iss") || "", error: u.searchParams.get("error") || "" };
    if (got.state !== state) return { ok: false, why: "That address is from a different sign-in. Use the address from this sign-in's page, or start the sign-in again." };
    if (!got.code && !got.error) return { ok: false, why: "That address has no sign-in code in it. Copy the whole address, after you have signed in." };
    cb.give(got);
    return finished;
  };
  return { url: au.toString(), finished, paste, redirect, cancel: () => cb.close() };
}

/** A POST of a form to the sign-in server: https only, and a redirect is refused, never followed (the secrets stay put). */
async function formPost(fetchFn, url, form, ms = 15_000, headers = {}) {
  if (!safeAuthUrl(url)) return { why: "the sign-in server's address is not https" };
  const r = await fetchFn(url, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", ...headers }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(ms) });
  if ((r.status >= 300 && r.status < 400) || r.type === "opaqueredirect") return { why: "the sign-in server answered with a redirect, which Go Farther does not follow" };
  return { r };
}

// (What a sign-in server calls a sign-in that is over: the account's side has the same list, src/coder-mcp.mjs ENDED.)
const ENDED = /^(?:invalid_grant|invalid_client|unauthorized_client|incorrect_client_credentials|(?:invalid|bad|expired|revoked)_(?:refresh_)?token|(?:refresh_)?token_(?:expired|revoked|invalid)|invalid_auth|account_inactive)$/i;
// (`passing`: why, when it was only a trouble of the server's: too busy, down, not reached. The sign-in itself is as good as it was. 2026-12-31.)
async function tokenCall(fetchFn, url, form0, client = {}) {
  try {
    const { form, headers } = clientAuth(form0, client);
    const p = await formPost(fetchFn, url, form, 15_000, headers);
    if (p.why) return { why: p.why, passing: p.why };
    const r = p.r;
    const j = await r.json().catch(() => null);
    const over = [400, 401].includes(r.status) || (r.status === 403 && !!j && !!j.error) || (!!j && ENDED.test(String(j.error || ""))), passing = over || (j && j.access_token) ? {} : { passing: "the sign-in server refused (" + r.status + ")" };
    if (!r.ok || !j) return { why: "the token answer was HTTP " + r.status, ...passing };
    return { ...j, ...passing };
  } catch (e) { return { why: String((e && e.message) || e), passing: "the sign-in server could not be reached" }; }
}

// (One refresh at a time for each endpoint: a second caller waits for the first's answer, so a server that rotates refresh
// tokens never sees the old one twice.)
const refreshing = new Map();
const troubles = new Map();
/** Why the last renewal of this sign-in didn't come, when it was a trouble that passes (tokenCall's `passing`); else "". */
export const renewTrouble = (endpoint, store) => troubles.get(((store && store.file) || "") + "\n" + endpoint) || "";

/**
 * The saved access token for an endpoint, refreshed first when it has run out (and a refresh token is there); "" when none.
 * `force` (a 401 to the token in hand, Claude Code's "it refreshes the token, reconnects, and retries the request once"):
 * refreshed whatever its time; "" when there is no refresh token or the refresh is refused.
 */
export async function tokenFor(endpoint, store, fetchFn = fetch, now = Date.now(), { force = false } = {}) {
  let rec = store && store.get(endpoint);
  if (!rec || !rec.access_token) return "";
  if (!force && (!rec.expires_at || rec.expires_at - 60_000 > now)) return rec.access_token;
  if (!rec.refresh_token || !rec.token_endpoint) return force ? "" : rec.access_token;
  // (One run for both kinds of caller, so the refresh token is spent once. 2026-12-26.)
  const key = (store.file || "") + "\n" + endpoint;
  if (refreshing.has(key)) return refreshing.get(key);
  const renew = async () => {
    // (Two chats at once, each its own program: the second takes what the first was given. A renewal's token works once. 2026-12-29.)
    const was = rec.access_token; rec = store.get(endpoint);
    if (!rec || !rec.access_token) return "";
    if (rec.access_token !== was) return rec.access_token;
    const tok = await tokenCall(fetchFn, rec.token_endpoint, { grant_type: "refresh_token", refresh_token: rec.refresh_token, ...(rec.resource ? { resource: rec.resource } : {}) }, rec);
    // (Refused because another chat on this computer spent it first: the token that one saved.)
    if (tok.passing) troubles.set(key, tok.passing); else troubles.delete(key);
    if (!tok.access_token) { const now2 = store.get(endpoint); if (now2 && now2.access_token && now2.access_token !== rec.access_token) return now2.access_token; return force ? "" : rec.access_token; }
    // (Cleared, or signed in again, while this was on its way: that stays as it is. 2026-12-29.)
    const cur = store.get(endpoint);
    if (!cur) return "";
    if (cur.at !== rec.at) return cur.access_token || "";
    store.set(endpoint, { ...cur, access_token: tok.access_token, refresh_token: tok.refresh_token || rec.refresh_token, expires_at: tok.expires_in ? now + Number(tok.expires_in) * 1000 : 0 });
    return tok.access_token;
  };
  const run = store.file ? oneAtATime(store.file + "." + createHash("sha256").update(endpoint).digest("hex").slice(0, 12), renew) : renew();
  refreshing.set(key, run);
  try { return await run; } finally { refreshing.delete(key); }
}

/**
 * CLEAR SIGN-IN (RFC 7009): the tokens are revoked at the server when it gives a revocation address (the refresh token
 * first, then the access token), then forgotten here whatever the server says. -> { cleared, revoked }.
 */
export async function revokeAndClear(endpoint, store, fetchFn = fetch) {
  const rec = store && store.get(endpoint);
  if (!rec) return { cleared: false, revoked: false };
  let revoked = false;
  if (rec.revocation_endpoint && safeAuthUrl(rec.revocation_endpoint)) {
    for (const [hint, token] of [["refresh_token", rec.refresh_token], ["access_token", rec.access_token]]) {
      if (!token) continue;
      try { const a = clientAuth({ token, token_type_hint: hint }, rec); const p = await formPost(fetchFn, rec.revocation_endpoint, a.form, 10_000, a.headers); if (p.r && p.r.ok) revoked = true; } catch { /* forgotten below all the same */ }
    }
  }
  return { cleared: store.clear(endpoint), revoked };
}
