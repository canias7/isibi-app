// THE CONNECTORS OVER THE REAL ROUTES, FOR PAGE TESTS (2026-12-26): a made-up web of connector servers and one sign-in server, the Worker's own
// code, and the Mates' (or Coder's) page asking it. No network. Used by mate-connectors-page-1226.test.mjs.
import * as M from "../../src/coder-mcp.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
import { saveConnection, setGithubOff } from "../../src/coder-github.mjs";
import { open, done } from "./mate-skills-open.mjs";
export { done, M };
const j = (v, s = 200, h = {}) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json", ...h } });
const sch = { type: "object", properties: {} };
export const TOOLS = [["search", "Search", 1], ["list_records", "List records", 1], ["create_records", "Create records"], ["update_records", "Update records"], ["create_table", "Create table"]].map(([name, title, ro]) => ({ name, title, description: title + " in the tool.", inputSchema: sch, annotations: { readOnlyHint: !!ro } }));
export function bucketOf() {
  const m = new Map(), tag = new Map(); let n = 0; const of = (k) => ({ text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), etag: tag.get(k), httpEtag: '"' + tag.get(k) + '"' });
  return { m, async get(k) { return m.has(k) ? of(k) : null; }, async head(k) { return m.has(k) ? of(k) : null; },
    async put(k, v, o) { const c = o && o.onlyIf, at = c && c.get && c.get("if-match"); if (c && c.get && ((at && at !== '"' + tag.get(k) + '"') || (c.get("if-none-match") === "*" && m.has(k)))) return null; m.set(k, typeof v === "string" ? v : Buffer.from(v).toString()); tag.set(k, "e" + ++n); return of(k); },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
/** `w`: `signIn` (hosts that ask for one), `refuse` (they give no codes), `dead`, `broken`, `hang` (hosts), `tools`, `who` (the address that signs in, when the service says it). */
export function net(o = {}) {
  const w = { signIn: [], refuse: false, dead: [], broken: [], hang: [], tools: TOOLS, n: 0, calls: [], ...o };
  w.fetchFn = async (url, init = {}) => {
    const u = String(url), H = new URL(u).hostname, h = init.headers || {};
    if (w.dead.includes(H)) throw new TypeError("fetch failed"); if (w.hang.includes(H)) return new Promise((_, no) => init.signal && init.signal.addEventListener("abort", () => no(new DOMException("timeout", "TimeoutError"))));
    if (H === "auth.example.com") {
      if (u.includes("/.well-known/")) return j({ issuer: "https://auth.example.com", authorization_endpoint: "https://auth.example.com/authorize", token_endpoint: "https://auth.example.com/token", ...(w.refuse ? {} : { registration_endpoint: "https://auth.example.com/register" }), code_challenge_methods_supported: ["S256"] });
      if (u.endsWith("/register")) return j({ client_id: "client-1" }, 201); if (u.endsWith("/token")) { w.n++; return j({ access_token: "a" + w.n, refresh_token: "r" + w.n, expires_in: 3600, ...(w.who ? { id_token: "x." + Buffer.from(JSON.stringify({ iss: "https://auth.example.com", aud: new URLSearchParams(init.body).get("client_id") || "client-1", sub: w.who, email: w.who })).toString("base64url") + ".x" } : {}) }); }
    }
    if (w.broken.includes(H)) return new Response("<html>hello</html>", { headers: { "content-type": "text/html" } });
    if (w.signIn.includes(H)) {
      if (u.includes("/.well-known/oauth-protected-resource")) return j({ resource: "https://" + H + "/mcp", authorization_servers: ["https://auth.example.com"] });
      if (!/^Bearer a\d/.test(h.authorization || "")) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://' + H + '/.well-known/oauth-protected-resource"' } });
    }
    if (!u.endsWith("/mcp") || init.method !== "POST") return new Response("not found", { status: 404 });
    const m = JSON.parse(init.body); if (!("id" in m)) return new Response(null, { status: 202 }); if (m.method === "tools/call") w.calls.push(m.params.name);
    return j({ jsonrpc: "2.0", id: m.id, ...(m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } } : m.method === "tools/list" ? { result: { tools: w.tools } } : { error: { code: -32601, message: "no" } }) });
  };
  return w;
}
export const rec = (id, name, x = {}) => { const k = M.CATALOG.find((c) => c.company === name || c.name === name); return { id, name, url: k ? k.url : "https://" + id + ".example.com/mcp", auth: "none", status: "ok", at: 1, tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, readOnly: !!t.annotations.readOnlyHint })), logoLook: { at: 1, said: "" }, ...x }; };
/** `gh`: Coder's page, with GitHub "out" (not signed in), "on" or "off", over its real routes too. `have`: the records of the person's shared list as they were kept. `app`: the page is in the desktop app ("new" with the way back). `keys`: more of the Worker's settings. */
export async function connectors({ have = [], mates = null, w = net(), bucket = bucketOf(), at = "/gloopy/plugins/connectors", desk = "", slow = 0, gh = null, keys = {}, ...o } = {}) {
  if (have.length) await bucket.put(M.listKey("u1"), JSON.stringify(have)); if (mates) await bucket.put(M.matesKey("u1"), JSON.stringify(mates));
  const env = { CODER_ON: "on", CODER_USERS: "ana@test.dev", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, CODER_PUBLIC_URL: "https://gofarther.test", APP_ORIGIN: "https://gofarther.test", ...keys }, later = [], x = { w, bucket, env, asked: [], slow, cut: false, out: false, answer: null, jar: "" };
  if (gh) { Object.assign(env, { GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "x" }); if (gh !== "out") await saveConnection(env, bucket, "u1", { access: "ana-token" }, "ana"); if (gh === "off") await setGithubOff(bucket, "u1", true); if (at === "/gloopy/plugins/connectors") at = "/plugins/connectors"; }
  x.raw = (m, p, b, h = {}) => handleCoder(new Request("https://gofarther.test" + (p.startsWith("/api/") ? p : "/api/coder" + p), { method: m, redirect: "manual", headers: { Authorization: "Bearer ok", ...(b ? { "content-type": "application/json" } : {}), ...(x.jar ? { cookie: x.jar } : {}), ...h }, ...(b ? { body: JSON.stringify(b) } : {}) }), env, { waitUntil: (p2) => later.push(p2) }, { authUser: async () => (x.out ? null : { id: "u1", email: "ana@test.dev" }), fetchFn: w.fetchFn, cloudPaused: true });
  x.list = async (side = "mates") => (await M.readConnectors(bucket, "u1", side)).map((c) => c.name);
  const init = desk ? "window.gofartherDesktop = {" + (desk === "new" ? " connectorBack: (fn) => { window.__back = fn; }" : "") + " };" + (o.init || "") : o.init;
  const y = await open({ at, wait: false, ...o, init, answer: (k, b, u) => (u.pathname.startsWith("/api/coder/connectors") || /\/connectors$/.test(u.pathname) || (gh && /^\/api\/coder\/(github|tool-choices)/.test(u.pathname)) ? reply(k, b, u) : undefined) });
  async function reply(k, b, u) {
    x.asked.push(k + u.search); if (x.slow) await new Promise((r) => setTimeout(r, x.slow)); const a = x.answer && x.answer(k, b, u); if (a) return a;
    const r = await x.raw(k.split(" ")[0], u.pathname + u.search, k.startsWith("GET") ? null : b, x.head || {}), set = r.headers.get("set-cookie"); if (set) { const c = set.split(";")[0], n = c.split("=")[0] + "="; x.jar = [...x.jar.split("; ").filter((k) => k && !k.startsWith(n)), c].join("; "); } // (one cookie for each name, as a browser keeps them)
     return [r.status, await r.json()];
  }
  // (The tool's own sign-in page: a press there, and it sends the browser back with its code.)
  await y.ctx.route("https://auth.example.com/authorize**", (route) => { const q = new URL(route.request().url()).searchParams; x.auth = q; return route.fulfill({ contentType: "text/html", body: "<h1>Sign in</h1><a id=yes href='" + q.get("redirect_uri") + "?code=ok&state=" + encodeURIComponent(q.get("state")) + "'>Allow</a> <a id=no href='" + q.get("redirect_uri") + "?error=access_denied&state=" + encodeURIComponent(q.get("state")) + "'>No</a>" }); });
  await y.ctx.route("**/api/coder/connectors/callback**", async (route) => { const u = new URL(route.request().url()), r = await x.raw("GET", u.pathname + u.search); const to = r.headers.get("location"); return route.fulfill(to ? { contentType: "text/html", body: "<script>location.replace(" + JSON.stringify(to) + ")</script>" } : { status: r.status, contentType: "text/html", body: await r.text() }); }); // (a redirect given by a route is not routed again)
  return Object.assign(x, y, { row: (n) => y.p.locator('.mcx-row:has(.mcx-n > span:text-is("' + n + '"))') });
}
