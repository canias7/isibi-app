// ONEDRIVE (2026-12-31): files found, read, saved, moved and shared, all by their path, so a card says which file it is about. Needs Files.ReadWrite.
//
// ONLY THEIR OWN ONEDRIVE: what others share with them and SharePoint's libraries are not here. Nothing is deleted for good: "delete" is the recycle bin.
// A FILE IS REPLACED ONLY AS IT WAS SEEN: with the mark of its version (its eTag), so somebody else's change meanwhile is not lost. Everything is saved through
// an upload session, whatever its size: that is where Graph takes that mark, and where it refuses to write over a file that is there already.
// WORD, POWERPOINT AND OTHER FILES are not changed here: they go to the computer as they are (read_file as "file"), are changed there, and come back
// through start_upload, which gives an address of Microsoft's for that one file.
import { Say, cutText } from "./own-words.mjs";
import { attachment } from "./ms365-mail.mjs"; // (the two ask each other, only while a tool runs)
import { part, quoted } from "./ms365-graph.mjs";
import { officeText } from "./ms365-office.mjs";
import { decodeText } from "./mate-skill-read.mjs";
import { zoneOf, said, msOf } from "./ms365-time.mjs";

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
const fileOut = (x, p) => ({ id: x.id, name: x.name, path: shown(p), size: Number(x.size) || 0, eTag: x.eTag || "", folder: !!x.folder || (!!x.package && !x.file), count: (x.folder && x.folder.childCount) || 0, type: (x.file && x.file.mimeType) || "", download: x["@microsoft.graph.downloadUrl"] || "", changed: x.lastModifiedDateTime || "", root: !!x.root });
/** What is at this path: { id, name, path, size, eTag, folder, type, download }. A Say when nothing is. */
export async function fileAt(g, path) { const p = pathParts(path), x = await itemAt(g, p); if (!x) throw new Say("There is no “" + shown(p) + "” in their OneDrive. Look for it with search_files or list_files."); return fileOut(x, p); }
/** A file's bytes. */
export async function fileBytes(g, f, max) {
  if (f.size > max) throw new Say("“" + f.path + "” is " + mb(f.size) + ", too big for this (at most " + mb(max) + ").");
  let from = f.download; if (!from) { const r = await g.get("/me/drive/items/" + part(f.id) + "/content", null, { as: "res" }); from = r.headers.get("location") || ""; if (!from) return new Uint8Array(await r.arrayBuffer()); }
  const b = await g.file(from, max); if (!b) throw new Say("“" + f.path + "” is too big for this (at most " + mb(max) + ")."); return b;
}
/** Whether their OneDrive is a work or school one: Microsoft keeps some things for those (Excel's own functions, links for the company only). */
export async function isWork(g) { const d = await g.get("/me/drive", { $select: "driveType" }); return String((d && d.driveType) || "").toLowerCase() !== "personal"; }
/** Its path from what a search gives, which for a work account leaves it out: then asked for. */
async function pathOf(g, x) {
  let ref = x.parentReference || {}; if (!ref.path) ref = (await g.get("/me/drive/items/" + part(x.id), { $select: "id,name,parentReference" })).parentReference || {};
  const raw = String(ref.path || ""), i = raw.indexOf("root:"); let dir = i < 0 ? "" : raw.slice(i + 5); try { dir = decodeURIComponent(dir); } catch { /* as it is */ } return dir.replace(/\/+$/, "") + "/" + x.name;
}

// ── A FILE, SHOWN ──
/** A file's words, a picture, or the file itself for the computer. `how`: what is said beside a file. */
export async function showFile(name, b, { type = "", from = 0, as = "", how = "" } = {}) {
  const e = extOf(name), whole = () => ({ text: "“" + name + "” (" + mb(b.length) + ") is given as a file. " + how, content: [{ type: "resource", resource: { uri: "file:///" + part(name), mimeType: type || PICTURES[e] || "application/octet-stream", blob: b64of(b) } }] });
  if (as === "file") return whole();
  const text = OFFICE.test(e) ? await officeText(name, b) : PICTURES[e] || NOT_TEXT.test(e) || b.length > TEXT_MAX * 4 ? null : plain(b);
  if (text !== null) return "“" + name + "”:\n\n" + cutText(text, from);
  if (PICTURES[e] && b.length <= PICTURE_MAX) return { text: "“" + name + "” (" + mb(b.length) + "):", content: [{ type: "image", mimeType: PICTURES[e], data: b64of(b) }] };
  return whole();
}
// (A file that is no text has characters in it that no text has.)
// eslint-disable-next-line no-control-regex
const ODD = /[\u0000-\u0008\u000e-\u001a\u001c-\u001f]/g;
const plain = (b) => { const t = decodeText(b); return t === null || (t.slice(0, 4000).match(ODD) || []).length > 2 ? null : t; };

// ── SAVED ──
/** Where a file can be saved: { p, old }: its path, and what is there now. Its folder has to be there. */
export async function placeFor(g, path, replace) {
  const p = pathParts(path); if (!p.length) throw new Say("Not done: say the file’s name too, like /Notes/Plan.txt.");
  const old = await itemAt(g, p); if (old && (old.folder || old.package)) throw new Say("Not done: “" + shown(p) + "” is a folder.");
  if (old && !replace) throw new Say("Not done: “" + shown(p) + "” is already there. To replace it say so, with \"replace\": true, or give another name.");
  if (!old && p.length > 1) { const dir = await itemAt(g, p.slice(0, -1)); if (!dir || !(dir.folder || dir.package)) throw new Say("Not done: there is no folder “" + shown(p.slice(0, -1)) + "”. Make it first with create_folder, or choose another place."); }
  return { p, old };
}
/** An upload begun: Microsoft's address for it. With `old`, only while the file is still the one that was seen. */
const begin = (g, p, old) => g.post(old ? "/me/drive/items/" + part(old.id) + "/createUploadSession" : at(p) + ":/createUploadSession", { item: { "@microsoft.graph.conflictBehavior": old ? "replace" : "fail" } }, old && old.eTag ? { headers: { "if-match": old.eTag } } : {});
/** Bytes saved at a path, new or in the place of `old`. → what Graph says it is now. */
export async function saveBytes(g, p, old, b) {
  // (Nothing to send: a session takes no empty file.)
  if (!b.length) return g.ask("PUT", old ? "/me/drive/items/" + part(old.id) + "/content" : at(p) + ":/content", { body: b, headers: { "content-type": "application/octet-stream", ...(old && old.eTag ? { "if-match": old.eTag } : {}) } });
  const s = await begin(g, p, old); let r = null;
  try { for (let i = 0; i < b.length; i += PIECE) r = await g.send(s.uploadUrl, b.subarray(i, i + PIECE), i, b.length); } catch (e) { await g.forget(s.uploadUrl); throw e; }
  return (r && r.body) || {};
}

// ── THE TOOLS' WORK ──
async function search(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), r = await g.list("/me/drive/root/search(q=" + part(quoted(a.query)) + ")", { $top: Math.min(200, a.count || 25), $select: "id,name,size,file,folder,package,lastModifiedDateTime,parentReference" }, a.count || 25);
  if (!r.items.length) return "Nothing found in their OneDrive for “" + a.query + "”."; const paths = []; for (const x of r.items) paths.push(await pathOf(g, x));
  return r.items.length + " found" + (r.more ? " (there are more: say it more closely)" : "") + ". Times are in " + tz + ".\n" + r.items.map((x, i) => line(x, paths[i], tz)).join("\n");
}
const line = (x, path, tz) => "- " + path + (x.folder ? "/ (a folder, " + (x.folder.childCount || 0) + " inside)" : x.package && !x.file ? " (a notebook)" : " (" + mb(x.size) + ", changed " + said(msOf(x.lastModifiedDateTime), tz) + ")");
async function list(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), f = await fileAt(g, a.folder || "/"); if (!f.folder && !f.root) throw new Say("“" + f.path + "” is a file, not a folder.");
  const r = await g.list("/me/drive/items/" + part(f.id) + "/children", { $top: 200, $select: "id,name,size,file,folder,package,lastModifiedDateTime" }, LIST_MAX), base = f.path === "/" ? "" : f.path;
  r.items.sort((x, y) => !!y.folder - !!x.folder || String(x.name).localeCompare(String(y.name)));
  return !r.items.length ? "“" + f.path + "” is empty." : r.items.length + " in “" + f.path + "”" + (r.more ? " (the first " + LIST_MAX + "; for others use search_files)" : "") + ". Times are in " + tz + ".\n" + r.items.map((x) => line(x, base + "/" + x.name, tz)).join("\n");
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
  if ((a.text === undefined || a.text === null) === !a.from_mail) throw new Say("Not done: give either \"text\" or \"from_mail\".");
  if (!a.from_mail && (OFFICE.test(extOf(a.path)) || NOT_TEXT.test(extOf(a.path)) || PICTURES[extOf(a.path)])) throw new Say("Not done: a ." + extOf(a.path) + " file isn’t plain text. Make it on the computer and save it with start_upload" + (/^xls/.test(extOf(a.path)) ? ", or change one that is there with excel_write" : "") + ".");
  const { p, old } = await placeFor(g, a.path, a.replace); let b;
  if (a.from_mail) { const f = await attachment(g, a.from_mail.id, a.from_mail.attachment, OPEN_MAX); if (f.text !== undefined) throw new Say("Not done: “" + f.name + "” is a mail or a link inside the mail, not a file."); b = f.bytes; } else b = new TextEncoder().encode(a.text);
  await saveBytes(g, p, old, b); return (old ? "Replaced: " : "Saved: ") + shown(p) + " (" + mb(b.length) + ")." + (old ? " The one from before is in OneDrive’s version history." : "");
}
async function upload(g, a) {
  const { p, old } = await placeFor(g, a.path, a.replace), s = await begin(g, p, old), n = a.size, url = String(s.uploadUrl || ""); if (!/^https:\/\//.test(url)) throw new Say("Microsoft gave no address for the upload. Try again.");
  const one = n <= 60 * 1024 * 1024 - 1;
  return "Ready for “" + shown(p) + "”" + (old ? ", in the place of the one that is there" : "") + ". Nothing is saved until the file is sent to this address, which takes only this one file (don’t pass it on, and send no sign-in with it):\n" + url + "\n\n" +
    (one ? "On the computer, with the file’s own path (on Windows write curl.exe):\ncurl -sS -X PUT -H \"Content-Range: bytes 0-" + (n - 1) + "/" + n + "\" --data-binary @\"<the file>\" \"<the address>\"\n" : "It is over 60 MB, so send it in pieces of 31457280 bytes (the last one is what is left), one after the other, each with a PUT and its own Content-Range: bytes <from>-<to>/" + n + ".\n") +
    "An answer 200 or 201 with the file’s name means it is saved." + (one ? "" : " 202 means the next piece.") + " 416 or 400 means that the size isn’t " + n + " bytes: ask again with the right one. If the address can’t be reached from that computer, the person has to allow its site under Allowed sites.";
}
async function folder(g, a) {
  const p = pathParts(a.path); if (!p.length) throw new Say("Not done: say the folder’s name."); if (await itemAt(g, p)) throw new Say("“" + shown(p) + "” is already there.");
  const up = await fileAt(g, shown(p.slice(0, -1))); if (!up.folder && !up.root) throw new Say("Not done: “" + up.path + "” is a file.");
  await g.post("/me/drive/items/" + part(up.id) + "/children", { name: p[p.length - 1], folder: {}, "@microsoft.graph.conflictBehavior": "fail" }); return "Made the folder “" + shown(p) + "”.";
}
async function move(g, a) {
  const f = await fileAt(g, a.path); if (f.root) throw new Say("Not done: that is the whole OneDrive."); if (!a.to_folder && !a.new_name) throw new Say("Not done: say where it goes (\"to_folder\") or its new name (\"new_name\").");
  const name = a.new_name ? pathParts(a.new_name) : null; if (name && name.length !== 1) throw new Say("Not done: \"new_name\" is only a name. For another place use \"to_folder\".");
  const to = a.to_folder ? await fileAt(g, a.to_folder) : null; if (to && !to.folder && !to.root) throw new Say("Not done: “" + to.path + "” is a file, not a folder.");
  await g.patch("/me/drive/items/" + part(f.id), { ...(to ? { parentReference: { id: to.id } } : {}), ...(name ? { name: name[0] } : {}) }, f.eTag ? { headers: { "if-match": f.eTag } } : {});
  const dir = to ? to.path : shown(pathParts(f.path).slice(0, -1)); return "“" + f.path + "” is now “" + (dir === "/" ? "" : dir) + "/" + (name ? name[0] : f.name) + "”.";
}
async function bin(g, a) { const f = await fileAt(g, a.path); if (f.root) throw new Say("Not done: that is the whole OneDrive."); await g.del("/me/drive/items/" + part(f.id), f.eTag ? { headers: { "if-match": f.eTag } } : {}); return "“" + f.path + "”" + (f.folder ? ", with what was in it (" + f.count + "), is" : " is") + " in OneDrive’s recycle bin, where it can be taken back from."; }
async function share(g, a) {
  const f = await fileAt(g, a.path); if (f.root) throw new Say("Not done: that would share the whole OneDrive.");
  if (a.who === "company" && !(await isWork(g))) throw new Say("Not done: links for a company only are for work accounts. Here a link opens for anyone who has it (\"who\": \"anyone\").");
  const r = await g.post("/me/drive/items/" + part(f.id) + "/createLink", { type: a.can, scope: a.who === "company" ? "organization" : "anonymous" }).catch((e) => { if (e.status === 403 && a.who === "anyone") throw new Say("Not done: their company doesn’t allow links that open for anyone. A link for people in the company may work (\"who\": \"company\")."); throw e; }), url = r && r.link && r.link.webUrl;
  if (!url) throw new Say("Microsoft gave no link. Look in OneDrive whether it is shared before trying again."); return "“" + f.path + "” can now be " + (a.can === "edit" ? "opened and changed" : "opened") + " by " + (a.who === "company" ? "people in their company" : "anyone") + " with this link:\n" + url + "\nIt works until the person stops sharing it in OneDrive.";
}

// ── THE TOOLS ──
const str = (description, more = {}) => ({ type: "string", description, ...more }), PATH = str("Where it is in OneDrive, like /Invoices/March.pdf."), TZ = str("The person's time zone, like Europe/Lisbon."), REPLACE = { type: "boolean", description: "true: take the place of a file that is there. Left out, one that is there is never written over." };
export const FILES = [
  { name: "search_files", title: "Search OneDrive", read: true, run: search, description: "Looks in the person's OneDrive for files and folders, by name and by what is in them. Gives their paths, which the other file tools take.", input: { properties: { query: str("What to look for."), count: { type: "integer", minimum: 1, maximum: 100, description: "How many at most (25 when left out)." }, time_zone: TZ }, required: ["query"] } },
  { name: "list_files", title: "List a OneDrive folder", read: true, run: list, description: "What is in a folder of the person's OneDrive.", input: { properties: { folder: str("The folder, like /Invoices. Left out: the top."), time_zone: TZ } } },
  { name: "read_file", title: "Read a OneDrive file", read: true, run: read, description: "A file of OneDrive: the words of a Word, PowerPoint, Excel or text file, a picture, or any other file as it is. To change a Word or PowerPoint file, ask for it as \"file\": it is then on the computer, is changed there, and is saved back with start_upload.", input: { properties: { path: PATH, as: str("\"text\" for its words (also when left out), \"file\" for the file itself.", { enum: ["text", "file"] }), from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long file: go on from here." } }, required: ["path"] } },
  { name: "save_file", title: "Save a file in OneDrive", run: save, description: "Saves a text file (like .txt, .md, .csv, .json or .html) in OneDrive, or an attachment of a mail. Word, Excel, PowerPoint, PDF and other files: start_upload.", input: { properties: { path: PATH, text: str("The file's whole text.", { maxLength: TEXT_MAX }), from_mail: { type: "object", description: "An attachment to save, in place of text.", properties: { id: str("The mail's id."), attachment: str("The attachment's name or id.") }, required: ["id", "attachment"] }, replace: REPLACE }, required: ["path"] } },
  { name: "start_upload", title: "Save a file from the computer in OneDrive", run: upload, description: "For a file on your own computer, of any kind, like a Word file you changed. Gives an address to send it to, and how.", input: { properties: { path: PATH, size: { type: "integer", minimum: 1, maximum: 250_000_000_000, description: "The file's size in bytes, exactly." }, replace: REPLACE }, required: ["path", "size"] } },
  { name: "create_folder", title: "Make a OneDrive folder", run: folder, description: "Makes a folder in OneDrive.", input: { properties: { path: str("The new folder, like /Invoices/2027.") }, required: ["path"] } },
  { name: "move_file", title: "Move or rename in OneDrive", run: move, description: "Moves a file or a folder of OneDrive to another folder, or gives it another name, or both.", input: { properties: { path: PATH, to_folder: str("The folder it goes to, like /Archive."), new_name: str("Its new name, like Plan 2027.docx.") }, required: ["path"] } },
  { name: "delete_file", title: "Delete from OneDrive", del: true, run: bin, description: "Moves a file or a folder to OneDrive's recycle bin. Nothing is deleted for good.", input: { properties: { path: PATH }, required: ["path"] } },
  { name: "share_file", title: "Share a OneDrive file", run: share, description: "Makes a link to a file or a folder of OneDrive. Whoever it is for can open it without being asked.", input: { properties: { path: PATH, can: str("What people can do with the link.", { enum: ["view", "edit"] }), who: str("Who it opens for: \"anyone\" who has the link, or only people in their \"company\" (work accounts).", { enum: ["anyone", "company"] }) }, required: ["path", "can", "who"] } },
];
