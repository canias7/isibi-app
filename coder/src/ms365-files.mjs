// ONEDRIVE (2026-12-31): files found, read, saved, moved and shared, all by their path, so a card says which file it is about. Needs Files.ReadWrite.All
// (Files.ReadWrite would do for their own files and, for a personal account, for shared ones; a work account's shared ones need this one).
//
// THEIR OWN ONEDRIVE, AND WHAT OTHERS SHARED WITH THEM (2027-01-01): a shared file is named by the link it was shared with, or as a search gives it
// (its name, then whose OneDrive and which file; the name is checked). It can be read and changed if its owner allows that; moving, deleting and sharing it
// stay with the owner. Nothing is deleted for good: "delete" is the recycle bin. SharePoint's libraries are not here.
// (Microsoft's own list "shared with me" gives nothing since November 2026, for no kind of account: its page says so.)
// A FILE IS REPLACED ONLY AS IT WAS SEEN: with the mark of its version (its eTag), so somebody else's change meanwhile is not lost. Everything is saved through
// an upload session, whatever its size: that is where Graph takes that mark, and where it refuses to write over a file that is there already.
// WORD, POWERPOINT AND OTHER FILES are not changed here: they go to the computer as they are (read_file as "file"), are changed there, and come back
// through start_upload, which gives an address of Microsoft's for that one file.
import { Say, cutText } from "./own-words.mjs";
import { part, quoted, bytesUpTo } from "./ms365-graph.mjs";
import { officeText } from "./ms365-office.mjs";
import { decodeText } from "./mate-skill-read.mjs";
import { zoneOf, said, msOf, dayOf } from "./ms365-time.mjs";

const OPEN_MAX = 20_000_000, OUT_MAX = 10_000_000, PICTURE_MAX = 5_000_000, TEXT_MAX = 2_000_000, PIECE = 32 * 320 * 1024, LIST_MAX = 500;
export const mb = (n) => (!(n >= 0) ? "unknown size" : n < 1000 ? n + " bytes" : n < 1_000_000 ? Math.round(n / 1000) + " KB" : (Math.round(n / 100_000) / 10).toLocaleString("en-US") + " MB");
export function b64of(b) { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
const extOf = (n) => (/\.([a-z0-9]{1,12})$/i.exec(String(n)) || ["", ""])[1].toLowerCase();
const PICTURES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" }, NOT_TEXT = /^(?:pdf|zip|7z|rar|gz|tar|exe|dmg|iso|mp3|m4a|wav|ogg|flac|mp4|mov|avi|mkv|heic|heif|tiff?|bmp|ico|psd|ai|doc|xls|ppt|xlsb|odt|ods|odp|pages|numbers|key|one|onetoc2|msg|pst|sqlite|db|bin|ttf|otf|woff2?)$/;
export const OFFICE = /^(?:docx|docm|dotx|pptx|pptm|ppsx|potx|xlsx|xlsm|xltx)$/;

// ── WHERE THINGS ARE ──
/** "/Invoices/March.pdf" from however it was written, as its parts. */
export function pathParts(path) {
  const p = String(path || "").trim().replace(/\\/g, "/").split("/").map((x) => x.trim()).filter((x) => x && x !== ".");
  if (p.some((x) => x === ".." || /[:*?"<>|]/.test(x) || x.length > 255)) throw new Say("Not done: “" + String(path).slice(0, 100) + "” isn’t a path in OneDrive. It is like /Invoices/March.pdf.");
  return p;
}
const shown = (p) => "/" + p.join("/");
const at = (p) => (p.length ? "/me/drive/root:/" + p.map(part).join("/") : "/me/drive/root");
/** What is at a path as Graph says it, or null when nothing is. */
async function itemAt(g, p) { const r = await g.get(at(p), null, { soft: [404] }); return r && r.status === 404 ? null : r; }
const mine = (id) => "/me/drive/items/" + part(id), fileOut = (x, p, at = mine(x.id)) => ({ id: x.id, at, shared: false, name: x.name, path: shown(p), size: Number(x.size) || 0, eTag: x.eTag || "", folder: !!x.folder || (!!x.package && !x.file), count: (x.folder && x.folder.childCount) || 0, type: (x.file && x.file.mimeType) || "", download: x["@microsoft.graph.downloadUrl"] || "", changed: x.lastModifiedDateTime || "", root: !!x.root });
const SHARED = /^shared:/i, b64url = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
/** A shared file as the tools name it: its name first, so a card says it. */
const sharedName = (x, drive, id) => "shared:" + x.name + "|" + drive + "|" + id;
/** An item of somebody else's that stands in their own OneDrive ("Add shortcut to My files"): how the tools name it, "" for any other. Its own id there opens nothing. */
const linked = (x) => { const o = x && x.remoteItem, d = o && (o.parentReference || {}).driveId; return d && o.id ? sharedName({ name: o.name || x.name }, d, o.id) : ""; };
/** Somebody else's file, by its link or as a search gave it. (Opening a link here is what opening it in the browser is: it is accepted for this account.) */
async function sharedAt(g, path) {
  let x, drive, id; if (SHARED.test(path)) { const [name, d, i, more] = String(path).trim().slice(7).split("|"); if (!i || more !== undefined) throw new Say("Not done: a shared file is its link, or exactly what the search gave."); x = await g.get("/drives/" + part(d) + "/items/" + part(i), null, { soft: [404, 403] }); if (x.status) throw new Say("“" + name + "” can’t be opened any more: it isn’t there, or isn’t shared with them now."); if (x.name !== name) throw new Say("Not done: that file is called “" + x.name + "”, not “" + name + "”. Look for it again."); drive = d; id = i; }
  else {
    let u; try { u = new URL(String(path).trim()); } catch { u = null; } if (!u || u.protocol !== "https:" || u.username) throw new Say("Not done: that isn’t a link to a file."); x = await g.get("/shares/u!" + b64url(u.href) + "/driveItem", null, { headers: { prefer: "redeemSharingLink" }, soft: [400, 403, 404] }); if (x.status) throw new Say("That link doesn’t open a file for this account. It may be for other people only, be over, or not be a OneDrive link."); drive = (x.parentReference || {}).driveId || ""; id = x.id; if (!drive) throw new Say("Microsoft didn’t say where that file is. Ask for another link to it.");
    // (Their own file by its link is their own file.)
    const d = await g.get("/me/drive", { $select: "id,driveType" }); if (String(d.id).toLowerCase() === String(drive).toLowerCase()) return fileAt(g, await pathOf(g, x));
  }
  return { ...fileOut(x, [], "/drives/" + part(drive) + "/items/" + part(id)), path: x.name, ref: sharedName(x, drive, id), shared: true, kind: String((x.parentReference || {}).driveType || "").toLowerCase(), root: false };
}
/** What is at this path, or shared with them: { id, at (its address at Graph), name, path, size, eTag, folder, type, download, shared }. A Say when nothing is. */
export async function fileAt(g, path) {
  if (isShared(path)) return sharedAt(g, path); const p = pathParts(path), x = await itemAt(g, p); if (linked(x)) return sharedAt(g, linked(x));
  // (Microsoft finds nothing by a path that goes through such a shortcut.)
  if (!x) { const top = p.length > 1 ? await itemAt(g, p.slice(0, 1)) : null; throw new Say(linked(top) ? "“/" + p[0] + "” is somebody else’s folder, so what is in it can’t be opened by this path. List “/" + p[0] + "” with list_files, and use what that gives." : "There is no “" + shown(p) + "” in their OneDrive. Look for it first."); }
  return fileOut(x, p);
}
/** A file of their own OneDrive by its path, for a connector that only takes one along (Outlook, with Files.Read): null when nothing is there. No link and nothing others shared: Microsoft opens those with Files.ReadWrite at least. */
export async function ownFile(g, path) { const p = pathParts(path), x = await itemAt(g, p); if (linked(x)) throw new Say("that is somebody else’s file, kept there as a shortcut, and Microsoft gives Outlook only their own. Put a link to it in the words instead."); return x && fileOut(x, p); }
export const isShared = (path) => SHARED.test(path) || /^https?:\/\//i.test(String(path).trim());
/** For what stays with a file's owner. */
const own = (f, what) => { if (f.shared) throw new Say("Not done: “" + f.name + "” is somebody else’s file, so " + what + " stays with them. Read and change it here, or keep a copy in their own OneDrive."); return f; };
/** A file's bytes. */
export async function fileBytes(g, f, max) {
  if (f.size > max) throw new Say("“" + f.path + "” is " + mb(f.size) + ", too big for this (at most " + mb(max) + ").");
  let from = f.download; if (!from) { const r = await g.get(f.at + "/content", null, { as: "res" }); from = r.headers.get("location") || ""; if (!from) return new Uint8Array(await r.arrayBuffer()); }
  const b = await g.file(from, max); if (!b) throw new Say("“" + f.path + "” is too big for this (at most " + mb(max) + ")."); return b;
}
/** Whether their OneDrive is a work or school one: Microsoft keeps some things for those (Excel's own functions, links for the company only). */
export async function isWork(g, f = null) { if (f && f.kind) return f.kind !== "personal"; const d = await g.get("/me/drive", { $select: "driveType" }); return String((d && d.driveType) || "").toLowerCase() !== "personal"; }
/** How the tools name what a search gave: its path, or as a shared file when it is in somebody else's OneDrive. */
export const placed = async (g, x) => linked(x) || pathOf(g, x);
/** Its path from what a search gives, which for a work account leaves it out: then asked for. */
async function pathOf(g, x) {
  let ref = x.parentReference || {}; if (!ref.path) ref = (await g.get("/me/drive/items/" + part(x.id), { $select: "id,name,parentReference" })).parentReference || {};
  const raw = String(ref.path || ""), i = raw.indexOf("root:"); let dir = i < 0 ? "" : raw.slice(i + 5); try { dir = decodeURIComponent(dir); } catch { /* as it is */ } return dir.replace(/\/+$/, "") + "/" + x.name;
}

// ── A FILE, SHOWN ──
/** A file's words, a picture, or the file itself for the computer. `how`: what is said beside a file, `same`: what its rest is asked for with (cutText). */
export async function showFile(name, b, { type = "", from = 0, as = "", how = "", same = "" } = {}) {
  const e = extOf(name), whole = () => ({ text: "“" + name + "” (" + mb(b.length) + ") is given as a file. " + how, content: [{ type: "resource", resource: { uri: "file:///" + part(name), mimeType: type || PICTURES[e] || "application/octet-stream", blob: b64of(b) } }] });
  if (as === "file") return whole();
  const text = OFFICE.test(e) ? await officeText(name, b) : PICTURES[e] || NOT_TEXT.test(e) || b.length > TEXT_MAX * 4 ? null : plain(b);
  if (text !== null) return "“" + name + "”:\n\n" + cutText(text, from, same);
  if (PICTURES[e] && b.length <= PICTURE_MAX) return { text: "“" + name + "” (" + mb(b.length) + "):", content: [{ type: "image", mimeType: PICTURES[e], data: b64of(b) }] };
  return whole();
}
// (A file that is no text has characters in it that no text has.)
// eslint-disable-next-line no-control-regex
const ODD = /[\u0000-\u0008\u000e-\u001a\u001c-\u001f]/g;
const plain = (b) => { const t = decodeText(b); return t === null || (t.slice(0, 4000).match(ODD) || []).length > 2 ? null : t; };

// ── SAVED ──
/** Where a file can be saved: { p, old, name }: its path, what is there now, and how it is said. Its folder has to be there. Somebody else's file is only replaced. */
export async function placeFor(g, path, replace) {
  if (SHARED.test(path) || /^https?:\/\//i.test(String(path).trim())) { const f = await sharedAt(g, path); if (!f.shared) return placeFor(g, f.path, replace); if (f.folder) throw new Say("Not done: “" + f.name + "” is a shared folder. New files go in their own OneDrive."); if (!replace) throw new Say("Not done: “" + f.name + "” is already there. To replace it say so, with \"replace\": true."); return { p: null, old: f, name: f.name }; }
  const p = pathParts(path); if (!p.length) throw new Say("Not done: say the file’s name too, like /Notes/Plan.txt.");
  const old = await itemAt(g, p); if (linked(old)) return placeFor(g, linked(old), replace); if (old && (old.folder || old.package)) throw new Say("Not done: “" + shown(p) + "” is a folder.");
  if (old && !replace) throw new Say("Not done: “" + shown(p) + "” is already there. To replace it say so, with \"replace\": true, or give another name.");
  if (!old && p.length > 1) { const dir = await itemAt(g, p.slice(0, -1)); if (linked(dir)) throw new Say("Not done: “" + shown(p.slice(0, -1)) + "” is a shared folder. New files go in their own OneDrive."); if (!dir || !(dir.folder || dir.package)) throw new Say("Not done: there is no folder “" + shown(p.slice(0, -1)) + "”. Make it first, or choose another place."); }
  return { p, old, name: shown(p) };
}
const atOf = (old) => old.at || mine(old.id);
/** An upload begun: Microsoft's address for it. With `old`, only while the file is still the one that was seen. */
const begin = (g, p, old) => g.post(old ? atOf(old) + "/createUploadSession" : at(p) + ":/createUploadSession", { item: { "@microsoft.graph.conflictBehavior": old ? "replace" : "fail" } }, old && old.eTag ? { headers: { "if-match": old.eTag } } : {});
/** Bytes saved at a path, new or in the place of `old`. → what Graph says it is now. */
export async function saveBytes(g, p, old, b) {
  // (Nothing to send: a session takes no empty file.)
  if (!b.length) return g.ask("PUT", old ? atOf(old) + "/content" : at(p) + ":/content", { body: b, headers: { "content-type": "application/octet-stream", ...(old && old.eTag ? { "if-match": old.eTag } : {}) } });
  const s = await begin(g, p, old); let r = null;
  try { for (let i = 0; i < b.length; i += PIECE) r = await g.send(s.uploadUrl, b.subarray(i, i + PIECE), i, b.length); } catch (e) { await g.forget(s.uploadUrl); throw e; }
  return (r && r.body) || {};
}

// ── THE TOOLS' WORK ──
/** What is looked for, without the signs no name in OneDrive can have: a "/" in the address of a search leads elsewhere. */
export const sought = (s) => { const t = String(s).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim(); if (!t) throw new Say("Not done: say a word that is in its name or in it. What is in a folder: list_files."); return t; };
async function search(g, a) {
  if (a.shared) return findShared(g, a); const tz = zoneOf(a.time_zone, "UTC"), r = await g.list("/me/drive/root/search(q=" + part(quoted(sought(a.query))) + ")", { $top: Math.min(200, a.count || 25), $select: "id,name,size,file,folder,package,lastModifiedDateTime,parentReference,remoteItem" }, a.count || 25);
  if (!r.items.length) return "Nothing found in their OneDrive for “" + a.query + "”. Files others shared with them are looked for with \"shared\": true."; const paths = []; for (const x of r.items) paths.push(await placed(g, x));
  return r.items.length + " found" + (r.more ? " (there are more: say it more closely)" : "") + ". Times are in " + tz + ".\n" + r.items.map((x, i) => line(seen(x), paths[i], tz)).join("\n");
}
/** One of somebody else's with what its own OneDrive says of it, as far as that is given. */
const seen = (x) => (x.remoteItem ? { ...x, ...x.remoteItem, name: x.remoteItem.name || x.name } : x);
export const line = (x, path, tz) => "- " + path + (x.folder ? (SHARED.test(path) ? "" : "/") + " (a folder" + (x.folder.childCount >= 0 ? ", " + x.folder.childCount + " inside" : "") + ")" : x.package && !x.file ? " (a notebook)" : " (" + mb(x.size) + (x.lastModifiedDateTime ? ", changed " + said(msOf(x.lastModifiedDateTime), tz) : "") + ")");
async function list(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), f = await fileAt(g, a.folder || "/"); if (!f.folder && !f.root) throw new Say("“" + f.path + "” is a file, not a folder.");
  const r = await g.list(f.at + "/children", { $top: 200, $select: "id,name,size,file,folder,package,lastModifiedDateTime,remoteItem" }, LIST_MAX), base = f.path === "/" ? "" : f.path, drive = f.shared ? f.ref.split("|")[1] : "";
  const isDir = (x) => !!seen(x).folder; r.items.sort((x, y) => isDir(y) - isDir(x) || String(x.name).localeCompare(String(y.name)));
  return !r.items.length ? "“" + f.path + "” is empty." : r.items.length + " in “" + f.path + "”" + (r.more ? " (the first " + LIST_MAX + "; for others use search_files)" : "") + ". Times are in " + tz + ".\n" + r.items.map((x) => line(seen(x), linked(x) || (drive ? sharedName(x, drive, x.id) : base + "/" + x.name), tz)).join("\n");
}
async function read(g, a) {
  const f = await fileAt(g, a.path); if (f.folder || f.root) throw new Say("“" + f.path + "” is a folder. See what is in it with list_files.");
  const how = "Change it on the computer, then save it back with start_upload and \"replace\": true.";
  if (f.size > OPEN_MAX || (a.as === "file" && f.size > OUT_MAX)) { const url = f.download; if (!url) throw new Say("“" + f.path + "” is " + mb(f.size) + ", too big to be given here."); return "“" + f.path + "” is " + mb(f.size) + ", too big to be given here. It can be fetched to the computer from this address for about an hour (it opens this one file, so don’t pass it on):\n" + url + "\n" + how; }
  const r = await showFile(f.name, await fileBytes(g, f, OPEN_MAX), { type: f.type, from: a.from_character || 0, as: a.as || "", how });
  if (typeof r !== "string" && r.content[0].type === "resource" && f.size > OUT_MAX) { if (!f.download) throw new Say("“" + f.path + "” is too big to be given here."); return "“" + f.path + "” is " + mb(f.size) + ". It can be fetched to the computer from this address for about an hour (it opens this one file, so don’t pass it on):\n" + f.download; }
  return r;
}
async function save(g, a) {
  if (typeof a.text !== "string") throw new Say("Not done: say what is in the file, in \"text\".");
  const e = extOf(SHARED.test(a.path) ? String(a.path).split("|")[0] : a.path); if (OFFICE.test(e) || NOT_TEXT.test(e) || PICTURES[e]) throw new Say("Not done: a ." + e + " file isn’t plain text. Make it on the computer and save it with start_upload.");
  const { p, old, name } = await placeFor(g, a.path, a.replace), b = new TextEncoder().encode(a.text); if (old && old.shared && (OFFICE.test(extOf(name)) || NOT_TEXT.test(extOf(name)) || PICTURES[extOf(name)])) throw new Say("Not done: “" + name + "” isn’t a text file.");
  await saveBytes(g, p, old, b); return (old ? "Replaced: " : "Saved: ") + name + " (" + mb(b.length) + ")." + (old ? " The one from before is in OneDrive’s version history." : "");
}
async function upload(g, a) {
  const { p, old, name } = await placeFor(g, a.path, a.replace), s = await begin(g, p, old), n = a.size, url = String(s.uploadUrl || ""); if (!/^https:\/\//.test(url)) throw new Say("Microsoft gave no address for the upload. Try again.");
  const one = n <= 60 * 1024 * 1024 - 1;
  return "Ready for “" + name + "”" + (old ? ", in the place of the one that is there" : "") + ". Nothing is saved until the file is sent to this address, which takes only this one file (don’t pass it on, and send no sign-in with it):\n" + url + "\n\n" +
    (one ? "On the computer, with the file’s own path (on Windows write curl.exe):\ncurl -sS -X PUT -H \"Content-Range: bytes 0-" + (n - 1) + "/" + n + "\" --data-binary @\"<the file>\" \"<the address>\"\n" : "It is over 60 MB, so send it in pieces of 31457280 bytes (the last one is what is left), one after the other, each with a PUT and its own Content-Range: bytes <from>-<to>/" + n + ".\n") +
    "An answer 200 or 201 with the file’s name means it is saved." + (one ? "" : " 202 means the next piece.") + " 416 or 400 means that the size isn’t " + n + " bytes: ask again with the right one. If the address can’t be reached from that computer, the person has to allow its site under Allowed sites.";
}
async function folder(g, a) {
  const p = pathParts(a.path); if (!p.length) throw new Say("Not done: say the folder’s name."); if (await itemAt(g, p)) throw new Say("“" + shown(p) + "” is already there.");
  const up = own(await fileAt(g, shown(p.slice(0, -1))), "making a folder in it"); if (!up.folder && !up.root) throw new Say("Not done: “" + up.path + "” is a file.");
  await g.post("/me/drive/items/" + part(up.id) + "/children", { name: p[p.length - 1], folder: {}, "@microsoft.graph.conflictBehavior": "fail" }); return "Made the folder “" + shown(p) + "”.";
}
async function move(g, a) {
  const f = own(await fileAt(g, a.path), "moving or renaming it"); if (f.root) throw new Say("Not done: that is the whole OneDrive."); if (!a.to_folder && !a.new_name) throw new Say("Not done: say where it goes (\"to_folder\") or its new name (\"new_name\").");
  const name = a.new_name ? pathParts(a.new_name) : null; if (name && name.length !== 1) throw new Say("Not done: \"new_name\" is only a name. For another place use \"to_folder\".");
  const to = a.to_folder ? own(await fileAt(g, a.to_folder), "what goes into it") : null; if (to && !to.folder && !to.root) throw new Say("Not done: “" + to.path + "” is a file, not a folder.");
  // (Microsoft's page for this doesn't say what it does with a file that has that name there already, so it is looked for first. Itself, in other capitals, is no other.)
  const there = [...pathParts(to ? to.path : f.path).slice(0, to ? undefined : -1), name ? name[0] : f.name], other = await itemAt(g, there); if (other && other.id !== f.id) throw new Say("Not done: “" + shown(there) + "” is already there, and nothing is put in its place. Give another name with \"new_name\", or ask the person about the one that is there.");
  await g.patch(f.at, { ...(to ? { parentReference: { id: to.id } } : {}), ...(name ? { name: name[0] } : {}) }, f.eTag ? { headers: { "if-match": f.eTag } } : {});
  const dir = to ? to.path : shown(pathParts(f.path).slice(0, -1)); return "“" + f.path + "” is now “" + (dir === "/" ? "" : dir) + "/" + (name ? name[0] : f.name) + "”.";
}
async function bin(g, a) { const f = own(await fileAt(g, a.path), "deleting it"); if (f.root) throw new Say("Not done: that is the whole OneDrive."); await g.del(f.at, f.eTag ? { headers: { "if-match": f.eTag } } : {}); return "“" + f.path + "”" + (f.folder ? ", with what was in it (" + f.count + "), is" : " is") + " in OneDrive’s recycle bin, where it can be taken back from."; }
async function share(g, a) {
  const f = own(await fileAt(g, a.path), "sharing it"); if (f.root) throw new Say("Not done: that would share the whole OneDrive.");
  if (a.who === "company" && !(await isWork(g))) throw new Say("Not done: links for a company only are for work accounts. Here a link opens for anyone who has it (\"who\": \"anyone\").");
  const r = await g.post(f.at + "/createLink", { type: a.can, scope: a.who === "company" ? "organization" : "anonymous" }).catch((e) => { if (e.status === 403 && a.who === "anyone") throw new Say("Not done: their company doesn’t allow links that open for anyone. A link for people in the company may work (\"who\": \"company\")."); throw e; }), url = r && r.link && r.link.webUrl, end = msOf(r && r.expirationDateTime);
  if (!url) throw new Say("Microsoft gave no link. Look in OneDrive whether it is shared before trying again."); return "“" + f.path + "” can now be " + (a.can === "edit" ? "opened and changed" : "opened") + " by " + (a.who === "company" ? "people in their company" : "anyone") + " with this link:\n" + url + "\nIt works until " + (end > 0 ? dayOf(end, "UTC") + " (when it ends by itself), or until " : "") + "the person stops sharing it in OneDrive.";
}

/** Microsoft's own copy of an Office file as a PDF. */
async function pdf(g, a) {
  const f = await fileAt(g, a.path); if (f.folder || !/^(?:docx?|docm|pptx?|pptm|ppsx?|xlsx?|xlsm|rtf|odt|ods|odp)$/.test(extOf(f.name))) throw new Say("Not done: “" + f.name + "” is no Word, Excel or PowerPoint file."); if (f.shared && !a.save_as) throw new Say("Not done: say where the PDF goes in their own OneDrive (\"save_as\"), because “" + f.name + "” is somebody else’s.");
  const to = a.save_as || f.path.replace(/\.[^./]*$/, "") + ".pdf"; if (extOf(to) !== "pdf" || SHARED.test(to) || /^https?:/i.test(to)) throw new Say("Not done: \"save_as\" is a path that ends in .pdf."); const { p, old, name } = await placeFor(g, to, a.replace);
  const r = await g.get(f.at + "/content", { format: "pdf" }, { as: "res" }).catch((e) => { if ([400, 406, 413, 415, 422].includes(e.status)) throw new Say("Not done: Microsoft didn’t make a PDF of “" + f.name + "”" + (f.size > 2_000_000 ? ". It does that for files up to 2 MB, and this one is " + mb(f.size) : "") + ". Make it on the computer and save it with start_upload."); throw e; }), from = r.headers.get("location"), b = from ? await g.file(from, OPEN_MAX) : await bytesUpTo(r, OPEN_MAX);
  if (!b) throw new Say("Not done: the PDF is too big for this."); if (new TextDecoder("latin1").decode(b.subarray(0, 1024)).indexOf("%PDF-") < 0) throw new Say("Not done: what Microsoft gave is no PDF. Make it on the computer and save it with start_upload."); await saveBytes(g, p, old, b); return "Saved “" + f.path + "” as a PDF: " + name + " (" + mb(b.length) + ").";
}
/** Files in other people's OneDrives that they may open. For a personal account Microsoft only gives them beside their own, in the search of the whole drive
 *  (not in the one of its top folder, which has their own only: Microsoft's page "Search for DriveItems within a drive"). */
export async function findShared(g, a, only = null) {
  const tz = zoneOf(a.time_zone, "UTC"), n = a.count || 25, d = await g.get("/me/drive", { $select: "id,driveType,webUrl" }), out = []; let more = false, host = ""; try { host = new URL(d.webUrl).origin; } catch { host = ""; }
  const add = (x, drive, id) => { if (!drive || !id || (only && !only.test(x.name || "")) || String(drive).toLowerCase() === String(d.id).toLowerCase() || out.some((o) => o.id === id)) return; if (out.length >= n) { more = true; return; } out.push({ id, x, text: sharedName(x, drive, id), by: (((x.shared || {}).owner || (x.createdBy || {})).user || {}).displayName || "" }); };
  if (String(d.driveType).toLowerCase() === "personal") for (const x of (await g.list("/me/drive/search(q=" + part(quoted(sought(a.query))) + ")", { $top: 200 }, 200, { keep: (x) => !!x.remoteItem, seen: 1000 })).items) { const o = x.remoteItem; add(seen(x), (o.parentReference || {}).driveId, o.id); }
  else {
    // (Every OneDrive of a company is under /personal/ of one address; its SharePoint sites are elsewhere, and left out.)
    const words = a.query.replace(/["():<>=\\]/g, " ").trim(); if (!words) throw new Say("Not done: say a word that is in its name or in it."); const r = await g.post("/search/query", { requests: [{ entityTypes: ["driveItem"], query: { queryString: words + (host ? " AND path:\"" + host + "/personal\"" : "") }, from: 0, size: 200 }] });
    const c = ((r.value || [])[0] || {}).hitsContainers || []; for (const h of c.flatMap((y) => y.hits || [])) { const x = h.resource || {}; if (/^https:\/\/[^/]+\/personal\//i.test(x.webUrl || "")) add(x, (x.parentReference || {}).driveId, x.id); } more = more || c.some((y) => y.moreResultsAvailable);
  }
  const ask = "If the one they mean isn’t here, ask for the link it was shared with: every file tool takes that in place of a path."; if (!out.length) return "Nothing that others shared was found for “" + a.query + "”. " + ask;
  return out.length + " found in other people’s OneDrives" + (more ? " (there are more: say it more closely)" : "") + ". Times are in " + tz + ". Give the other tools the whole text between the dash and the bracket.\n" + out.map(({ x, text, by }) => line(x, text, tz).replace(/\)$/, (by ? ", by " + by : "") + ")")).join("\n") + "\n" + ask;
}

// ── THE TOOLS ──
const str = (description, more = {}) => ({ type: "string", description, ...more }), PATH = str("Where it is in OneDrive, like /Invoices/March.pdf. For somebody else's file, the link it was shared with."), OWN_PATH = str("Where it is in the person's own OneDrive, like /Invoices/March.pdf."), TZ = str("The person's time zone, like Europe/Lisbon."), REPLACE = { type: "boolean", description: "true: take the place of a file that is there. Left out, one that is there is never written over." };
export const FILES = [
  { name: "search_files", title: "Search OneDrive", read: true, run: search, description: "Looks in the person's OneDrive for files and folders, by name and by what is in them. With \"shared\", in other people's OneDrives instead. Gives their paths, which the other file tools take.", input: { properties: { query: str("What to look for."), shared: { type: "boolean", description: "true: files and folders other people shared with the person, not their own. For a personal account Microsoft gives only some of them; the link a file was shared with always works." }, count: { type: "integer", minimum: 1, maximum: 100, description: "How many at most (25 when left out)." }, time_zone: TZ }, required: ["query"] } },
  { name: "list_files", title: "List a OneDrive folder", read: true, run: list, description: "What is in a folder of the person's OneDrive, or in one shared with them.", input: { properties: { folder: str("The folder, like /Invoices, or a link to a shared one. Left out: the top."), time_zone: TZ } } },
  { name: "read_file", title: "Read a OneDrive file", read: true, run: read, description: "A file of OneDrive: the words of a Word, PowerPoint, Excel or text file, a picture, or any other file as it is. To change a Word or PowerPoint file, ask for it as \"file\": it is then on the computer, is changed there, and is saved back with start_upload.", input: { properties: { path: PATH, as: str("\"text\" for its words (also when left out), \"file\" for the file itself.", { enum: ["text", "file"] }), from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long file: go on from here." } }, required: ["path"] } },
  { name: "save_file", title: "Save a file in OneDrive", run: save, description: "Saves a text file (like .txt, .md, .csv, .json or .html) in OneDrive. Word, Excel, PowerPoint, PDF and other files: start_upload.", input: { properties: { path: PATH, text: str("The file's whole text.", { maxLength: TEXT_MAX }), replace: REPLACE }, required: ["path"] } },
  { name: "start_upload", title: "Save a file from the computer in OneDrive", run: upload, description: "For a file on your own computer, of any kind, like a Word file you changed. Gives an address to send it to, and how.", input: { properties: { path: PATH, size: { type: "integer", minimum: 1, maximum: 250_000_000_000, description: "The file's size in bytes, exactly." }, replace: REPLACE }, required: ["path", "size"] } },
  { name: "make_pdf", title: "Make a PDF of an Office file", run: pdf, description: "Saves a PDF copy of a Word, Excel or PowerPoint file in OneDrive.", input: { properties: { path: PATH, save_as: str("Where the PDF goes, like /Offers/Plan.pdf. Left out: beside the file."), replace: REPLACE }, required: ["path"] } },
  { name: "create_folder", title: "Make a OneDrive folder", run: folder, description: "Makes a folder in OneDrive.", input: { properties: { path: str("The new folder, like /Invoices/2027.") }, required: ["path"] } },
  { name: "move_file", title: "Move or rename in OneDrive", run: move, description: "Moves a file or a folder of OneDrive to another folder, or gives it another name, or both.", input: { properties: { path: OWN_PATH, to_folder: str("The folder it goes to, like /Archive."), new_name: str("Its new name, like Plan 2027.docx.") }, required: ["path"] } },
  { name: "delete_file", title: "Delete from OneDrive", del: true, run: bin, description: "Moves a file or a folder to OneDrive's recycle bin, where it can be taken back from.", input: { properties: { path: OWN_PATH }, required: ["path"] } },
  { name: "share_file", title: "Share a OneDrive file", run: share, description: "Makes a link to a file or a folder of OneDrive. Whoever it is for can open it without being asked.", input: { properties: { path: OWN_PATH, can: str("What people can do with the link.", { enum: ["view", "edit"] }), who: str("Who it opens for: \"anyone\" who has the link, or only people in their \"company\" (work accounts).", { enum: ["anyone", "company"] }) }, required: ["path", "can", "who"] } },
];
