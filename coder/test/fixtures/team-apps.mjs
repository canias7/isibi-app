// Pretend services for a team's connectors (the world is team-fakes.mjs): every host mcp.<x> is an MCP server, with its sign-in at id.<x>.
// `A.as`: who approves. `A.hooks`: what happens in the middle of a call (token, granted, or a method's name). `A.google`: one sign-in cancelled
// ends every one of the same account, as some services do. No network.
import { unseal } from "../../src/coder-github.mjs";

export function apps(w) {
  const A = { as: "work@x.com", calls: [], revoked: [], tokens: new Map(), codes: new Map(), n: 0, hooks: {}, tools: null, log: [] };
  const J = (v, s = 200, h = {}) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json", ...h } });
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const s = String((url && url.url) || url); let u; try { u = new URL(s); } catch { return real(url, init); }
    const m = init.method || "GET";
    const x = /^(mcp|id)\.(.+)$/.exec(u.hostname);
    if (!x) return real(url, init);
    A.log.push(m + " " + s);
    const id = "https://id." + x[2];
    if (x[1] === "mcp") {
      if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) return J({ resource: "https://" + u.hostname + "/mcp", authorization_servers: [id] });
      if (u.pathname.startsWith("/.well-known/")) return J({}, 404);
      if (m !== "POST") return new Response("", { status: 405 });
      const q = JSON.parse(init.body), t = String(new Headers(init.headers).get("authorization") || "").slice(7), who = A.tokens.get(t);
      if (A.open && A.open.has(u.hostname)) { /* no sign-in */ } else if (!who || who.dead) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://' + u.hostname + '/.well-known/oauth-protected-resource"' } });
      if (A.hooks[q.method]) { const r = await A.hooks[q.method](q, who, u); if (r) return r; }
      if (!("id" in q)) return new Response(null, { status: 202 });
      const T = A.tools || [{ name: "search", description: "Search", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }, { name: "send", description: "Send it", inputSchema: { type: "object", properties: { to: { type: "string" } } } }];
      const r = q.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: x[2], version: "1" } } : q.method === "tools/list" ? { tools: T } : q.method === "tools/call" ? (A.calls.push({ app: x[2], as: who && who.as, tool: q.params.name, args: q.params.arguments }), { content: [{ type: "text", text: "did it as " + (who && who.as) }] }) : null;
      return J(r ? { jsonrpc: "2.0", id: q.id, result: r } : { jsonrpc: "2.0", id: q.id, error: { code: -32601, message: "Method not found" } });
    }
    if (u.pathname.startsWith("/.well-known/")) return J({ issuer: id, authorization_endpoint: id + "/authorize", token_endpoint: id + "/token", registration_endpoint: id + "/register", revocation_endpoint: id + "/revoke", userinfo_endpoint: id + "/userinfo", scopes_supported: ["openid", "email"], code_challenge_methods_supported: ["S256"] });
    if (u.pathname === "/register") return J({ client_id: "c1", redirect_uris: [] });
    if (u.pathname === "/userinfo") { const t = String(new Headers(init.headers).get("authorization") || "").slice(7), who = A.tokens.get(t); return who && !who.dead ? J({ sub: who.as, email: who.as }) : J({}, 401); }
    if (u.pathname === "/token") {
      const b = new URLSearchParams(init.body); if (A.hooks.token) { const r = await A.hooks.token(b); if (r) return r; }
      let as;
      if (b.get("grant_type") === "authorization_code") { as = A.codes.get(b.get("code")); if (!as) return J({ error: "invalid_grant" }, 400); A.codes.delete(b.get("code")); }
      else { const g = A.tokens.get(b.get("refresh_token")); if (!g || g.dead || g.used) return J({ error: "invalid_grant" }, 400); g.used = true; as = g.as; }
      const n = ++A.n, g = { as, app: x[2], n }; const a = { ...g }, r = { ...g }; A.tokens.set("at" + n, a); A.tokens.set("rt" + n, r); a.pair = r; r.pair = a; if (A.hooks.granted) { const f = A.hooks.granted; A.hooks.granted = null; await f(b, n); }
      return J({ access_token: "at" + n, refresh_token: "rt" + n, expires_in: A.ttl || 3600, token_type: "Bearer", scope: "openid email" });
    }
    if (u.pathname === "/revoke") { const t = new URLSearchParams(init.body).get("token"), g = A.tokens.get(t); A.revoked.push(t); if (g) { g.dead = true; if (g.pair) g.pair.dead = true; if (A.google) for (const x of A.tokens.values()) if (x.as === g.as && x.app === g.app) x.dead = true; } return new Response("", { status: 200 }); }
    return J({}, 404);
  };
  A.code = (as = A.as) => { const c = "code" + (++A.n); A.codes.set(c, as); return c; };
  A.alive = () => [...A.tokens].filter(([k, g]) => k.startsWith("rt") && !g.dead && !g.used).map(([k, g]) => g.app + ":" + g.as);
  A.end = () => { globalThis.fetch = real; };
  /** Connects over the API: the whole way with the browser's cookie. */
  A.connect = async (p, t, name, url, { as = A.as, side = "", mid = null } = {}) => {
    const q = side === "mates" ? "?for=mates" : "", r = await p.post("/connectors" + q, { name, url }, { team: t });
    if (r.status !== 200) return r; if (!r.d.signIn) return r;
    return A.finish(r, { as, mid });
  };
  A.finish = async (r, { as = A.as, mid = null } = {}) => {
    const st = new URL(r.d.signIn).searchParams.get("state");
    const box = w.bucket.json("connectors/pending/" + st + ".json").box, nonce = (await unseal(w.env, box)).nonce;
    if (mid) await mid();
    const res = await w.fetch(new Request("https://coder.test/api/coder/connectors/callback?code=" + A.code(as) + "&state=" + st, { headers: { cookie: "gf_mcs_" + st.slice(0, 16) + "=" + nonce } }));
    return { status: res.status, to: res.headers.get("location"), id: r.d.connector.id };
  };
  return A;
}
