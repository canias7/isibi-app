// WHAT A SKILL'S PARTS MAY BE, AND READING ONE FROM A FILE (2026-12-26; src/mate-skills.mjs keeps them, the limits are here).
//
// A skill comes from the form's fields, from a SKILL.md (its front matter's name and description, then the instructions) or from a zip
// that holds one SKILL.md with its files beside it. Nothing is ever cut to fit: over a limit, the answer says which one.
import { frontmatterOf } from "../container/coder-yaml.mjs";
import { splitSkill } from "../container/coder-skill-names.mjs";

export const NAME_MAX = 60, WHEN_MAX = 250, TEXT_MAX = 20_000, SKILLS_MAX = 100, FILES_MAX = 20, FILE_NAME_MAX = 120;
export const FILE_MAX = 10 * 1024 * 1024, SKILL_BYTES_MAX = 25 * 1024 * 1024;
/** A zip can be a little more than what is in it. */
export const ZIP_MAX = SKILL_BYTES_MAX + 1024 * 1024;
/** (A file's name has to fit on every computer's disk, which counts bytes: 120 letters of some alphabets are more than that.) */
const FILE_NAME_BYTES = 240;
/** What is read out of a SKILL.md for the form at most: a longer one is no skill to shorten by hand. */
const READ_TEXT_MAX = 400_000;
/** The settings at the top of a SKILL.md at most. Real ones are a few lines; more than this is another kind of file. */
const HEAD_MAX = 16_000;

const n0 = (n) => n.toLocaleString("en-US");
export const mb = (n) => (Math.ceil(n / 1024 / 1024 * 10) / 10).toLocaleString("en-US") + " MB";
const count = (s) => [...s].length;

/** Can't be seen, so two names could look the same. A joiner between two letters or two parts of an emoji is part of how it is written. */
const HIDDEN = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\p{Co}\u3164\u115f\u1160\uffa0\u2800]|(?![\ufe0e\ufe0f\u200c\u200d])[\p{Cf}\p{Default_Ignorable_Code_Point}]|(?<![^\s\u200c\u200d])[\u200c\u200d]|[\u200c\u200d](?![^\s\u200c\u200d])/u;
/** The flags of England, Scotland and Wales: a black flag and letters nobody sees, which together are one picture. In a name they are what is seen. */
const FLAGS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu;
const PLAIN_FLAG = "\u{1f3f4}";
/** Something a person can see in it. */
const seen = (s) => /[\p{L}\p{N}\p{S}\p{P}]/u.test(s.replace(/[\p{Default_Ignorable_Code_Point}\u2800]/gu, ""));
/** Without tag letters, which nobody can see on a screen; the ones that make a flag stay. */
const noTags = (s) => s.replace(/(\u{1f3f4}[\u{e0030}-\u{e007a}]{1,6}\u{e007f})|[\u{e0000}-\u{e007f}]/gu, "$1");
/** Two names are the same skill's when these are. */
export const nameKey = (v) => String(v || "").normalize("NFKC").replace(FLAGS, (f) => PLAIN_FLAG + String.fromCodePoint(f.codePointAt(6) - 0xe0000) + PLAIN_FLAG).replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "").replace(/\s+/gu, " ").trim().toUpperCase().toLowerCase();

const no = (error, field, status = 400) => ({ error, field, status });
/** The form's fields as they are kept: { name, when, text }, or { error, field, status }. */
export function cleanFields(b) {
  const x = b && typeof b === "object" && !Array.isArray(b) ? b : {};
  for (const [k, w] of [["name", "The name"], ["when", "“When to use it”"], ["text", "The instructions"]]) if (x[k] !== undefined && x[k] !== null && typeof x[k] !== "string") return no(w + " must be text.", k);
  const raw = String(x.name || "").normalize("NFC").trim();
  if (!raw) return no("Give the skill a name.", "name");
  if (HIDDEN.test(raw.replace(FLAGS, PLAIN_FLAG))) return no("The name can’t have line breaks or characters that can’t be seen.", "name");
  const name = raw.replace(/\p{Zs}+/gu, " ").trim();
  if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(name)) return no("Give the skill a name.", "name");
  if (count(name) > NAME_MAX) return no("The name is " + n0(count(name)) + " characters. It can have " + NAME_MAX + " at most.", "name");
  const said = noTags(String(x.when || "").toWellFormed()).replace(/[\p{Cc}\s]+/gu, " ").trim(), when = seen(said) ? said : "";
  if (count(when) > WHEN_MAX) return no("“When to use it” is " + n0(count(when)) + " characters. It can have " + WHEN_MAX + " at most.", "when");
  // eslint-disable-next-line no-control-regex
  const text = noTags(String(x.text || "").toWellFormed()).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (!seen(text)) return no("Write what your Mate should do.", "text");
  if (count(text) > TEXT_MAX) return no("The instructions are " + n0(count(text)) + " characters. They can have " + n0(TEXT_MAX) + " at most.", "text");
  return { name, when, text };
}

/**
 * A file's name as it is kept: { name } or { error }. What some computers can't have in a name (: * ? and the like, a dot at its end) becomes
 * "-" or goes, so the skill works on all of them; the person sees the name before they save.
 */
export function cleanFileName(raw) {
  if (typeof raw !== "string") return { error: "Give the file’s name." };
  if (/[\\/]/.test(raw)) return { error: "A file’s name can’t have / or \\ in it." };
  let name = raw.toWellFormed().normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\u2065]/gu, "").replace(/\p{Zs}/gu, " ").trim();
  if (!name.replace(/[. ]/g, "")) return { error: "Give the file’s name." };
  name = name.replace(/[<>:"|?*]/g, "-").replace(/[. ]+$/, "");
  if (/^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(name)) name = "_" + name;
  const long = "The file name “" + [...name].slice(0, 40).join("") + "…” is too long";
  if (count(name) > FILE_NAME_MAX) return { error: long + ". It can have " + FILE_NAME_MAX + " characters at most." };
  if (new TextEncoder().encode(name).length > FILE_NAME_BYTES) return { error: long + " for some computers. Give it a shorter one." };
  return { name };
}
/** Two files' names are the same on a computer that doesn't tell capitals apart. */
export const fileKey = (name) => String(name).normalize("NFC").toUpperCase().toLowerCase();

const KINDS = [
  ["Excel", "xlsx xls xlsm xltx ods numbers csv tsv"], ["Script", "py js mjs cjs ts sh bash zsh ps1 bat cmd rb pl php r lua applescript scpt jxa sql"],
  ["PDF", "pdf"], ["Word", "docx doc docm dotx odt rtf pages"], ["Slides", "pptx ppt pptm potx odp key"], ["Picture", "png jpg jpeg gif webp svg bmp tif tiff heic heif avif ico"],
  ["Text", "txt md markdown text log json jsonl xml yaml yml toml ini cfg conf html htm css ics vcf srt vtt tex"], ["Zip", "zip skill 7z rar gz tgz tar"],
  ["Audio", "mp3 wav m4a aac ogg flac opus"], ["Video", "mp4 mov m4v webm avi mkv"],
];
const KIND = new Map(KINDS.flatMap(([k, l]) => l.split(" ").map((x) => [x, k])));
const extOf = (name) => { const m = /\.([a-z0-9]{1,12})$/i.exec(name); return m ? m[1].toLowerCase() : ""; };
/** What people call this kind of file. */
export const kindOf = (name) => KIND.get(extOf(name)) || "File";
const SAFE = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", pdf: "application/pdf" };
/** The type it is sent as: never one a browser would run (a page or a drawing with code in it is plain text). */
export const typeOf = (name) => SAFE[extOf(name)] || (["Text", "Script"].includes(kindOf(name)) || ["csv", "tsv", "svg"].includes(extOf(name)) ? "text/plain; charset=utf-8" : "application/octet-stream");

/** A text file's words, whichever way it was saved; null when it is no text. */
export function decodeText(b) {
  const as = (enc, from = 0, fatal = false) => new TextDecoder(enc, { fatal, ignoreBOM: true }).decode(b.subarray(from));
  let t;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) t = as("utf-8", 3);
  else if (b[0] === 0xff && b[1] === 0xfe) t = as("utf-16le", 2);
  else if (b[0] === 0xfe && b[1] === 0xff) t = as("utf-16be", 2);
  else { try { t = as("utf-8", 0, true); } catch { t = as("windows-1252"); } }
  return t.includes("\0") ? null : t.replace(/\r\n?/g, "\n");
}

/**
 * A SKILL.md's words: { name, when, text }, or null when it isn't a skill. `sure`: it is called SKILL.md, so it needs less to be one than a
 * note that happens to have front matter.
 */
export function skillFromText(t, sure = false) {
  const s = String(t || "");
  const end = s.startsWith("---\n") ? /\n---[ \t]*(?:\n|$)/.exec(s.slice(3)) : null;
  if (!end || end.index > HEAD_MAX) return null;
  let fm = null; try { fm = frontmatterOf(s.slice(0, 3 + end.index + end[0].length)); } catch { /* no settings anybody wrote */ }
  if (!fm) return null;
  const word = (v) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "");
  const name = word(fm.name), when = word(fm.description);
  if (sure ? !name && !when : !name || !when) return null;
  return { name, when, text: s.slice(3 + end.index + end[0].length).trim() };
}

// ── ZIP ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CP437 = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
function zipName(b, utf8) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { /* an older zip program's */ }
  return utf8 ? new TextDecoder().decode(b) : Array.from(b, (c) => (c < 128 ? String.fromCharCode(c) : CP437[c - 128])).join("");
}
const DAMAGED = "This zip could not be opened. It may be damaged: make it again.";
/** A zip's list of files, none of them unpacked: [{ name, method, csize, usize, crc, offset, locked, link }] or null when it is no zip. */
export function zipList(b) {
  if (b.length < 22) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) return null;
  const n = dv.getUint16(end + 10, true), out = []; let p = dv.getUint32(end + 16, true);
  for (let k = 0; k < n; k++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) return null;
    const flags = dv.getUint16(p + 8, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    if (p + 46 + nl > b.length) return null;
    out.push({ name: zipName(b.subarray(p + 46, p + 46 + nl), !!(flags & 0x800)).replace(/\\/g, "/"), method: dv.getUint16(p + 10, true), crc: dv.getUint32(p + 16, true), csize: dv.getUint32(p + 20, true), usize: dv.getUint32(p + 24, true), offset: dv.getUint32(p + 42, true), locked: !!(flags & 1), link: ((dv.getUint32(p + 38, true) >>> 16) & 0o170000) === 0o120000 });
    p += 46 + nl + xl + cl;
  }
  return out;
}
let TABLE = null;
export function crc32(b) {
  if (!TABLE) TABLE = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** One file out of a zip, never more than the size it says it has: a zip made to swell stops there. */
export async function unzip(b, e) {
  if (e.locked) throw new Error("This zip is locked with a password. Make one without it.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (e.offset + 30 > b.length || dv.getUint32(e.offset, true) !== 0x04034b50) throw new Error(DAMAGED);
  const from = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
  if (from + e.csize > b.length) throw new Error(DAMAGED);
  const raw = b.subarray(from, from + e.csize); let out;
  if (e.method === 0) out = raw.slice();
  else if (e.method !== 8) throw new Error("This zip was made in a way that can’t be opened here. Make it again with your computer’s own Compress.");
  else {
    out = new Uint8Array(e.usize); let at = 0;
    const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    try { for (;;) { const { done, value } = await r.read(); if (done) break; if (at + value.length > e.usize) throw new Error(DAMAGED); out.set(value, at); at += value.length; } }
    catch { await r.cancel().catch(() => {}); throw new Error(DAMAGED); }
    if (at !== e.usize) throw new Error(DAMAGED);
  }
  if (out.length !== e.usize || crc32(out) !== e.crc) throw new Error(DAMAGED);
  return out;
}

const JUNK = /(?:^|\/)(?:__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$|\._[^/]*$)/i;
const escaped = (s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
/**
 * A whole skill out of a file: { name, when, text, files: [{ name, bytes }] }, { notSkill: true }, or { error, status } for one that is a skill
 * and can't be taken. A skill's files have no folders: one from a folder keeps its own name, and where the instructions name it by its
 * folder ("scripts/add.py") they now name it as it is ("add.py").
 */
/** What a skill's file sets besides its name and when to use it, in front of its text (Coder's skills keep it: coder-skills-page.mjs), or "". */
function withSettings(raw, text) {
  const { head } = splitSkill(raw); if (!head) return "";
  const out = []; let skip = false;
  for (const l of head.replace(/\n$/, "").split("\n").slice(1, -1)) { const k = /^([A-Za-z][\w-]*)[ \t]*:/.exec(l); if (k) skip = /^(name|description|when_to_use)$/i.test(k[1]); if (!skip) out.push(l); }
  return out.some((l) => l.trim()) ? "---\n" + out.join("\n") + "\n---\n" + text : "";
}
export async function readSkill(bytes, fileName, { settings = false } = {}) {
  const ext = extOf(fileName), notSkill = { notSkill: true };
  if (["md", "markdown", "txt"].includes(ext)) {
    const t = decodeText(bytes), s = t === null ? null : skillFromText(t, /^skill\.(?:md|txt)$/i.test(fileName));
    return !s ? notSkill : s.text.length > READ_TEXT_MAX ? no("The instructions are " + n0(s.text.length) + " characters. They can have " + n0(TEXT_MAX) + " at most.", "text", 413) : { ...s, ...(settings ? { settings: withSettings(t, s.text) } : {}), files: [] };
  }
  if (ext !== "zip" && ext !== "skill") return notSkill;
  const all = zipList(bytes); if (!all) return notSkill;
  const real = all.filter((e) => !e.name.endsWith("/") && !JUNK.test(e.name)), mains = real.filter((e) => /(?:^|\/)skill\.md$/i.test(e.name));
  if (mains.length !== 1) return notSkill;
  const main = mains[0], base = main.name.slice(0, main.name.length - 8), mine = real.filter((e) => e !== main && e.name.startsWith(base));
  // (A link in a zip is only the name of another file, and a path that climbs out is nobody's file.)
  if (real.some((e) => e.link || e.name.startsWith("/") || /^[a-z]:/i.test(e.name) || e.name.split("/").includes(".."))) return no("This zip has files that point outside it. Make it again with only the skill’s own files.", "files");
  const outside = real.length - 1 - mine.length;
  if (outside) return no("This zip has " + n0(outside) + (outside === 1 ? " file" : " files") + " outside the skill’s folder. Put only the skill’s own folder in the zip.", "files");
  if (mine.length > FILES_MAX) return no("This skill has " + n0(mine.length) + " files. A skill can have " + FILES_MAX + " at most.", "files", 413);
  const big = mine.find((e) => e.usize > FILE_MAX); if (big) return no("“" + (cleanFileName(big.name.split("/").pop()).name || "A file") + "” is " + mb(big.usize) + ". A file can be 10 MB at most.", "files", 413);
  const total = mine.reduce((n, e) => n + e.usize, 0); if (total > SKILL_BYTES_MAX) return no("This skill’s files are " + mb(total) + " together. They can be 25 MB at most.", "files", 413);
  if (main.usize > READ_TEXT_MAX * 4) return no("The instructions in this zip are too long. They can have " + n0(TEXT_MAX) + " characters at most.", "text", 413);
  try {
    const t = decodeText(await unzip(bytes, main)), s = t === null ? null : skillFromText(t, true); if (!s) return notSkill;
    if (s.text.length > READ_TEXT_MAX) return no("The instructions are " + n0(s.text.length) + " characters. They can have " + n0(TEXT_MAX) + " at most.", "text", 413);
    let raw = settings ? withSettings(t, s.text) : ""; const files = [], had = new Set(), times = new Map(), moved = [];
    for (const e of mine) { const k = fileKey(e.name.split("/").pop()); times.set(k, (times.get(k) || 0) + 1); }
    for (const e of mine) {
      const rel = e.name.slice(base.length), last = rel.split("/").pop(), f = cleanFileName(times.get(fileKey(last)) > 1 ? rel.split("/").join("-") : last);
      if (f.error) return no(f.error, "files");
      if (had.has(fileKey(f.name))) return no("This zip has two files called “" + f.name + "”. Give each its own name.", "files");
      had.add(fileKey(f.name)); files.push({ name: f.name, bytes: await unzip(bytes, e) }); if (rel !== f.name) moved.push([rel, f.name]);
    }
    let text = s.text;
    for (const [rel, name] of moved.sort((a, b) => b[0].length - a[0].length)) text = text.replace(new RegExp("(?<![\\w./\\\\-])(?:\\./)?" + escaped(rel) + "(?![\\w/-]|\\.\\w)", "g"), () => name);
    if (raw) raw = raw.slice(0, raw.length - s.text.length) + text;
    return { name: s.name || base.replace(/\/$/, "").split("/").pop() || fileName.replace(/\.[^.]*$/, ""), when: s.when, text, files, ...(raw ? { settings: raw } : {}) };
  } catch (e) { return no(String(e.message || DAMAGED), "files"); }
}
