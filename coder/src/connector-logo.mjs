// A CUSTOM CONNECTOR'S LOGO, FOUND BY ITSELF (2026-12-26). A connector that is not in the catalog has no logo of ours, so it is
// looked for once, after the connector is added: nothing waits for it and nothing fails because of it. In this order:
//   1. the icon its MCP server offers: `serverInfo.icons` ([{ src, mimeType?, sizes?, theme? }], in the answer to `initialize`,
//      or in `_meta["io.modelcontextprotocol/serverInfo"]` of 2026-07-28's `server/discover`). The specification: https or data:
//      only, from the server's own site, asked for without credentials, the type read from the bytes;
//   2. its website's: <link rel="icon"> or apple-touch-icon of the server's own host, then of the site it belongs to
//      (mcp.acme.com, then acme.com), then /favicon.ico of each. On a host many people share (workers.dev, ngrok...) only the
//      exact host counts: the rest of it is the hosting company's, and its icon says nothing about the tool;
//   3. none: the page shows the coloured letter, as before.
// OUR OWN COPY is kept, at coder/<uid>/connector-logos/<name> (so it goes with the account's or the team place's other data), and
// is shown from /api/coder/connector-logo/<uid>/<name>: a random name nobody can guess, a new one each time the picture changes.
import { safeUrl } from "./coder-marketplace.mjs";
import { sniffImage } from "./coder-profile.mjs";
import { placeShut } from "./team-place.mjs";

export const LOGO_BYTES = 256 * 1024, HTML_BYTES = 512 * 1024, SVG_BYTES = 128 * 1024;
export const ASKS_MAX = 12, HOPS_MAX = 3, ONE_MS = 5000, ALL_MS = 15_000;
export const SIDE_MIN = 16, SIDE_MAX = 2048, ICONS_MAX = 10;

// ── WHOSE SITE A HOST IS ──
const TWO_PART = /^(?:co|com|net|org|gov|edu|ac|gob|gouv|go|or|ne|me|ltd|plc|sch|info|asn|id|web|nom|biz)\.[a-z]{2}$/;
/** Hosts under which everybody has a name of their own: what is one step up is the hosting company's, never the tool's. */
const SHARED = ("workers.dev pages.dev trycloudflare.com cloudflareaccess.com vercel.app now.sh vercel.dev herokuapp.com netlify.app netlify.com ngrok.app ngrok.dev ngrok.io ngrok.com ngrok-free.app ngrok-free.dev ngrok.pizza " +
  "onrender.com fly.dev railway.app run.app web.app firebaseapp.com appspot.com cloudfunctions.net googleusercontent.com hosted.app github.io github.dev githubpreview.dev gitlab.io bitbucket.io azurewebsites.net azurecontainerapps.io " +
  "azure-api.net azurestaticapps.net azurefd.net azureedge.net azure.com windows.net amazonaws.com on.aws awsapprunner.com cloudfront.net elasticbeanstalk.com amplifyapp.com aliyuncs.com edgeone.app supabase.co supabase.red " +
  "convex.site convex.cloud modal.run hf.space replit.app replit.dev repl.co lovable.app lovable.dev lovableproject.com base44.app bolt.host v0.app v0.dev loca.lt localtunnel.me serveo.net localhost.run lhr.life pinggy.link pinggy.io tunnelmole.net " +
  "devtunnels.ms ts.net duckdns.org nip.io sslip.io dyndns.org no-ip.org ddns.net deno.dev deno.net val.run surge.sh koyeb.app zeabur.app northflank.app code.run gitpod.io glitch.me codesandbox.io csb.app stackblitz.io webcontainer.io " +
  "digitaloceanspaces.com ondigitalocean.app myshopify.com wixsite.com wixstudio.com wordpress.com blogspot.com square.site webflow.io framer.app framer.website framer.ai bubbleapps.io pythonanywhere.com streamlit.app gradio.live " +
  "beam.cloud leapcell.app leapcell.dev sevalla.app kinsta.app hostingersite.com fastmcp.app fastmcp.cloud alpic.live n8n.cloud app.n8n.cloud deta.app cyclic.app stormkit.dev e2b.app daytona.work sprites.app oraclecloud.com " +
  "gofarther.app gofarther.dev retool.com cleverapps.io scalingo.io platform.sh platformsh.site upsun.app clever-cloud.com zapier.app notion.site carrd.co").split(" ");
/** One address for everybody's tools, told apart by the path only: no website of the tool's own to look at. */
const GATEWAYS = "smithery.ai composio.dev pipedream.net pipedream.com glama.ai klavis.ai mcp.run arcade.dev apify.com script.google.com googleapis.com metorial.com mcphosting.io".split(" ");
const under = (h, list) => list.some((s) => h === s || h.endsWith("." + s));
const isIp = (h) => /^[\d.]+$|:/.test(h);
/** { host, site, shared, gateway }: `site` is what mcp.acme.co.uk and www.acme.co.uk have in common; a shared host is its own. */
export function siteOfHost(raw) {
  const host = String(raw || "").toLowerCase().replace(/\.$/, ""), p = host.split("."), shared = under(host, SHARED), gateway = under(host, GATEWAYS);
  return { host, site: shared || isIp(host) ? host : p.slice(-(TWO_PART.test(p.slice(-2).join(".")) ? 3 : 2)).join("."), shared, gateway };
}
const siteOf = (u) => { try { return siteOfHost(new URL(u).hostname).site; } catch { return ""; } };
/** Whether two addresses are one company's. */
export const sameSite = (a, b) => { const x = siteOf(a); return !!x && x === siteOf(b); };
/** An address a picture or a page may be read from: the check of coder-marketplace.mjs, and a real host name on the web. */
export function webUrl(u) {
  const x = safeUrl(u); if (!x) return null;
  const h = x.hostname; // (a name ending in a dot reads as another name to a list of names)
  return h.includes(".") && !h.endsWith(".") && !isIp(h.replace(/^\[|\]$/g, "")) && !/\.(?:local|localdomain|lan|home|corp|intranet|arpa|test|invalid|onion)$/.test(h) ? x : null;
}

// ── WHAT THE BYTES ARE ──
const u16 = (b, i) => b[i] | (b[i + 1] << 8), be16 = (b, i) => (b[i] << 8) | b[i + 1], be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, le32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));
function jpegSize(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]; if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: be16(b, i + 7), h: be16(b, i + 5) };
    if (m === 0xd9 || m === 0xda) return null;
    i += m === 0x01 || (m >= 0xd0 && m <= 0xd7) ? 2 : 2 + Math.max(2, be16(b, i + 2));
  }
  return null;
}
function webpSize(b) {
  if (b.length < 30) return null;
  const k = ascii(b, 12, 4);
  if (k === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
  if (k === "VP8L" && b[20] === 0x2f) { const n = le32(b, 21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >>> 14) & 0x3fff) }; }
  if (k === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { w: u16(b, 26) & 0x3fff, h: u16(b, 28) & 0x3fff };
  return null;
}
/** The largest picture inside an .ico: its size and its bytes (a PNG, or a bitmap with no file header). */
function icoBest(b) {
  let best = null;
  for (let i = 0, n = Math.min(u16(b, 4), 64); i < n && 22 + i * 16 <= b.length; i++) {
    const e = 6 + i * 16, size = le32(b, e + 8), at = le32(b, e + 12);
    if (size < 40 || at + size > b.length) continue;
    const part = b.subarray(at, at + size), png = sniffImage(part) === "image/png", w = png ? be32(part, 16) : b[e] || 256, h = png ? be32(part, 20) : b[e + 1] || 256;
    if (!best || w * h > best.w * best.h) best = { w, h, part, png };
  }
  return best;
}
const SHAPES = /<(?:[\w.-]+:)?(?:path|rect|circle|ellipse|polygon|polyline|line|text|use)[\s/>]/i;
/**
 * AN SVG, KEPT ONLY WHEN IT IS A PLAIN DRAWING: nothing that runs, nothing it fetches, no part of a web page in it. (Shown only in
 * an <img>, which never runs one, and served sandboxed with a policy that allows nothing: this is the third lock, not the only one.)
 * Its dark-page colours are taken out, for the badge is a light tile on a dark page too. → its text, or "".
 */
export function plainSvg(bytes) {
  if (bytes.length > SVG_BYTES) return "";
  let s; try { s = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return ""; }
  // eslint-disable-next-line no-control-regex
  if (!/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]{0,4000}?-->\s*|<!DOCTYPE[^>[]*>\s*){0,5}<svg[\s>]/i.test(s) || !/<\/svg>\s*(?:<!--[\s\S]{0,4000}?-->\s*)?$/i.test(s) || /[\u0000-\u0008\u000e-\u001f]/.test(s)) return "";
  if (/<!ENTITY|<\?(?!xml\s)|<!\[CDATA|<\s*(?:[\w.-]+:)?(?:script|foreignObject|iframe|embed|object|image|feImage|audio|video|canvas|handler|listener|link|a|set|html|body|meta|base)[\s/>]/i.test(s)) return "";
  if (/[\s"'/]on[a-z]+\s*=|(?:java|vb)script\s*:|@import|expression\s*\(|attributeName\s*=\s*["']?\s*(?:xlink:)?href/i.test(s)) return "";
  for (const m of s.matchAll(/(?:^|[\s"'])(?:[\w-]+:)?(?:href|src)\s*=\s*(["']?)\s*([^"'\s>]*)/gi)) if (!m[2].startsWith("#")) return "";
  for (const m of s.matchAll(/url\s*\(\s*["']?\s*(.?)/gi)) if (m[1] !== "#") return "";
  if (!SHAPES.test(s) || (s.match(/<(?:[\w.-]+:)?use[\s/>]/gi) || []).length > 50) return "";
  return s.replace(/prefers-color-scheme\s*:\s*dark/gi, "max-width:0px").replace(/prefers-color-scheme\s*:\s*light/gi, "min-width:0px");
}
function svgSize(s) {
  const tag = (/<svg[^>]*>/i.exec(s) || [""])[0], box = /viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(tag), n = (k) => Number((new RegExp("\\s" + k + "\\s*=\\s*[\"']\\s*([\\d.]+)(?:px)?\\s*[\"']", "i").exec(tag) || [])[1]);
  const w = box ? Number(box[1]) : n("width"), h = box ? Number(box[2]) : n("height");
  return w > 0 && h > 0 ? { w, h } : null;
}
/** { type, w, h } of a picture we take (PNG, JPEG, WebP, GIF, ICO, a plain SVG), by its bytes, whatever it was said to be; or null. */
export function pictureOf(b) {
  const type = sniffImage(b);
  if (type === "image/png") return b.length > 33 && ascii(b, 12, 4) === "IHDR" ? { type, w: be32(b, 16), h: be32(b, 20) } : null;
  const s = type === "image/jpeg" ? jpegSize(b) : type === "image/webp" ? webpSize(b) : null;
  if (type) return s ? { type, ...s } : null;
  if (b.length > 13 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) return { type: "image/gif", w: u16(b, 6), h: u16(b, 8) };
  if (b.length > 22 && le32(b, 0) === 0x00010000) { const i = icoBest(b); return i ? { type: "image/x-icon", w: i.w, h: i.h } : null; }
  const svg = plainSvg(b), z = svg && svgSize(svg);
  return z ? { type: "image/svg+xml", ...z } : null;
}

// ── IS THERE ANYTHING TO SEE ──
/** Whether pixels ([r, g, b, a] at i) would show on the badge's white tile: not empty, not white on white, not one flat square. */
function shows(n, at) {
  let dark = 0, clear = false, first = null, flat = true;
  for (let i = 0; i < n; i++) {
    const [r, g, b, a] = at(i);
    if (a < 32) { clear = true; continue; }
    if (first === null) first = (r << 16) | (g << 8) | b; else if (flat && first !== ((r << 16) | (g << 8) | b)) flat = false;
    if (Math.min(r, g, b) < 232) dark++;
  }
  return dark >= Math.max(4, n / 250) && (clear || !flat);
}
async function pngShows(b) {
  const w = be32(b, 16), h = be32(b, 20), depth = b[24], kind = b[25], ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  if (!ch) return false;
  if (b[28] || w * h > 512 * 512 || depth === 16) return true; // (not looked into: taken as it is)
  const parts = []; let pal = null, trns = null;
  for (let i = 8; i + 12 <= b.length;) { const n = be32(b, i), k = ascii(b, i + 4, 4), d = b.subarray(i + 8, i + 8 + n); if (i + 12 + n > b.length) return false; if (k === "IDAT") parts.push(d); else if (k === "PLTE") pal = d; else if (k === "tRNS") trns = d; else if (k === "IEND") break; i += 12 + n; }
  const row = Math.ceil((w * ch * depth) / 8), bpp = Math.max(1, (ch * depth) >> 3), all = new Uint8Array(h * (row + 1));
  const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate")).getReader(); let n = 0;
  while (n < all.length) { const { done, value } = await reader.read(); if (done) return false; all.set(value.subarray(0, all.length - n), n); n += value.length; }
  reader.cancel().catch(() => {});
  const px = new Uint8Array(h * row);
  for (let y = 0; y < h; y++) {
    const f = all[y * (row + 1)], s = y * (row + 1) + 1, o = y * row; if (f > 4) return false;
    for (let x = 0; x < row; x++) {
      const L = x >= bpp ? px[o + x - bpp] : 0, U = y ? px[o + x - row] : 0, C = x >= bpp && y ? px[o + x - row - bpp] : 0; let p = 0;
      if (f === 1) p = L; else if (f === 2) p = U; else if (f === 3) p = (L + U) >> 1; else if (f === 4) { const e = L + U - C, a = Math.abs(e - L), c = Math.abs(e - U), d = Math.abs(e - C); p = a <= c && a <= d ? L : c <= d ? U : C; }
      px[o + x] = (all[s + x] + p) & 255;
    }
  }
  if (kind === 3 && !pal) return false;
  const top = (1 << depth) - 1, one = (i) => { const x = i % w, o = Math.floor(i / w) * row; return depth === 8 ? px[o + x] : (px[o + ((x * depth) >> 3)] >> (8 - depth - ((x * depth) & 7))) & top; };
  return shows(w * h, (i) => {
    if (kind === 3) { const k = one(i); return [pal[k * 3], pal[k * 3 + 1], pal[k * 3 + 2], trns && k < trns.length ? trns[k] : 255]; }
    if (kind === 0) { const v = one(i); return [(v * 255) / top, (v * 255) / top, (v * 255) / top, trns && be16(trns, 0) === v ? 0 : 255]; }
    const o = Math.floor(i / w) * row + (i % w) * ch;
    if (kind === 4) return [px[o], px[o], px[o], px[o + 1]];
    return [px[o], px[o + 1], px[o + 2], kind === 6 ? px[o + 3] : trns && be16(trns, 0) === px[o] && be16(trns, 2) === px[o + 1] && be16(trns, 4) === px[o + 2] ? 0 : 255];
  });
}
function bmpShows({ part, w, h }) {
  const head = le32(part, 0), bits = u16(part, 14), n = w * h, by = bits >> 3;
  if (bits < 24 || le32(part, 16) !== 0) return true; // (a palette: taken as it is)
  const row = Math.ceil((w * bits) / 32) * 4; if (head + row * h > part.length) return false;
  let alpha = false; if (bits === 32) for (let i = 0; i < n && !alpha; i++) alpha = part[head + i * 4 + 3] > 0;
  return shows(n, (i) => { const o = head + Math.floor(i / w) * row + (i % w) * by; return [part[o + 2], part[o + 1], part[o], alpha ? part[o + 3] : 255]; });
}
/**
 * Whether a drawing shows on a light tile. No only when it is sure: every colour named in it is white or none, and every shape has
 * one, its own, its group's or its class's (a shape with none is black). Anything harder to read counts as shown.
 */
const PAINT = "fill|stroke|stop-color|flood-color|lighting-color|color|background(?:-color)?", WHITE = /^(?:#f{3,4}|#f{6}(?:ff)?|white|none|transparent|rgba?\(\s*255\s*,\s*255\s*,\s*255\s*(?:,[^)]*)?\)|url\(\s*["']?#[^)]*\))$/i;
const PAINTS = new RegExp("(?:^|[\\s;\"'{])(?:(?:" + PAINT + ")\\s*=\\s*(?:\"([^\"<]*)\"|'([^'<]*)')|(?:" + PAINT + ")\\s*:\\s*([^;\"'}<]*))", "gi"), FILLED = /[\s"';]fill\s*[=:]/i;
export function svgShows(raw) {
  const s = raw.replace(/<!--[\s\S]*?-->/g, " ");
  if (/<(?:[\w.-]+:)?(?:use|filter|animate\w*|text|tspan|switch)[\s/>]|@media|blend-mode|[\s;"'{]filter\s*[:=]/i.test(s)) return true;
  for (const m of s.matchAll(PAINTS)) if (!WHITE.test((m[1] ?? m[2] ?? m[3]).replace(/!important/i, "").trim())) return true;
  const classes = new Set();
  for (const m of s.matchAll(/<style[^<>]*>([^<]*)<\/style>/gi)) for (const rule of m[1].split("}")) { const [names, body = ""] = rule.split("{"); if (FILLED.test(";" + body)) for (const n of names.split(",")) if (/^\s*\.[\w-]+\s*$/.test(n)) classes.add(n.trim().slice(1)); }
  const open = [];
  for (const m of s.matchAll(/<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:"[^"<]*"|'[^'<]*'|[^"'<>])*)>/g)) {
    if (m[1]) { open.pop(); continue; }
    const filled = open.at(-1) || FILLED.test(m[3]) || ((/\sclass\s*=\s*["']([^"']*)/i.exec(m[3]) || [])[1] || "").split(/\s+/).some((c) => classes.has(c));
    if (/^stop$/i.test(m[2]) ? !/stop-color/i.test(m[3]) : SHAPES.test("<" + m[2] + ">") && !filled) return true;
    if (!m[3].endsWith("/")) open.push(!!filled);
  }
  return false;
}
/** A picture as it may be kept: { bytes, type }, or null when it is not one, too small, too big, far from square, or shows nothing. */
export async function goodLogo(bytes) {
  try {
    const p = bytes && bytes.length && bytes.length <= LOGO_BYTES ? pictureOf(bytes) : null; if (!p) return null;
    const long = Math.max(p.w, p.h), short = Math.min(p.w, p.h); if (!(short > 0) || long / short > 2) return null;
    if (p.type === "image/svg+xml") { const s = plainSvg(bytes); return svgShows(s) ? { bytes: new TextEncoder().encode(s), type: p.type } : null; }
    if (short < SIDE_MIN || long > SIDE_MAX) return null;
    if (p.type === "image/png" && !(await pngShows(bytes))) return null;
    if (p.type === "image/x-icon") { const i = icoBest(bytes); if (!(i.png ? await pngShows(i.part) : bmpShows(i))) return null; }
    return { bytes, type: p.type };
  } catch { return null; }
}
/** A data: address's bytes, or null. */
export function dataBytes(src) {
  const m = /^data:([^,]{0,200}),/i.exec(String(src).slice(0, 210)); if (!m || !/^image\//i.test(m[1])) return null;
  const rest = String(src).slice(m[0].length); if (rest.length > LOGO_BYTES * 3) return null;
  try { return /;\s*base64\s*$/i.test(m[1]) ? Uint8Array.from(atob(rest.replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\s+/g, "")), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(rest)); } catch { return null; }
}

// ── WHERE IT MAY BE ──
/** The icons a server says it has, from its answer to `initialize` or `server/discover`: cleaned, the best first. */
export function serverIcons(init) {
  const m = init && typeof init === "object" ? init : {}, info = (m._meta && m._meta["io.modelcontextprotocol/serverInfo"]) || m.serverInfo;
  const list = info && typeof info === "object" && Array.isArray(info.icons) ? info.icons.slice(0, 50) : [];
  return list.filter((x) => x && typeof x.src === "string" && (/^data:image\//i.test(x.src) ? x.src.length <= LOGO_BYTES * 1.5 : /^https:\/\//i.test(x.src) && x.src.length <= 2000)).slice(0, ICONS_MAX)
    .map((x) => ({ src: x.src, score: fits((Array.isArray(x.sizes) ? x.sizes : [x.sizes]).slice(0, 10).join(" "), x.theme === "dark") })).sort((a, b) => b.score - a.score);
}
/** How well a picture of these sizes suits a small badge (it is drawn at 18 points, so 36 to 54 dots). */
function fits(sizes, dark = false) {
  const n = [...String(sizes || "").matchAll(/(\d{1,5})\s*x\s*\d{1,5}/gi)].map((m) => Number(m[1])), big = Math.max(0, ...n.filter((x) => x <= SIDE_MAX));
  return (/\bany\b/i.test(sizes) ? 4 : !n.length ? 3 : big >= 48 && big <= 256 ? 5 : big >= 32 ? 4 : 1) - (dark ? 10 : 0);
}
/** A tag's attributes, from just after its name. Read letter by letter: a page made to be slow to read is not. → { at, attrs } */
function attrsAt(s, i) {
  const attrs = {}, sp = (c) => c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";
  for (;;) {
    while (i < s.length && (sp(s[i]) || s[i] === "/")) i++;
    if (i >= s.length || s[i] === ">") return { at: i + 1, attrs };
    let j = i; while (j < s.length && !sp(s[j]) && s[j] !== "=" && s[j] !== ">" && !(s[j] === "/" && j > i)) j++;
    if (j === i) j++; // (a stray "=")
    const name = s.slice(i, j).toLowerCase(); i = j; while (sp(s[i])) i++;
    let v = "";
    if (s[i] === "=") {
      i++; while (sp(s[i])) i++;
      const q = s[i] === '"' || s[i] === "'" ? s[i] : "";
      if (q) { const e = s.indexOf(q, i + 1); if (e < 0) return { at: s.length, attrs }; v = s.slice(i + 1, e); i = e + 1; }
      else { j = i; while (j < s.length && !sp(s[j]) && s[j] !== ">") j++; v = s.slice(i, j); i = j; }
    }
    if (!Object.hasOwn(attrs, name)) attrs[name] = v;
  }
}
const plain = (v) => String(v || "").replace(/&(?:amp|#0*38|#x0*26);/gi, "&").replace(/&(?:quot|#0*34);/gi, '"').replace(/&(?:#0*47|#x0*2f|sol);/gi, "/").trim();
/** The icons a page names, the best first: full addresses (https) or data: ones. */
export function pageIcons(html, pageUrl) {
  const s = String(html), low = s.replace(/[A-Z]+/g, (x) => x.toLowerCase()), out = []; let base = pageUrl;
  for (let i = 0; (i = s.indexOf("<", i)) >= 0;) {
    if (low.startsWith("<!--", i)) { const e = s.indexOf("-->", i + 4); if (e < 0) break; i = e + 3; continue; }
    const skip = ["script", "style", "noscript", "template", "textarea", "title"].find((t) => low.startsWith("<" + t, i) && /[\s>/]/.test(s[i + 1 + t.length] || ""));
    if (skip) { const e = low.indexOf("</" + skip, i); if (e < 0) break; i = e + 2; continue; }
    if (low.startsWith("</head", i) || low.startsWith("<body", i)) break;
    const tag = low.startsWith("<link", i) && /[\s/]/.test(s[i + 5] || "") ? 5 : low.startsWith("<base", i) && /[\s/]/.test(s[i + 5] || "") ? 5 : 0;
    if (!tag) { i++; continue; }
    const isBase = low.startsWith("<base", i), { at, attrs } = attrsAt(s, i + tag); i = at;
    if (isBase) { if (attrs.href && base === pageUrl) try { base = new URL(plain(attrs.href), pageUrl).href; } catch { /* the page's own */ } continue; }
    const rel = String(attrs.rel || "").toLowerCase().split(/\s+/), touch = rel.some((r) => r === "apple-touch-icon" || r === "apple-touch-icon-precomposed");
    if ((!rel.includes("icon") && !touch) || !attrs.href || out.length >= 30) continue;
    const href = plain(attrs.href); let src = href;
    if (!/^data:/i.test(href)) { try { src = new URL(href, base).href.replace(/^http:/, "https:"); } catch { continue; } }
    const svg = /svg/i.test(attrs.type || "") || /\.svg(?:[?#]|$)/i.test(src);
    out.push({ src, n: out.length, score: (svg ? 4 : touch ? 3.5 : fits(attrs.sizes)) - (/dark/i.test(attrs.media || "") ? 10 : 0) });
  }
  return out.sort((a, b) => b.score - a.score || a.n - b.n).map((x) => x.src);
}

/**
 * LOOKED FOR: { bytes, type } or null. At most ASKS_MAX plain GETs in ALL_MS, each address checked again at every redirect, with
 * nothing of the person's in them: no sign-in, cookie or account detail, and never the connector's own address with its query.
 */
export async function findLogo({ url, icons = [], fetchFn = fetch, oneMs = ONE_MS, allMs = ALL_MS }) {
  const home = webUrl(url); if (!home) return null;
  const at = siteOfHost(home.hostname), until = Date.now() + allMs, tried = new Set(); let asks = ASKS_MAX;
  /** One address read: { bytes, url } or null. `here`: every step of it must be the server's own site. `cut`: a longer one is cut there. */
  async function read(raw, { max, accept, here = false, cut = false }) {
    let u = webUrl(raw); const ctl = new AbortController(); let timer;
    const stop = new Promise((_, no) => { timer = setTimeout(() => { ctl.abort(); no(new Error("time")); }, Math.max(1, Math.min(oneMs, until - Date.now()))); }), wait = (p) => Promise.race([p, stop]);
    stop.catch(() => {});
    try {
      for (let hop = 0; hop <= HOPS_MAX; hop++) {
        if (!u || asks <= 0 || Date.now() >= until || (here && !sameSite(u.href, home.href))) return null;
        asks--;
        const r = await wait(fetchFn(u.href, { redirect: "manual", signal: ctl.signal, headers: { accept, "user-agent": "gofarther-coder" } }));
        if (r.status >= 300 && r.status < 400) { const to = r.headers.get("location"); if (r.body) r.body.cancel().catch(() => {}); if (!to) return null; u = webUrl(new URL(to, u.href).href); continue; }
        if (r.status !== 200 || !r.body || (!cut && Number(r.headers.get("content-length")) > max)) { if (r.body) r.body.cancel().catch(() => {}); return null; }
        const parts = [], reader = r.body.getReader(); let n = 0;
        for (;;) { const { done, value } = await wait(reader.read()); if (done) break; n += value.length; parts.push(value); if (n > max) { reader.cancel().catch(() => {}); if (!cut) return null; break; } }
        const bytes = new Uint8Array(n); let k = 0; for (const p of parts) { bytes.set(p, k); k += p.length; }
        return { bytes: n > max ? bytes.subarray(0, max) : bytes, url: u.href };
      }
    } catch { /* not there, too slow, or not readable: the next place */ } finally { clearTimeout(timer); }
    return null;
  }
  const picture = async (src, here) => {
    if (tried.has(src)) return null; tried.add(src);
    if (/^data:/i.test(src)) return goodLogo(dataBytes(src));
    const got = await read(src, { max: LOGO_BYTES, accept: "image/png,image/webp,image/jpeg,image/svg+xml,image/x-icon,image/gif;q=0.8,*/*;q=0.1", here });
    return got ? goodLogo(got.bytes) : null;
  };
  // 1. The server's own.
  for (const x of icons.slice(0, 3)) { const p = await picture(x.src, true); if (p) return p; }
  if (at.gateway) return null;
  // 2. Its website's. (A page that moved to somebody else's site, a code host or a sign-in company, is not the tool's website.)
  const roots = [home.origin + "/"]; if (!at.shared && at.site !== at.host) roots.push("https://" + at.site + "/");
  for (const root of roots) {
    const page = await read(root, { max: HTML_BYTES, accept: "text/html,application/xhtml+xml;q=0.9", here: true, cut: true });
    for (const src of page ? pageIcons(new TextDecoder().decode(page.bytes), page.url).slice(0, 3) : []) { const p = await picture(src, at.shared); if (p) return p; }
  }
  for (const root of roots) { const p = await picture(root + "favicon.ico", true); if (p) return p; }
  return null;
}

// ── OUR COPY ──
export const LOGO_PATH = "/api/coder/connector-logo/";
const NAME = /^[\w-]{32}$/, UID = /^[\w-]{1,80}$/;
const logoKey = (uid, name) => "coder/" + uid + "/connector-logos/" + name;
/** Where the page finds it, or "". */
export const logoAddress = (uid, c) => (c && typeof c.logoName === "string" && NAME.test(c.logoName) && UID.test(String(uid)) ? LOGO_PATH + uid + "/" + c.logoName : "");
const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
export const sumOf = (v) => hex(typeof v === "string" ? new TextEncoder().encode(v) : v);
export async function keepLogo(bucket, uid, { bytes, type }) {
  const name = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_");
  await bucket.put(logoKey(uid, name), bytes, { httpMetadata: { contentType: type } });
  return name;
}
export const dropLogo = async (bucket, uid, name) => { if (NAME.test(String(name || "")) && typeof bucket.delete === "function") await bucket.delete(logoKey(uid, name)).catch(() => {}); };
/** GET /api/coder/connector-logo/<uid>/<name>: the picture, for whoever has its address (an <img> sends no sign-in). */
export async function serveLogo(env, bucket, uid, name) {
  const none = () => new Response("no picture", { status: 404, headers: { "content-type": "text/plain", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  if (!UID.test(String(uid)) || !NAME.test(String(name)) || (await placeShut(env, uid))) return none();
  const o = await bucket.get(logoKey(uid, name)), bytes = o ? new Uint8Array(await o.arrayBuffer()) : null, p = bytes ? pictureOf(bytes) : null;
  return p ? new Response(bytes, { headers: { "content-type": p.type, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "cross-origin-resource-policy": "same-origin", "referrer-policy": "no-referrer" } }) : none();
}
