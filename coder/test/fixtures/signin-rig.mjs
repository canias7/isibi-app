// CONNECTORS' SIGN-INS WITH A MADE-UP SERVICE, OVER THE REAL ROUTES (2026-12-29): a storage with conditional writes as the live one's, a service at
// https://<host>/mcp whose sign-in server is https://id-<host>, and a browser that keeps its cookies. No network. Used by connector-renew-1229 and
// connector-signin-1229.
import * as M from "../../src/coder-mcp.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
export { M };
export const UID = "11111111-1111-4111-9111-111111111111", SITE = "https://gofarther.test";
export const J = (v, s = 200, h = {}) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json", ...h } });
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** `b.fail(key)`: true makes a write of it throw, as a storage that has a bad moment. */
export function store() {
  const m = new Map(); let n = 0;
  const b = { m, fail: null, async get(k) { const o = m.get(k); return o ? { etag: o.tag, httpEtag: '"' + o.tag + '"', text: async () => o.v } : null; }, async head(k) { return m.has(k) ? {} : null; },
    async put(k, v, o = {}) { if (b.fail && b.fail(k)) throw new Error("a bad moment"); const h = o.onlyIf, was = m.get(k); if (h && ((h.get("if-none-match") === "*" && was) || (h.get("if-match") && (!was || '"' + was.tag + '"' !== h.get("if-match"))))) return null; m.set(k, { v: typeof v === "string" ? v : Buffer.from(v).toString(), tag: "e" + ++n, uploaded: new Date() }); return { etag: "e" + n, httpEtag: "\"e" + n + "\"" }; },
    async delete(k) { for (const x of [k].flat()) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m].filter(([k]) => k.startsWith(prefix)).map(([key, o]) => ({ key, uploaded: o.uploaded })), truncated: false }; } };
  return b;
}
export const envOf = (b) => ({ CODER_ON: "on", CODER_USERS: "everyone", CODER_BUCKET: b, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: SITE, APP_ORIGIN: SITE });
export const tool = (name, readOnly = false) => ({ name, description: name, inputSchema: { type: "object", properties: {} }, ...(readOnly ? { annotations: { readOnlyHint: true } } : {}) });
/**
 * `who`: who signs in, when the service says it. `exp`: how long a sign-in lasts. `once`: a renewal used twice ends the whole sign-in. `renew(form)`: its own
 * answer to a renewal. `hook(url, init)`: its own answer to anything. `on[method]`: its own answer to a connector's request. `open`: no sign-in is asked for.
 */
export function service(o = {}) {
  const w = { who: null, exp: 3600, once: false, renew: null, hook: null, on: {}, open: false, caps: { tools: {} }, tools: [tool("read_mail", true), tool("send_mail")], n: 0, valid: new Set(), live: new Set(), renewals: 0, codes: new Set(), calls: [], log: [], ...o };
  w.end = () => { w.valid.clear(); w.live.clear(); };
  w.fetchFn = async (at, init = {}) => {
    const u = new URL(String(at)), H = u.hostname; w.log.push((init.method || "GET") + " " + u.href);
    if (w.hook) { const r = await w.hook(u, init); if (r) return r; }
    if (H.startsWith("id-")) {
      const AS = u.origin;
      if (u.pathname.startsWith("/.well-known/")) return J({ issuer: AS, authorization_endpoint: AS + "/authorize", token_endpoint: AS + "/token", registration_endpoint: AS + "/register", code_challenge_methods_supported: ["S256"], ...(w.meta || {}) });
    }
    if (u.pathname === "/register") return J({ client_id: "client-1" }, 201);
    if (u.pathname === "/token") {
      const f = Object.fromEntries(new URLSearchParams(init.body));
      if (f.grant_type === "refresh_token") {
        w.renewals++; if (w.renew) { const r = await w.renew(f); if (r) return r; }
        if (!w.live.has(f.refresh_token)) { if (w.once) w.end(); return J({ error: "invalid_grant" }, 400); }
        w.live.delete(f.refresh_token); w.valid.clear();
      } else if (w.codes.has(f.code)) return J({ error: "invalid_grant" }, 400); else w.codes.add(f.code); // (a code is good once)
      const n = ++w.n, id = w.who ? { id_token: "x." + Buffer.from(JSON.stringify({ iss: u.origin, aud: "client-1", sub: w.who, email: w.who })).toString("base64url") + ".x" } : {};
      w.valid.add("access-" + n); w.live.add("refresh-" + n); return J({ access_token: "access-" + n, refresh_token: "refresh-" + n, expires_in: w.exp, ...id });
    }
    if (u.pathname.includes("/.well-known/oauth-protected-resource")) return J({ resource: "https://" + H + "/mcp", authorization_servers: ["https://id-" + H] });
    if (init.method !== "POST") return new Response("", { status: 404 });
    const m = JSON.parse(init.body), t = String((init.headers || {}).authorization || "").replace("Bearer ", "");
    if (!w.open && !w.valid.has(t)) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://' + H + '/.well-known/oauth-protected-resource"' } });
    if (!("id" in m)) return new Response(null, { status: 202 });
    let r = w.on[m.method]; if (typeof r === "function") r = await r(m, H); if (r instanceof Response) return r;
    if (m.method === "tools/call") w.calls.push([m.params.name, t]);
    if (r === undefined) r = m.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: w.caps, serverInfo: { name: "s", version: "1" } } : m.method === "tools/list" ? { tools: w.tools } : m.method === "tools/call" ? { content: [{ type: "text", text: "done with sign-in " + t.slice(7) }] } : null;
    return J(r ? { jsonrpc: "2.0", id: m.id, result: r } : { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "no" } });
  };
  return w;
}
export const stateOf = (href) => new URL(href).searchParams.get("state");
/** A browser: `go(method, path, body, headers)` → { status, to, data }; `go.jar`: its cookies. */
export function browser(b, w, { uid = UID, env = envOf(b), site = SITE } = {}) {
  const jar = new Map(), later = [];
  const go = async (method, path, body, headers = {}) => {
    const r = await handleCoder(new Request(site + "/api/coder" + path, { method, headers: { authorization: "Bearer t", ...(jar.size ? { cookie: [...jar].map(([k, v]) => k + "=" + v).join("; ") } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, { waitUntil: (p) => later.push(p) }, { authUser: async () => ({ id: uid, email: "a@b.test" }), fetchFn: w.fetchFn });
    for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c); if (/max-age=0/i.test(c)) jar.delete(k); else jar.set(k, v); }
    const to = r.headers.get("location"); return { status: r.status, to: to ? to.replace(SITE, "") : null, ...(to || !/text\/html/.test(r.headers.get("content-type") || "") ? {} : { page: await r.clone().text() }), data: to ? null : await r.json().catch(() => null) };
  };
  return Object.assign(go, { jar, later, back: (href, code = "code-" + stateOf(href)) => go("GET", "/connectors/callback?code=" + code + "&state=" + stateOf(href)) });
}
export const list = (b, side = "coder") => M.readConnectors(b, UID, side);
/** A connector signed in, straight through the server's own code. → its id */
export async function signedIn(b, w, { name = "Gmail", url = "https://mail.test/mcp", side = "coder" } = {}) {
  const env = envOf(b), r = await M.addConnector(env, b, UID, { name, url, nonce: "nonce-1234567890", side, fetchFn: w.fetchFn });
  await M.finishSignIn(env, b, { state: stateOf(r.signIn), code: "c" + w.n, nonce: "nonce-1234567890", fetchFn: w.fetchFn }); return r.connector.id;
}
