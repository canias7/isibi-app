// THE PAGES FEATURE AS PEOPLE USE IT (2026-12-22): Coder's real Worker (worker.js) on storage in memory, with R2's conditional
// writes, and the real app and page wrapper in Chromium. Made-up accounts, no model call. Used by pages-people-1222.test.mjs.
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
export let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
export const WORKER = (await import("../worker.js")).default;
const { proofFor } = await import("../src/coder-auth.mjs");
const { artifactNow } = await import("../src/coder-artifacts.mjs");
export const ORIGIN = "https://gofarther.dev";
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };

/** Storage in memory: `slow` (ms) before each read or write; `onGet(key)` / `onPut(key)` run first and may throw or wait. */
export function memBucket() {
  const m = new Map(); let n = 0;
  const b = { m, slow: 0, onGet: null, onPut: null };
  const head = (k, x) => ({ key: k, size: x.v.length, etag: x.e, httpEtag: '"' + x.e + '"', uploaded: new Date(), httpMetadata: x.h || {}, writeHttpMetadata(h) { if (x.h && x.h.contentType) h.set("content-type", x.h.contentType); } });
  const wait = () => (b.slow ? new Promise((r) => setTimeout(r, b.slow)) : null);
  return Object.assign(b, {
    async get(k) { await wait(); if (b.onGet) await b.onGet(k); const x = m.get(k); return x ? { ...head(k, x), text: async () => new TextDecoder().decode(x.v), json: async () => JSON.parse(new TextDecoder().decode(x.v)), arrayBuffer: async () => x.v.slice().buffer, get body() { return new Blob([x.v]).stream(); } } : null; },
    async head(k) { const x = m.get(k); return x ? head(k, x) : null; },
    async put(k, v, o = {}) {
      const bytes = new Uint8Array(await new Response(v).arrayBuffer());
      await wait(); if (b.onPut) await b.onPut(k);
      const at = m.get(k), c = o.onlyIf;
      if (c instanceof Headers) { const im = c.get("if-match"), nm = c.get("if-none-match"); if (im && (!at || '"' + at.e + '"' !== im)) return null; if (nm === "*" && at) return null; }
      else if (c) { if (c.etagMatches && (!at || at.e !== c.etagMatches)) return null; if (c.etagDoesNotMatch === "*" && at) return null; }
      const x = { v: bytes, e: "e" + ++n, h: o.httpMetadata }; m.set(k, x); return head(k, x);
    },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((k) => head(k, m.get(k))), truncated: false, delimitedPrefixes: [] }; },
  });
}
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const uuid = (c) => [8, 4, 4, 4, 12].map((l, i) => (i === 2 ? "4" + c.repeat(3) : i === 3 ? "8" + c.repeat(3) : c.repeat(l))).join("-");

/** A site of its own: { env, bucket, people, publish, person, close }. */
export async function site({ names = ["ana", "bo", "cy"] } = {}) {
  const bucket = memBucket(), people = {};
  names.forEach((n, i) => { const id = uuid("123456789abcdef"[i]); people[n] = { id, email: n + "@example.com", token: b64({ alg: "none" }) + "." + b64({ sub: id, session_id: "s-" + id, exp: Math.floor(Date.now() / 1000) + 86400 }) + ".x" }; });
  const ASSETS = { fetch: async (req) => { const p = new URL(req.url).pathname, f = join(PUBLIC, p === "/" ? "index.html" : decodeURIComponent(p)); return !existsSync(f) || !statSync(f).isFile() ? new Response("", { status: 404 }) : new Response(readFileSync(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } }); } };
  const env = { CODER_ON: "on", CODER_USERS: names.map((n) => n + "@example.com").join(","), CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, ASSETS, SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "anon", APP_ORIGIN: ORIGIN, CODER_PUBLIC_URL: ORIGIN, GITHUB_APP_CLIENT_ID: "made-up", GITHUB_APP_CLIENT_SECRET: "made-up", XAI_API_KEY: "made-up" };
  for (const p of Object.values(people)) { p.proof = await proofFor(env, "s-" + p.id); await bucket.put("coder/" + p.id + "/profile.json", JSON.stringify({ email: p.email })); }
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url && url.url ? url.url : url);
    if (u.startsWith("https://auth.test.invalid/auth/v1/user")) { const p = Object.values(people).find((x) => new Headers(o.headers).get("authorization") === "Bearer " + x.token); return new Response(JSON.stringify(p ? { id: p.id, email: p.email } : { error: "no" }), { status: p ? 200 : 401 }); }
    throw new TypeError("not reachable from this test: " + u.slice(0, 80));
  };
  const ctxOf = { waitUntil: (x) => { Promise.resolve(x).catch(() => {}); }, passThroughOnException() {} };
  // (Each account has opened Coder once, so it can be invited: rememberPerson.)
  for (const p of Object.values(people)) await WORKER.fetch(new Request(ORIGIN + "/api/coder/pages", { headers: { authorization: "Bearer " + p.token, "x-coder-proof": p.proof } }), env, ctxOf);
  let browser = null;
  /** A page published from a chat, as Coder's tool does. */
  const publish = async (who, title, html, extra = {}, chat = "chat-one") => {
    const r = await artifactNow(env, bucket, people[who].id, { kind: "coder" }, { op: "publish", title, html, ...extra }, { chat });
    if (!r.ok) throw new Error(r.error);
    return { ...r, linkId: r.pageLink.split("/page/")[1] };
  };
  /** Someone's browser (`who` "" for nobody signed in): { page, api, fault, seen }. `fault(url, method)` -> "offline" | a status | undefined. */
  const person = async (who, { width = 1200, height = 820, theme = "light", scale = 1, phone = false } = {}) => {
    const p = who && people[who];
    const api = async (path, body, method) => { const r = await WORKER.fetch(new Request(ORIGIN + "/api/coder" + path, { method: method || (body ? "POST" : "GET"), headers: { ...(p ? { authorization: "Bearer " + p.token, "x-coder-proof": p.proof } : {}), "content-type": "application/json", origin: ORIGIN }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, ctxOf); const t = await r.text(); let data = {}; try { data = JSON.parse(t); } catch { data = { text: t }; } return { status: r.status, data, headers: r.headers }; };
    const me = { api, fault: null, errors: [], seen: [] };
    if (!chromium) return me;
    // (Each site in its own process, as desktop Chrome and the desktop app have it; the test browser turns that off.)
    if (!browser) browser = await chromium.launch({ args: ["--site-per-process"] });
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", acceptDownloads: true, deviceScaleFactor: scale, colorScheme: theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addInitScript((v) => { try { localStorage.setItem("gf_theme", v); } catch { /* a page's own frame has none */ } }, theme);
    await ctx.route("**/*", async (route) => {
      const q = route.request(), u = new URL(q.url());
      me.seen.push(q.method() + " " + q.url());
      if (u.hostname !== "gofarther.dev") return route.abort();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: "try{localStorage.setItem('gf_session','the-sign-in-kept-here')}catch(e){}window.Auth={isSignedIn:()=>" + !!p + ",accessToken:async()=>" + JSON.stringify(p ? p.token : null) + ",proof:()=>" + JSON.stringify(p ? p.proof : "") + ",email:()=>" + JSON.stringify(p ? p.email : "") + ",end(){},justEnded:()=>false,refresh:async()=>" + JSON.stringify(p ? p.token : null) + ",signOut:async()=>{},signIn:async()=>({}),signUp:async()=>({}),onChange(){}};" });
      const f = me.fault && me.fault(u, q.method(), q);
      if (f === "offline") return route.abort("internetdisconnected");
      if (Number(f)) return route.fulfill({ status: Number(f), contentType: "application/json", body: JSON.stringify({ error: "Coder's storage is having trouble. Try again in a minute." }) });
      const body = q.postDataBuffer(), h = await q.allHeaders();
      for (const k of Object.keys(h)) if (k.startsWith(":")) delete h[k];
      const r = await WORKER.fetch(new Request(q.url(), { method: q.method(), headers: h, ...(["GET", "HEAD"].includes(q.method()) ? {} : { body: body || "" }) }), env, ctxOf);
      return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {});
    });
    me.ctx = ctx; me.page = await ctx.newPage();
    me.page.on("pageerror", (e) => { if (!/Service worker is disabled/.test(String(e))) me.errors.push(String(e)); });
    me.open = async (linkId) => { await me.page.goto(ORIGIN + "/page/" + linkId); };
    me.frame = async () => { await me.page.waitForSelector("#pvFrame"); return (await me.page.$("#pvFrame")).contentFrame(); };
    me.pages = async () => { await me.page.goto(ORIGIN + "/pages"); await me.page.waitForSelector(".cd-pages-box .cd-pg-tools"); };
    return me;
  };
  return { env, bucket, people, publish, person, close: async () => { globalThis.fetch = realFetch; if (browser) await browser.close(); } };
}
