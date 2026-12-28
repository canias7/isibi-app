// GLOOPY'S PAGES, KEPT AND SHOWN BY CODER'S WORKER (owner, 2026-11-09: "lets focus on the tools"; Grok Bot's Pages:
// "something a Bot builds for you to read, such as a report, a memo, a dashboard, a tracker, or an explainer").
// Gloopy publishes an HTML file with its `page` tool; the Worker keeps it (coder/<uid>/gloopy/pages/<id>.html, and a
// list in pages.json) when the turn ends, and the owner opens it from a card in the chat.
//
// SAFE TO OPEN: a page is made by the AI, often from what web pages say, so it never runs as gofarther.dev. It is shown
// from its own short-lived signed address (pagePass, 10 minutes), with its own rules (PAGE_CSP): a sandbox of its own
// (no access to the app, its sign-in or anything stored for the site), nothing sent anywhere (connect-src 'none'), no
// forms, scripts and styles only from three code libraries' addresses, and only gofarther.dev may show it in a frame.
// A new page is the owner's alone; sharing one comes later.

/** At most this many pages per person, each at most PAGE_MAX (as Gloopy's machine reads them). */
export const PAGES_MAX = 100, PAGE_MAX = 512 * 1024;
/** How long an address that opens a page works. */
export const PAGE_PASS_MS = 10 * 60 * 1000;
export const PAGE_ID = /^p[a-z0-9]{10}$/;
export const PAGE_CSP = [
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com",
  "style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com",
  "font-src https://fonts.gstatic.com data:",
  "img-src https: data:",
  "media-src https: data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");
/**
 * CODER'S ARTIFACTS' RULES (2026-11-29, Claude Code's artifacts doc: "scripts from public CDN hosts: cdnjs, unpkg, the
 * Tailwind and jQuery CDNs, Plotly's since 2026-12-22, and selected paths on jsDelivr such as /npm/. The CSP blocks every external image and all other
 * external scripts, stylesheets, and fonts, and lets fetch, XHR, and WebSocket calls reach only the page's own origin and
 * the Google Fonts hosts"). Gloopy's pages keep PAGE_CSP. No allow-downloads: a page never starts a download itself
 * (the downloads capability hands the viewer a Save button instead).
 */
export const ARTIFACT_SCRIPT_HOSTS = Object.freeze(["https://cdnjs.cloudflare.com", "https://unpkg.com", "https://cdn.tailwindcss.com", "https://code.jquery.com", "https://cdn.plot.ly", "https://cdn.jsdelivr.net/npm/"]);
export const ARTIFACT_FONT_HOSTS = Object.freeze(["https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
export const ARTIFACT_CSP = [
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "script-src 'unsafe-inline' " + ARTIFACT_SCRIPT_HOSTS.join(" "),
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com data:",
  "img-src data: blob:",
  "media-src data: blob:",
  "connect-src 'self' " + ARTIFACT_FONT_HOSTS.join(" "),
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");

import { placeShut } from "./team-place.mjs";
import { pageOf, queryProblem, runQuery, batchProblem, collectionOk, isPrivatePath, dbConfigProblem, rulesOf, dbRuleGate, readableDocs } from "./coder-artifact-db.mjs";
import { updateJson } from "./coder-store.mjs";
import { bodyUpTo } from "./host-cloud.mjs";
import { GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { withLive } from "./mate-live.mjs";
import { LIVE_CAPABILITIES, BRIDGE_SCRIPT, permissionsPolicy } from "./coder-artifact-caps.mjs";
const enc = new TextEncoder();
// (`ns`: whose pages. "gloopy", Gloopy's, as always; "artifacts", Coder's artifacts (src/coder-artifacts.mjs, 2026-11-23),
// kept the same way in their own folder: coder/<uid>/artifacts/.)
export const PAGE_NS = Object.freeze(["gloopy", "artifacts"]);
const nsOf = (ns) => (PAGE_NS.includes(ns) ? ns : "gloopy");
const listKey = (uid, ns = "gloopy") => ["coder", uid, nsOf(ns), "pages.json"].join("/");
const fileKey = (uid, id, ns = "gloopy") => ["coder", uid, nsOf(ns), "pages", id + ".html"].join("/");
/** Where a page list and a page are kept (Coder's artifacts keep their own fields in the list: src/coder-artifacts.mjs). */
export const pageListKey = listKey, pageFileKey = fileKey;
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const words = (t, max) => String(t == null ? "" : t).replace(/\s+/g, " ").replace(/[\p{Cf}\p{Cc}]/gu, "").trim().slice(0, max);

async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}

/** A person's pages: [{ id, title, version, at, updated, size }], newest first. */
export async function readPages(bucket, uid, ns = "gloopy") {
  return cleanPages(await getJson(bucket, listKey(uid, ns), []), ns);
}
const cleanPages = (l, ns) => (Array.isArray(l) ? l : []).filter((p) => p && PAGE_ID.test(p.id) && typeof p.title === "string").map((p) => ({ id: p.id, title: words(p.title, 80), version: Number(p.version) || 1, at: Number(p.at) || 0, updated: Number(p.updated) || 0, size: Number(p.size) || 0, ...(GLOOPY_CHAT_ID.test(String(p.chat || "")) ? { chat: p.chat } : {}), ...(p.public === true ? { public: true } : {}), ...(p.linkN ? { linkN: p.linkN } : {}), ...(nsOf(ns) === "gloopy" && Array.isArray(p.pastLinks) ? { pastLinks: p.pastLinks } : {}), ...(nsOf(ns) === "gloopy" && /^[A-Za-z0-9]{22}$/.test(String(p.link || "")) ? { link: p.link } : {}) })).slice(0, nsOf(ns) === "gloopy" ? PAGES_MAX : Infinity);
/** The list changed as it is at that moment (a page published, linked and deleted at once all hold. 2026-12-25). */
const changePages = (bucket, uid, ns, fn) => updateJson(bucket, listKey(uid, ns), (l) => fn(cleanPages(l, ns)), { fallback: [], tries: 12 });

/** The list as Gloopy is told of it with each message. */
export const pagesForTurn = (list) => list.map((p) => ({ id: p.id, title: p.title, version: p.version }));

/**
 * THE PAGES A TURN PUBLISHED, kept (each checked again here): a new one gets its place in the list (at most PAGES_MAX);
 * one published again is its next version. Answers how many were kept.
 */
export async function keepPages(bucket, uid, requests, now = Date.now(), ns = "gloopy", chat = "") {
  const reqs = (Array.isArray(requests) ? requests : []).filter((r) => r && PAGE_ID.test(r.id) && typeof r.html === "string" && words(r.title, 80)).slice(0, 5);
  if (!reqs.length) return 0;
  const have = await readPages(bucket, uid, ns), ids = new Set(have.map((p) => p.id)), put = [];
  for (const r of reqs) {
    const size = enc.encode(r.html).length;
    if (size > PAGE_MAX || (!ids.has(r.id) && ids.size >= PAGES_MAX)) continue;
    ids.add(r.id);
    await bucket.put(fileKey(uid, r.id, ns), r.html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    put.push({ r, size });
  }
  if (!put.length) return 0;
  let kept = 0;
  await changePages(bucket, uid, ns, (list) => { kept = 0; for (const { r, size } of put) {
    const old = list.find((p) => p.id === r.id);
    if (!old && list.length >= PAGES_MAX) continue;
    if (old) Object.assign(old, { title: words(r.title, 80), version: old.version + 1, updated: now, size });
    else list.unshift({ id: r.id, title: words(r.title, 80), version: 1, at: now, updated: now, size, ...(chat ? { chat } : {}) });
    // (A public link, Coder's artifacts only: on or off as the request says; left as it was when it says nothing.)
    const page = old || list[0];
    if (typeof r.public === "boolean") { if (r.public) page.public = true; else delete page.public; }
    kept++;
  } return list; });
  return kept;
}

/** A page taken away: its file and its place in the list. */
export async function removePage(bucket, uid, id, ns = "gloopy") {
  const { wrote } = await changePages(bucket, uid, ns, (list) => (list.some((p) => p.id === id) ? list.filter((p) => p.id !== id) : undefined));
  if (!wrote) return false;
  if (typeof bucket.delete === "function") await bucket.delete(fileKey(uid, id, ns));
  return true;
}

async function passKey(env) {
  const raw = String((env && env.CODER_TOKEN_KEY) || "");
  if (raw.length < 32) return null;
  return crypto.subtle.importKey("raw", enc.encode("coder-page-v1|" + raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
/** The signed part of a page's address: whose page, which, and until when. */
export async function pagePass(env, uid, id, until, ns = "gloopy") {
  // (A team's place that is shut: only what was shared from it may stay open, if the team said so. src/team-place.mjs.)
  const k = (await placeShut(env, uid, { shared: /^(?:link|files)/.test(String(id)) })) ? null : await passKey(env);
  return k ? b64url(await crypto.subtle.sign("HMAC", k, enc.encode((nsOf(ns) === "gloopy" ? "page:" : "page:" + nsOf(ns) + ":") + uid + ":" + id + ":" + until))) : "";
}
/** The address that opens one of the owner's pages, for the next PAGE_PASS_MS (the page asks for it with their sign-in). */
export const PAGE_PATHS = Object.freeze({ gloopy: "/api/coder/gloopy-page/", artifacts: "/api/coder/artifact-page/" });
export async function pageAddress(env, uid, id, now = Date.now(), ns = "gloopy") {
  const until = now + PAGE_PASS_MS;
  const t = await pagePass(env, uid, id, until, ns);
  return t ? PAGE_PATHS[nsOf(ns)] + encodeURIComponent(uid) + "/" + id + "?e=" + until + "&t=" + t : "";
}

/**
 * A PAGE, SHOWN (a plain visit, no sign-in header: the signed address says whose it is): its HTML with its own rules
 * (PAGE_CSP), never kept by a browser's cache; anything wrong is a plain "not found".
 */
export async function servePageFile(env, bucket, uid, id, url, now = Date.now(), ns = "gloopy") {
  const nope = () => new Response("This page could not be opened. Open it again from " + (nsOf(ns) === "gloopy" ? "Mate's chat" : "the chat") + ".", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  const until = Number(url.searchParams.get("e"));
  const given = String(url.searchParams.get("t") || "");
  if (!PAGE_ID.test(id) || !uid || !/^[\w-]{1,80}$/.test(uid) || !Number.isFinite(until) || until < now || until > now + PAGE_PASS_MS + 60_000 || !given) return nope();
  const want = await pagePass(env, uid, id, until, ns);
  if (!want || want.length !== given.length) return nope();
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  if (diff) return nope();
  const o = await bucket.get(fileKey(uid, id, ns));
  if (!o) return nope();
  const page = nsOf(ns) === "artifacts" ? await withCapabilities(env, bucket, uid, id, await o.text()) : await withLive(bucket, uid, id, await o.text());
  return new Response(page.html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": page.csp, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, no-store" } });
}

// ── A PUBLIC LINK (Coder's artifacts, 2026-11-23; Claude Code: "You can share it with a public link") ──────────────────

/** The signed part of an artifact's public link: it works while the artifact is marked public, and never expires on its own. */
// (`page`, its row: `linkN` counts the times it was made private, so each time it is public again the link is a new one. 2026-12-26.)
export async function publicPass(env, uid, id, page = null) {
  const k = (await placeShut(env, uid, { shared: true })) ? null : await passKey(env);
  return k ? b64url(await crypto.subtle.sign("HMAC", k, enc.encode("public:artifacts:" + uid + ":" + id + (page && page.linkN ? ":" + page.linkN : "")))) : "";
}
/** An artifact's public link (whole, with the site's address), or "" when Coder's key is not set. */
export async function publicAddress(env, uid, id, page = null) {
  const t = await publicPass(env, uid, id, page);
  const origin = String((env && (env.APP_ORIGIN || env.CODER_PUBLIC_URL)) || "https://gofarther.dev").replace(/\/+$/, "");
  return t ? origin + "/api/coder/artifact/" + encodeURIComponent(uid) + "/" + id + "?k=" + t : "";
}
/**
 * AN ARTIFACT, OPENED FROM ITS PUBLIC LINK (no sign-in): only while it is marked public (taking the link away turns it
 * off), with the artifacts' rules (ARTIFACT_CSP); anything wrong is a plain "not found".
 */
export async function servePublicArtifact(env, bucket, uid, id, url, shared = null) {
  const nope = () => new Response("This page is not shared, or no longer exists.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  const given = String(url.searchParams.get("k") || "");
  if (!PAGE_ID.test(id) || !uid || !/^[\w-]{1,80}$/.test(uid) || !given) return nope();
  const p = (await readPages(bucket, uid, "artifacts")).find((x) => x.id === id);
  const want = await publicPass(env, uid, id, p);
  if (!want || want.length !== given.length) return nope();
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  if (diff) return nope();
  if (!p || p.public !== true) return nope();
  const o = await bucket.get(fileKey(uid, id, "artifacts"));
  if (!o) return nope();
  // (`shared`: the HTML of the one version its owner shares, when that is not the newest.)
  const page = await withCapabilities(env, bucket, uid, id, (shared && (await shared())) || (await o.text()));
  return new Response(page.html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": page.csp, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store" } });
}

// ── AN ARTIFACT'S RUNTIME CAPABILITIES (2026-11-23; Claude Code's Artifact `capabilities`: "the runtime capabilities the page
// uses"). Coder provides one it can really keep: "db", a small shared database the page keeps (every viewer sees the same
// rows), read and written by the page through window.claude.db (get, list, set, update, delete) and by Coder through the
// artifact tool's db actions. A page that declares it gets a script defining window.claude.db, and its rules let it call
// Coder's server (connect-src), nothing else. Any other capability is refused as one the account can't use.

/** The capabilities Coder's artifacts can declare, each with its config's check (→ an error line, or ""). */
export const ARTIFACT_CAPABILITIES = Object.freeze({
  // (Rules, 2026-12-07: {} or { rules: [...] }, src/coder-artifact-db.mjs dbConfigProblem.)
  db: dbConfigProblem,
  // (2026-11-29, Claude Code: "Offer a file download — Claude declares the downloads capability as part of publishing.")
  downloads: (cfg) => (cfg && typeof cfg === "object" && !Array.isArray(cfg) && Object.keys(cfg).length === 0 ? "" : "the downloads capability takes an empty config ({})"),
  // (The live ones, 2026-11-30 group B: src/coder-artifact-caps.mjs.)
  ...LIVE_CAPABILITIES,
});
/** The biggest file a page may hand the viewer. */
export const DOWNLOAD_MAX = 16 * 1024 * 1024;
/**
 * THE DOWNLOADS CAPABILITY, IN THE PAGE: window.claude.download(filename, data, mimeType?) (data: a string, Blob or
 * ArrayBuffer) hands the file to gofarther.dev's page viewer, which shows a Save button for it; the viewer saves it with
 * that button. Opened outside the viewer (a public link), it answers an error.
 */
export const DOWNLOAD_SCRIPT = "<script>(function(){function dl(n,d,m){return new Promise(function(ok,no){if(window.parent===window)return no(new Error('Open this page from gofarther.dev to save files'));" +
  "n=String(n||'download').slice(0,120);var b=d instanceof Blob?d:new Blob([d==null?'':d],{type:m||'application/octet-stream'});if(b.size>" + DOWNLOAD_MAX + ")return no(new Error('That file is too big to save (16 MiB at most)'));" +
  "window.parent.postMessage({claudeDownload:{name:n,type:String(m||b.type||'application/octet-stream'),data:b}},'*');ok({offered:true,name:n})})}" +
  "window.claude=Object.assign(window.claude||{},{download:dl})})();</script>";
/** What a page's database may hold. */
export const DB_DOCS_MAX = 1000, DB_BYTES_MAX = 1024 * 1024, DB_DOC_MAX = 64 * 1024;
const DB_NAME = /^(?!__proto__$)[\w.-]{1,64}$/;
const dbKey = (uid, id) => ["coder", uid, "artifacts", "db", id + ".json"].join("/");
const appOrigin = (env) => String((env && (env.APP_ORIGIN || env.CODER_PUBLIC_URL)) || "https://gofarther.dev").replace(/\/+$/, "");
async function artifactRow(bucket, uid, id) { const l = await getJson(bucket, listKey(uid, "artifacts"), []); return (Array.isArray(l) && l.find((x) => x && x.id === id)) || null; }
/** The artifact's stored capabilities ({} when none). */
export async function artifactCapabilities(bucket, uid, id, p = undefined) {
  if (p === undefined) p = await artifactRow(bucket, uid, id);
  return p && p.capabilities && typeof p.capabilities === "object" && !Array.isArray(p.capabilities) ? p.capabilities : {};
}
/** The signed part of a page's database address (it works while the page declares db). */
// (`page`, its row: `linkN` and `goneN` count the times it was made private and somebody was taken off it, so the address they
// were given stops. A page open on gofarther.dev calls through its viewer, not by this address. 2026-12-26.)
export async function dbPass(env, uid, id, page = null) {
  const n = page ? [page.linkN || 0, page.goneN || 0] : [0, 0];
  const k = (await placeShut(env, uid, { shared: true })) ? null : await passKey(env);
  return k ? b64url(await crypto.subtle.sign("HMAC", k, enc.encode("db:artifacts:" + uid + ":" + id + (n[0] || n[1] ? ":" + n.join(".") : "")))) : "";
}
/** A script put first in a page: in its head, or, with none written, after its html tag or doctype. (2026-12-26: "<header" was
 * taken for the head, and with no head the script went before the doctype, which draws the page in the browser's old mode.) */
export function intoHead(html, script) {
  const at = /<head(?:\s[^>]*)?>/i.exec(html) || /<html(?:\s[^>]*)?>/i.exec(html) || /^\s*<!doctype[^>]*>/i.exec(html), n = at ? at.index + at[0].length : 0;
  return html.slice(0, n) + script + html.slice(n);
}
/** The page with what its capabilities need: { html, csp } (always the artifacts' rules, ARTIFACT_CSP). */
export async function withCapabilities(env, bucket, uid, id, html) {
  const row = await artifactRow(bucket, uid, id), caps = await artifactCapabilities(bucket, uid, id, row);
  const inject = intoHead;
  let out = html, csp = ARTIFACT_CSP;
  if (caps.downloads) out = inject(out, DOWNLOAD_SCRIPT);
  // (db too, live test 2026-12-02: its data/users/ rows go through the signed-in wrapper's bridge, window.claude._cap.)
  if (caps.db || Object.keys(caps).some((k) => LIVE_CAPABILITIES[k])) out = inject(out, BRIDGE_SCRIPT);
  const t = caps.db ? await dbPass(env, uid, id, row) : "";
  if (t) {
    const at = appOrigin(env) + "/api/coder/artifact-db/" + encodeURIComponent(uid) + "/" + id + "?k=" + t;
    // (Rules, 2026-12-07: every call goes through the signed-in wrapper when it answers, so the rules (and the default: only the
    // owner writes) know who is viewing; with no wrapper (opened on its own), the signed address, which only reads by default.)
    const viaWrapper = true;
    const script = "<script>(function(){var A=" + JSON.stringify(at) + ",RW=" + (viaWrapper ? "1" : "0") + ";function q(o){var u=A;for(var k in o)if(o[k]!=null)u+='&'+k+'='+encodeURIComponent(o[k]);return u}function j(r){return r.json().then(function(b){if(!r.ok)throw new Error(b&&b.error||'db error');return b})}var W=null;function pv(c){return String(c||'').indexOf('data/users/')===0||(RW&&W===true)}function V(op,a){var C=window.claude||{};return C._cap?C._cap('db',op,a):Promise.reject(new Error('data/users/ needs the page opened on gofarther.dev, signed in'))}" +
      "var db={get:function(c,d){if(pv(c))return V('get',{collection:c,doc:d}).then(function(b){return b.doc});return fetch(q({collection:c,doc:d})).then(j).then(function(b){return b.doc})},list:function(c){if(pv(c))return V('list',{collection:c}).then(function(b){return b.docs});return fetch(q({collection:c})).then(j).then(function(b){return b.docs})}," +
      "set:function(c,d,v){if(pv(c))return V('set',{collection:c,doc:d,data:v});return fetch(q({collection:c,doc:d}),{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(v)}).then(j)},update:function(c,d,v){if(pv(c))return V('update',{collection:c,doc:d,data:v});return fetch(q({collection:c,doc:d,merge:1}),{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(v)}).then(j)}," +
      "delete:function(c,d){if(pv(c))return V('delete',{collection:c,doc:d});return fetch(q({collection:c,doc:d}),{method:'DELETE'}).then(j)},query:function(c,o){if(pv(c))return V('query',{collection:c,query:o||{}}).then(function(b){return b.docs});return fetch(q({}),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op:'query',collection:c,query:o||{}})}).then(j).then(function(b){return b.docs})},batch:function(w){if(RW&&W===true)return V('batch',{writes:w});return fetch(q({}),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op:'batch',writes:w})}).then(j)}};if(RW){var R0=db;db={};Object.keys(R0).forEach(function(k){db[k]=function(){var x=arguments,C=window.claude||{};return (W!==null?Promise.resolve():(C._ready||Promise.resolve(null)).then(function(r){W=!!r})).then(function(){return R0[k].apply(null,x)})}})}window.claude=Object.assign(window.claude||{},{db:db})})();</script>";
    out = inject(out, script);
    csp = ARTIFACT_CSP.replace("connect-src 'self'", "connect-src 'self' " + appOrigin(env));
  }
  return { html: out, csp, policy: permissionsPolicy(caps) };
}
const dbAnswer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*", "access-control-allow-methods": "GET, PUT, POST, DELETE, OPTIONS", "access-control-allow-headers": "content-type" } });
export async function readDb(bucket, uid, id) { const v = await getJson(bucket, dbKey(uid, id), {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
export async function dropDb(bucket, uid, id) { if (typeof bucket.delete === "function") await bucket.delete(dbKey(uid, id)); }
/** One change to a page's database (the page's or Coder's): op get | list | set | update | delete. → { ok, ... } | { error }. */
// (Version pins, 2026-12-01; Claude Code's ArtifactData: "Pin every write to a document you have read: pass the `version` you
// last saw ... as `if_version`"; "if someone has edited the document since, a pinned write fails, writes nothing and names the
// current version"; "A write to a document that already exists is refused without it; omit it only when creating a document".
// Each document's version is kept beside the collections, under "#v" (not a collection name), "<collection>/<doc>" -> n. A
// document from before versions is at version 1. `pinned`: Coder's page_data tool (the page's own window.claude.db is not pinned).)
export const VER_KEY = "#v";
// (When each document was last written, 2026-12-07, "#t": "<collection>/<doc>" -> ISO time; Claude Code: "anyone who can read a
// db document can see when it was last written". Reads give it as updated_at.)
export const TIME_KEY = "#t";
const timeOf = (all, c, d) => (all[TIME_KEY] && typeof all[TIME_KEY][c + "/" + d] === "string" ? all[TIME_KEY][c + "/" + d] : undefined);
const withTime = (all, c, d, o) => { const t = timeOf(all, c, d); return t ? { ...o, updated_at: t } : o; };
const verOf = (all, c, d) => { const v = all[VER_KEY] && Number(all[VER_KEY][c + "/" + d]); return v > 0 ? v : all[c] && Object.prototype.hasOwnProperty.call(all[c], d) ? 1 : 0; };
const bump = (all, c, d, before) => { const n = before + 1; all[VER_KEY] = { ...(all[VER_KEY] || {}), [c + "/" + d]: n }; return n; };
export function pinProblem(all, c, d, ifVersion, pinned) {
  const cur = verOf(all, c, d);
  if (ifVersion !== undefined && ifVersion !== null) {
    if (!Number.isInteger(ifVersion) || ifVersion < 1) return "if_version is a document's version: a whole number from 1";
    if (cur !== ifVersion) return (cur ? c + "/" + d + " is now at version " + cur : c + "/" + d + " no longer exists") + " (you pinned version " + ifVersion + "): someone changed it since you read it. Nothing was written: read it again and redo the write";
    return "";
  }
  if (pinned && cur) return c + "/" + d + " already exists (version " + cur + "): pass the version you last read as if_version. Nothing was written";
  return "";
}
// (TWO PEOPLE WRITING AT ONCE, 2026-12-22: the database is one file, and each write put back the whole of it from its own read, so
// of two entries sent in the same moment one was lost with both told "saved". A write is now made on the database as it is and
// saved only if nobody saved meanwhile, else made again on theirs: coder-store.mjs updateJson.)
export async function dbChange(bucket, uid, id, change) {
  if (change.mem || !["set", "update", "delete", "str_replace", "batch"].includes(change.op)) return dbStep(bucket, uid, id, change);
  let r = null;
  await updateJson(bucket, dbKey(uid, id), async (v) => {
    const mem = { all: v && typeof v === "object" && !Array.isArray(v) ? v : {} }, was = JSON.stringify(mem.all);
    r = await dbStep(null, uid, id, { ...change, mem });
    return r.ok && JSON.stringify(mem.all) !== was ? mem.all : undefined;
  }, { fallback: {}, tries: 12 });
  return r;
}
async function dbStep(bucket, uid, id, { op, collection, doc, data, query, writes, field, old_str, new_str, replace_all, if_version, pinned, whole }) {
  // (query and batch, 2026-11-30: src/coder-artifact-db.mjs. A batch applies all its writes or none, in one save.)
  if (op === "batch") {
    const bad = batchProblem(writes);
    if (bad) return { error: bad };
    const mem = { all: JSON.parse(JSON.stringify(arguments[3].mem.all)) };
    for (const [i, w] of writes.entries()) { const r = await dbStep(null, uid, id, { ...w, whole, ...(pinned ? { pinned: true } : {}), mem }); if (r.error) return { error: "write " + (i + 1) + ": " + r.error + " (nothing was written)" }; }
    arguments[3].mem.all = mem.all;
    return { ok: true, written: writes.length };
  }
  const mem = arguments[3].mem;
  if (mem) bucket = { get: async () => ({ text: async () => JSON.stringify(mem.all) }), put: async (_k, v) => { mem.all = JSON.parse(v); } };
  if (!collectionOk(collection)) return { error: "collection: 1 to 64 letters, digits, _, . or -, or data/users/<id>[/...] for one person's private rows" };
  const all = await readDb(bucket, uid, id);
  const col = all[collection] && typeof all[collection] === "object" ? all[collection] : {};
  // (Paged only when the caller asks with a query { limit, cursor }: the page's own window.claude.db list keeps every document.)
  const withVer = (r) => (r.docs ? { ...r, docs: r.docs.map((d) => withTime(all, collection, d.id, { ...d, version: verOf(all, collection, d.id) })) } : r);
  if (op === "list" && !(query && typeof query === "object" && (query.limit !== undefined || query.cursor !== undefined))) return { ok: true, docs: Object.entries(col).map(([k, v]) => withTime(all, collection, k, { id: k, data: v, version: verOf(all, collection, k) })) };
  if (op === "list") { const bad = queryProblem({ limit: query.limit, cursor: query.cursor }); return bad ? { error: bad } : withVer({ ok: true, ...pageOf(col, { limit: query.limit, cursor: query.cursor }) }); }
  if (op === "query") { const bad = queryProblem(query); return bad ? { error: bad } : withVer({ ok: true, ...pageOf(col, query || {}) }); }
  if (!DB_NAME.test(String(doc || ""))) return { error: "doc: 1 to 64 letters, digits, _, . or -" };
  if (op === "get") return { ok: true, doc: Object.prototype.hasOwnProperty.call(col, doc) ? col[doc] : null, ...(Object.prototype.hasOwnProperty.call(col, doc) ? withTime(all, collection, doc, { version: verOf(all, collection, doc) }) : {}) };
  if (["set", "update", "delete", "str_replace"].includes(op)) { const bad = pinProblem(all, collection, doc, if_version, pinned); if (bad) return { error: bad, version: verOf(all, collection, doc) }; }
  if (op === "delete") { delete col[doc]; all[collection] = col; if (all[VER_KEY]) { const v = { ...all[VER_KEY] }; delete v[collection + "/" + doc]; all[VER_KEY] = v; } if (all[TIME_KEY]) { const t = { ...all[TIME_KEY] }; delete t[collection + "/" + doc]; all[TIME_KEY] = t; } await bucket.put(dbKey(uid, id), JSON.stringify(all), { httpMetadata: { contentType: "application/json" } }); return { ok: true }; }
  // (Round 3, 2026-11-30; Claude Code's ArtifactData: "str_replace changes text inside one string field in place ... old_str must
  // occur exactly once in the field, or nothing is written — or pass replace_all: true"; "To remove a field, write it as
  // {"__delete__": true} in an update ...; set rejects that value". Coder removes top-level fields this way.)
  if (op === "str_replace") {
    const cur = col[doc];
    if (!cur || typeof cur !== "object") return { error: "there is no document " + doc + " in " + collection };
    if (typeof field !== "string" || !field || typeof cur[field] !== "string") return { error: "field " + String(field || "").slice(0, 60) + " is not a string field of the document" };
    if (typeof old_str !== "string" || !old_str || typeof new_str !== "string") return { error: "str_replace takes old_str (not empty) and new_str" };
    const n = cur[field].split(old_str).length - 1;
    if (n === 0) return { error: "old_str is not in the field (nothing was written)" };
    if (n > 1 && replace_all !== true) return { error: "old_str occurs " + n + " times in the field, not once (nothing was written); pass replace_all: true to change every one" };
    data = { ...cur, [field]: replace_all === true ? cur[field].split(old_str).join(new_str) : cur[field].replace(old_str, () => new_str) };
    op = "set";
  }
  if (op !== "set" && op !== "update") return { error: "op: get, list, set, update, delete or str_replace" };
  // (2026-12-02; Claude Code 2.1.319: "Improved the artifact database error when an update targets a document that does not exist".
  // Coder's page_data only: the page's own window.claude.db update still creates the document.)
  if (op === "update" && pinned && !Object.prototype.hasOwnProperty.call(col, doc)) return { error: "update targets the document " + collection + "/" + doc + ", which does not exist. update merges into a document that exists; use set to create it. Nothing was written" };
  if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "a document is a JSON object" };
  const isDel = (v) => v && typeof v === "object" && !Array.isArray(v) && v.__delete__ === true && Object.keys(v).length === 1;
  if (op === "set" && Object.values(data).some(isDel)) return { error: "set does not take {\"__delete__\": true}; use update to remove a field" };
  let one = op === "update" && col[doc] && typeof col[doc] === "object" ? { ...col[doc], ...data } : { ...data };
  if (op === "update") one = Object.fromEntries(Object.entries(one).filter(([, v]) => !isDel(v)));
  // (`whole`: the collection a type keeps its whole document, sheet or board in, one entry each: held to the database's own
  // limit. At 64 KB a long document could be published and then never saved again. 2026-12-26.)
  if (collection !== whole && enc.encode(JSON.stringify(one)).length > DB_DOC_MAX) return { error: "a document is at most " + DB_DOC_MAX / 1024 + " KB" };
  const before = verOf(all, collection, doc);
  col[doc] = one; all[collection] = col;
  const version = bump(all, collection, doc, before);
  const at = new Date().toISOString();
  all[TIME_KEY] = { ...(all[TIME_KEY] || {}), [collection + "/" + doc]: at };
  if (Object.entries(all).filter(([k]) => k !== VER_KEY && k !== TIME_KEY).map(([, c]) => c).reduce((n, c) => n + Object.keys(c || {}).length, 0) > DB_DOCS_MAX) return { error: "the page's database holds at most " + DB_DOCS_MAX + " documents (its size limit). Delete documents no longer needed to free space, then write again. Nothing was written" };
  const text = JSON.stringify(all);
  if (enc.encode(text).length > DB_BYTES_MAX) return { error: "the page's database holds at most 1 MB (its size limit; this write would make it " + Math.ceil(enc.encode(text).length / 1024) + " KB). Delete documents or fields no longer needed to free space, then write again. Nothing was written" };
  await bucket.put(dbKey(uid, id), text, { httpMetadata: { contentType: "application/json" } });
  return { ok: true, version, updated_at: at };
}
/** THE PAGE'S CALLS (no sign-in: the signed address, while the artifact declares db). */
export async function serveArtifactDb(request, env, bucket, uid, id, url) {
  if (request.method === "OPTIONS") return dbAnswer({ ok: true });
  const given = String(url.searchParams.get("k") || "");
  if (!PAGE_ID.test(id) || !/^[\w-]{1,80}$/.test(uid) || !given) return dbAnswer({ error: "not found" }, 404);
  const row = await artifactRow(bucket, uid, id), want = await dbPass(env, uid, id, row);
  if (!want || want.length !== given.length) return dbAnswer({ error: "not found" }, 404);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  const caps = await artifactCapabilities(bucket, uid, id, row);
  if (diff || !caps.db) return dbAnswer({ error: "not found" }, 404);
  // (Rules, 2026-12-07: this address has no sign-in, so it acts at "view" with no viewer id (owner: shared pages only read by
  // default; a rule with write "view" still opens a path); writes come through the signed-in wrapper; src/coder-artifact-db.mjs.)
  const rules = rulesOf(caps);
  const gate = (req) => dbRuleGate(rules, req, "view", "");
  const collection = url.searchParams.get("collection"), doc = url.searchParams.get("doc");
  // (Private rows, 2026-12-02: data/users/ only through the signed-in wrapper, src/coder-artifact-live.mjs dbViewerOp.)
  if (isPrivatePath(collection)) return dbAnswer({ error: "not found" }, 404);
  let r, readCol = collection;
  if (request.method === "GET") r = gate({ op: doc ? "get" : "list", collection, doc }).empty ? { ok: true, doc: null } : await dbChange(bucket, uid, id, { op: doc ? "get" : "list", collection, doc });
  else if (request.method === "DELETE") { const g = gate({ op: "delete", collection, doc }); r = g.refuse ? { error: g.refuse } : await dbChange(bucket, uid, id, { op: "delete", collection, doc }); }
  else if (request.method === "PUT") {
    const raw = await bodyUpTo(request, DB_BYTES_MAX);
    if (!raw) return dbAnswer({ error: "a document is at most " + DB_DOC_MAX / 1024 + " KB" }, 400);
    let data = null; try { data = JSON.parse(new TextDecoder().decode(raw)); } catch { data = null; }
    const g = gate({ op: "set", collection, doc });
    r = g.refuse ? { error: g.refuse } : await dbChange(bucket, uid, id, { op: url.searchParams.get("merge") ? "update" : "set", collection, doc, data });
  } else if (request.method === "POST") {
    const raw = await bodyUpTo(request, DB_BYTES_MAX);
    if (!raw) return dbAnswer({ error: "one call takes at most 1 MB" }, 413);
    let b = null; try { b = JSON.parse(new TextDecoder().decode(raw)); } catch { b = null; }
    if (!b || (b.op !== "query" && b.op !== "batch")) return dbAnswer({ error: "POST takes { op: query | batch }" }, 400);
    if (isPrivatePath(b.collection) || (Array.isArray(b.writes) && b.writes.some((w) => w && isPrivatePath(w.collection)))) return dbAnswer({ error: "not found" }, 404);
    readCol = b.collection;
    const g = b.op === "batch" ? gate({ op: "batch", writes: b.writes }) : {};
    r = g.refuse ? { error: g.refuse } : await dbChange(bucket, uid, id, b.op === "query" ? { op: "query", collection: b.collection, query: b.query } : { op: "batch", writes: b.writes });
  } else return dbAnswer({ error: "method" }, 405);
  if (r.ok && Array.isArray(r.docs)) r.docs = readableDocs(rules, String(readCol || ""), r.docs, "view", "");
  return dbAnswer(r, r.ok ? 200 : 400);
}
