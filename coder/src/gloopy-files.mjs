// GLOOPY'S FILES, IN AND OUT, KEPT BY CODER'S WORKER (owner, 2026-11-09: "4"; Grok Bot reads what you attach, "images,
// audio, video, PDFs, Office documents, CSV, JSON, YAML, source code, HTML, email files, and notebooks", and the files it
// makes "appear as cards in the conversation"; dots' "Outputs").
//
// IN: the owner attaches a file to a message (the page sends it here first); with that message, Gloopy's machine fetches
// it with the job's own pass and puts it in Gloopy's work folder (files/). OUT: Gloopy hands over a file it made (its
// `files` tool); its machine sends it here with the job's pass; the owner gets a card with Download. Both kinds are kept
// per person (coder/<uid>/gloopy/files/<id>, listed in files.json), the oldest going first past FILES_MAX or
// FILES_TOTAL_MAX, and are only ever given out to the owner (signed in) or to that person's running Gloopy job.
import { placeShut } from "./team-place.mjs";
import { updateJson } from "./coder-store.mjs";
import { GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { fitName } from "../container/coder-text.mjs";

/** At most: one file the owner attaches; one Gloopy sends (as its machine reads them); files kept; all of them together. */
export const FILE_IN_MAX = 25 * 1024 * 1024, FILE_OUT_MAX = 5 * 1024 * 1024, FILES_MAX = 100, FILES_TOTAL_MAX = 300 * 1024 * 1024;
/** At most this many files with one message. */
export const ATTACH_MAX = 20;
export const FILE_ID = /^f[a-z0-9]{12}$/;

/** The kinds of file kept (by their ending, with the type each is served as): documents, data, text and code, pictures, sound and video, and zip files. Never programs. */
export const FILE_TYPES = Object.freeze({
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation",
  rtf: "application/rtf", txt: "text/plain", md: "text/markdown", csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json",
  xml: "application/xml", yaml: "application/yaml", yml: "application/yaml", html: "text/html", htm: "text/html", ics: "text/calendar",
  vcf: "text/vcard", eml: "message/rfc822", ipynb: "application/x-ipynb+json", log: "text/plain", py: "text/plain", js: "text/plain",
  ts: "text/plain", sql: "text/plain", css: "text/plain", sh: "text/plain",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", heic: "image/heic", svg: "image/svg+xml",
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  zip: "application/zip",
});

const listKey = (uid) => ["coder", uid, "gloopy", "files.json"].join("/");
const fileKey = (uid, id) => ["coder", uid, "gloopy", "files", id].join("/");

/** A file's ending, small letters ("pdf"), or "". */
export const extOf = (name) => { const m = /\.([A-Za-z0-9]{1,6})$/.exec(String(name || "")); return m ? m[1].toLowerCase() : ""; };

/** A file's name as kept: no folders, no characters that can't be seen, at most 120; "" when it can't be kept (no known ending). */
export function cleanName(name) {
  let n = String(name == null ? "" : name).split(/[/\\]/).pop().replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/[<>:"|?*]/g, "_").replace(/\s+/g, " ").trim();
  n = n.replace(/^\.+/, "");
  n = fitName(n);
  return n && FILE_TYPES[extOf(n)] ? n : "";
}

async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}

/** A person's files: [{ id, name, size, type, dir: "in" | "out", at }], newest first. */
export async function readFiles(bucket, uid) {
  return cleanList(await getJson(bucket, listKey(uid), []));
}
const cleanList = (l) => (Array.isArray(l) ? l : []).filter((x) => x && FILE_ID.test(x.id) && cleanName(x.name) && (x.dir === "in" || x.dir === "out")).map((x) => ({ id: x.id, name: cleanName(x.name), size: Number(x.size) || 0, type: FILE_TYPES[extOf(x.name)], dir: x.dir, at: Number(x.at) || 0, ...(GLOOPY_CHAT_ID.test(String(x.chat || "")) ? { chat: x.chat } : {}) })).slice(0, FILES_MAX);
/** The list changed as it is at that moment (two files at once, from two windows or from Mate and the person, both stay on it. 2026-12-25). */
const changeFiles = (bucket, uid, fn) => updateJson(bucket, listKey(uid), (l) => fn(cleanList(l)), { fallback: [], tries: 12 });

/**
 * A FILE KEPT (the owner's attachment, "in", or one Gloopy sent, "out"): its name checked, its size within its limit;
 * the oldest go past FILES_MAX or FILES_TOTAL_MAX. Answers it, or { error } in the owner's words.
 */
export async function keepFile(bucket, uid, { name, bytes, dir, max: most = 0, chat = "" }, now = Date.now()) {
  const n = cleanName(name);
  if (!n) return { error: "That kind of file can't be attached: documents, spreadsheets, slides, PDFs, text and data files, pictures, sound, video and zip files can." };
  const size = bytes ? bytes.byteLength : 0;
  const max = most || (dir === "out" ? FILE_OUT_MAX : FILE_IN_MAX); // (`max`: a picture or video it created, gloopy-media.mjs.)
  if (!size) return { error: "That file is empty." };
  if (size > max) return { error: "That file is over " + max / 1048576 + " MB." };
  const item = { id: "f" + crypto.randomUUID().replace(/-/g, "").slice(0, 12), name: n, size, type: FILE_TYPES[extOf(n)], dir: dir === "out" ? "out" : "in", at: now, ...(GLOOPY_CHAT_ID.test(String(chat || "")) ? { chat } : {}) }; // (`chat`: the Mate whose chat it is in, for Storage; none on those from before 2026-12-28.)
  await bucket.put(fileKey(uid, item.id), bytes, { httpMetadata: { contentType: item.type }, customMetadata: { name: n } });
  let list = [], drop = [];
  await changeFiles(bucket, uid, (was) => {
    list = [item, ...was]; drop = [];
    while (list.length > FILES_MAX || list.reduce((a, x) => a + x.size, 0) > FILES_TOTAL_MAX) drop.push(list.pop());
    return list;
  });
  for (const x of drop) if (x.id !== item.id && typeof bucket.delete === "function") await bucket.delete(fileKey(uid, x.id));
  return list.some((x) => x.id === item.id) ? item : { error: "That file is too big to keep." };
}

/** A file taken away. */
export async function removeFile(bucket, uid, id) {
  const { wrote } = await changeFiles(bucket, uid, (list) => (list.some((x) => x.id === id) ? list.filter((x) => x.id !== id) : undefined));
  if (!wrote) return false;
  if (typeof bucket.delete === "function") await bucket.delete(fileKey(uid, id));
  return true;
}

/** One file's bytes and record, or null. */
export async function fileOf(bucket, uid, id) {
  if (!FILE_ID.test(String(id || ""))) return null;
  const item = (await readFiles(bucket, uid)).find((x) => x.id === id);
  if (!item) return null;
  const o = await bucket.get(fileKey(uid, id));
  return o ? { item, body: o.body !== undefined ? o.body : await o.arrayBuffer() } : null;
}

/** The list as Mate (whose `files list` gives them all, its instructions the first 30) and the page's Files are given it. (Only 30 until 2026-12-25: the others could not be opened or deleted.) */
export const filesForTurn = (list) => list.map((x) => ({ id: x.id, name: x.name, size: x.size, dir: x.dir, at: x.at }));

/**
 * A FILE, DOWNLOADED (by the owner, signed in): always saved, never opened in the page, as its own name. Answers a
 * Response.
 */
export function fileDownload(item, body) {
  const ascii = item.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(body, { status: 200, headers: { "content-type": "application/octet-stream", "content-disposition": "attachment; filename=\"" + ascii + "\"; filename*=UTF-8''" + encodeURIComponent(item.name), "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'", "cache-control": "private, no-store" } });
}

/** A file's size in words: "1.2 MB", "40 KB". */
export const sizeWords = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

// A PREVIEW IN THE CHAT (the audit, owner 2026-11-10: "do all of that"; Grok Bot's file cards open PDFs and pictures): a
// PDF or a picture, shown in the page's own viewer by a plain visit from its frame or picture (no sign-in header), at a
// signed address that says whose file it is, for VIEW_PASS_MS (as Gloopy's pages are). Only these kinds, served as
// their own type and never sniffed, so a file is never opened as a page of this site; anything else is downloaded.
export const PREVIEW_TYPES = Object.freeze({ pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", mp4: "video/mp4" });
export const VIEW_PASS_MS = 10 * 60 * 1000, VIDEO_PASS_MS = 6 * 60 * 60 * 1000;
const enc = new TextEncoder();
const b64url = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
async function viewPass(env, uid, id, until) {
  const raw = String((env && env.CODER_TOKEN_KEY) || "");
  if (raw.length < 32 || (await placeShut(env, uid))) return "";
  const k = await crypto.subtle.importKey("raw", enc.encode("coder-file-view-v1|" + raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode("view:" + uid + ":" + id + ":" + until)));
}
/** Whether a file can be shown in the chat (a PDF or a picture). */
export const canPreview = (name) => !!PREVIEW_TYPES[extOf(name)];
/** The address that shows one of the owner's files, for the next VIEW_PASS_MS (the page asks for it with their sign-in); "" when it can't be shown. */
export async function fileViewAddress(env, uid, item, now = Date.now()) {
  if (!item || !canPreview(item.name)) return "";
  const until = now + (extOf(item.name) === "mp4" ? VIDEO_PASS_MS : VIEW_PASS_MS); // (A video is watched for longer than a picture is loaded.)
  const t = await viewPass(env, uid, item.id, until);
  return t ? "/api/coder/gloopy-view/" + encodeURIComponent(uid) + "/" + item.id + "?e=" + until + "&t=" + t : "";
}
/** A FILE, SHOWN (a plain visit with its signed address): a PDF or a picture as its own type, inline; anything wrong is "not found". */
export async function serveFileView(env, bucket, uid, id, url, now = Date.now(), { range = "" } = {}) {
  const nope = () => new Response("This file could not be shown. Open it again from Mate's chat.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  const until = Number(url.searchParams.get("e"));
  const given = String(url.searchParams.get("t") || "");
  if (!FILE_ID.test(String(id || "")) || !/^[\w-]{1,80}$/.test(String(uid || "")) || !Number.isFinite(until) || until < now || until > now + VIDEO_PASS_MS + 60_000 || !given) return nope();
  const want = await viewPass(env, uid, id, until);
  if (!want || want.length !== given.length) return nope();
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  if (diff) return nope();
  // A VIDEO IN PARTS (2026-12-25): its player asks for the piece it plays (Safari plays nothing without), and jumps by it.
  const item = (await readFiles(bucket, uid)).find((x) => x.id === id);
  if (item && extOf(item.name) === "mp4") {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range || "").trim()), size = item.size, head = { "content-type": "video/mp4", "accept-ranges": "bytes", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, max-age=3600", "content-security-policy": "default-src 'none'; media-src 'self'" };
    let from = 0, to = size - 1;
    if (m && (m[1] || m[2])) { from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])); to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; if (from > to) return new Response(null, { status: 416, headers: { ...head, "content-range": "bytes */" + size } }); }
    const part = !!m && !!(m[1] || m[2]), o = await bucket.get(fileKey(uid, id), part ? { range: { offset: from, length: to - from + 1 } } : undefined);
    if (!o) return nope();
    return new Response(o.body !== undefined ? o.body : await o.arrayBuffer(), { status: part ? 206 : 200, headers: { ...head, "content-length": String(to - from + 1), ...(part ? { "content-range": "bytes " + from + "-" + to + "/" + size } : {}) } });
  }
  const f = await fileOf(bucket, uid, id);
  const type = f ? PREVIEW_TYPES[extOf(f.item.name)] : "";
  if (!f || !type) return nope();
  const ascii = f.item.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(f.body, { status: 200, headers: { "content-type": type, "content-disposition": "inline; filename=\"" + ascii + "\"", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, no-store",
    // A picture's own rules (it can load nothing); a PDF's are its viewer's (a sandbox would stop the viewer).
    ...(type.startsWith("image/") ? { "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" } : {}) } });
}
