// MATES' STORAGE (2026-12-28): everything kept for one account's Mates, in one list, newest first, and how full their cloud computer is.
//
//   GET  …/storage?kind=&q=&after=  { items, next, space, chats, computer }
//   GET  …/storage?look=1           the computer asked how full it is and what is in its work folder, only if it is on, and both remembered
//   GET  …/storage/file?id=c:…      one file of the computer's, to save (pressed for by the person: this may start the computer)
//   POST …/storage { remove: id }   one of them deleted
//
// WHAT IS LISTED: the files in chats (gloopy-files.mjs: attached, handed over, made pictures and videos), the pages their Mates made (mate-pages.mjs),
// and the files in the Mates' shared work folder on the cloud computer. A list of the page never wakes the computer: it reads what was
// remembered. ONLY WHAT IS KNOWN IS SAID: no size without a reading, and every reading has its time. All of it is read from the signed-in
// account's own folder, and the computer asked is that account's own (host-cloud.mjs signs the account's id with each request).
import { readFiles, removeFile, fileViewAddress, extOf, FILES_TOTAL_MAX, FILES_MAX, FILE_ID } from "./gloopy-files.mjs";
import { PAGE_ID } from "./gloopy-pages.mjs";
import { matePages } from "./mate-pages.mjs";
import { deletePage, pageLinkUrl } from "./coder-artifacts.mjs";

export const STORAGE_PAGE = 60, GB = 1024 ** 3;
const PICTURES = new Set(["png", "jpg", "jpeg", "gif", "webp", "heic", "svg", "bmp", "tif", "tiff", "avif"]), VIDEOS = new Set(["mp4", "mov", "webm", "avi", "mkv", "m4v"]);
export const KINDS = Object.freeze(["all", "pictures", "documents", "videos", "pages"]);
export const kindOf = (name) => { const e = extOf(name); return PICTURES.has(e) ? "pictures" : VIDEOS.has(e) ? "videos" : "documents"; };
const spaceKey = (uid) => ["coder", uid, "gloopy", "space.json"].join("/"), filesKey = (uid) => ["coder", uid, "gloopy", "computer-files.json"].join("/");
const read = async (bucket, key) => { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } };
const put = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
const num = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** The last reading, or null: { used, total, at } in bytes. */
export async function readSpace(bucket, uid) { const s = await read(bucket, spaceKey(uid)); return s && num(s.used) && num(s.total) && s.total > 0 && num(s.at) ? { used: Math.min(s.used, s.total), total: s.total, at: s.at } : null; }
/** The computer's files as last listed: { at, files: [[path, size, changed]], cut }. */
async function readComputer(bucket, uid) { const c = await read(bucket, filesKey(uid)); return c && Array.isArray(c.files) ? { at: num(c.at) ? c.at : 0, cut: c.cut === true, files: c.files.filter((f) => Array.isArray(f) && typeof f[0] === "string" && num(f[1]) && num(f[2])) } : { at: 0, cut: false, files: [] }; }

/**
 * THE READING TO KEEP. `host`: what the host program says of this computer ({ state, space: { diskGb, usedGb? } }; an older one says no
 * space, so nothing is known). `inside`: what the computer itself counted while on, the better of the two: the host sees only how big the
 * disk has grown, which stays after a delete. Its total must be the disk's own; anything else is some other disk and is not used.
 */
export function spaceFrom(host, inside, now) {
  const s = host && host.space, total = s && num(s.diskGb) && s.diskGb > 0 ? s.diskGb * GB : 0;
  if (!total) return null;
  if (inside && num(inside.used) && num(inside.total) && inside.total <= total * 1.01 && inside.total >= total * 0.85 && inside.used <= inside.total) return { used: Math.round(inside.used), total, at: now, inside: true };
  return num(s.usedGb) ? { used: Math.round(Math.min(s.usedGb, s.diskGb) * GB), total, at: now } : null;
}

async function look({ bucket, uid, gcloud, post }, now) {
  if (!gcloud) return { ok: true, space: null, changed: false };
  const host = await gcloud.status(uid).catch(() => null), was = await read(bucket, spaceKey(uid));
  let inside = null, changed = false;
  if (host && host.state === "awake") {
    const r = await post("/files", { project: "gloopy-main", op: "stored" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r && r.ok === true && Array.isArray(r.stored)) {
      inside = r.disk || null;
      const old = await readComputer(bucket, uid), files = r.stored.filter((f) => Array.isArray(f) && typeof f[0] === "string" && num(f[1]) && num(f[2])).slice(0, 3000);
      if (!old.at || JSON.stringify(old.files) !== JSON.stringify(files) || old.cut !== (r.cut === true)) { await put(bucket, filesKey(uid), { at: now, files, cut: r.cut === true }); changed = true; }
    }
  } else if (host && host.state === "none") { const old = await readComputer(bucket, uid); if (old.files.length) { await put(bucket, filesKey(uid), { at: now, files: [], cut: false }); changed = true; } }
  const next = spaceFrom(host, inside, now);
  // (A count made by the computer itself is kept over the host's rougher one, but not once the computer is gone.)
  if (next && (next.inside || !(was && was.inside) || host.state === "none")) await put(bucket, spaceKey(uid), next);
  return { ok: true, space: await readSpace(bucket, uid), changed };
}

/** Everything, newest first, without the addresses that show them. */
async function everything(bucket, uid) {
  const [files, pages, pc] = await Promise.all([readFiles(bucket, uid), matePages(bucket, uid), readComputer(bucket, uid)]);
  // (An attached file is copied to the computer's files/ folder when a Mate reads it: the same file, listed once.)
  const had = new Set(files.map((f) => f.name + "|" + f.size));
  const items = [
    ...files.map((f) => ({ id: f.id, name: f.name, size: f.size, at: f.at, kind: kindOf(f.name), ...(f.chat ? { chat: f.chat } : {}) })),
    ...pages.map((p) => ({ id: p.id, name: p.title, size: p.size, at: p.updated || p.at, kind: "pages", chat: p.mate, ...(p.link ? { link: p.link } : {}), ...(p.pinned === true ? { pinned: true } : {}) })),
    ...pc.files.map(([p, size, at]) => ({ id: "c:" + p, name: p.split("/").pop(), size, at, kind: kindOf(p), on: "computer" })).filter((f) => !had.has(f.name + "|" + f.size)),
  ].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
  const used = files.reduce((n, f) => n + f.size, 0);
  return { items, computer: { at: pc.at, cut: pc.cut }, chats: { used, max: FILES_TOTAL_MAX, near: used >= FILES_TOTAL_MAX * 0.9 || files.length >= FILES_MAX * 0.9 } };
}

/** The route. `g`: as gloopyFiles has it, with gcloud (or null) and post (to the account's own computer). */
export async function mateStorage(g, { json, now = Date.now() }) {
  const { request, env, bucket, uid, url, gcloud } = g, sub = url.pathname.split("/").filter(Boolean)[5] || "", q = url.searchParams;
  if (request.method === "GET" && sub === "file") {
    const id = String(q.get("id") || ""); if (!id.startsWith("c:") || !gcloud) return json({ error: "That file is not there any more." }, 404);
    const r = await g.post("/files", { project: "gloopy-main", op: "bytes", file: id.slice(2) }).catch(() => null);
    if (r && r.ok && /octet-stream/.test(r.headers.get("content-type") || "")) return new Response(r.body, { headers: { "content-type": "application/octet-stream", "content-disposition": "attachment", "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'", "cache-control": "private, no-store" } });
    return refused(json, r && (await r.json().catch(() => null)));
  }
  if (sub) return json({ error: "not found" }, 404);
  if (request.method === "GET" && q.get("look")) return json(await look(g, now));
  if (request.method === "GET") {
    const kind = KINDS.includes(q.get("kind")) ? q.get("kind") : "all", find = String(q.get("q") || "").trim().toLowerCase().slice(0, 100), after = Math.max(0, Math.min(100000, Math.floor(Number(q.get("after")) || 0)));
    const [all, space] = await Promise.all([everything(bucket, uid), readSpace(bucket, uid)]);
    const l = all.items.filter((x) => (kind === "all" || x.kind === kind) && (!find || x.name.toLowerCase().includes(find)));
    // (Pinned pages first, in the list of pages alone: "All" stays newest first.)
    if (kind === "pages") l.sort((a, b) => (b.pinned === true) - (a.pinned === true));
    const items = await Promise.all(l.slice(after, after + STORAGE_PAGE).map(async (x) => { if (x.link) return { ...x, link: pageLinkUrl(env, x.link) }; const view = x.on || x.kind === "pages" ? "" : await fileViewAddress(env, uid, x, now); return view ? { ...x, view } : x; }));
    return json({ ok: true, items, next: l.length > after + STORAGE_PAGE ? after + STORAGE_PAGE : 0, space, chats: all.chats, computer: all.computer });
  }
  if (request.method !== "POST") return json({ error: "Storage has no " + request.method }, 400);
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  const id = typeof b.remove === "string" ? b.remove : "", gone = () => json({ error: "That file is not there any more." }, 404);
  if (FILE_ID.test(id)) { if (!(await removeFile(bucket, uid, id))) return gone(); }
  else if (PAGE_ID.test(id)) { const p = (await matePages(bucket, uid)).find((x) => x.id === id); if (!p) return gone(); await deletePage(bucket, uid, p); }
  else if (id.startsWith("c:") && gcloud) {
    const file = id.slice(2), r = await g.post("/files", { project: "gloopy-main", op: "remove", file }).then((x) => x.json()).catch(() => null);
    if (!r || (r.ok !== true && r.gone !== true)) return refused(json, r);
    const pc = await readComputer(bucket, uid); await put(bucket, filesKey(uid), { ...pc, files: pc.files.filter((f) => f[0] !== file) });
  } else return gone();
  return json({ ok: true, chats: (await everything(bucket, uid)).chats, space: await readSpace(bucket, uid) });
}
/** Why the computer did not do it, in the person's words. */
function refused(json, d) {
  if (d && d.waiting === true) return json({ error: "Your Mates’ computer can’t be reached right now." }, 503);
  if (d && d.why === "unknown look") return json({ error: "Your Mates’ computer needs its update for this. It gets it the next time it starts." }, 409);
  return d && typeof d.why === "string" ? json({ error: d.why }, 409) : json({ error: "Your Mates’ computer did not answer. Try again." }, 502);
}
