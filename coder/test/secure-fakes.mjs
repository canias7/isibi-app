// Fakes for the team's security tests: Supabase Auth as it behaves where it matters (its docs and source, 2026-12-25), a company's SAML
// side, the public name service, and the teams' Durable Objects in memory. Everything goes through the real Worker (worker.js) with
// `fetch` replaced; nothing leaves this computer. What the real one does and a fake must not hide:
//   - a company account is ANOTHER user than the email account with the same address; its `email` stays the first one the company sent
//   - Supabase does not check the address a company sends against any domain, and gives a new id for the same address to the same user
//   - `user_metadata` can be changed by the person; `app_metadata` and `identities` can't
//   - taking a company sign-in out ends its users
import worker from "../worker.js";
import { Team } from "../src/team-ledger.mjs";
import { planSpace } from "./plan-fakes.mjs";

export const SB = "https://sb.test", APP = "https://gofarther.test", SERVICE = "service-key-never-shown";
const res = (status, body, headers = {}) => new Response(body === null ? null : typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
export const metadata = (entity, extra = "") => '<?xml version="1.0"?>' + extra + '<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="' + entity + '"><md:IDPSSODescriptor/></md:EntityDescriptor>';

function bucket() {
  const m = new Map(); let n = 0;
  const holds = (k, c) => { if (!c) return true; const cur = m.get(k), match = c.get ? c.get("if-match") : c.etagMatches, none = c.get ? c.get("if-none-match") : c.etagDoesNotMatch; return !((match && (!cur || match.replace(/"/g, "") !== cur.etag)) || (none === "*" && cur)); };
  return { m, async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', text: async () => o.v, json: async () => JSON.parse(o.v), customMetadata: {} } : null; },
    async put(k, v, o = {}) { if (!holds(k, o.onlyIf)) return null; const etag = "e" + ++n; m.set(k, { v: String(v), etag }); return { key: k, etag }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async head(k) { return m.has(k) ? { etag: m.get(k).etag } : null; },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: new Date() })), truncated: false, delimitedPrefixes: [] }; } };
}
export function teamSpace() {
  const all = new Map();
  return { all, idFromName: (x) => x, get(name) {
    if (!all.has(name)) { const kept = new Map(); all.set(name, { kept, it: new Team({ storage: { get: async (k) => structuredClone(kept.get(k)), put: async (k, v) => { kept.set(k, structuredClone(v)); } } }) }); }
    return { fetch: (url, init) => all.get(name).it.fetch(new Request(url, init)) };
  } };
}

/** The whole world: { env, sb, company, dns, call, as, log }. `close()` puts fetch back. */
export function world(more = {}) {
  const env = { CODER_ON: "on", CODER_TEAMS: "on", CODER_USERS: "ana@sunny-shop.com,mia@sunny-shop.com,mallory@evil-corp.com,everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), SUPABASE_URL: SB, SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_KEY: SERVICE, APP_ORIGIN: APP, CODER_BUCKET: bucket(), TEAM: teamSpace(), PLAN_ACCOUNT: planSpace(), ...more };
  const users = new Map(), tokens = new Map(), refresh = new Map(), providers = new Map(), flows = new Map(), codes = new Map(), txt = new Map(), hosts = new Map(), files = new Map(), calls = [], answers = [], logs = [];
  let n = 0, clock = 0;
  const jwt = (c) => "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(c)).toString("base64url") + ".c2ln";
  const mint = (uid, sid, aal, amr) => { const t = jwt({ sub: uid, session_id: sid, aal, amr, n: ++n }); tokens.set(t, { uid, sid, aal, amr }); const r = "r" + n; refresh.set(r, { uid, sid, aal, amr }); return { access_token: t, refresh_token: r, expires_in: 3600, user: pub(users.get(uid)) }; };
  const pub = (u) => JSON.parse(JSON.stringify(u));
  const byEmail = (email) => [...users.values()].find((u) => u.email === email && u.app_metadata.provider === "email");
  const mailUser = (email) => byEmail(email) || (() => { const u = { id: uuid(++n), email, app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [{ provider: "email", identity_data: { email } }], factors: [] }; users.set(u.id, u); return u; })();
  const endUser = (id) => { users.delete(id); for (const [t, x] of tokens) if (x.uid === id) tokens.delete(t); for (const [t, x] of refresh) if (x.uid === id) refresh.delete(t); };
  const endSession = (f) => { for (const m of [tokens, refresh]) for (const [t, x] of m) if (f(x)) m.delete(t); };

  async function supabase(u, method, h, body) {
    const p = u.pathname.replace("/auth/v1/", ""), tok = (h.get("authorization") || "").replace(/^Bearer /, "");
    if (p.startsWith("admin/")) {
      if (tok !== env.SUPABASE_SERVICE_KEY || h.get("apikey") !== env.SUPABASE_SERVICE_KEY) return res(401, { msg: "no" });
      let m = /^admin\/sso\/providers(?:\/(.+))?$/.exec(p);
      if (m) {
        if (sb.samlOff) return res(404, { code: 404, error_code: "saml_provider_disabled", msg: "SAML 2.0 is disabled" });
        const entityOf = async () => { const xml = body.metadata_url ? (files.get(body.metadata_url) || {}).xml : body.metadata_xml; const e = /entityID="([^"]+)"/.exec(xml || ""); return e ? e[1] : ""; };
        if (method === "POST" && !m[1]) { const e = await entityOf(); if (!e) return res(400, { error_code: "validation_failed", msg: "secret internals" }); if ([...providers.values()].some((x) => x.entity === e)) return res(422, { error_code: "saml_idp_already_exists", msg: "exists" }); const id = uuid(++n); providers.set(id, { id, entity: e, body }); return res(201, { id, saml: { entity_id: e }, domains: [] }); }
        const x = providers.get(m[1]); if (!x) return res(404, { error_code: "sso_provider_not_found" });
        if (method === "PUT") { const e = await entityOf(); if (e !== x.entity) return res(400, { error_code: "saml_entity_id_mismatch" }); x.body = body; return res(200, { id: x.id, saml: { entity_id: e } }); }
        if (method === "DELETE") { providers.delete(x.id); for (const y of [...users.values()]) if (y.app_metadata.provider === "sso:" + x.id) endUser(y.id); return res(200, { id: x.id }); }
      }
      m = /^admin\/users\/([^/]+)\/factors(?:\/(.+))?$/.exec(p);
      if (m && users.has(m[1])) { const y = users.get(m[1]); if (method === "GET") return res(200, y.factors); y.factors = y.factors.filter((f) => f.id !== m[2]); return res(200, { id: m[2] }); }
      return res(404, {});
    }
    if (p === "settings") return res(200, { external: {} });
    if (p === "otp") { mailUser(body.email); codes.set(body.email, "123456"); return res(200, {}); }
    if (p === "verify") { if (codes.get(body.email) !== body.token) return res(403, { error_code: "otp_expired", msg: "Token has expired or is invalid" }); codes.delete(body.email); return res(200, mint(mailUser(body.email).id, "s" + ++n, "aal1", [{ method: "otp" }])); }
    if (p === "sso") { const x = providers.get(body.provider_id); if (!x || sb.samlOff) return res(404, { error_code: "sso_provider_not_found" }); const relay = "relay" + ++n; flows.set(relay, { provider: x.id, to: body.redirect_to, challenge: body.code_challenge }); return res(200, { url: "https://login.company.test/sso?RelayState=" + relay }); }
    if (p === "token") {
      if (u.searchParams.get("grant_type") === "pkce") {
        const f = codes.get("pkce:" + body.auth_code); codes.delete("pkce:" + body.auth_code);
        const c = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.code_verifier))).toString("base64url");
        return f && f.challenge === c ? res(200, mint(f.uid, "s" + ++n, "aal1", [{ method: "sso/saml", provider: f.provider }])) : res(404, { error_code: "flow_state_not_found" });
      }
      const r = refresh.get(body.refresh_token); return r && users.has(r.uid) ? res(200, mint(r.uid, r.sid, r.aal, r.amr)) : res(400, { error_code: "refresh_token_not_found" });
    }
    const who = tokens.get(tok), me = who && users.get(who.uid);
    if (!me) return res(403, { error_code: "bad_jwt", msg: "invalid JWT" });
    if (p === "user") return res(200, pub(me));
    if (p === "logout") { const s = u.searchParams.get("scope"); endSession((x) => x.uid === who.uid && (s === "local" ? x.sid === who.sid : s === "others" ? x.sid !== who.sid : true)); return res(204, null); }
    if (p === "factors") { const f = { id: "f" + ++n, factor_type: "totp", status: "unverified" }; me.factors.push(f); return res(200, { id: f.id, totp: { qr_code: "<svg/>", secret: "ABC", uri: "otpauth://x" } }); }
    const m = /^factors\/([^/]+)(?:\/(\w+))?$/.exec(p), f = m && me.factors.find((x) => x.id === m[1]);
    if (!f) return res(404, {});
    if (method === "DELETE") { if (f.status === "verified" && who.aal !== "aal2") return res(422, {}); me.factors = me.factors.filter((x) => x !== f); return res(200, {}); }
    if (m[2] === "challenge") return res(200, { id: "ch" });
    if (body.code !== "654321") return res(422, { error_code: "mfa_verification_failed" });
    f.status = "verified"; return res(200, mint(me.id, who.sid, "aal2", [{ method: "totp" }, ...(who.amr || [])]));
  }
  const old = globalThis.fetch, oldLog = console.log;
  console.log = (...a) => { logs.push(a.join(" ")); };
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(typeof url === "string" ? url : url.url), method = init.method || "GET", h = new Headers(init.headers || {}), body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : {};
    calls.push({ host: u.host, path: u.pathname + u.search, method, body, service: (h.get("authorization") || "").includes(SERVICE) });
    if (u.origin === SB) return supabase(u, method, h, body);
    if (u.host === "cloudflare-dns.com" || u.host === "dns.google") {
      if (sb.dnsDown) throw new Error("unreachable");
      const name = u.searchParams.get("name"), type = u.searchParams.get("type");
      const Answer = type === "TXT" ? (txt.get(name) || []).map((x) => (typeof x === "string" ? { name, type: 16, data: '"' + x + '"' } : x)) : (hosts.get(name) || []).filter((ip) => ip.includes(":") === (type === "AAAA")).map((data) => ({ name, type: type === "A" ? 1 : 28, data }));
      return res(200, { Status: Answer.length ? 0 : 3, Answer });
    }
    const file = files.get(u.href);
    if (file) return file.to ? res(302, null, { location: file.to }) : new Response(file.xml, { status: 200 });
    throw new Error("nothing at " + u.href);
  };
  const sb = { users, tokens, providers, calls, answers, logs, samlOff: false, dnsDown: false, mailUser, endUser };

  /** One request to the real Worker. `who`: a signed-in person ({ session, proof }); `team`: in that team's place. */
  async function call(path, { who, team = "", body, method = body === undefined ? "GET" : "POST", headers = {} } = {}) {
    const r = await worker.fetch(new Request(APP + path, { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(who ? { authorization: "Bearer " + who.session.access_token, "x-coder-proof": (team ? who.proof.split("~")[0] + "~" + team : team === null ? who.proof.split("~")[0] : who.proof) } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil: (p) => p && p.catch && p.catch(() => {}) });
    const raw = r.status === 302 ? "" : await r.text(); answers.push(raw + (r.headers.get("location") || ""));
    let d = {}; try { d = JSON.parse(raw); } catch { d = {}; }
    return { status: r.status, d, raw, to: r.headers.get("location") || "" };
  }
  /** A browser's own request, as it is (for the page's test). */
  const raw = async (path, init) => { const r = await worker.fetch(new Request(APP + path, init), env, { waitUntil: (p) => p && p.catch && p.catch(() => {}) }); return { status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }; };
  /** Signed in with an emailed code. */
  async function byCode(email) {
    const a = await call("/api/auth/signin", { body: { email } }), v = await call("/api/auth/verify", { body: { email, code: "123456", type: "email", ticket: a.d.ticket } });
    if (!v.d.session) throw new Error("no code sign-in: " + JSON.stringify(v.d));
    return { session: v.d.session, proof: v.d.proof, email, uid: v.d.session.user.id };
  }
  /** Two-step sign-in turned on; the person's session is the new one. */
  async function twoStep(who) {
    const e = await call("/api/auth/mfa/enroll", { who, body: {} }), r = await call("/api/auth/mfa/enable", { who, body: { factorId: e.d.factorId, code: "654321" } });
    if (!r.d.session) throw new Error("no two-step: " + JSON.stringify(r.d));
    return Object.assign(who, { session: r.d.session, proof: r.d.proof });
  }
  /** What the company's side does with the page it is sent: somebody signs in there, and the browser is sent back. `at`: the start's url. */
  function company(at, { email, id = "id-" + email }) {
    const relay = new URL(at).searchParams.get("RelayState"), f = flows.get(relay); flows.delete(relay);
    if (!f) throw new Error("no such flow");
    // (As GoTrue: found by the company's id for them; else by the address among this company's users; else a new user.)
    const key = "sso:" + f.provider, mine = [...users.values()].filter((u) => u.app_metadata.provider === key);
    let u = mine.find((x) => x.identities.some((i) => i.identity_data.sub === id)) || mine.find((x) => x.email === email);
    if (!u) { u = { id: uuid(++n), email, app_metadata: { provider: key, providers: [key] }, user_metadata: {}, identities: [], factors: [] }; users.set(u.id, u); }
    let i = u.identities.find((x) => x.identity_data.sub === id);
    if (!i) u.identities.push(i = { provider: key, id, identity_data: { sub: id } });
    i.identity_data.email = email; i.last_sign_in_at = new Date(1e12 + ++clock * 1000).toISOString();
    const code = "code" + ++n; codes.set("pkce:" + code, { uid: u.id, provider: f.provider, challenge: f.challenge });
    return f.to.replace(APP, "") + "&code=" + code;
  }
  const secret = () => { const k = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"); return { k, h: async () => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k))).toString("base64url") }; };
  /** Signed in through the company, from the sign-in card: a person, or { why }. */
  async function byCompany(typed, as = { email: typed }) {
    const s = secret(), a = await call("/api/auth/sso/start", { body: { email: typed, h: await s.h(), from: "web" } });
    if (!a.d.url) return { why: a.d.error };
    const b = await call(company(a.d.url, as)), id = (/gf_oauth=([\w-]{43})/.exec(b.to) || [])[1];
    if (!id) return { why: (/gf_sso=(\w+)/.exec(b.to) || [])[1] || b.to };
    const c = await call("/api/auth/oauth/claim", { body: { id, k: s.k } });
    // (`proof` as the page and the apps send it: with the team they are in.)
    return { session: c.d.session, proof: c.d.proof + "~" + c.d.place.id, place: c.d.place, team: c.d.team, uid: c.d.session.user.id };
  }
  /** The company's sign-in for the session somebody already has (or a try-out): the word it came back with. */
  async function pass(who, team, as, test = false) {
    const a = await call("/api/coder/team/" + team + "/security/go", { who, body: { from: "web", test } });
    if (!a.d.url) return "no: " + a.d.error;
    return (/gf_sso(?:_test)?=(\w+)/.exec((await call(company(a.d.url, as))).to) || [])[1];
  }
  const sec = (who, team, what = "", body) => call("/api/coder/team/" + team + "/security" + (what ? "/" + what : ""), { who, body });
  /** A free team, its Owner with two steps on. */
  async function makeTeam(email, name) { const o = await twoStep(await byCode(email)), r = await call("/api/coder/team", { who: o, body: { name, emails: [] } }); if (!r.d.made) throw new Error("no team: " + JSON.stringify(r.d)); return { owner: o, id: r.d.made.id }; }
  async function invite(owner, id, email, kind = "standard") { const r = await call("/api/coder/team/" + id + "/invite", { who: owner, body: { emails: [email], kind, pay: true } }); if (!r.d.sent) throw new Error("no invite: " + JSON.stringify(r.d)); return r.d.sent[0].link.split(".").pop(); }
  async function join(owner, id, email, kind) { const s = await invite(owner, id, email, kind), p = await byCode(email), r = await call("/api/coder/team/join", { who: p, body: { team: id, secret: s } }); if (!r.d.ok) throw new Error("no join: " + JSON.stringify(r.d)); return p; }
  async function prove(who, id, domain) { const a = await sec(who, id, "domain", { name: domain }), t = (a.d.domains || []).find((d) => d.name === domain); if (t) txt.set(domain, ["v=spf1 -all", "gofarther-domain-verification=" + t.token]); return sec(who, id, "domain/check", { name: domain }); }
  /** A team with its domain proved, its company connected, tried out and switched on. */
  async function withSso(email = "ana@sunny-shop.com", domain = "sunny-shop.com", name = "Sunny Shop", entity = "https://idp." + domain + "/saml") {
    const t = await makeTeam(email, name); await prove(t.owner, t.id, domain);
    const c = await sec(t.owner, t.id, "connect", { xml: metadata(entity) }); if (c.status !== 200) throw new Error("no connect: " + JSON.stringify(c.d));
    const tried = await pass(t.owner, t.id, { email }, true); if (tried !== "ok") throw new Error("no test: " + tried);
    const on = await sec(t.owner, t.id, "sso", { on: true }); if (!on.d.sso || !on.d.sso.on) throw new Error("not on: " + JSON.stringify(on.d));
    return t;
  }
  const kept = (id) => env.TEAM.all.get(id).it.s;
  return { env, sb, txt, hosts, files, call, raw, byCode, byCompany, company, pass, twoStep, sec, makeTeam, invite, join, prove, withSso, kept, secret, close: () => { globalThis.fetch = old; console.log = oldLog; } };
}
