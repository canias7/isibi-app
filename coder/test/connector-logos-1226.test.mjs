// A CUSTOM CONNECTOR'S LOGO (2026-12-26; src/connector-logo.mjs, lookLogo in src/coder-mcp.mjs, cxBadge in public/coder.js): found
// after it is added, from the server's own icons, else its website, else the letter. The web here is a made-up one; CLP1 and CLP2 draw
// the page in Chromium over the real routes. CL_SHOT=<dir> saves pictures.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as L from "../src/connector-logo.mjs";
import * as MCP from "../src/coder-mcp.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { planFor } from "../src/coder-account-delete.mjs";
import { classify } from "../delete-accounts.mjs";
import { newPlace, newTeamId } from "../src/team-place.mjs";
import { chromium } from "./phone-site.mjs";
import { open, done } from "./fixtures/mate-skills-open.mjs";

// ── made-up pictures ──
const be = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (k, d) => Buffer.concat([be(d.length), Buffer.from(k), d, be(0)]);
/** A real PNG: `at(x, y)` gives [r, g, b, a]. (`filter`: the row filter it is written with. The checksums are zero: use `real` for a browser.) */
function png(w, h = w, at = (x, y) => (x > w / 4 && x < (3 * w) / 4 && y > h / 4 ? [20, 90, 200, 255] : [0, 0, 0, 0]), filter = 0) {
  const row = w * 4, raw = Buffer.alloc(h * row); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Buffer.from(at(x, y)).copy(raw, y * row + x * 4);
  const out = Buffer.alloc(h * (row + 1));
  for (let y = 0; y < h; y++) { out[y * (row + 1)] = filter; for (let i = 0; i < row; i++) { const l = i > 3 ? raw[y * row + i - 4] : 0, u = y ? raw[(y - 1) * row + i] : 0, c = i > 3 && y ? raw[(y - 1) * row + i - 4] : 0, e = l + u - c, a = Math.abs(e - l), b = Math.abs(e - u), d = Math.abs(e - c); out[y * (row + 1) + 1 + i] = raw[y * row + i] - [0, l, u, (l + u) >> 1, a <= b && a <= d ? l : b <= d ? u : c][filter]; } }
  const head = Buffer.concat([be(w), be(h), Buffer.from([8, 6, 0, 0, 0])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(out)), chunk("IEND", Buffer.alloc(0))]);
}
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/** The same PNG with its checksums right. */
function real(b) { const o = Buffer.from(b); for (let i = 8; i < o.length;) { const n = o.readUInt32BE(i); let c = 0xffffffff; for (let k = i + 4; k < i + 8 + n; k++) c = CRC[(c ^ o[k]) & 255] ^ (c >>> 8); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, i + 8 + n); i += 12 + n; } return o; }
const ico = (p, w = 32) => { const h = Buffer.alloc(22); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h[6] = h[7] = w; h.writeUInt32LE(p.length, 14); h.writeUInt32LE(22, 18); return Buffer.concat([h, p]); };
const bmp = (w, at) => { const b = Buffer.alloc(40 + w * w * 4); b.writeUInt32LE(40, 0); b.writeInt32LE(w, 4); b.writeInt32LE(w * 2, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14); for (let i = 0; i < w * w; i++) Buffer.from(at(i)).copy(b, 40 + i * 4); return b; };
const GIF = (w, h = w) => { const b = Buffer.alloc(40); b.write("GIF89a"); b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8); return b; };
const JPG = (w, h = w) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3]), Buffer.alloc(20)]);
const WEBP = (w, h = w) => { const b = Buffer.alloc(40); b.write("RIFF"); b.write("WEBPVP8X", 8); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; };
const SVG = (inside = '<path d="M0 0h9v9z"/>', top = 'viewBox="0 0 24 24"') => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" ' + top + ">" + inside + "</svg>");
const A = real(png(32)), B = real(png(48)), data = (b, t = "image/png") => "data:" + t + ";base64," + b.toString("base64");

/** The made-up web: { "https://…": bytes | html | { to } | { status, body } | "hang" }, an MCP server among them. Everything asked is in `seen`. */
function web(pages, { icons = undefined, modern = false, url = "https://mcp.acme.com/mcp", auth = false } = {}) {
  const seen = [], w = { pages, seen, icons, auth, asked: () => seen.filter((x) => x.url !== url && !/well-known|auth\./.test(x.url)).map((x) => x.url) };
  w.fetchFn = async (at, init = {}) => {
    const u = String(at); seen.push({ url: u, headers: init.headers || {}, init });
    if (u === url) {
      if (w.auth && (init.headers || {}).authorization !== "Bearer good") return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://mcp.acme.com/.well-known/oauth-protected-resource/mcp"' } });
      if (init.method !== "POST") return new Response("", { status: 405 });
      const m = JSON.parse(init.body), info = { name: "acme", version: "1", ...(w.icons ? { icons: w.icons } : {}) }; if (!("id" in m)) return new Response(null, { status: 202 });
      const result = m.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: info } : m.method === "tools/list" ? { ...(modern ? { resultType: "complete" } : {}), tools: [{ name: "look", description: "Look", inputSchema: { type: "object", properties: {} } }] }
        : modern && m.method === "server/discover" ? { resultType: "complete", supportedVersions: ["2026-07-28"], capabilities: { tools: {} }, _meta: { "io.modelcontextprotocol/serverInfo": info } } : null;
      return Response.json(result ? { jsonrpc: "2.0", id: m.id, result } : { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "no such method" } });
    }
    const j = { "https://mcp.acme.com/.well-known/oauth-protected-resource/mcp": { resource: url, authorization_servers: ["https://auth.acme.com"] }, "https://auth.acme.com/.well-known/oauth-authorization-server": { issuer: "https://auth.acme.com", authorization_endpoint: "https://auth.acme.com/authorize", token_endpoint: "https://auth.acme.com/token", registration_endpoint: "https://auth.acme.com/register", code_challenge_methods_supported: ["S256"] }, "https://auth.acme.com/register": { client_id: "c1" }, "https://auth.acme.com/token": { access_token: "good", token_type: "bearer", expires_in: 3600 } }[u];
    if (j) return Response.json(j);
    const p = pages[u]; if (p === undefined) return new Response("no", { status: 404 });
    if (p === "hang") return new Promise(() => {});
    if (p.to) return new Response(null, { status: 302, headers: { location: p.to } });
    if (p.status) return new Response(p.body, { status: p.status });
    return new Response(p, { headers: { "content-type": typeof p === "string" ? "text/html" : "text/plain" } });
  };
  return w;
}
const page = (...links) => "<!doctype html><html><head><title>x</title>" + links.join("") + "</head><body></body></html>", link = (href, more = "") => '<link rel="icon" href="' + href + '" ' + more + ">";
const find = async (w, more = {}) => L.findLogo({ url: "https://mcp.acme.com/mcp", fetchFn: w.fetchFn, ...more }), is = (got, b) => assert.ok(got && Buffer.from(got.bytes).equals(b), got ? "another picture" : "none found");

/** A bucket with ETags and conditional writes, as R2's. */
function store() {
  const m = new Map(), key = (k) => m.get(k); let n = 0;
  return { m, get: async (k) => { const o = key(k); return o ? { httpEtag: o.tag, text: async () => o.b.toString(), arrayBuffer: async () => Uint8Array.from(o.b).buffer } : null; },
    put: async (k, v, o = {}) => { const h = o.onlyIf, was = key(k); if (h && ((h.get("if-none-match") === "*" && was) || (h.get("if-match") && (!was || was.tag !== h.get("if-match"))))) return null; m.set(k, { b: Buffer.from(v), tag: '"' + ++n + '"' }); return {}; },
    delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ key: k })) }) };
}
const ENV = (bucket) => ({ CODER_ON: "on", CODER_USERS: "everyone", CODER_BUCKET: bucket, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev" });
const UID = "11111111-1111-4111-9111-111111111111", OTHER = "22222222-2222-4222-9222-222222222222";
/** The Worker's own routes: `ask(method, path, body)`; what goes on after an answer is in `later`, run by `settle()`. */
function worker(w, bucket = store(), who = UID) {
  const env = ENV(bucket), later = [], ctx = { waitUntil: (p) => later.push(p) }, x = { env, bucket, later, w, settle: async () => { while (later.length) await later.shift(); } };
  x.raw = (m, p, b, user = { id: who, email: "ana@test.dev" }) => handleCoder(new Request("https://gofarther.dev" + (p.startsWith("/api/") ? p : "/api/coder" + p), { method: m, ...(b ? { body: JSON.stringify(b), headers: { "content-type": "application/json" } } : {}) }), env, ctx, { authUser: async () => user, fetchFn: w.fetchFn, cloudPaused: true });
  x.ask = async (...a) => { const r = await x.raw(...a), j = await r.json(); assert.equal(r.status, 200, JSON.stringify(j)); return j; };
  x.add = async (url = "https://mcp.acme.com/mcp", name = "Acme") => (await x.ask("POST", "/connectors", { name, url })).connector;
  x.one = async (id) => (await x.ask("GET", "/connectors")).connectors.find((c) => !id || c.id === id);
  x.pics = () => [...bucket.m.keys()].filter((k) => k.includes("/connector-logos/"));
  x.list = async (f) => MCP.changeConnectors(bucket, who, f);
  return x;
}

test("CL1 added at once with its letter; its logo comes after, from the server's own icons, on both revisions of the protocol, and is served from our own address", async () => {
  for (const modern of [false, true]) {
    const w = web({ "https://cdn.acme.com/i.png": A, "https://acme.com/": page(link("/no.png")) }, { modern, icons: [{ src: "https://cdn.acme.com/i.png", mimeType: "image/png", sizes: ["64x64"] }] }), x = worker(w);
    const c = await x.add(); assert.deepEqual([c.logo, c.logoSoon, c.custom, c.status], [undefined, true, true, "ok"], "the answer waits for nothing");
    await x.settle(); const now = await x.one(); assert.match(now.logo, /^\/api\/coder\/connector-logo\/[\w-]+\/[\w-]{32}$/); assert.equal(now.logoSoon, undefined); assert.equal(now.custom, true); assert.deepEqual(w.asked(), ["https://cdn.acme.com/i.png"]);
    const r = await x.raw("GET", now.logo, null, null), h = r.headers; assert.equal(r.status, 200, "an <img> sends no sign-in"); assert.ok(Buffer.from(await r.arrayBuffer()).equals(A));
    assert.deepEqual([h.get("content-type"), h.get("x-content-type-options"), h.get("content-security-policy"), h.get("cache-control")], ["image/png", "nosniff", "default-src 'none'; style-src 'unsafe-inline'; sandbox", "private, max-age=31536000, immutable"]);
    for (const p of [now.logo.slice(0, -1) + (now.logo.endsWith("A") ? "B" : "A"), now.logo.replace(UID, OTHER), "/connector-logo/" + UID + "/..%2F..%2Fx", "/connector-logo/" + UID + "/x"]) assert.equal((await x.raw("GET", p, null, null)).status, 404, p);
    assert.doesNotMatch(JSON.stringify([...x.bucket.m].filter(([k]) => /^connectors\//.test(k)).map(([, v]) => v.b.toString())), /cdn\.acme/, "the icons' addresses are not kept");
  }
});

test("CL2 the order: the server's icons, its host's page, the site above it, then /favicon.ico; nothing anywhere is the letter", async () => {
  const all = { "https://mcp.acme.com/s.png": A, "https://mcp.acme.com/": page(link("h.png")), "https://mcp.acme.com/h.png": B, "https://acme.com/": page(link("/p.png")), "https://acme.com/p.png": real(png(64)), "https://mcp.acme.com/favicon.ico": ico(A), "https://acme.com/favicon.ico": ico(B, 48) };
  const w = web(all), icons = [{ src: "https://mcp.acme.com/s.png" }]; is(await find(w, { icons }), A);
  is(await find(w), B); delete all["https://mcp.acme.com/h.png"]; is(await find(w), real(png(64))); delete all["https://acme.com/"]; is(await find(w), ico(A)); delete all["https://mcp.acme.com/favicon.ico"]; is(await find(w), ico(B, 48)); delete all["https://acme.com/favicon.ico"];
  assert.equal(await find(w), null); assert.ok(w.seen.every((x) => x.init.method === undefined && !/\/mcp$/.test(x.url)), "plain GETs, never the connector's own address");
  const n = web({ "https://tools.acme.co.uk/": page(), "https://acme.co.uk/": page(link("i.png")), "https://acme.co.uk/i.png": A }); is(await find(n, { url: "https://tools.acme.co.uk:8443/mcp?key=secret" }), A);
  assert.ok(!n.seen.some((x) => /secret|\/\/co\.uk/.test(x.url)));
});

test("CL3 every address is checked, at every step: private ones, http, other schemes, another company's site; no sign-in goes with it", async () => {
  const bad = ["http://mcp.acme.com/i.png", "https://127.0.0.1/i.png", "https://169.254.169.254/i.png", "https://10.1.2.3/i.png", "https://[::1]/i.png", "https://[::ffff:7f00:1]/i.png", "https://2130706433/i.png", "https://0x7f.1/i.png", "https://localhost/i.png", "https://localhost./i.png", "https://x.internal/i.png", "https://printer.local/i.png", "https://8.8.8.8/i.png", "https://user:pw@mcp.acme.com/i.png", "file:///etc/passwd", "javascript:1", "ftp://acme.com/i.png"];
  for (const src of bad) {
    const w = web({ [src]: A, "https://acme.com/go": { to: src }, "https://acme.com/": page(link(src.replace(/"/g, ""))) });
    assert.equal(await find(w, { icons: [{ src }] }), null, src); assert.equal(await find(w, { icons: [{ src: "https://acme.com/go" }] }), null, src + " by a redirect"); assert.ok(!w.seen.some((x) => x.url === src), src);
    assert.equal(await find(web({}), { url: src }), null);
  }
  for (const s of bad.slice(1, 13)) { const w = web({}); await find(w, { url: s.replace("/i.png", "/mcp") }); assert.deepEqual(w.seen, [], "a server there is not looked at: " + s); }
  // (An icon at another company's address, or a page that moved to one, is that company's.)
  const o = web({ "https://stripe.com/i.png": A, "https://acme.com/": { to: "https://github.com/acme" }, "https://github.com/acme": page(link("/gh.png")), "https://github.com/gh.png": A, "https://mcp.acme.com/favicon.ico": { to: "https://github.com/gh.png" } });
  assert.equal(await find(o, { icons: [{ src: "https://stripe.com/i.png" }] }), null); assert.ok(!o.seen.some((x) => /stripe|github/.test(x.url)));
  // (A site's own page may keep its icon elsewhere.)
  is(await find(web({ "https://acme.com/": { to: "https://www.acme.com/en" }, "https://www.acme.com/en": page(link("//cdn.example.net/i.png")), "https://cdn.example.net/i.png": A })), A);
  const w = web({ "https://acme.com/": page(link("/i.png")), "https://acme.com/i.png": A }, { auth: true }), x = worker(w); const c = await x.add(undefined); assert.equal(c.status, "auth"); await x.settle(); assert.ok((await x.one()).logo, "found before the sign-in too");
  const asks = w.seen.filter((s) => /acme\.com\/(?:$|i\.png)/.test(s.url)); assert.ok(asks.length > 1); for (const s of asks) { assert.deepEqual(Object.keys(s.headers).sort(), ["accept", "user-agent"]); assert.equal(s.init.redirect, "manual"); assert.doesNotMatch(JSON.stringify(s.headers), /ana|Bearer|1111/); }
});

test("CL4 the bytes are trusted, not what they are called; tiny, blank, huge and long pictures are not logos", async () => {
  const good = { png: A, gif: GIF(32), jpg: JPG(64), webp: WEBP(64), ico: ico(A), "ico bitmap": ico(bmp(16, (i) => [200, i, 9, 255]), 16), svg: SVG(), "16 dots": png(16), "2048": JPG(2048), "a black square with white": png(32, 32, (x) => (x > 9 && x < 20 ? [255, 255, 255, 255] : [0, 0, 0, 255])) };
  for (const [k, b] of Object.entries(good)) assert.ok(await L.goodLogo(b), k);
  for (let f = 0; f < 5; f++) { assert.ok(await L.goodLogo(png(32, 32, undefined, f)), "filter " + f); assert.equal(await L.goodLogo(png(32, 32, () => [255, 255, 255, 255], f)), null, "white, filter " + f); }
  const none = { empty: Buffer.alloc(0), html: Buffer.from(page()), "1x1": png(1, 1, () => [0, 0, 0, 255]), "15": png(15), "gif 1x1": GIF(1), "clear": png(32, 32, () => [0, 0, 0, 0]), "clear colour": png(32, 32, () => [9, 9, 9, 3]), "one flat colour": png(32, 32, () => [9, 90, 200, 255]), "white on clear": png(32, 32, (x) => (x > 9 && x < 20 ? [255, 255, 255, 255] : [0, 0, 0, 0])), "2049": JPG(2049), "30000": JPG(30000), long: JPG(300, 100), pdf: Buffer.from("%PDF-1.7 " + "x".repeat(50)), "cut png": A.subarray(0, 40), "broken png": Buffer.concat([A.subarray(0, 50), Buffer.alloc(80)]), "ico of nothing": ico(png(32, 32, () => [0, 0, 0, 0])), "ico past its end": ico(A).subarray(0, 60), "ico bitmap, clear": ico(bmp(16, () => [0, 0, 0, 0]), 16), "over the limit": Buffer.concat([A, Buffer.alloc(L.LOGO_BYTES)]) };
  for (const [k, b] of Object.entries(none)) assert.equal(await L.goodLogo(b), null, k);
  for (let i = 1; i < A.length; i += 3) await L.goodLogo(A.subarray(0, i)); // (never throws)
  is(await find(web({ "https://acme.com/": page(link("/a.png", 'sizes="64x64"'), link("/b.png")), "https://acme.com/a.png": png(1), "https://acme.com/b.png": B })), B);
  is(await find(web({}), { icons: [{ src: data(A, "image/svg+xml") }] }), A); // (said to be an SVG: it is a PNG, and served as one)
  assert.equal(await find(web({}), { icons: [{ src: data(Buffer.from("<script>1</script>")) }] }), null); assert.equal(L.dataBytes("data:text/html;base64,AAAA"), null); assert.equal(L.dataBytes("data:image/png;base64," + "A".repeat(L.LOGO_BYTES * 3 + 9)), null); assert.equal(L.dataBytes("data:image/png;base64,!!"), null);
});

test("CL5 an SVG is a plain drawing or it is refused", () => {
  const ok = (b) => L.pictureOf(b) && L.pictureOf(b).type === "image/svg+xml";
  for (const b of [SVG(), SVG('<style>path{fill:url(#g)}</style><use href="#a"/><path id="a"/>'), Buffer.from('<?xml version="1.0"?>\n<!-- made -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n' + SVG()), SVG(undefined, 'width="24px" height="24"'), Buffer.from("\ufeff" + SVG())]) assert.ok(ok(b), b.toString());
  for (const s of ["<script>1</script>", "<svg:script>1</svg:script>", "<SCRIPT/>", '<path onload="1"/>', '<path/onclick=1 />', "<foreignObject><p/></foreignObject>", '<a href="#x"><path/></a>', '<image href="https://x.test/i.png"/>', '<use href="https://x.test/a.svg#b"/>', "<use xlink:href='data:image/svg+xml,x'/>", '<use href="&#106;avascript:1"/>', '<animate attributeName="href" to="x"/><path/>', '<set attributeName="onmouseover" to="1"/><path/>', "<style>@import 'x';</style><path/>", "<style>path{fill:url(https://x.test/a)}</style><path/>", "<![CDATA[x]]><path/>", '<path style="background:url( //x.test )"/>', "<style/>", '<use href="#a"/>'.repeat(51)]) assert.ok(!ok(SVG(s)), s);
  for (const s of ['<!DOCTYPE svg [<!ENTITY a "b">]><svg viewBox="0 0 9 9"><path/></svg>', '<?xml-stylesheet href="x"?><svg viewBox="0 0 9 9"><path/></svg>', "<html><svg viewBox='0 0 9 9'><path/></svg></html>", '<svg viewBox="0 0 9 9"><path/>', '<svg viewBox="0 0 9 9"><path/></svg><script>1</script>', "<svg><path/></svg>", '<svg viewBox="0 0 0 0"><path/></svg>']) assert.ok(!ok(Buffer.from(s)), s);
  assert.ok(!ok(Buffer.from(String(SVG()), "utf16le"))); assert.ok(!ok(SVG("<path/>" + " ".repeat(L.SVG_BYTES))));
  assert.doesNotMatch(L.plainSvg(SVG("<style>@media (prefers-color-scheme: dark){path{fill:#fff}}</style><path/>")), /prefers-color-scheme/); // (its tile stays light)
});

test("CL6 little is asked for: big files, slow ones, endless redirects, a page that names hundreds; a long page is read to its first half megabyte", async () => {
  const big = Buffer.concat([A, Buffer.alloc(L.LOGO_BYTES)]); assert.equal(await find(web({ "https://acme.com/favicon.ico": big })), null);
  is(await find(web({ "https://acme.com/": page(link("/i.png")).replace("</body>", "x".repeat(3e6)), "https://acme.com/i.png": A })), A); assert.equal(await find(web({ "https://acme.com/": page("<!--" + "x".repeat(L.HTML_BYTES) + "-->", link("/i.png")), "https://acme.com/i.png": A })), null);
  const many = web(Object.fromEntries([["https://mcp.acme.com/", page(...Array.from({ length: 300 }, (_, i) => link("/" + i + ".png")))], ["https://acme.com/", page(...Array.from({ length: 300 }, (_, i) => link("/" + i + ".png")))]])); assert.equal(await find(many, { icons: Array.from({ length: 50 }, (_, i) => ({ src: "https://acme.com/s" + i + ".png" })) }), null); assert.ok(many.seen.length <= L.ASKS_MAX, String(many.seen.length));
  const loop = web({ "https://mcp.acme.com/": { to: "/" }, "https://acme.com/": { to: "https://acme.com/a" }, "https://acme.com/a": { to: "https://acme.com/" } }); assert.equal(await find(loop), null); assert.ok(loop.seen.length <= L.ASKS_MAX);
  const t = Date.now(); assert.equal(await find(web({ "https://mcp.acme.com/": "hang", "https://acme.com/": "hang", "https://mcp.acme.com/favicon.ico": "hang", "https://acme.com/favicon.ico": "hang" }), { oneMs: 40, allMs: 100 }), null); assert.ok(Date.now() - t < 1500);
  const drip = { fetchFn: async () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(9)); } })) }; assert.equal(await find(drip, { oneMs: 40, allMs: 100 }), null);
  const slow = "<link ".repeat(80_000) + '<link rel="icon" href="' + "&".repeat(9000), s = Date.now(); L.pageIcons(slow, "https://acme.com/"); L.pageIcons("<link rel=icon href=x ".repeat(20_000), "https://acme.com/"); L.pageIcons("<".repeat(500_000), "https://acme.com/"); assert.ok(Date.now() - s < 3000, "a page made to be slow to read");
});

test("CL7 a page's icons, as real pages write them", () => {
  const p = (h) => L.pageIcons(h, "https://acme.com/en/start");
  assert.deepEqual(p("<HEAD><LINK HREF='/a.ico' REL='Shortcut Icon'><link rel=icon href=b.png><link rel=\"preload\" href=c.png><link rel=mask-icon href=d.svg></HEAD>"), ["https://acme.com/a.ico", "https://acme.com/en/b.png"]);
  assert.deepEqual(p('<base href="https://cdn.acme.com/x/"><link rel="icon" href="i.png?a=1&amp;b=2"/>'), ["https://cdn.acme.com/x/i.png?a=1&b=2"]); assert.deepEqual(p('<link rel="icon" href="http://acme.com/i.png">'), ["https://acme.com/i.png"]);
  assert.deepEqual(p('<link rel="icon" sizes="16x16" href="16.png"><link rel="icon" sizes="192x192" href="192.png"><link rel="apple-touch-icon" href="t.png"><link rel="icon" media="(prefers-color-scheme: dark)" sizes="64x64" href="dark.png">').map((x) => x.split("/").pop()), ["192.png", "t.png", "16.png", "dark.png"]);
  assert.deepEqual(p('<!-- <link rel="icon" href="no.png"> --><script>"<link rel=icon href=no2.png>"</script><noscript><link rel=icon href=no3.png></noscript><link data-x="a>b" rel="icon" href="yes.png"></head><link rel=icon href=late.png>'), ["https://acme.com/en/yes.png"]);
  assert.deepEqual(p('İİİ<link rel="icon" href="i.png">'), ["https://acme.com/en/i.png"]); assert.deepEqual(p('<link rel="icon"><link rel="icon" href=""><link rel="icon" href="https://[bad">'), []);
});

test("CL8 a hosting company's icon is never the tool's: on a shared host only the exact address counts, on one address for everybody only what the server says", async () => {
  for (const h of ["acme.workers.dev", "acme.vercel.app", "acme.herokuapp.com", "acme.ngrok-free.app", "a.b.up.railway.app", "acme-x1.a.run.app", "acme.onrender.com", "acme.azurewebsites.net", "x.execute-api.us-east-1.amazonaws.com", "acme.github.io", "ACME.pages.dev"]) {
    const top = h.toLowerCase().split(".").slice(-2).join("."), w = web({ ["https://" + top + "/"]: page(link("/i.png")), ["https://" + top + "/i.png"]: A, ["https://" + top + "/favicon.ico"]: ico(A), ["https://" + h.toLowerCase() + "/"]: page(link("https://" + top + "/i.png")) });
    assert.equal(await find(w, { url: "https://" + h + "/mcp" }), null, h); assert.ok(w.seen.every((x) => new URL(x.url).hostname === h.toLowerCase()), h);
    is(await find(web({ ["https://" + h.toLowerCase() + "/"]: page(link("/own.png")), ["https://" + h.toLowerCase() + "/own.png"]: B }), { url: "https://" + h + "/mcp" }), B);
  }
  const g = web({ "https://server.smithery.ai/": page(link("/i.png")), "https://server.smithery.ai/i.png": A, "https://smithery.ai/favicon.ico": ico(A) }); assert.equal(await find(g, { url: "https://server.smithery.ai/@acme/tool/mcp" }), null); assert.equal(g.seen.length, 0);
  is(await find(g, { url: "https://server.smithery.ai/@acme/tool/mcp", icons: [{ src: data(B) }] }), B);
  assert.deepEqual(["mcp.acme.com", "a.b.acme.co.uk", "acme.com.br", "x.workers.dev", "9.9.9.9"].map((h) => L.siteOfHost(h).site), ["acme.com", "acme.co.uk", "acme.com.br", "x.workers.dev", "9.9.9.9"]);
});

test("CL9 looked for once: not at each refresh, nor after finding nothing; again when its server says other icons, a day apart; the new logo has a new address and the old copy goes", async () => {
  const w = web({ "https://acme.com/": page(link("/i.png")), "https://acme.com/i.png": A }), x = worker(w), DAY = MCP.LOGO_DAY_MS, now = Date.now(), look = (o, at = now) => MCP.refreshTools(x.env, x.bucket, UID, { fetchFn: w.fetchFn, now: at, force: true, logos: true, ...o });
  await x.list((l) => { l.push({ id: "cold00001", name: "Acme", url: "https://mcp.acme.com/mcp", auth: "none", status: "ok", tools: [], at: 5 }); });
  await look(); const first = (await x.one()).logo, asks = w.asked().length; assert.ok(first); await look({}, now + DAY * 5); await look({}, now + DAY * 6); assert.equal(w.asked().length, asks, "once");
  w.icons = [{ src: data(B) }]; await look({}, now + DAY * 7); const second = (await x.one()).logo; assert.ok(second && second !== first); assert.equal(x.pics().length, 1); assert.equal((await x.raw("GET", first, null, null)).status, 404); assert.ok(Buffer.from(await (await x.raw("GET", second, null, null)).arrayBuffer()).equals(B));
  w.icons = [{ src: data(A) }]; await look({}, now + DAY * 7 + 1000); assert.equal((await x.one()).logo, second, "a server that changes them all the time is asked once a day"); await look({}, now + DAY * 8 + 1000); assert.notEqual((await x.one()).logo, second);
  // (A month later: the same picture keeps its address; a site that is down keeps the logo there is.)
  const third = (await x.one()).logo; await look({}, now + DAY * 40); assert.equal((await x.one()).logo, third); w.icons = undefined; w.pages["https://acme.com/"] = { status: 500, body: "x" }; await look({}, now + DAY * 90); assert.equal((await x.one()).logo, third); assert.equal(x.pics().length, 1);
  const e = web({}), y = worker(e), c = await y.add(); await y.settle(); const n = e.asked().length; assert.ok(n > 0 && n <= L.ASKS_MAX); for (let i = 1; i < 5; i++) await MCP.refreshTools(y.env, y.bucket, UID, { fetchFn: e.fetchFn, force: true, logos: true }); assert.equal(e.asked().length, n, "nothing found: not looked for again"); assert.equal((await y.one()).logoSoon, undefined);
  // (Checked again by its person, a minute later: looked for once more.)
  e.pages["https://acme.com/favicon.ico"] = ico(A); await y.ask("POST", "/connectors/" + c.id, {}); await y.settle(); assert.equal(e.asked().length, n); await y.list((l) => { l[0].logoLook.at -= 61_000; }); await y.ask("POST", "/connectors/" + c.id, {}); await y.settle(); assert.ok((await y.one()).logo);
});

test("CL10 its sign-in done, the server's own icon takes the website's place", async () => {
  const w = web({ "https://acme.com/": page(link("/i.png")), "https://acme.com/i.png": A }, { auth: true, icons: [{ src: data(B) }] }), x = worker(w), r = await x.raw("POST", "/connectors", { name: "Acme", url: "https://mcp.acme.com/mcp" }), j = await r.json(); await x.settle(); const was = (await x.one()).logo; assert.ok(was && j.signIn);
  const state = new URL(j.signIn).searchParams.get("state"), cookie = r.headers.get("set-cookie").split(";")[0], back = await handleCoder(new Request("https://gofarther.dev/api/coder/connectors/callback?code=abc&state=" + state, { headers: { cookie } }), x.env, { waitUntil: (p) => x.later.push(p) }, { authUser: async () => null, fetchFn: w.fetchFn });
  assert.match(back.headers.get("location"), /connector=connected/); await x.settle(); const c = await x.one(); assert.equal(c.status, "ok"); assert.notEqual(c.logo, was); assert.ok(Buffer.from(await (await x.raw("GET", c.logo, null, null)).arrayBuffer()).equals(B)); assert.equal(x.pics().length, 1);
});

test("CL11 our copy goes with the connector, however it goes, and with the account; removed while it was looked for, nothing stays", async () => {
  const w = web({ "https://acme.com/favicon.ico": ico(A), "https://other.dev/favicon.ico": ico(B, 48) }), x = worker(w), a = await x.add(); await x.settle(); assert.equal(x.pics().length, 1); assert.match(x.pics()[0], new RegExp("^coder/" + UID + "/connector-logos/"));
  assert.deepEqual(classify(x.pics()[0]), { category: "person folders", uid: UID }); assert.deepEqual((await planFor(x.env, x.bucket, UID, "ana@test.dev")).remove.filter((k) => /logos/.test(k)), x.pics()); assert.deepEqual((await planFor(x.env, x.bucket, OTHER, "")).remove, []);
  const got = (await x.one()).logo; await x.ask("DELETE", "/connectors/" + a.id); assert.deepEqual(x.pics(), []); assert.equal((await x.raw("GET", got, null, null)).status, 404);
  await x.add(); await x.settle(); assert.equal(x.pics().length, 1); await x.list((l) => l.filter(() => false)); assert.deepEqual(x.pics(), [], "taken off by a plugin");
  let go; const wait = new Promise((r) => { go = r; }), slow = { ...w, fetchFn: async (u, i) => { if (/favicon/.test(u)) await wait; return w.fetchFn(u, i); } }, y = worker(slow, x.bucket), c = await y.add(); await y.ask("DELETE", "/connectors/" + c.id); go(); await y.settle(); assert.deepEqual(y.pics(), []);
  // (Two looks at once leave one copy.)
  const z = await x.add(); await Promise.all([1, 2, 3].map(() => MCP.lookLogo(x.bucket, UID, z.id, { icons: [], fetchFn: w.fetchFn }))); await x.settle(); assert.equal(x.pics().length, 1); assert.equal((await x.raw("GET", (await x.one()).logo, null, null)).status, 200);
});

test("CL12 adding never waits for a logo or fails for one, whatever goes wrong; the catalog's connectors keep theirs and are not looked for", async () => {
  const w = web({ "https://mcp.acme.com/": "hang" }), x = worker(w), c = await x.add(); assert.equal(c.status, "ok"); assert.equal(x.later.length, 1); // (left unfinished)
  const b = store(), put = b.put; b.put = async (k, ...a) => { if (/logos/.test(k)) throw new Error("storage"); return put(k, ...a); }; const y = worker(web({ "https://acme.com/favicon.ico": ico(A) }), b); await y.add(); await y.settle(); assert.equal((await y.one()).logo, undefined);
  const k = MCP.CATALOG.find((q) => q.name === "Linear"), z = web({}, { url: k.url }), v = worker(z), l = await v.add(k.url, "Linear"); await v.settle(); assert.deepEqual([l.logo, l.custom, l.logoSoon], [k.logo, false, undefined]); assert.deepEqual(z.asked(), []);
  assert.equal(MCP.logoOf("https://bindings.mcp.cloudflare.com/mcp"), "cloudflare.svg"); assert.equal(MCP.logoOf("https://acme.workers.dev/mcp"), "");
  // (No page's time to go on after the answer: nothing is started.)
  const n = web({}), q = worker(n); await handleCoder(new Request("https://gofarther.dev/api/coder/connectors", { method: "POST", body: JSON.stringify({ url: "https://mcp.acme.com/mcp" }) }), q.env, undefined, { authUser: async () => ({ id: UID, email: "a@b.c" }), fetchFn: n.fetchFn }); assert.deepEqual(n.asked(), []);
});

test("CL13 a team's place has its own copy, not shown once the place is shut; Mates' chats and Coder's get the same logo", async () => {
  const place = newPlace(newTeamId()), b = store(), w = web({ "https://acme.com/favicon.ico": ico(A) }), env = ENV(b);
  await MCP.changeConnectors(b, place, (l) => { l.push({ id: "cteam0001", name: "Acme", url: "https://mcp.acme.com/mcp", status: "ok", tools: [] }); }); assert.equal(await MCP.lookLogo(b, place, "cteam0001", { fetchFn: w.fetchFn }), true);
  const at = MCP.badgeOf(place, (await MCP.readConnectors(b, place))[0]).logo.split("/"); assert.ok([...b.m.keys()].some((k) => k.startsWith("coder/" + place + "/connector-logos/"))); assert.equal((await L.serveLogo(env, b, at.at(-2), at.at(-1))).status, 404, "teams are off here: every place is shut");
  const x = worker(w, b); await x.add(); await x.settle(); assert.equal(x.pics().length, 2); const c = (await MCP.readConnectors(b, UID))[0]; assert.equal(MCP.badgeOf(UID, c).logo, (await x.one()).logo); assert.equal(MCP.badgeOf(UID, c).custom, true);
});

const OLD = (id, host, more) => ({ id, name: id, url: "https://mcp." + host + "/mcp", auth: "none", status: "ok", tools: [], at: 5, ...more });
test("CL14 on the list since before logos: looked for once when the list is opened, after the answer, which says it is coming; not again however often it is opened", async () => {
  const w = web({ "https://acme.com/favicon.ico": ico(A) }), f = w.fetchFn; let go; const gate = new Promise((r) => { go = r; }); w.fetchFn = async (...a) => { await gate; return f(...a); }; const x = worker(w);
  await x.list((l) => { l.push(OLD("cold00001", "acme.com"), OLD("cold00002", "none.example"), OLD("clinear01", "x.y", { url: MCP.CATALOG.find((k) => k.name === "Linear").url }), OLD("cseen0001", "seen.example", { logoLook: { at: 1, said: "", sum: "" } })); });
  const ids = ["cold00001", "cold00002", "clinear01", "cseen0001"], all = async () => (await x.ask("GET", "/connectors")).connectors.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), first = await all(); assert.deepEqual(first.map((c) => c.logoSoon), [true, true, undefined, undefined]); assert.equal(w.asked().length, 0, "the answer waits for nothing"); assert.equal(x.later.length, 1);
  // (Its page asks again while the look goes on, and another page is opened: one look.)
  await new Promise((r) => setTimeout(r, 5)); assert.deepEqual((await all()).map((c) => c.logoSoon), [true, true, undefined, undefined]); await all(); assert.equal(x.later.length, 1); go(); await x.settle();
  assert.equal(w.asked().filter((u) => u === "https://acme.com/favicon.ico").length, 1); const n = w.asked().length, now = await all(); assert.ok(now[0].logo); assert.deepEqual(now.map((c) => c.logoSoon), [undefined, undefined, undefined, undefined]);
  await x.settle(); await all(); await x.settle(); assert.equal(w.asked().length, n); assert.equal(x.pics().length, 1); assert.ok(!w.asked().some((u) => /linear|seen\.example/.test(u))); assert.ok(!/logoAsk/.test(JSON.stringify([now, await MCP.readConnectors(x.bucket, UID)])));
});
test("CL15 opened with many: a few at a time, the others at the next openings; one just added is left to its own look; one never finished is looked for again an hour later; nothing started without time after the answer", async () => {
  let on = 0, most = 0; const w = web({}), f = w.fetchFn; w.fetchFn = async (...a) => { on++; most = Math.max(most, on); await new Promise((r) => setTimeout(r, 1)); on--; return f(...a); };
  const x = worker(w); await x.list((l) => { for (let i = 0; i < 8; i++) l.push(OLD("cmany000" + i, "m" + i + ".example")); l.push(OLD("cnew00001", "new.example", { at: Date.now() }), OLD("chalf0001", "half.example", { logoAsk: Date.now() - 60_000 })); });
  const soon = async () => (await x.ask("GET", "/connectors")).connectors.filter((c) => c.logoSoon).map((c) => c.id).sort(), site = (h) => w.asked().some((u) => u.includes(h));
  assert.deepEqual(await soon(), [..."012345"].map((i) => "cmany000" + i).concat("cnew00001", "chalf0001").sort()); await x.settle(); assert.ok(most <= 3, String(most)); assert.ok(site("m5.") && !site("m6."));
  await soon(); await x.settle(); assert.ok(site("m7.")); assert.ok(!site("new.example") && !site("half.example"));
  await x.list((l) => { l.at(-1).logoAsk -= 3_600_000; }); await soon(); await x.settle(); assert.ok(site("half.example"));
  const q = worker(web({})); await q.list((l) => { l.push(OLD("cold00001", "acme.com")); }); const r = await (await handleCoder(new Request("https://gofarther.dev/api/coder/connectors"), q.env, undefined, { authUser: async () => ({ id: UID, email: "a@b.c" }), fetchFn: q.w.fetchFn })).json(); assert.equal(r.connectors[0].logoSoon, undefined); assert.deepEqual(q.w.asked(), []);
  // (Storage that won't be written, or one removed meanwhile: no error, no picture left.)
  const z = worker(web({ "https://acme.com/favicon.ico": ico(A) })); await z.list((l) => { l.push(OLD("cold00001", "acme.com")); }); const put = z.bucket.put; z.bucket.put = async () => { throw new Error("storage"); }; await z.one(); await z.settle(); z.bucket.put = put; assert.equal(z.pics().length, 0);
});
test("CL16 an SVG that is all white shows nothing on the light tile and is refused; one with any other colour, or that may be black, is kept", async () => {
  const p = '<path d="M0 0h9v9z"/>', V = 'viewBox="0 0 24 24" ', g = async (b) => !!(await L.goodLogo(b));
  const white = { root: SVG(p, V + 'fill="#fff"'), line: SVG(p, V + 'fill="none" stroke="#FFFFFF" stroke-width="2"'), shape: SVG('<path d="M0 0h9v9z" fill="white"/><circle r="3" style="fill: #fff; stroke:none"/>'), group: SVG('<g fill="rgb(255, 255, 255)"><g>' + p + "</g>" + p + "</g>"), "style sheet": SVG('<style>.a,.b{fill:#fff}</style><path class="a" d="M0 0"/><path class="b" d="M0 0"/>'), gradient: SVG('<defs><linearGradient id="g"><stop stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><path fill="url(#g)" d="M0 0"/>'), nothing: SVG(p, V + 'fill="none"') };
  for (const [k, b] of Object.entries(white)) assert.equal(await g(b), false, k);
  const shown = { black: SVG(p), "white on black": SVG('<rect width="24" height="24"/><path fill="#fff" d="M0 0"/>'), "white on blue": SVG('<rect fill="#06c" width="24" height="24"/><path fill="#fff" d="M0 0"/>'), "after a white group": SVG('<g fill="#fff">' + p + "</g>" + p), "current colour": SVG(p, V + 'fill="currentColor"'), "black outline": SVG(p, V + 'fill="#fff" stroke="#000"'), "white on a dark page only": SVG("<style>@media (prefers-color-scheme:dark){.a{fill:#fff}}</style><path class='a' d='M0 0'/>"), "a class with no colour": SVG('<style>.a{fill:#fff}.b{opacity:1}</style><path class="a" d="M0 0"/><path class="b" d="M0 0"/>'), "a stop with no colour": SVG('<linearGradient id="g"><stop offset="0"/><stop offset="1" stop-color="#fff"/></linearGradient><path fill="url(#g)" d="M0 0"/>'), background: SVG(p, V + 'fill="#fff" style="background:#000"'), "a used shape": SVG('<defs><path id="s" d="M0 0"/></defs><use href="#s"/>'), filter: SVG('<filter id="f"><feFlood/></filter><path fill="#fff" filter="url(#f)" d="M0 0"/>'), moving: SVG('<path fill="#fff" d="M0 0"><animate attributeName="fill" values="#fff;#000"/></path>') };
  for (const [k, b] of Object.entries(shown)) assert.equal(await g(b), true, k);
  is(await find(web({ "https://acme.com/": page(link("/w.svg", 'sizes="any"'), link("/i.png")), "https://acme.com/w.svg": white.root, "https://acme.com/i.png": A })), A);
  const t = Date.now(); for (const s of ['<a "'.repeat(30_000), "<path ".repeat(20_000), "<g>".repeat(40_000), '<path style="fill:'.repeat(6000), "<style>" + ".a,".repeat(40_000) + "{fill:#fff}</style>"]) await g(SVG(s + p)); assert.ok(Date.now() - t < 2000, "one made to be slow to read");
});

// ── THE PAGE ──
after(done);
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 120_000 }, f), shot = async (p, n) => { if (process.env.CL_SHOT) await p.screenshot({ path: join(process.env.CL_SHOT, n + ".png") }); };
/** The Mates' Connectors page over the real routes. */
async function pageOf(x, { at = "/gloopy/plugins/connectors", ...o } = {}) {
  const bad = { on: false }, y = await open({ at, wait: false, ...o, answer: (k, b, u) => (u.pathname.startsWith("/api/coder/connectors") ? x.raw(k.split(" ")[0], u.pathname + u.search, k.startsWith("GET") ? null : b).then(async (r) => [r.status, await r.json()]) : undefined) });
  await y.ctx.route("**/api/coder/connector-logo/**", async (route) => { if (bad.on) return route.fulfill({ status: 404, body: "" }); const r = await x.raw("GET", new URL(route.request().url()).pathname, null, null); return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }); });
  return { ...y, bad };
}
const badge = (p, name) => p.evaluate((n) => { const r = [...document.querySelectorAll("#gfGloopyApp .mcx-row[data-row]")].find((e) => e.querySelector(".mcx-n > span:last-child").textContent === n), b = r && r.querySelector(".cx-badge"), i = b && b.querySelector("img"); return b && (i ? { img: i.getAttribute("src"), alt: i.getAttribute("alt"), w: i.naturalWidth, at: i.getBoundingClientRect().width } : { letter: b.textContent }); }, name);
const PIC = real(png(64, 64, (x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); return d < 30 && d > 14 ? [16, 120, 96, 255] : [0, 0, 0, 0]; }));
/** On both sides, as those from before the Mates had their own. */
const both = (x) => x.list((l) => { for (const c of l) delete c.mates; });

T("CLP1 Yours: one with its logo, one with its letter, and one called like a known company but not that company's keeps the letter; added by hand, the logo comes into its place by itself", async () => {
  const w = web({ "https://acme.com/": page(link("/i.png")), "https://acme.com/i.png": PIC }), x = worker(w); await x.add(); await both(x); await x.settle(); await x.list((l) => { l.push({ id: "cletter001", name: "Warehouse", url: "https://tools.example.org/mcp", status: "ok", tools: [], logoLook: { at: 1, said: "" } }, { id: "cfake00001", name: "Stripe billing", url: "https://pay.example.net/mcp", status: "ok", tools: [], logoLook: { at: 1, said: "" } }, { id: "creal00001", name: "Linear", url: MCP.CATALOG.find((k) => k.name === "Linear").url, status: "ok", tools: [] }); });
  const y = await pageOf(x), { p } = y; await p.waitForSelector("#gfGloopyApp .mcx-row[data-row]"); await p.waitForFunction(() => [...document.querySelectorAll("#gfGloopyApp .mcx-row .cx-logo img")].every((i) => i.complete && i.naturalWidth));
  assert.deepEqual(await badge(p, "Acme"), { img: (await x.one()).logo, alt: "", w: 64, at: 18 }); assert.deepEqual(await badge(p, "Warehouse"), { letter: "W" }); assert.deepEqual(await badge(p, "Stripe billing"), { letter: "S" }); assert.match((await badge(p, "Linear")).img, /^\/logos\/linear/); await shot(p, "yours");
  assert.match(await p.innerText('[data-row]:has-text("Acme") .mcx-ty'), /Custom/); await p.click('.mcx-row:has-text("Acme") [data-cx="open"]'); await p.waitForSelector(".mcx-who .cx-logo img"); assert.match(await p.innerText(".cx-warnbox"), /Custom connector/); await shot(p, "manage"); await p.click('#gfGloopyApp .mks-page .cd-page-back');
  await x.list((l) => l.filter((c) => c.name !== "Acme")); await p.reload(); await p.waitForSelector("#gfGloopyApp .cx-add"); await p.click("#gfGloopyApp .cx-add"); await p.fill("#mcxUrl", "https://mcp.acme.com/mcp"); await p.click(".mcx-add [type=submit]"); await p.waitForSelector('.mcx-row:has-text("acme")'); assert.deepEqual(await badge(p, "acme"), { letter: "A" });
  await p.fill("#gfGloopyApp .cx-search input", "ac"); await x.settle(); await p.waitForFunction(() => { const i = document.querySelector('#gfGloopyApp .mcx-row[data-row] .cx-logo img'); return i && i.naturalWidth === 64; }, null, { timeout: 15_000 }); assert.ok(await p.evaluate(() => document.activeElement.matches(".cx-search input")), "what is being typed is left alone"); assert.deepEqual(y.errors, []); await y.end();
});
T("CLP2 a logo that can't be shown gives way to the letter, and stays the letter; on a dark page it has its light tile; an SVG shows", async () => {
  const w = web({ "https://acme.com/": page(link("/i.svg")), "https://acme.com/i.svg": SVG('<style>path{fill:#107860}@media (prefers-color-scheme:dark){path{fill:#fff}}</style><path d="M12 2l10 20H2z"/>') }), x = worker(w); await x.add(); await both(x); await x.settle();
  const y = await pageOf(x, { dark: true }), { p } = y; await p.waitForFunction(() => { const i = document.querySelector("#gfGloopyApp .mcx-row[data-row] .cx-logo img"); return i && i.complete && i.naturalWidth > 0; }); assert.equal(await p.$eval("#gfGloopyApp .mcx-row[data-row] .cx-logo", (e) => getComputedStyle(e).backgroundColor), "rgb(239, 239, 239)"); await shot(p, "dark"); assert.deepEqual(y.errors, []); await y.end();
  const z = await pageOf(x), q = z.p; z.bad.on = true; await q.reload(); await q.waitForFunction(() => { const b = document.querySelector("#gfGloopyApp .mcx-row[data-row] .cx-badge"); return b && b.textContent === "A" && !b.querySelector("img"); }); await q.fill("#gfGloopyApp .cx-search input", "a"); assert.deepEqual(await badge(q, "Acme"), { letter: "A" }); assert.deepEqual(z.errors, []); await z.end();
});
T("CLP3 the page is opened with one from before logos: it is drawn at once with its letter, and its logo comes into its place", async () => {
  const x = worker(web({ "https://acme.com/": page(link("/i.png")), "https://acme.com/i.png": PIC })); await x.list((l) => { l.push(OLD("cold00001", "acme.com", { name: "Acme" })); });
  const y = await pageOf(x), { p } = y; await p.waitForSelector("#gfGloopyApp .mcx-row[data-row]"); assert.deepEqual(await badge(p, "Acme"), { letter: "A" }); await x.settle();
  await p.waitForFunction(() => { const i = document.querySelector("#gfGloopyApp .mcx-row[data-row] .cx-logo img"); return i && i.naturalWidth === 64; }, null, { timeout: 15_000 }); assert.deepEqual(y.errors, []); await y.end();
});

test("CL17 with no logo the badge is the name's first letter, whole: a name that starts with an emoji shows it, not half of it", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), at = src.indexOf("  const cxBadge = "), line = src.slice(at, src.indexOf("\n", at));
  const badge = new Function("cxOwn", "cxLogo", "CX_BROKEN", "esc", line + "\nreturn cxBadge;")(() => false, () => "", new Set(), (s) => String(s)), says = (n) => />([^<]*)<\/span>$/.exec(badge(n, "", true))[1];
  assert.deepEqual(["acme", "🙂🙂", " été", "", "   "].map(says), ["A", "🙂", "É", "?", "?"]);
});
