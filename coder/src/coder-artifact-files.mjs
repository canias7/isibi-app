/**
 * CODER'S PAGES: STORAGE AND EDITING, ITS SERVER SIDE (2026-11-30, group A; Claude Code's Artifact tool: "a multi-file
 * artifact ... publishes its other files through `files`", "uploads that local image ... to the artifact's asset store",
 * "read ... with `path`", versions kept, `pin` / `unpin`, `preflight.js`).
 *
 * - EACH VERSION'S FILES, KEPT FOR REAL: a version is a manifest (coder/<uid>/artifacts/v/<id>/<n>.json: path -> { h, size,
 *   type }) over content-addressed blobs (coder/<uid>/artifacts/blob/<id>/<sha256>), so a file left out of a publish is kept
 *   without copying it. "index.html" is the page. An older version can be read (`ver`) and restored (published again as the
 *   newest).
 * - LIMITS (Claude Code's): 32 MB for the page and each text file (16 until 2026-12-21: Claude Code 2.1.352 takes pages up to
 *   32 MiB), 15 MB for each binary file, 255 files per publish, 511
 *   files and 256 MB in a version.
 * - SERVED NEXT TO THE PAGE, with relative URLs: /api/coder/artifact-files/<uid>/<id>/<pass>/<path> (the pass in the path, so
 *   "style.css" and "img/a.png" resolve beside the page), the pass being e<until>.<sig> (the owner's 10 minutes) or k.<sig>
 *   (the public link, while public). Every HTML file gets the artifacts' rules and capabilities, sandboxed.
 * - THE ASSET STORE: uploads kept per page (coder/<uid>/artifacts/assets/<id>/<asset id>, an index beside), each served at
 *   /api/coder/artifact-asset/<uid>/<id>/<asset id> (its 32-hex id is the secret, as an asset url is).
 * - pin / unpin; preflight.js stored (it is not run: Coder has no open views to run it against).
 */
import { updateJson } from "./coder-store.mjs";
import { mermaidText } from "./coder-artifacts.mjs";
import { PICKER_SCRIPT } from "./coder-artifact-caps.mjs";
import { readToken, onePage, ASSETS_PAGE } from "./coder-artifact-paging.mjs";
import { keepTypedData } from "./coder-page-types/index.mjs";
import { dataIn } from "./coder-page-types/base.mjs";
import { oldLookCsp } from "./mate-pages.mjs";
import { pagePass, publicPass, PAGE_PASS_MS, PAGE_ID, pageFileKey, withCapabilities, intoHead, ARTIFACT_CSP } from "./gloopy-pages.mjs";

export const FILES_LIMITS = Object.freeze({ text: 32 * 1024 * 1024, binary: 15 * 1024 * 1024, perPublish: 255, perVersion: 511, versionBytes: 256 * 1024 * 1024, preflight: 8 * 1024, assetsPerPage: 500, assetBytes: 32 * 1024 * 1024 });
export const ASSET_ID = /^[0-9a-f]{32}$/;
const PATH_OK = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[\w@%+=,~ ().\-/]{1,512}$/;
const ns = (uid) => "coder/" + uid + "/artifacts/";
const manifestKey = (uid, id, n) => ns(uid) + "v/" + id + "/" + n + ".json";
const blobKey = (uid, id, h) => ns(uid) + "blob/" + id + "/" + h;
const assetKey = (uid, id, a) => ns(uid) + "assets/" + id + "/" + a;
const assetIndexKey = (uid, id) => ns(uid) + "assets/" + id + ".json";
const enc = new TextEncoder();
const origin = (env) => String((env && (env.APP_ORIGIN || env.CODER_PUBLIC_URL)) || "https://gofarther.dev").replace(/\/+$/, "");

/** The media types Coder serves, by extension (standard web types only). */
export const TYPES = Object.freeze({
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json", map: "application/json", txt: "text/plain; charset=utf-8", md: "text/markdown; charset=utf-8", csv: "text/csv; charset=utf-8", xml: "application/xml", svg: "image/svg+xml",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon", bmp: "image/bmp",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
  pdf: "application/pdf", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", wasm: "application/wasm",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // (2026-12-02: .docx asset uploads, Claude Code v2.1.323)
});
export const typeOf = (p) => TYPES[(/\.([a-z0-9]{1,6})$/i.exec(String(p || "")) || [])[1]?.toLowerCase()] || "";
const isText = (t) => /^text\/|json|xml|svg|javascript/.test(String(t));
export const isHtml = (p) => /\.html?$/i.test(String(p || ""));

async function sha(bytes) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join(""); }
// (Into a block of its own size, PG14 2026-12-22: Uint8Array.from over a long text built a list of every character first, many
// times the file's size.)
function fromB64(s) { const t = atob(String(s || "")), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
function toB64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
async function bytesOf(o) { if (!o) return null; if (typeof o.arrayBuffer === "function") return new Uint8Array(await o.arrayBuffer()); return enc.encode(await o.text()); }
async function getJson(bucket, key, fallback) { const o = await bucket.get(key); if (!o) return fallback; try { return JSON.parse(await o.text()); } catch { return fallback; } }
const putJson = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
const mb = (n) => (n / 1048576).toFixed(1) + " MB";

/** A version's manifest: { files: { path: { h, size, type } }, at, label? } | null (versions from before 2026-11-30 have none). */
export const readManifest = (bucket, uid, id, n) => getJson(bucket, manifestKey(uid, id, n), null);
/** The newest manifest of a page (or one made from its page file, for a page published before manifests). */
async function currentManifest(bucket, uid, p) {
  if (!p) return { files: {} };
  const m = await readManifest(bucket, uid, p.id, Number(p.version) || 1);
  if (m && m.files) return m;
  const o = await bucket.get(pageFileKey(uid, p.id, "artifacts"));
  if (!o) return { files: {} };
  const b = await bytesOf(o), h = await sha(b);
  await bucket.put(blobKey(uid, p.id, h), b);
  return { files: { "index.html": { h, size: b.length, type: TYPES.html } } };
}
export const fileCount = (m) => Object.keys((m && m.files) || {}).length;

/** A path as published: relative, no leading slash, no "." or ".." parts. → "" when it is not one. */
export const cleanPath = (p) => (typeof p === "string" && PATH_OK.test(p) && !p.includes("//") ? p : "");

/** The preflight.js check (Claude Code: "a JavaScript module of at most 8 KiB whose default export is a function"). */
export function preflightProblem(text) {
  const size = enc.encode(String(text || "")).length;
  if (size > FILES_LIMITS.preflight) return "error: preflight.js is " + size + " bytes; it must be at most 8 KiB. Nothing was published.";
  const t = String(text || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  if (!/\bexport\s+default\s+(async\s+)?(function\b|\(|[A-Za-z_$][\w$]*\s*=>)/.test(t) && !/\bexport\s*\{\s*[A-Za-z_$][\w$]*\s+as\s+default\s*\}/.test(t)) return "error: preflight.js must be a JavaScript module whose default export is a function (export default function (page) { ... }). Nothing was published.";
  return "";
}

/**
 * THE NEXT VERSION'S MANIFEST, from the page's HTML and the publish's `files` (path -> { data, type } | null | { artifact,
 * path, ver }): files left out are kept, null removes one. Checked against the limits. → { manifest, puts } | { error }.
 */
export async function nextManifest(bucket, uid, found, newId, html, files, findOther, htmlBytes = null) {
  const prev = found ? await currentManifest(bucket, uid, found) : { files: {} };
  const out = { ...(prev.files || {}) };
  const puts = [];
  const add = async (path, bytes, type) => {
    const h = await sha(bytes);
    out[path] = { h, size: bytes.length, type };
    puts.push([blobKey(uid, newId, h), bytes]);
  };
  const page = htmlBytes || enc.encode(html);
  await add("index.html", page, TYPES.html);
  const entries = files && typeof files === "object" && !Array.isArray(files) ? Object.entries(files) : [];
  if (entries.length > FILES_LIMITS.perPublish) return { error: "error: one publish sends at most " + FILES_LIMITS.perPublish + " files (this one has " + entries.length + "); send the rest in another publish to the same url. Nothing was published." };
  for (const [raw, src] of entries) {
    const path = cleanPath(raw);
    if (!path) return { error: "error: files: \"" + String(raw).slice(0, 80) + "\" is not a published path (relative, no leading slash, no . or .. parts). Nothing was published." };
    if (path === "index.html") return { error: "error: files: index.html is the page itself (file_path); leave it out of files. Nothing was published." };
    if (src === null) { delete out[path]; continue; }
    let bytes, type;
    if (src && typeof src.artifact === "string") {
      const other = await findOther(src.artifact);
      if (!other) return { error: "error: files: " + path + " copies from " + String(src.artifact).slice(0, 40) + ", which is not one of the owner's pages. Nothing was published." };
      const got = await readFile(bucket, uid, other, String(src.path || ""), src.ver);
      if (got.error) return { error: "error: files: " + path + ": " + got.error.replace(/^error: /, "") + " Nothing was published." };
      if (isHtml(got.path)) return { error: "error: files: " + path + " copies an HTML document, which does not copy this way: read it with path and publish it as its own file. Nothing was published." };
      bytes = got.bytes; type = got.type;
    } else if (src && typeof src.data === "string") {
      bytes = fromB64(src.data); type = String(src.type || typeOf(path) || "");
    } else return { error: "error: files: " + path + " needs a source file, null (to remove it) or { artifact, path }. Nothing was published." };
    if (!type) return { error: "error: files: " + path + " is not a standard web media type; pass contentType. Nothing was published." };
    const max = isText(type) ? FILES_LIMITS.text : FILES_LIMITS.binary;
    if (bytes.length > max) return { error: "error: files: " + path + " is " + mb(bytes.length) + "; a " + (isText(type) ? "text" : "binary") + " file is at most " + (max / 1048576) + " MB. Nothing was published." };
    if (path === "preflight.js") { const bad = preflightProblem(new TextDecoder().decode(bytes)); if (bad) return { error: bad }; }
    await add(path, bytes, type);
  }
  const n = Object.keys(out).length, total = Object.values(out).reduce((s, f) => s + (Number(f.size) || 0), 0);
  if (n > FILES_LIMITS.perVersion) return { error: "error: a version holds at most " + FILES_LIMITS.perVersion + " files (this one would have " + n + "). Nothing was published." };
  if (total > FILES_LIMITS.versionBytes) return { error: "error: a version holds at most 256 MB in all (this one would be " + mb(total) + "). Nothing was published." };
  return { manifest: { files: out }, puts };
}
/**
 * The version kept: its blobs, then its manifest, which takes the version's number: only one publish gets it. -> false when
 * another has it. (One left by a publish that never finished, over CLAIM_MS ago and never listed, is written over.)
 */
const CLAIM_MS = 60_000;
export async function saveVersion(bucket, uid, id, n, made, { at, label, now = Date.now() } = {}) {
  for (const [k, b] of made.puts) await bucket.put(k, b);
  const key = manifestKey(uid, id, n), value = { ...made.manifest, at, ...(label ? { label } : {}) };
  let taken = false;
  await updateJson(bucket, key, (v, found) => { taken = !!(found && v && v.files && !(Date.parse(v.at) < now - CLAIM_MS)); return taken ? undefined : value; }, { tries: 3, pause: 0 });
  return !taken;
}

/** One published file of a version (the newest when `ver` is left out): → { path, type, size, bytes } | { error }. */
export async function readFile(bucket, uid, p, path, ver) {
  const n = ver === undefined || ver === null || ver === "" ? Number(p.version) || 1 : Number(ver);
  if (!Number.isInteger(n) || n < 1 || n > (Number(p.version) || 1)) return { error: "error: the page “" + p.title + "” has no version " + String(ver).slice(0, 12) + " (its newest is " + (Number(p.version) || 1) + ")." };
  const m = n === (Number(p.version) || 1) ? await currentManifest(bucket, uid, p) : await readManifest(bucket, uid, p.id, n);
  if (!m) return { error: "error: version " + n + " of “" + p.title + "” was published before Coder kept each version's files; only its record is kept." };
  const want = cleanPath(path || "index.html");
  const f = want && m.files[want];
  if (!f) return { error: "error: “" + p.title + "” has no published file " + String(path).slice(0, 120) + (ver ? " in version " + n : "") + " (action list with scope files lists them)." };
  const b = await bytesOf(await bucket.get(blobKey(uid, p.id, f.h)));
  if (!b) return { error: "error: the file " + want + " could not be read." };
  return { path: want, type: f.type, size: b.length, bytes: b, version: n };
}

// ── THE ASSET STORE ──
export const readAssets = async (bucket, uid, id) => { const l = await getJson(bucket, assetIndexKey(uid, id), []); return Array.isArray(l) ? l.filter((a) => a && ASSET_ID.test(a.id)) : []; };
export const assetUrl = (env, uid, id, a) => origin(env) + "/api/coder/artifact-asset/" + encodeURIComponent(uid) + "/" + id + "/" + a;
const newAssetId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Upload one asset: { name, type, data (base64) } → { ok, id, url, sizeBytes, contentType } | { error }. */
export async function uploadAsset(env, bucket, uid, id, { name, type, data, bytes }) {
  const b = bytes || fromB64(data);
  const t = String(type || typeOf(name) || "");
  if (!t || !/^(image|video|audio|font)\/|^application\/pdf$|^application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document$|^text\/(css|javascript|csv|markdown|plain)|^application\/json$/.test(t)) return { error: "error: " + String(name || "the file").slice(0, 80) + " is not an image, video, PDF, .docx, font, stylesheet, script or text file." };
  if (b.length > FILES_LIMITS.assetBytes) return { error: "error: " + String(name || "the file").slice(0, 80) + " is " + mb(b.length) + "; an asset is at most 32 MiB." };
  const list = await readAssets(bucket, uid, id);
  if (list.length >= FILES_LIMITS.assetsPerPage) return { error: "error: a page holds at most " + FILES_LIMITS.assetsPerPage + " assets; delete one first." };
  const a = newAssetId();
  await bucket.put(assetKey(uid, id, a), b);
  // (The index also names the files people add on the page, coder-artifact-live.mjs: an upload of Coder's used to write only its
  // own back, so theirs vanished. 2026-12-22.)
  await updateJson(bucket, assetIndexKey(uid, id), (l) => [...(Array.isArray(l) ? l : []), { id: a, name: String(name || "").split(/[\\/]/).pop().slice(0, 120), type: t, size: b.length, at: Date.now() }], { fallback: [], tries: 12 });
  return { ok: true, id: a, url: assetUrl(env, uid, id, a), sizeBytes: b.length, contentType: t };
}
export async function deleteAsset(bucket, uid, id, a) {
  const list = await readAssets(bucket, uid, id);
  if (!list.some((x) => x.id === a)) return false;
  await updateJson(bucket, assetIndexKey(uid, id), (l) => (Array.isArray(l) ? l : []).filter((x) => x && x.id !== a), { fallback: [], tries: 12 });
  if (typeof bucket.delete === "function") await bucket.delete(assetKey(uid, id, a));
  return true;
}
async function readAssetBytes(bucket, uid, id, a) { return bytesOf(await bucket.get(assetKey(uid, id, a))); }

/** Everything kept for a page, gone (its versions, blobs and assets): when the page is deleted. */
export async function dropFiles(bucket, uid, id) {
  if (typeof bucket.list !== "function" || typeof bucket.delete !== "function") return;
  for (const prefix of [ns(uid) + "v/" + id + "/", ns(uid) + "blob/" + id + "/", ns(uid) + "assets/" + id + "/"]) {
    let cursor;
    do { const l = await bucket.list({ prefix, cursor }); for (const o of l.objects || []) await bucket.delete(o.key); cursor = l.truncated ? l.cursor : undefined; } while (cursor);
  }
  await bucket.delete(assetIndexKey(uid, id));
}

/** Whether the page needs the files route (more than its page, or any asset). */
export async function servedWithFiles(bucket, uid, p) {
  if (!p) return false;
  const m = await readManifest(bucket, uid, p.id, Number(p.version) || 1);
  return fileCount(m) > 1 || (await readAssets(bucket, uid, p.id)).length > 0;
}
const filesPass = (env, uid, id, until) => pagePass(env, uid, "files:" + id, until, "artifacts");
/** The owner's address of a page served with its files (10 minutes), or its public one (`pub`). */
export async function filesAddress(env, uid, id, { now = Date.now(), pub = false, path = "index.html", ver = 0, page = null } = {}) {
  const base = "/api/coder/artifact-files/" + encodeURIComponent(uid) + "/" + id + "/";
  if (pub) { const k = await publicPass(env, uid, id, page); return k ? origin(env) + base + "k." + k + "/" + path : ""; }
  const until = now + PAGE_PASS_MS, t = await filesPass(env, uid, ver ? id + ":v" + ver : id, until);
  if (ver) return t ? base + "v" + ver + "-" + until + "." + t + "/" + path : "";
  return t ? base + "e" + until + "." + t + "/" + path : "";
}
const same = (a, b) => { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
/** The rules for a file served beside its page: the page's, with its own origin allowed for its files. */
export function filesCsp(csp) {
  return String(csp || ARTIFACT_CSP).replace(/^sandbox [^;]*/, "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals")
    .replace(/(script-src|style-src|img-src|font-src|media-src) /g, "$1 'self' ");
}
const nope = () => new Response("This page could not be opened. Open it again from the chat.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/** GET /api/coder/artifact-files/<uid>/<id>/<pass>/<path>: one file of the page's newest version, beside the page. */
export async function serveArtifactFile(env, bucket, uid, id, pass, path, listOf, now = Date.now()) {
  if (!PAGE_ID.test(id) || !/^[\w-]{1,80}$/.test(uid)) return nope();
  const p = (await listOf(uid)).find((x) => x.id === id);
  if (!p) return nope();
  const dot = String(pass || "").indexOf(".");
  const kind = String(pass).slice(0, dot), sig = String(pass).slice(dot + 1);
  let old = 0;
  if (kind === "k") { if (p.public !== true || !same(await publicPass(env, uid, id, p), sig)) return nope(); }
  else if (/^e\d{10,16}$/.test(kind)) {
    const until = Number(kind.slice(1));
    if (until < now || until > now + PAGE_PASS_MS + 60_000 || !same(await filesPass(env, uid, id, until), sig)) return nope();
  } else if (/^v\d{1,9}-\d{10,16}$/.test(kind)) {
    // (One older version, for its owner's Versions list: 10 minutes, that version's files only.)
    const until = Number(kind.split("-")[1]); old = Number(kind.slice(1).split("-")[0]);
    if (until < now || until > now + PAGE_PASS_MS + 60_000 || !same(await filesPass(env, uid, id + ":v" + old, until), sig)) return nope();
  } else return nope();
  let file = path || "index.html";
  try { file = decodeURIComponent(file); } catch { return nope(); }
  if (file.endsWith("/")) file += "index.html";
  const got = await readFile(bucket, uid, p, file, old || undefined);
  if (got.error) return nope();
  const headers = { "content-type": got.type, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, no-store", "access-control-allow-origin": "*" };
  if (isHtml(got.path)) {
    if (old) return new Response(got.bytes, { status: 200, headers: { ...headers, "content-security-policy": filesCsp((old <= (Number(p.oldUpTo) || 0) && oldLookCsp({ ...p, oldLook: true })) || ARTIFACT_CSP).replace(/^sandbox [^;]*/, "sandbox allow-scripts") } });
    const page = await withCapabilities(env, bucket, uid, id, mermaidText(new TextDecoder().decode(got.bytes)));
    // (Commenting on one element works on a page with files beside it too, 2026-12-22: the picker went in single-file pages only.)
    page.html = intoHead(page.html, PICKER_SCRIPT);
    return new Response(page.html, { status: 200, headers: { ...headers, "content-security-policy": filesCsp(page.csp) } });
  }
  return new Response(got.bytes, { status: 200, headers: { ...headers, "content-security-policy": "sandbox; default-src 'none'" } });
}
/** GET /api/coder/artifact-asset/<uid>/<id>/<asset id>. */
export async function serveArtifactAsset(bucket, uid, id, a) {
  if (!PAGE_ID.test(id) || !/^[\w-]{1,80}$/.test(uid) || !ASSET_ID.test(String(a || ""))) return nope();
  const one = (await readAssets(bucket, uid, id)).find((x) => x.id === a);
  const b = one ? await readAssetBytes(bucket, uid, id, a) : null;
  if (!b) return nope();
  return new Response(b, { status: 200, headers: { "content-type": one.type, "x-content-type-options": "nosniff", "cache-control": "private, max-age=3600", "access-control-allow-origin": "*", "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'" } });
}

const text64 = (got, max = 100_000) => (isText(got.type) && got.bytes.length <= max ? { text: new TextDecoder().decode(got.bytes) } : { data: toB64(got.bytes) });

/**
 * THE TOOL'S CALLS FOR FILES, ASSETS, VERSIONS AND PINS (from artifactNow): → an answer, or null when the op is not one of
 * these. `ctx`: { list (the artifacts' list), save() (keeps it), now }.
 */
export async function artifactFilesOp(env, bucket, uid, body, ctx) {
  const op = body.op;
  const mine = ["files", "assets", "file", "asset_upload", "asset_copy", "asset_delete", "pin", "unpin", "restore", "versions"];
  if (!mine.includes(op) && !(op === "read" && body.ver !== undefined)) return null;
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const p = ctx.list.find((x) => x.id === id);
  if (!p) return { error: "error: no page has the url " + id.slice(0, 20) + " (action list gives the owner's pages)" };
  if (op === "pin" || op === "unpin") {
    await ctx.change(id, (x) => { if (op === "pin") x.pinned = true; else delete x.pinned; });
    return { ok: true, pinned: op === "pin", text: (op === "pin" ? "Pinned" : "Unpinned") + " the page “" + p.title + "” (" + id + ")" + (op === "pin" ? ": it is shown first on the owner's Pages page." : ".") };
  }
  if (op === "files") {
    const m = await currentManifest(bucket, uid, p);
    const files = Object.entries(m.files).map(([path, f]) => ({ path, size: f.size, contentType: f.type })).sort((a, b) => (a.path === "index.html" ? -1 : b.path === "index.html" ? 1 : a.path.localeCompare(b.path)));
    return { ok: true, files, text: JSON.stringify({ url: id, version: Number(p.version) || 1, files }, null, 2) };
  }
  if (op === "assets") {
    const every = (await readAssets(bucket, uid, id)).map((a) => ({ id: a.id, name: a.name, url: assetUrl(env, uid, id, a.id), sizeBytes: a.size, contentType: a.type }));
    const usage = every.reduce((s, a) => s + a.sizeBytes, 0);
    // (`after`, 2026-12-02: the reference tool's "the `next` value from a previous listing, passed to continue it".)
    const at = readToken(body.after, "assets:" + id);
    if (at.error) return { error: at.error.replace("that token", "after") };
    const pg = onePage(every, "assets:" + id, at.offset, ASSETS_PAGE);
    const assets = pg.rows;
    return { ok: true, assets, ...(pg.next ? { next: pg.next } : {}), text: JSON.stringify({ url: id, assets, ...(pg.next ? { next: pg.next } : {}), usage: { count: every.length, bytes: usage } }, null, 2) };
  }
  if (op === "versions") {
    const versions = (Array.isArray(p.versions) ? p.versions : []).slice().reverse();
    const out = [];
    for (const v of versions) out.push({ ...v, files: !!(await readManifest(bucket, uid, id, v.version)) || v.version === (Number(p.version) || 1) });
    return { ok: true, title: p.title, version: Number(p.version) || 1, versions: out };
  }
  if (op === "file" || op === "read") {
    const path = op === "read" ? "index.html" : String(body.path || "");
    if (ASSET_ID.test(path)) {
      const one = (await readAssets(bucket, uid, id)).find((x) => x.id === path);
      const b = one ? await readAssetBytes(bucket, uid, id, path) : null;
      if (!b) return { error: "error: “" + p.title + "” has no asset " + path + " (action list with scope assets lists them)." };
      return { ok: true, path, asset: true, name: one.name, type: one.type, size: b.length, ...text64({ type: one.type, bytes: b }) };
    }
    const got = await readFile(bucket, uid, p, path, body.ver);
    if (got.error) return { error: got.error };
    if (op === "read") { const html = new TextDecoder().decode(got.bytes); return { ok: true, id, title: p.title, version: got.version, newest: Number(p.version) || 1, html: html.slice(0, Number(body.max) || 200_000), ...(html.length > (Number(body.max) || 200_000) ? { cut: html.length } : {}), versions: Array.isArray(p.versions) ? p.versions : [] }; }
    return { ok: true, path: got.path, type: got.type, size: got.size, version: got.version, ...text64(got) };
  }
  if (op === "asset_upload") return uploadAsset(env, bucket, uid, id, body);
  if (op === "asset_delete") {
    if (!ASSET_ID.test(String(body.asset || ""))) return { error: "error: path must be the asset's id (32 hex characters, from a list with scope assets)." };
    return (await deleteAsset(bucket, uid, id, body.asset)) ? { ok: true, text: "Removed the asset " + body.asset + " from “" + p.title + "”." } : { error: "error: “" + p.title + "” has no asset " + body.asset + "." };
  }
  if (op === "asset_copy") {
    const from = ctx.list.find((x) => x.id === body.from);
    if (!from) return { error: "error: from_url is not one of the owner's pages." };
    const ids = Array.isArray(body.asset_ids) ? body.asset_ids : [];
    if (!ids.length || ids.length > 10 || ids.some((a) => !ASSET_ID.test(String(a))) || new Set(ids).size !== ids.length) return { error: "error: asset_ids takes 1 to 10 distinct asset ids (32 hex characters)." };
    const have = await readAssets(bucket, uid, from.id), copied = [];
    for (const a of ids) {
      const one = have.find((x) => x.id === a), b = one ? await readAssetBytes(bucket, uid, from.id, a) : null;
      if (!b) return { error: "error: “" + from.title + "” has no asset " + a + "." + (copied.length ? " Copied before it: " + copied.map((c) => c.id).join(", ") : "") };
      const r = await uploadAsset(env, bucket, uid, id, { name: one.name, type: one.type, bytes: b });
      if (r.error) return r;
      copied.push({ from: a, id: r.id, url: r.url });
    }
    return { ok: true, assets: copied, text: JSON.stringify({ copied }, null, 2) };
  }
  if (op === "restore") {
    const n = Number(body.version);
    const m = Number.isInteger(n) ? await readManifest(bucket, uid, id, n) : null;
    if (!m) return { error: "error: version " + String(body.version).slice(0, 12) + " of “" + p.title + "” has no kept files to restore." };
    const page = await bytesOf(await bucket.get(blobKey(uid, id, m.files["index.html"].h)));
    if (!page) return { error: "error: version " + n + "'s page could not be read." };
    const now = ctx.now || Date.now(), label = "Restored version " + n, next = (Number(p.version) || 1) + 1;
    if (!(await saveVersion(bucket, uid, id, next, { manifest: { files: m.files }, puts: [] }, { at: new Date(now).toISOString(), label, now }))) return { error: "error: “" + p.title + "” is getting a new version right now. Look at it, then restore again if you still want to." };
    p.version = next; p.updated = now;
    // (A page made from a type: its data goes back too, or the next publish built the page from the newer data again. 2026-12-26.)
    if (p.type) { const data = dataIn(new TextDecoder().decode(page)); if (data) await keepTypedData(bucket, uid, id, { data }); }
    await bucket.put(pageFileKey(uid, id, "artifacts"), new TextDecoder().decode(page), { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    // (Live test 6, 2026-12-01: a restore's page went out but the list kept the old newest version, so Versions still marked
    // it Current, with no new version, and the card's Updated time stayed. The list is now saved by merging this one page into
    // a fresh read of it (ctx.saveOne), so a write made meanwhile can't put the old row back; watchers hear of the new version,
    // as on a publish.)
    // (`chat`: the newest version is no chat's own now, so one that did not read it is told before it publishes. 2026-12-26.)
    const row = await ctx.change(id, (x) => { if (!x.coderChat && x.chat) x.coderChat = x.chat; x.chat = "restored"; if (n <= (Number(x.oldUpTo) || 0)) x.oldLook = true; else delete x.oldLook; x.version = next; x.updated = now; x.size = page.length; x.versions = [...(Array.isArray(x.versions) ? x.versions : []), { version: next, at: new Date(now).toISOString(), size: page.length, label }].slice(-50); });
    if (!row) return { error: "error: that page is not there any more." };
    if (typeof ctx.restored === "function") await ctx.restored(p, n, now);
    return { ok: true, id, version: p.version, text: "Restored version " + n + " of “" + p.title + "” as its newest version (" + p.version + ")." };
  }
  return null;
}
