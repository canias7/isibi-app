// A PAGE USED BY SOMEONE ELSE, IN A REAL BROWSER (2026-12-22, the gap pass over Pages): Coder's real Worker (worker.js) on storage
// in memory, two made-up accounts, no model call. The owner invites, the other person accepts and uses the page: who they are,
// the shared store, the database, asking Coder (the model a stand-in), an added file, a download, a comment and saving the page;
// and a stranger with no account gets none of it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const WORKER = (await import("../worker.js")).default;
const { artifactNow } = await import("../src/coder-artifacts.mjs");

const m = new Map(); let n = 0;
const head = (k, x) => ({ key: k, size: x.v.length, etag: x.e, httpEtag: '"' + x.e + '"', uploaded: new Date(), httpMetadata: x.h || {}, writeHttpMetadata(h) { if (x.h && x.h.contentType) h.set("content-type", x.h.contentType); } });
const bucket = {
  async get(k) { const x = m.get(k); return x ? { ...head(k, x), text: async () => new TextDecoder().decode(x.v), json: async () => JSON.parse(new TextDecoder().decode(x.v)), arrayBuffer: async () => x.v.slice().buffer, get body() { return new Blob([x.v]).stream(); } } : null; },
  async head(k) { const x = m.get(k); return x ? head(k, x) : null; },
  async put(k, v, o = {}) { const at = m.get(k), c = o.onlyIf || {}; if (c.etagMatches && (!at || at.e !== c.etagMatches)) return null; if (c.etagDoesNotMatch === "*" && at) return null; const x = { v: new Uint8Array(await new Response(v).arrayBuffer()), e: "e" + ++n, h: o.httpMetadata }; m.set(k, x); return head(k, x); },
  async delete(k) { for (const x of [].concat(k)) m.delete(x); },
  async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((k) => head(k, m.get(k))), truncated: false, delimitedPrefixes: [] }; },
};
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const ASSETS = { fetch: async (req) => { const p = new URL(req.url).pathname, f = join(PUBLIC, p === "/" ? "index.html" : p); return !existsSync(f) || !statSync(f).isFile() ? new Response("", { status: 404 }) : new Response(readFileSync(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } }); } };
const PEOPLE = { ana: { id: "11111111-1111-4111-8111-111111111111", email: "ana@example.com" }, bo: { id: "22222222-2222-4222-8222-222222222222", email: "bo@example.com" } };
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
for (const p of Object.values(PEOPLE)) p.token = b64({ alg: "none" }) + "." + b64({ sub: p.id, session_id: "s-" + p.id, exp: Math.floor(Date.now() / 1000) + 86400 }) + ".x";
const env = { CODER_ON: "on", CODER_USERS: "ana@example.com,bo@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, ASSETS, SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "anon", APP_ORIGIN: "https://gofarther.dev", CODER_PUBLIC_URL: "https://gofarther.dev", GITHUB_APP_CLIENT_ID: "made-up", GITHUB_APP_CLIENT_SECRET: "made-up", XAI_API_KEY: "made-up" };
// (The Worker's own proof of both sign-in steps, made as it makes it.)
const { proofFor } = await import("../src/coder-auth.mjs");
for (const p of Object.values(PEOPLE)) p.proof = await proofFor(env, "s-" + p.id);
const asked = [], realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url && url.url ? url.url : url), J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.startsWith("https://auth.test.invalid/auth/v1/user")) { const p = Object.values(PEOPLE).find((x) => new Headers(o.headers).get("authorization") === "Bearer " + x.token); return p ? J({ id: p.id, email: p.email }) : J({ error: "no" }, 401); }
  if (/^https:\/\/api\.x\.ai\//.test(u)) { asked.push(JSON.parse(o.body)); return J({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Forty-two." }] }] }); }
  throw new TypeError("not reachable from this test: " + u.slice(0, 80));
};
after(() => { globalThis.fetch = realFetch; });

const PAGE = "<!doctype html><html><head><title>Guest book</title></head><body><h1>Guest book</h1><script>" +
  "window.run=async function(src){try{return {v:await (new (Object.getPrototypeOf(async function(){}).constructor)(src))()}}catch(e){return {e:String(e.code||'')+': '+e.message}}}</script></body></html>";
const ALL = { user: {}, state: {}, artifact: {}, sample: {}, downloads: {}, assets: { upload: "interact" }, db: { rules: [{ path: "notes", read: "view", write: "interact" }] } };

async function person(browser, who) {
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = who && PEOPLE[who];
  await ctx.route("**/*", async (route) => {
    const q = route.request(), u = new URL(q.url());
    if (u.hostname !== "gofarther.dev") return route.abort();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: "window.Auth={isSignedIn:()=>" + !!p + ",accessToken:async()=>" + JSON.stringify(p ? p.token : null) + ",proof:()=>" + JSON.stringify(p ? p.proof : "") + ",email:()=>" + JSON.stringify(p ? p.email : "") + ",end(){},justEnded:()=>false,refresh:async()=>" + JSON.stringify(p ? p.token : null) + ",signOut:async()=>{}};" });
    const body = q.postDataBuffer(), h = await q.allHeaders();
    for (const k of Object.keys(h)) if (k.startsWith(":")) delete h[k];
    const r = await WORKER.fetch(new Request(q.url(), { method: q.method(), headers: h, ...(["GET", "HEAD"].includes(q.method()) ? {} : { body: body || "" }) }), env, { waitUntil: (x) => { Promise.resolve(x).catch(() => {}); }, passThroughOnException() {} });
    return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  return { ctx, page: await ctx.newPage(), api: (path, b) => WORKER.fetch(new Request("https://gofarther.dev" + path, { method: b ? "POST" : "GET", headers: { ...(p ? { authorization: "Bearer " + p.token, "x-coder-proof": p.proof } : {}), "content-type": "application/json", origin: "https://gofarther.dev" }, ...(b ? { body: JSON.stringify(b) } : {}) }), env, { waitUntil() {}, passThroughOnException() {} }) };
}
const frameOf = async (page) => { await page.waitForSelector("#pvFrame"); const f = await (await page.$("#pvFrame")).contentFrame(); await f.waitForFunction(() => !!window.run); return f; };
const run = (f, src) => f.evaluate((s) => window.run(s), src);

test("PR1 someone invited uses every part of a page; someone with no account gets none of them", { skip: !chromium && "playwright not installed", timeout: 90_000 }, async () => {
  for (const p of Object.values(PEOPLE)) await bucket.put("coder/" + p.id + "/profile.json", JSON.stringify({ email: p.email }));
  const made = await artifactNow(env, bucket, PEOPLE.ana.id, {}, { html: PAGE, title: "Guest book", icon: "book", capabilities: ALL }, { chat: "c1" });
  assert.ok(made.ok, made.error);
  const link = made.pageLink.split("/page/")[1], url = "https://gofarther.dev/page/" + link;
  const browser = await chromium.launch();
  try {
    const ana = await person(browser, "ana"), bo = await person(browser, "bo"), anyone = await person(browser, "");
    // Before the invite the page isn't there for the other account.
    await bo.page.goto(url); await bo.page.waitForSelector("#pvNone");
    const inv = await (await ana.api("/api/coder/page-share/" + link, { invite: "commenter" })).json();
    assert.match(String(inv.inviteUrl), /^https:\/\/gofarther\.dev\//, JSON.stringify(inv).slice(0, 300));
    await bo.page.goto(inv.inviteUrl); await bo.page.click("#ivAccept"); await bo.page.getByText(/You joined “Guest book”/).waitFor();
    await bo.page.goto(url);
    const f = await frameOf(bo.page);
    const me = await run(f, "return (await claude.use('user')).me()");
    assert.equal(me.v && me.v.role, "commenter", JSON.stringify(me));
    // The shared store: a set, then one built on the old version refused with the live value's news.
    assert.deepEqual(await run(f, "const s=await claude.use('state');return s.set('count',1)"), { v: { version: 1 } });
    assert.match((await run(f, "const s=await claude.use('state');return s.set('count',5,{version:0})")).e, /^conflict: /);
    // The database: written by a commenter as its rule allows, read back by the owner.
    const wrote = await run(f, "const d=await claude.use('db');await d.set('notes','n1',{by:'bo',text:'hello'});return (await d.get('notes','n1'))");
    assert.match(JSON.stringify(wrote.v), /hello/, JSON.stringify(wrote));
    const no = await run(f, "const d=await claude.use('db');return d.set('secrets','x',{a:1})");
    assert.ok(no.e, "a collection with no rule is the owner's: " + JSON.stringify(no));
    // Coder asked from the page (the model a stand-in).
    assert.equal((await run(f, "const a=await claude.use('sample');return a('What is six by seven?')")).v.text, "Forty-two.");
    assert.equal(asked.length, 1);
    // A file added, listed, shown.
    const up = await run(f, "const a=await claude.use('assets');const x=await a.upload(new File(['a,b\\n1,2'],'t.csv',{type:'text/csv'}));const l=await a.list();return {x,l}");
    assert.equal(up.v && up.v.l.usage.count, 1, JSON.stringify(up));
    // A download: the page offers it, nothing is saved until the person presses Save.
    await run(f, "const d=await claude.use('downloads');d.save({filename:'t.txt',data:'saved text',mimeType:'text/plain'});return 1");
    const [dl] = await Promise.all([bo.page.waitForEvent("download"), bo.page.click("#pvSave")]);
    assert.equal(dl.suggestedFilename(), "t.txt"); assert.equal(readFileSync(await dl.path(), "utf8"), "saved text");
    // Saving the page itself is for editors.
    assert.match((await run(f, "const a=await claude.use('artifact');return a.publish('<!doctype html><p>mine</p>')")).e, /owner and editors/);
    const c = await (await bo.api("/api/coder/page-comments/" + link, { op: "add", text: "Nice page" })).json();
    assert.equal(c.ok, true, JSON.stringify(c).slice(0, 300));
    // The owner sees all of it, then makes the person an editor, who saves a new version.
    await ana.page.goto(url); const g = await frameOf(ana.page);
    assert.equal((await run(g, "const s=await claude.use('state');return s.get('count')")).v.value, 1);
    assert.match(JSON.stringify((await run(g, "const d=await claude.use('db');return d.get('notes','n1')")).v), /hello/);
    assert.equal((await (await ana.api("/api/coder/page-share/" + link, { who: PEOPLE.bo.email, role: "editor" })).json()).ok, true);
    await bo.page.reload(); const f2 = await frameOf(bo.page);
    assert.equal((await run(f2, "const a=await claude.use('artifact');return a.publish(" + JSON.stringify(PAGE.replace("<h1>Guest book", "<h1>Second book")) + ")")).v.version, 2);
    // Someone signed out: a private page isn't there; a public one opens, with nothing to write, ask or add.
    await anyone.page.goto(url); await anyone.page.waitForSelector("#pvNone");
    assert.equal((await (await ana.api("/api/coder/page-share/" + link, { public: true })).json()).ok, true);
    await anyone.page.goto(url); const h = await frameOf(anyone.page);
    assert.equal(await h.textContent("h1"), "Second book");
    for (const [what, src] of [["store", "const s=await claude.use('state');return s.set('count',9)"], ["ask", "const a=await claude.use('sample');return a('hi')"], ["file", "const a=await claude.use('assets');return a.upload(new File(['x'],'x.txt',{type:'text/plain'}))"], ["database", "const d=await claude.use('db');return d.set('notes','n2',{a:1})"], ["save", "const a=await claude.use('artifact');return a.publish('<!doctype html><p>x</p>')"]]) {
      const r = await run(h, src); assert.ok(r.e, what + ": " + JSON.stringify(r));
    }
    assert.equal(asked.length, 1, "no question asked for a stranger");
  } finally { await browser.close(); }
});
