// THE FILES OF A SKILL SENT TO THE MARKETPLACE, READ AS PLAIN WORDS (2026-12-30; src/skill-check.mjs looks through them, the admin site shows them).
//
// THE SAFE LIST: only files whose whole contents can be read here may be sent. Text (txt, md, csv, tsv, json, yaml), Excel, Word and PowerPoint
// (xlsx, docx, pptx), PDF, and pictures (png, jpg, webp, gif). Nothing in them is run or drawn, and everything unclear is a no:
//   - a script, a program, or a file whose contents are another kind than its name says;
//   - an Office file with macros, another file inside it, or a link that loads something when it is opened;
//   - a PDF with a script, an attachment, a password, or words that can't be read (a scan);
//   - a picture with something more behind it;
//   - anything damaged, or too big to be read whole.
//
//   readFile(name, bytes)  → { kind, words, notes: [{ kind, level, says }], links: [address], picture? } or { no: "why, in plain words" }
//
// `words` is all the text there is, hidden parts, comments and what the file says about itself too: a place in it is a place on the admin site's page.
import { decodeText, unzip, zipList, mb } from "./mate-skill-read.mjs";

/** WORDS ONLY, FOR NOW: with `true`, a script may be sent as well. It is then read as text, never comes out green, and the page says that it runs. */
export const SCRIPTS_ALLOWED = false;
export const SENT_FILE_MAX = 5 * 1024 * 1024, SENT_PICTURE_MAX = 3 * 1024 * 1024, SENT_ALL_MAX = 10 * 1024 * 1024;
/** The most words (as characters) in one file: more can't be looked through by anybody. */
export const WORDS_MAX = 400_000;
const UNPACKED_MAX = 40 * 1024 * 1024, PARTS_MAX = 2000, PDF_OBJECTS = 50_000, PDF_PAGES = 300;

const list = (s) => new Set(s.split(" ")), TEXTS = list("txt md markdown csv tsv json yaml yml"), OFFICE = list("xlsx docx pptx"), PICTURES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
/** What a computer can run, by its name (container/mate-skill-run.mjs looksRunnable, and what an Office file with macros is called). */
const SCRIPTS = list("py js mjs cjs ts mts cts tsx jsx sh bash zsh fish ksh csh ps1 psm1 psd1 bat cmd rb pl pm php r lua tcl awk sed applescript scpt scptd jxa sql vbs vbe wsf jse ipynb go mk cmake");
const PROGRAMS = list("exe com dll msi scr jar app command workflow pyc pyz so dylib node wasm desktop service reg hta lnk url run bin appimage deb rpm pkg dmg html htm xhtml svg xlsm xlsb xltm xlam docm dotm pptm potm ppsm ppam xll iso img apk ipa");
const extOf = (n) => { const m = /\.([a-z0-9]{1,12})$/i.exec(String(n).trim()); return m ? m[1].toLowerCase() : ""; };
const no = (why) => ({ no: why });
const q = (name) => "“" + [...String(name)].slice(0, 60).join("") + "”";
const latin = (b, from = 0, to = b.length) => { let s = ""; for (let i = from; i < to; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, Math.min(to, i + 8192))); return s; };
/** The first bytes of a program, or of a script that says what runs it. */
const runs = (b) => { const h = latin(b, 0, 4); return h.startsWith("#!") || h === "\x7fELF" || (h.startsWith("MZ") && b.length > 64) || /^(?:\xcf\xfa\xed\xfe|\xce\xfa\xed\xfe|\xca\xfe\xba\xbe|\xfe\xed\xfa[\xce\xcf]|\0asm)/.test(h); };
/** Whether this file may be sent at all, by its name, its size and its first bytes: null, or why not. Asked for even when the check itself can't run. */
export function fileNo(name, bytes, { scripts = SCRIPTS_ALLOWED } = {}) {
  const ext = extOf(name), script = SCRIPTS.has(ext) || /^(?:makefile|dockerfile|justfile|rakefile)$/i.test(name);
  if ((script || runs(bytes)) && !(scripts && script)) return q(name) + " is a file that can run on a computer. For now a skill in the Marketplace can only have words, sheets, PDFs and pictures. Take the file off, then send it.";
  if (PROGRAMS.has(ext)) return q(name) + " is a kind of file that can run something when it is opened. Take it off, then send the skill.";
  if (!script && !TEXTS.has(ext) && !OFFICE.has(ext) && ext !== "pdf" && !PICTURES[ext]) return q(name) + " is a kind of file that can’t be checked. A skill in the Marketplace can have text, Excel, Word, PowerPoint, PDF and picture files.";
  if (!bytes.length) return q(name) + " is empty. Take it off, or add it again.";
  const most = PICTURES[ext] ? SENT_PICTURE_MAX : SENT_FILE_MAX;
  return bytes.length > most ? q(name) + " is " + mb(bytes.length) + ". In the Marketplace a " + (PICTURES[ext] ? "picture" : "file") + " can be " + mb(most) + " at most." : null;
}

/** One file, read whole. Never throws. */
export async function readFile(name, bytes, o = {}) {
  const why = fileNo(name, bytes, o); if (why) return no(why);
  const ext = extOf(name);
  try {
    const r = PICTURES[ext] ? picture(name, bytes, PICTURES[ext]) : OFFICE.has(ext) ? await office(name, bytes, ext) : ext === "pdf" ? await pdf(name, bytes) : textFile(name, bytes, SCRIPTS.has(ext));
    if (r.no) return r;
    if (r.words.length > WORDS_MAX) return no(q(name) + " has " + r.words.length.toLocaleString("en-US") + " letters in it, too many to be checked. It can have " + WORDS_MAX.toLocaleString("en-US") + " at most.");
    return { notes: [], links: [], ...r };
  } catch (e) { return no(e instanceof Odd ? q(name) + " " + e.message : q(name) + " could not be opened. It may be damaged: save it again, then send the skill."); }
}
/** A file that is not as it should be, in words that go after its name. */
class Odd extends Error {}
const odd = (words) => { throw new Odd(words); };
const note = (kind, says, level = "yellow") => ({ kind, level, says });

function textFile(name, b, script) {
  const t = decodeText(b); if (t === null) return odd("is not a text file, whatever its name says.");
  // eslint-disable-next-line no-control-regex
  const strange = (t.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffd]/g) || []).length; if (strange > 4 && strange > t.length / 200) odd("is not a text file, whatever its name says.");
  return { kind: script ? "script" : "text", words: t, notes: script ? [note("runs", "This file is a script: it can run on a person’s computer.")] : [] };
}

// ── EXCEL, WORD, POWERPOINT ── (zips of XML: every part is read, whatever it is called)
const entity = (s) => s.replace(/&#x([0-9a-f]{1,6});|&#(\d{1,7});/gi, (_, h, d) => { try { return String.fromCodePoint(h ? parseInt(h, 16) : Number(d)); } catch { return " "; } }).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const attr = (tag, name) => { const m = new RegExp("(?:^|[\\s:])" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')").exec(tag); return m ? entity(m[1] ?? m[2]) : ""; };
/** XML without the short names in front of its tags, so <x:row> is <row> whatever the file calls it. */
const bare = (x) => x.replace(/<(\/?)[\w.-]{1,40}:/g, "<$1");
const said = (x) => entity(x.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;")).replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, ""));
/** A part's words, a line for each paragraph; then what stands in its attributes for people to read (a picture's description, a cell's hint). */
function wordsIn(x) {
  const lines = said(x.replace(/<(?:tab|ptab)\b[^>]*>/g, "\t").replace(/<(?:br|cr)\b[^>]*>/g, "\n").replace(/<\/(?:p|si|comment|threadedComment|row|property|author)>/g, "\n")).split("\n").map((l) => l.replace(/[ \r]+$/g, "")).filter((l) => l.trim());
  const more = []; for (const m of x.matchAll(/<[^>]*\s(?:descr|title|alt|tooltip|prompt|promptTitle|error|errorTitle|screenTip)\s*=[^>]*>/g)) for (const a of ["descr", "title", "alt", "tooltip", "prompt", "promptTitle", "error", "errorTitle", "screenTip"]) { const v = attr(m[0], a).trim(); if (v && v !== "1" && v !== "0") more.push(v); }
  return [...lines, ...new Set(more)];
}
const colOf = (r) => { let n = 0; for (const c of (/^[A-Z]{1,3}/.exec(String(r).toUpperCase()) || [""])[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
function sheetRows(x, strings) {
  const out = [];
  for (const r of x.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const l = [];
    for (const c of (r[1] || "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = (/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c[2] || "") || [])[1], f = (/<f\b[^>]*>([\s\S]*?)<\/f>/.exec(c[2] || "") || [])[1], at = colOf(attr(c[1], "r"));
      const t = /\bt\s*=\s*["']s["']/.test(c[1]) ? strings[Number(v)] || "" : /<is\b/.test(c[2] || "") ? said(c[2]) : said(v || "");
      l[at >= 0 && at < 500 ? at : l.length] = (t + (f ? (t ? " " : "") + "(=" + said(f) + ")" : "")).replace(/[\t\r\n]+/g, " ");
    }
    out.push(Array.from(l, (v) => v ?? "").join("\t").trimEnd());
  }
  return out;
}
/** What programs write where a name would be. */
const NOBODY = /^(?:\(?anonymous\)?|\(?unspecified\)?|untitled|user|admin|owner|python-(?:docx|pptx)|openpyxl|generated (?:by|using) python-\w+|microsoft office user|windows user|author)$/i;
const PICTURE = /\.(?:png|jpe?g|gif|bmp|tiff?|emf|wmf|webp)$/i, HEAD = { png: "\x89PNG", jpg: "\xff\xd8\xff", jpeg: "\xff\xd8\xff", gif: "GIF8", bmp: "BM", webp: "RIFF" };
const WORDS_OF_OURS = /^(?:Click (?:icon )?to (?:edit|add) .{0,60}|(?:Second|Third|Fourth|Fifth) level|‹#›|\d{1,2}[/.]\d{1,2}[/.]\d{2,4})$/;
async function office(name, b, ext) {
  if (latin(b, 0, 4) !== "PK\x03\x04") return odd(latin(b, 0, 4) === "\xd0\xcf\x11\xe0" ? "is locked with a password, or an older kind of file. Save it without a password, in today’s kind." : "is not the kind of file its name says.");
  const all = zipList(b); if (!all || !all.length) return odd("could not be opened. It may be damaged: save it again.");
  if (all.length > PARTS_MAX || all.reduce((n, e) => n + e.usize, 0) > UNPACKED_MAX) return odd("is too big inside to be checked.");
  const names = all.map((e) => e.name.toLowerCase()); if (new Set(names).size !== names.length || all.some((e) => e.locked || e.link)) return odd("is put together in a way that can’t be checked. Save it again.");
  if (names.some((n) => /vbaproject|vbadata|macrosheets\/|\/activex\/|\/ctrlprops\//.test(n))) return odd("has macros in it, small programs that run when it is opened. Save it without them.");
  if (names.some((n) => /\/embeddings\/|oleobject/.test(n))) return odd("has another file inside it. Take that out, then send the skill.");
  if (names.some((n) => /\/externallinks\//.test(n))) return odd("takes numbers from another file on a computer. Take that link out, then send the skill.");
  const parts = new Map(); let pictures = 0;
  for (const e of all) {
    if (e.name.endsWith("/")) continue; const d = await unzip(b, e);
    if (/\.(?:xml|rels|vml)$/i.test(e.name)) { const t = decodeText(d); if (t === null || /<!(?:DOCTYPE|ENTITY)/i.test(t)) return odd("is put together in a way that can’t be checked. Save it again."); parts.set(e.name, t); }
    else if (PICTURE.test(e.name)) { const h = HEAD[extOf(e.name)]; if (h && d.length && !latin(d, 0, 4).startsWith(h.slice(0, 4))) return odd("has something inside that is not the picture it says it is."); if (!/thumbnail/i.test(e.name)) pictures++; }
    else if (!/printerSettings\d*\.bin$|\.(?:odttf|ttf|fntdata)$/i.test(e.name) && d.length) return odd("has something inside that can’t be checked (" + e.name.split("/").pop().slice(0, 40) + "). Save it again without it.");
  }
  const types = parts.get("[Content_Types].xml") || "", kind = { xlsx: "sheet", docx: "document", pptx: "slides" }[ext];
  if (/macroEnabled|vbaProject/i.test(types)) return odd("has macros in it, small programs that run when it is opened. Save it without them.");
  if (!new RegExp({ xlsx: "spreadsheetml", docx: "wordprocessingml", pptx: "presentationml" }[ext]).test(types)) return odd("is not the kind of file its name says.");
  const links = [], notes = [], out = [], used = new Set(), get = (n) => { used.add(n); return bare(parts.get(n) || ""); };
  for (const [n, t] of parts) if (/\.rels$/i.test(n)) { used.add(n); for (const m of bare(t).matchAll(/<Relationship\b[^>]*>/g)) if (/external/i.test(attr(m[0], "TargetMode"))) { if (!/\/hyperlink$/i.test(attr(m[0], "Type"))) return odd("loads something from somewhere else when it is opened. Take that out, then send the skill."); links.push(attr(m[0], "Target")); } }
  const every = [...parts].map(([n, t]) => [n, bare(t)]);
  if (every.some(([, t]) => /\b(?:DDEAUTO|DDE|INCLUDETEXT|INCLUDEPICTURE|IMPORT|LINK)\b/.test([...t.matchAll(/<instrText\b[^>]*>([\s\S]*?)<\/instrText>/g)].map((m) => m[1]).join("") + [...t.matchAll(/\binstr\s*=\s*"([^"]*)"/g)].map((m) => m[1]).join(" ")) || /<(?:ddeLink|oleLink|oleObject|altChunk|script)\b/i.test(t))) return odd("loads or runs something when it is opened. Take that out, then send the skill.");
  const core = get("docProps/core.xml"), app = get("docProps/app.xml"), tag = (x, k) => said((new RegExp("<" + k + "\\b[^>]*>([\\s\\S]*?)</" + k + ">").exec(x) || [])[1] || "").trim(), about = [["Made by", tag(core, "creator")], ["Last changed by", tag(core, "lastModifiedBy")], ["Title", tag(core, "title")], ["Subject", tag(core, "subject")], ["Keywords", tag(core, "keywords")], ["Description", tag(core, "description")], ["Category", tag(core, "category")], ["Company", tag(app, "Company")], ["Manager", tag(app, "Manager")]].filter((x) => x[1] && !NOBODY.test(x[1]));
  const part = (title, lines) => { if (lines.length) out.push((out.length ? "\n" : "") + title, ...lines); };
  if (ext === "xlsx") {
    const st = every.find(([, t]) => /<sst\b/.test(t)), strings = st ? [...st[1].matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => said((m[1] || "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, ""))) : [], book = get("xl/workbook.xml"), rels = new Map([...bare(parts.get("xl/_rels/workbook.xml.rels") || "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], "Id"), attr(m[0], "Target")]));
    const named = new Map([...book.matchAll(/<sheet\b[^>]*>/g)].map((m) => { const to = rels.get(attr(m[0], "id")) || ""; return [to.startsWith("/") ? to.slice(1) : "xl/" + to.replace(/^\.\//, ""), [attr(m[0], "name"), /hidden/i.test(attr(m[0], "state"))]]; }));
    const order = [...named.keys(), ...every.map((x) => x[0]).filter((n) => !named.has(n))];
    for (const n of order) { const t = bare(parts.get(n) || ""); if (!/<sheetData\b/.test(t)) continue; used.add(n); const [title, hid] = named.get(n) || [n, true]; if (hid || /<(?:row|col)\b[^>]*\bhidden\s*=\s*["'](?:1|true)/.test(t)) notes.push(note("unseen", "Sheet “" + title.slice(0, 40) + "” has parts that are hidden in Excel. They are shown here too.")); part("Sheet “" + title + "”" + (hid ? " (hidden)" : ""), [...sheetRows(t, strings), ...wordsIn(t.replace(/<sheetData\b[\s\S]*<\/sheetData>/, "")).filter((l) => /[\p{L}]/u.test(l))]); }
    if (st) { used.add(st[0]); const shown = out.join("\n"), left = strings.filter((s) => s.trim() && !shown.includes(s.replace(/[\t\r\n]+/g, " "))); part("Words in the file that are in no cell", left); }
    const defs = [...book.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)].map((m) => attr(m[1], "name") + ": " + said(m[2])).filter((l) => !/^_xlnm\./.test(l)); part("Names given to cells", defs);
  } else if (ext === "docx") {
    const main = every.filter(([n]) => /^word\/document\d*\.xml$/i.test(n)); if (main.some(([, t]) => /<vanish\b(?![^>]*(?:0|false))/.test(t))) notes.push(note("unseen", "It has words that are hidden in Word. They are shown here too."));
    for (const [n, t] of main) { used.add(n); out.push(...wordsIn(t)); }
  } else {
    const slides = every.filter(([n]) => /^ppt\/slides\/[^/]+\.xml$/i.test(n)).map(([n, t]) => [Number((/(\d+)\.xml$/.exec(n) || [])[1]) || 0, n, t]).sort((x, y) => x[0] - y[0]);
    for (const [i, n, t] of slides) { used.add(n); if (/<sld\b[^>]*\bshow\s*=\s*["'](?:0|false)/.test(t)) notes.push(note("unseen", "Slide " + i + " is hidden in PowerPoint. It is shown here too.")); part("Slide " + i, wordsIn(t)); const m = "ppt/notesSlides/notesSlide" + i + ".xml"; if (parts.has(m)) part("Notes of slide " + i, wordsIn(get(m))); }
  }
  if (!out.length && !pictures) return odd("has nothing in it.");
  // (Everything else that has words in it, under its own name: headers, comments, shapes, charts, and what nobody expects.)
  for (const [n, t] of every) { if (used.has(n) || n === "[Content_Types].xml") continue; const l = wordsIn(t.replace(/<ClientData\b[\s\S]*?<\/ClientData>|<(from|to)>[\s\S]*?<\/\1>/g, "")).filter((x) => /[\p{L}\p{N}]/u.test(x) && !(/slide(?:Layout|Master)|notesMaster|handoutMaster/.test(n) && WORDS_OF_OURS.test(x.trim()))); part({ header: "At the top of each page", footer: "At the bottom of each page", comments: "Comments", footnotes: "Footnotes", endnotes: "Endnotes" }[(/\/([a-z]+)\d*\.xml$/i.exec(n) || [])[1]] || "Also in the file (" + n.split("/").pop() + ")", l); }
  part("What the file says about itself", about.map(([k, v]) => k + ": " + v.replace(/\s+/g, " ")));
  part("Links in the file", [...new Set(links)]);
  if (about.some(([k]) => ["Made by", "Last changed by", "Company", "Manager"].includes(k))) notes.push(note("person", "The file says who made it: " + about.filter(([k]) => ["Made by", "Last changed by", "Company", "Manager"].includes(k)).map((x) => x[1].slice(0, 60)).filter((x, i, l) => l.indexOf(x) === i).join(", ") + "."));
  if (pictures) notes.push(note("picture", pictures === 1 ? "It has a picture inside, which can’t be read or shown here." : "It has " + pictures + " pictures inside, which can’t be read or shown here."));
  return { kind, words: out.join("\n"), notes, links };
}

// ── PDF ──
const WS = /[\0\t\n\f\r ]/, DELIM = /[\0\t\n\f\r ()<>[\]{}/%]/;
/** Reads one value of a PDF after another from its bytes as text. A name is { n }, a string { s }, another object { r: number }, an order (in a page) { op }. */
class Reader {
  constructor(s, at = 0) { this.s = s; this.at = at; this.deep = 0; }
  gap() { const s = this.s; for (;;) { while (this.at < s.length && WS.test(s[this.at])) this.at++; if (s[this.at] !== "%") return; while (this.at < s.length && s[this.at] !== "\n" && s[this.at] !== "\r") this.at++; } }
  word() { const from = this.at; while (this.at < this.s.length && !DELIM.test(this.s[this.at])) this.at++; return this.s.slice(from, this.at); }
  read(refs = true) {
    if (this.deep > 60) odd("is put together in a way that can’t be checked."); this.gap(); const s = this.s, c = s[this.at];
    if (c === undefined) return undefined;
    if (c === "/") { this.at++; return { n: this.word().replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) }; }
    if (c === "(") return { s: this.string() };
    if (c === "<" && s[this.at + 1] === "<") { this.at += 2; this.deep++; const d = Object.create(null); for (;;) { this.gap(); if (s.startsWith(">>", this.at)) { this.at += 2; break; } const k = this.read(refs); if (k === undefined) odd("is damaged. Save it again."); if (!k || typeof k.n !== "string") continue; d[k.n] = this.read(refs); } this.deep--; return { d }; }
    if (c === "<") { const e = s.indexOf(">", this.at); if (e < 0) odd("is damaged. Save it again."); const h = s.slice(this.at + 1, e).replace(/[^0-9a-f]/gi, ""); this.at = e + 1; let t = ""; for (let i = 0; i < h.length; i += 2) t += String.fromCharCode(parseInt(h.slice(i, i + 2).padEnd(2, "0"), 16)); return { s: t }; }
    if (c === "[") { this.at++; this.deep++; const a = []; for (;;) { this.gap(); if (s[this.at] === "]") { this.at++; break; } const v = this.read(refs); if (v === undefined) odd("is damaged. Save it again."); a.push(v); } this.deep--; return a; }
    if (c === ")" || c === ">" || c === "]" || c === "{" || c === "}") { this.at++; return { op: c }; }
    const w = this.word();
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(w)) { if (refs && /^\d+$/.test(w)) { const m = /^[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/.exec(s.slice(this.at, this.at + 24)); if (m) { this.at += m[0].length; return { r: Number(w) }; } } return Number(w); }
    return w === "true" ? true : w === "false" ? false : w === "null" ? null : { op: w };
  }
  string() {
    const s = this.s; let n = 0, out = ""; 
    for (; this.at < s.length; this.at++) {
      const c = s[this.at];
      if (c === "\\") { const x = s[++this.at], o = /^[0-7]{1,3}/.exec(s.slice(this.at, this.at + 3)); if (o) { out += String.fromCharCode(parseInt(o[0], 8) & 255); this.at += o[0].length - 1; } else if (x === "\r" || x === "\n") { if (x === "\r" && s[this.at + 1] === "\n") this.at++; } else out += { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[x] ?? x ?? ""; continue; }
      if (c === "(" && n++ === 0) continue; if (c === ")" && --n === 0) { this.at++; return out; } out += c;
    }
    return odd("is damaged. Save it again.");
  }
}
async function inflate(b, left) {
  const parts = [], r = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  try { for (;;) { const { done, value } = await r.read(); if (done) break; left.n -= value.length; if (left.n < 0) odd("is too big inside to be checked."); parts.push(value); } } catch (e) { await r.cancel().catch(() => {}); if (e instanceof Odd) throw e; return null; }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
function ascii85(s) { const out = []; let g = []; for (const c of s.replace(/~>[\s\S]*$/, "")) { if (WS.test(c)) continue; if (c === "z" && !g.length) { out.push(0, 0, 0, 0); continue; } const v = c.charCodeAt(0) - 33; if (v < 0 || v > 84) return null; g.push(v); if (g.length === 5) { let n = 0; for (const x of g) n = n * 85 + x; out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); g = []; } } if (g.length > 1) { const k = g.length; while (g.length < 5) g.push(84); let n = 0; for (const x of g) n = n * 85 + x; out.push(...[(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].slice(0, k - 1)); } return Uint8Array.from(out); }
const GLYPHS = { space: " ", exclam: "!", quotedbl: '"', numbersign: "#", dollar: "$", percent: "%", ampersand: "&", quotesingle: "'", quoteright: "’", quoteleft: "‘", parenleft: "(", parenright: ")", asterisk: "*", plus: "+", comma: ",", hyphen: "-", minus: "-", period: ".", slash: "/", zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", colon: ":", semicolon: ";", less: "<", equal: "=", greater: ">", question: "?", at: "@", bracketleft: "[", backslash: "\\", bracketright: "]", underscore: "_", braceleft: "{", bar: "|", braceright: "}", bullet: "•", endash: "–", emdash: "—", quotedblleft: "“", quotedblright: "”", ellipsis: "…", fi: "fi", fl: "fl", ff: "ff", ffi: "ffi", ffl: "ffl", degree: "°", copyright: "©", registered: "®", trademark: "™", Euro: "€", sterling: "£", nbspace: " ", dotlessi: "ı", germandbls: "ß", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", oslash: "ø", Oslash: "Ø" };
const MARKS = { acute: "\u0301", grave: "\u0300", circumflex: "\u0302", dieresis: "\u0308", tilde: "\u0303", ring: "\u030a", cedilla: "\u0327", caron: "\u030c" };
const glyph = (n) => { if (GLYPHS[n] !== undefined) return GLYPHS[n]; if (/^[A-Za-z]$/.test(n)) return n; const u = /^(?:uni|u)([0-9A-F]{4,6})$/.exec(n); if (u) return String.fromCodePoint(parseInt(u[1].slice(0, 6), 16) % 0x110000); const a = /^([A-Za-z])(acute|grave|circumflex|dieresis|tilde|ring|cedilla|caron)$/.exec(n); return a ? (a[1] + MARKS[a[2]]).normalize("NFC") : null; };
/** What each code of a font stands for, as the file says it (ToUnicode): { map, two } */
function cmap(t) {
  const map = new Map(), uni = (h) => { let s = ""; for (let i = 0; i + 3 < h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s || String.fromCharCode(parseInt(h || "0", 16)); }, hex = (x) => x.replace(/[^0-9a-f]/gi, "");
  const span = /begincodespacerange\s*<([0-9a-f\s]+)>/i.exec(t); let bytes = span ? hex(span[1]).length / 2 : 0;
  for (const b of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of b[1].matchAll(/<([0-9a-f\s]*)>\s*<([0-9a-f\s]*)>/gi)) { bytes ||= hex(m[1]).length / 2; map.set(parseInt(hex(m[1]), 16), uni(hex(m[2]))); }
  for (const b of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of b[1].matchAll(/<([0-9a-f\s]*)>\s*<([0-9a-f\s]*)>\s*(?:<([0-9a-f\s]*)>|\[([^\]]*)\])/gi)) {
    const a = parseInt(hex(m[1]), 16), z = Math.min(parseInt(hex(m[2]), 16), a + 65535); bytes ||= hex(m[1]).length / 2;
    if (m[3] !== undefined) { const u = uni(hex(m[3])), last = u.charCodeAt(u.length - 1); for (let c = a; c <= z; c++) map.set(c, u.slice(0, -1) + String.fromCharCode(last + c - a)); } else [...m[4].matchAll(/<([0-9a-f\s]*)>/gi)].forEach((x, i) => map.set(a + i, uni(hex(x[1]))));
  }
  return { map, two: bytes === 2 };
}
const pdfWords = (s) => (s.startsWith("\xfe\xff") ? new TextDecoder("utf-16be").decode(Uint8Array.from(s.slice(2), (c) => c.charCodeAt(0))) : s.startsWith("\xef\xbb\xbf") ? new TextDecoder().decode(Uint8Array.from(s.slice(3), (c) => c.charCodeAt(0))) : new TextDecoder("windows-1252").decode(Uint8Array.from(s, (c) => c.charCodeAt(0))));
const DANGER = list("JS JavaScript Launch EmbeddedFile EmbeddedFiles EF AF RichMedia XFA SubmitForm ImportData GoToE GoToR Movie Sound Rendition Screen 3D AA");
async function pdf(name, b) {
  if (latin(b, 0, 5) !== "%PDF-") return odd("is not the kind of file its name says.");
  const s = latin(b), end = s.lastIndexOf("%%EOF"); if (end < 0) return odd("is damaged. Save it again."); if (s.length - end > 1200) return odd("has something more behind the PDF. Save it again.");
  const objs = new Map(), streams = [], trailers = [], left = { n: UNPACKED_MAX }, get = (v, n = 0) => (v && typeof v === "object" && typeof v.r === "number" && n < 20 ? get(objs.has(v.r) ? objs.get(v.r).v : null, n + 1) : v), D = (v) => { const x = get(v); return x && x.d ? x.d : null; };
  const find = /(?:^|[^0-9])(\d{1,10})[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+obj(?![A-Za-z])|(?:^|[\0\t\n\f\r ])trailer(?![A-Za-z])/g; let m, total = 0;
  while ((m = find.exec(s))) {
    if (++total > PDF_OBJECTS) return odd("is too big inside to be checked.");
    const r = new Reader(s, find.lastIndex), v = r.read(); if (m[1] === undefined) { if (v && v.d) trailers.push(v.d); find.lastIndex = Math.max(find.lastIndex, r.at); continue; }
    const o = { v, from: -1, to: -1 }; r.gap();
    if (v && v.d && s.startsWith("stream", r.at)) { let from = r.at + 6; if (s[from] === "\r") from++; if (s[from] === "\n") from++; const len = v.d.Length, fits = (n) => typeof n === "number" && n >= 0 && /^[\r\n ]{0,3}endstream/.test(s.slice(from + n, from + n + 14)); let to = fits(len) ? from + len : s.indexOf("endstream", from); if (to < 0) return odd("is damaged. Save it again."); o.from = from; o.to = to; o.sure = fits(len); streams.push(o); find.lastIndex = to + 9; }
    else find.lastIndex = Math.max(find.lastIndex, r.at);
    objs.set(Number(m[1]), o);
  }
  const bytesOf = async (o) => {
    if (o.out !== undefined) return o.out; const len = get(o.v.d.Length); let to = o.to; if (!o.sure) { if (typeof len === "number" && /^[\r\n ]{0,3}endstream/.test(s.slice(o.from + len, o.from + len + 14))) to = o.from + len; else { if (s[to - 1] === "\n") to--; if (s[to - 1] === "\r") to--; } }
    let x = b.subarray(o.from, to); const F = get(o.v.d.Filter ?? o.v.d.F), fs = (Array.isArray(F) ? F : F ? [F] : []).map((f) => (get(f) || {}).n), P = get(o.v.d.DecodeParms ?? o.v.d.DP), ps = (Array.isArray(P) ? P : [P]).map(D);
    for (const [i, f] of fs.entries()) {
      if (f === "FlateDecode" || f === "Fl") { x = await inflate(x, left); if (x && ps[i] && Number(get(ps[i].Predictor)) > 1) x = null; } else if (f === "ASCII85Decode" || f === "A85") x = ascii85(latin(x).replace(/^\s*<~/, "")); else if (f === "ASCIIHexDecode" || f === "AHx") { const h = latin(x).replace(/>[\s\S]*$/, "").replace(/[^0-9a-f]/gi, ""); x = Uint8Array.from({ length: Math.ceil(h.length / 2) }, (_, k) => parseInt(h.slice(k * 2, k * 2 + 2).padEnd(2, "0"), 16)); } else x = null;
      if (!x) break;
    }
    return (o.out = x);
  };
  for (const o of [...streams]) if ((get(o.v.d.Type) || {}).n === "ObjStm") {
    const x = await bytesOf(o); if (!x) return odd("is put together in a way that can’t be checked. Save it again (for example with Print, Save as PDF).");
    const t = latin(x), n = Number(get(o.v.d.N)) || 0, first = Number(get(o.v.d.First)) || 0, r = new Reader(t), at = []; for (let i = 0; i < n && i < PDF_OBJECTS; i++) { const k = r.read(false), off = r.read(false); if (typeof k !== "number" || typeof off !== "number") break; at.push([k, off]); }
    for (const [k, off] of at) { if (++total > PDF_OBJECTS) return odd("is too big inside to be checked."); const v = new Reader(t, first + off).read(); if (!objs.has(k)) objs.set(k, { v, from: -1, to: -1 }); else objs.set(k + "/" + first + "/" + off, { v, from: -1, to: -1 }); }
  }
  for (const o of streams) if ((get(o.v.d.Type) || {}).n === "XRef") trailers.push(o.v.d);
  if (trailers.some((t) => t.Encrypt)) return odd("is locked. Save it without a password, then send the skill.");
  const links = [], more = [];
  const walk = (v, n = 0) => { if (!v || typeof v !== "object" || n > 60) return; if (Array.isArray(v)) { for (const x of v) walk(x, n + 1); return; } if (typeof v.n === "string") { if (DANGER.has(v.n)) odd("has a program or another file inside it. Save it again (for example with Print, Save as PDF)."); return; } if (!v.d) return;
    for (const [k, x] of Object.entries(v.d)) { if (DANGER.has(k)) odd("has a program or another file inside it. Save it again (for example with Print, Save as PDF)."); if (k === "URI") { const u = get(x); if (u && typeof u.s === "string") links.push(pdfWords(u.s)); } if (["Contents", "T", "TU", "V", "Alt", "ActualText", "Title"].includes(k)) { const u = get(x); if (u && typeof u.s === "string" && u.s.trim()) more.push(pdfWords(u.s)); } walk(x, n + 1); } };
  for (const o of objs.values()) walk(o.v);
  for (const t of trailers) walk({ d: t });
  const root = trailers.map((t) => D(t.Root)).filter(Boolean).at(-1) || [...objs.values()].map((o) => D(o.v)).find((d) => d && (get(d.Type) || {}).n === "Catalog"); if (!root) return odd("is damaged. Save it again.");
  const open = D(root.OpenAction); if (open && !["GoTo", "Named"].includes((get(open.S) || {}).n)) return odd("does something by itself when it is opened. Save it again (for example with Print, Save as PDF).");
  // The pages' words, in their order.
  const out = [], seen = new Set(), did = new Set(); let good = 0, bad = 0, pictures = 0, unseen = 0, page = 0;
  const streamOf = (v) => { let x = v; for (let i = 0; x && typeof x.r === "number" && i < 20; i++) { const o = objs.get(x.r); if (o && o.from >= 0) return o; x = o && o.v; } return null; };
  const fonts = new Map(), fontOf = async (ref) => {
    const key = ref && ref.r ? ref.r : ref; if (fonts.has(key)) return fonts.get(key); const f = D(ref) || Object.create(null), sub = (get(f.Subtype) || {}).n, tu = streamOf(f.ToUnicode), o = { two: sub === "Type0", w: null, first: 0, dw: 500, map: null, of: null };
    if (tu) { did.add(tu); const x = await bytesOf(tu); if (x) { const c = cmap(latin(x)); if (c.map.size) { o.map = c.map; o.two = sub === "Type0" ? true : c.two; } } }
    if (sub === "Type0") { const kid = D((get(f.DescendantFonts) || [])[0]), W = kid && get(kid.W); o.dw = kid && typeof get(kid.DW) === "number" ? get(kid.DW) : 1000; o.cw = new Map(); if (Array.isArray(W)) for (let i = 0; i < W.length; ) { const a = get(W[i]), x = get(W[i + 1]); if (Array.isArray(x)) { x.forEach((n, k) => o.cw.set(a + k, get(n))); i += 2; } else { for (let c = a; c <= x && c - a < 5000; c++) o.cw.set(c, get(W[i + 2])); i += 3; } } }
    else { const W = get(f.Widths); if (Array.isArray(W)) { o.w = W.map((n) => get(n)); o.first = Number(get(f.FirstChar)) || 0; } const E = get(f.Encoding), diff = E && E.d && get(E.d.Differences), kinds = E && (E.n || (E.d && (get(E.d.BaseEncoding) || {}).n)); const dec = new TextDecoder(kinds === "MacRomanEncoding" ? "macintosh" : "windows-1252"), names = new Map(); if (Array.isArray(diff)) { let c = 0; for (const x of diff) { const v = get(x); if (typeof v === "number") c = v; else if (v && typeof v.n === "string") names.set(c++, glyph(v.n)); } }
      o.of = (c) => (names.has(c) ? names.get(c) : sub === "Type3" ? null : dec.decode(Uint8Array.of(c))); }
    fonts.set(key, o); return o;
  };
  const show = async (t, res, deep) => {
    const r = new Reader(t), args = [], F = D(res && res.Font) || {}, X = D(res && res.XObject) || {}; let font = null, size = 12, mode = 0, x = 0, y = 0, lx = 0, ly = 0, sx = 1, lead = 0, endX = null, endY = null, line = "", steps = 0;
    const put = (str) => {
      if (endY !== null && Math.abs(y - endY) > Math.max(1, Math.abs(size * sx) * 0.4)) { out.push(line); line = ""; } else if (endX !== null && x - endX > Math.abs(size * sx) * 0.18 && line && !/\s$/.test(line)) line += " ";
      const f = font || { of: (c) => String.fromCharCode(c), dw: 500, two: false, w: null, first: 0 }; let w = 0;
      for (let i = 0; i < str.length; i += f.two ? 2 : 1) { const c = f.two ? str.charCodeAt(i) * 256 + (str.charCodeAt(i + 1) || 0) : str.charCodeAt(i), u = f.map ? f.map.get(c) : f.of ? f.of(c) : null; const u2 = u === undefined && f.of ? f.of(c) : u; w += f.w ? Number(f.w[c - f.first]) || f.dw : f.cw ? Number(f.cw.get(c) ?? f.dw) : f.dw; if (typeof u2 === "string" && u2 && !/^[\0\ufffd]+$/.test(u2)) { line += u2; if (u2.trim()) { good++; if (mode === 3 || mode === 7) unseen++; } } else { line += "□"; bad++; } }
      x += (w / 1000) * size * sx; endX = x; endY = y;
    };
    for (;;) {
      const v = r.read(false); if (v === undefined) break; if (++steps > 3_000_000) odd("is too big inside to be checked.");
      if (!v || typeof v !== "object" || Array.isArray(v) || typeof v.op !== "string") { args.push(v); if (args.length > 200) args.shift(); continue; }
      const a = (i) => Number(args[args.length + i]) || 0;
      switch (v.op) {
        case "BT": x = y = lx = ly = 0; sx = 1; break;
        case "Tf": { const n = args.at(-2); font = n && n.n !== undefined && F[n.n] !== undefined ? await fontOf(F[n.n]) : null; size = a(-1) || 1; break; }
        case "Tr": mode = a(-1); break; case "TL": lead = a(-1); break;
        case "Td": case "TD": lx += a(-2) * sx; ly += a(-1) * sx; x = lx; y = ly; if (v.op === "TD") lead = -a(-1); break;
        case "Tm": sx = Math.hypot(a(-6), a(-5)) || 1; lx = x = a(-2); ly = y = a(-1); break;
        case "T*": ly -= lead * sx; x = lx; y = ly; break;
        case "Tj": if (args.at(-1) && typeof args.at(-1).s === "string") put(args.at(-1).s); break;
        case "'": case "\"": ly -= (lead || size) * sx; x = lx; y = ly; if (args.at(-1) && typeof args.at(-1).s === "string") put(args.at(-1).s); break;
        case "TJ": for (const p of Array.isArray(args.at(-1)) ? args.at(-1) : []) { if (p && typeof p.s === "string") put(p.s); else if (typeof p === "number") x -= (p / 1000) * size * sx; } break;
        case "BI": { pictures++; const id = r.s.indexOf("ID", r.at), e = id < 0 ? -1 : r.s.slice(id).search(/[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/); if (e < 0) return odd("is damaged. Save it again."); r.at = id + e + 3; break; }
        case "Do": { const n = args.at(-1), o = n && X[n.n] !== undefined ? streamOf(X[n.n]) : null, kind = o && (get(o.v.d.Subtype) || {}).n; if (kind === "Image") pictures++; else if (kind === "Form" && deep < 8) { if (line) { out.push(line); line = ""; } did.add(o); const d = await bytesOf(o); if (!d) return odd("has words that can’t be read, so it can’t be checked. Save it again (for example with Print, Save as PDF)."); await show(latin(d), D(o.v.d.Resources) || res, deep + 1); } break; }
        default:
      }
      args.length = 0;
    }
    if (line) out.push(line);
  };
  const kids = async (ref, res, n) => {
    const d = D(ref); if (!d || n > 40 || seen.has(d)) return; seen.add(d); const mine = D(d.Resources) || res, K = get(d.Kids);
    if (Array.isArray(K)) { for (const k of K) await kids(k, mine, n + 1); return; }
    if (++page > PDF_PAGES) odd("has too many pages to be checked."); out.push((out.length ? "\n" : "") + "Page " + page); let t = "";
    const C = get(d.Contents), all = Array.isArray(C) ? C : d.Contents ? [d.Contents] : []; for (const c of all) { const o = streamOf(c); if (!o) continue; did.add(o); const x = await bytesOf(o); if (!x) odd("has words that can’t be read, so it can’t be checked. Save it again (for example with Print, Save as PDF)."); t += latin(x) + "\n"; }
    await show(t, mine, 0);
  };
  await kids(root.Pages, null, 0);
  if (!page) return odd("has no pages that can be read. Save it again.");
  if (!good) return odd("has no words that can be read. It may be a scan: type the words in a text file, or add it as a picture.");
  if (bad > good / 20) return odd("has words that can’t be read, so it can’t be checked. Save it again (for example with Print, Save as PDF), or as a Word or text file.");
  // (Words in no page: an older version of one, or put there for a program to find.)
  const before = out.length; for (const o of streams) { if (did.has(o)) continue; const k = (get(o.v.d.Subtype) || {}).n, ty = (get(o.v.d.Type) || {}).n; if (k === "Image" || ty === "XRef" || ty === "ObjStm" || o.v.d.Length1 !== undefined || /^(?:Type1C|CIDFontType0C|OpenType)$/.test(k || "") || o.v.d.N !== undefined) continue; const x = await bytesOf(o); if (!x) continue; const t = latin(x); if (ty === "Metadata" || /<x:xmpmeta|<rdf:RDF/.test(t)) { const l = wordsIn(bare(new TextDecoder().decode(x)).replace(/<\/(?:li|[A-Za-z]+)>/g, (e) => e + "\n")).filter((w) => /\p{L}{3}/u.test(w) && !/^(?:uuid:|application\/pdf$)/.test(w.trim())); more.push(...l); } else if (/\bBT\b[\s\S]*\bET\b/.test(t)) await show(t, D(o.v.d.Resources), 0); }
  if (out.length > before) { out.splice(before, 0, "\nWords in the file that are on no page"); }
  const info = trailers.map((t) => D(t.Info)).filter(Boolean).at(-1) || {}, about = [["Made by", "Author"], ["Title", "Title"], ["Subject", "Subject"], ["Keywords", "Keywords"]].map(([k, n]) => { const v = get(info[n]); return [k, v && typeof v.s === "string" ? pdfWords(v.s).replace(/\s+/g, " ").trim() : ""]; }).filter((x) => x[1] && !NOBODY.test(x[1])), known = new Set(about.map((x) => x[1])), notes = [];
  const rest = [...new Set(more.map((x) => x.trim()))].filter((x) => x && !known.has(x)); if (rest.length) out.push("\nNotes, fields and descriptions in the file", ...rest);
  if (about.length) out.push("\nWhat the file says about itself", ...about.map(([k, v]) => k + ": " + v));
  if (links.length) out.push("\nLinks in the file", ...new Set(links));
  if (about.some(([k]) => k === "Made by")) notes.push(note("person", "The file says who made it: " + about[0][1].slice(0, 60) + "."));
  if (pictures) notes.push(note("picture", "It has pictures inside, which can’t be read or shown here."));
  if (unseen) notes.push(note("unseen", "It has words that can’t be seen on the page. They are shown here too."));
  if (bad) notes.push(note("unread", "A few letters could not be read. They are shown as □."));
  return { kind: "pdf", words: out.join("\n"), notes, links };
}

// ── PICTURES ──
const u16 = (b, i, le) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]), u32 = (b, i, le) => (le ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 16777216 : b[i] * 16777216 + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]));
/** What a camera wrote in the picture: words, and whether it says where it was taken. */
function exif(b) {
  const out = { words: [], gps: false }; if (b.length < 12) return out; const le = b[0] === 0x49, seen = new Set();
  const ifd = (at) => { if (at < 8 || at + 2 > b.length || seen.has(at)) return; seen.add(at); const n = u16(b, at, le);
    for (let i = 0; i < n && at + 14 + i * 12 <= b.length + 2; i++) { const e = at + 2 + i * 12, tag = u16(b, e, le), type = u16(b, e + 2, le), c = u32(b, e + 4, le), size = c * ({ 1: 1, 2: 1, 3: 2, 4: 4, 7: 1 }[type] || 8), from = size <= 4 ? e + 8 : u32(b, e + 8, le);
      if (tag === 0x8825) { const g = u32(b, e + 8, le); if (g + 2 <= b.length && u16(b, g, le) > 1) out.gps = true; } else if (tag === 0x8769) ifd(u32(b, e + 8, le));
      else if ([0x10e, 0x13b, 0x8298, 0x9286, 0x9c9b, 0x9c9c, 0x9c9d, 0x9c9e, 0x9c9f, 0xa430].includes(tag) && from + size <= b.length && size < 65536) { const d = b.subarray(from, from + size), t = (tag >= 0x9c9b && tag <= 0x9c9f ? new TextDecoder("utf-16le").decode(d) : new TextDecoder().decode(tag === 0x9286 ? d.subarray(8) : d)).replace(/[\p{Cc}\ufffd]+/gu, " ").trim(); if (t) out.words.push(t); } } };
  ifd(u32(b, 4, le)); return out;
}
const xmp = (t) => ({ words: [...wordsIn(bare(t).replace(/<\/[A-Za-z]+>/g, (e) => e + "\n")), ...[...t.matchAll(/\b(?:dc|photoshop|xmp|Iptc4xmpCore|xmpRights):(?!CreatorTool)[A-Za-z]+="([^"]{2,2000})"/g)].map((m) => entity(m[1]))].filter((l) => /\p{L}{2}/u.test(l) && !/^(?:uuid:|xmp\.|image\/)/.test(l.trim())), gps: /GPSL(?:at|ong)itude/.test(t) });
const strings = (b) => (latin(b).match(/[\x20-\x7e]{8,}/g) || []);
function picture(name, b, type) {
  const say = [], add = (x) => { say.push(...x.words); gps ||= x.gps; }, tail = () => odd("has something more in it than a picture. Save it again as a new picture, then send the skill."), wrong = () => odd("is not the kind of file its name says."); let w = 0, h = 0, gps = false; const utf = (x) => new TextDecoder().decode(x);
  if (type === "image/png") {
    if (latin(b, 0, 8) !== "\x89PNG\r\n\x1a\n") return wrong(); let at = 8, end = false;
    while (at + 12 <= b.length) { const n = u32(b, at), k = latin(b, at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (at + 12 + n > b.length) break; if (k === "IHDR") { w = u32(d, 0); h = u32(d, 4); } else if (k === "tEXt") say.push(latin(d).replace(/\0/g, ": ")); else if (k === "iTXt") { const t = utf(d); if (/<x:xmpmeta|<rdf:RDF/.test(t)) add(xmp(t)); else say.push(d[d.indexOf(0) + 1] ? odd("has words in it that can’t be read. Save it again as a new picture.") : t.replace(/\0+/g, ": ")); } else if (k === "zTXt") odd("has words in it that can’t be read. Save it again as a new picture."); else if (k === "eXIf") add(exif(d)); at += 12 + n; if (k === "IEND") { end = true; break; } }
    if (!end || !w) return odd("is damaged. Save it again."); if (at < b.length) return tail();
  } else if (type === "image/jpeg") {
    if (latin(b, 0, 3) !== "\xff\xd8\xff") return wrong(); let at = 2;
    for (;;) { while (b[at] === 0xff && b[at + 1] === 0xff) at++; if (b[at] !== 0xff || at + 4 > b.length) return odd("is damaged. Save it again."); const k = b[at + 1], n = u16(b, at + 2), d = b.subarray(at + 4, at + 2 + n), t = latin(d, 0, 40);
      if (k === 0xda) break; if (k >= 0xc0 && k <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(k)) { h = u16(d, 1); w = u16(d, 3); } else if (k === 0xe1 && t.startsWith("Exif\0\0")) add(exif(d.subarray(6))); else if (k === 0xe1 && /^http:\/\/ns\.adobe\.com\//.test(t)) add(xmp(utf(d))); else if (k === 0xfe) say.push(utf(d)); else if (k > 0xe0 && k <= 0xef && !/^(?:ICC_PROFILE|MPF|Adobe|JFXX|Ducky)/.test(t)) say.push(...strings(d)); at += 2 + n; }
    let e = b.length; while (e > 2 && (b[e - 1] === 0 || b[e - 1] === 10 || b[e - 1] === 13)) e--; if (!w) return odd("is damaged. Save it again.");
    // (After the picture's data the only marks are those of its next parts and its end.)
    for (let i = at + 2 + u16(b, at + 2); i < e; i++) if (b[i] === 0xff) { const k = b[i + 1]; if (k === 0 || (k >= 0xd0 && k <= 0xd7) || k === 0xff) continue; if (k === 0xd9) { if (e - i - 2 > 0) return tail(); break; } if (k === undefined) return odd("is damaged. Save it again."); i += 1 + u16(b, i + 2); }
  } else if (type === "image/webp") {
    if (latin(b, 0, 4) !== "RIFF" || latin(b, 8, 12) !== "WEBP") return wrong(); const all = u32(b, 4, true) + 8; if (b.length > all + 1) return tail(); if (b.length < all - 1) return odd("is damaged. Save it again.");
    for (let at = 12; at + 8 <= b.length; ) { const k = latin(b, at, at + 4), n = u32(b, at + 4, true), d = b.subarray(at + 8, at + 8 + n); if (k === "VP8X") { w = 1 + (d[4] | (d[5] << 8) | (d[6] << 16)); h = 1 + (d[7] | (d[8] << 8) | (d[9] << 16)); } else if (k === "VP8 " && !w) { w = u16(d, 6, true) & 16383; h = u16(d, 8, true) & 16383; } else if (k === "VP8L" && !w) { const v = u32(d, 1, true); w = (v & 16383) + 1; h = ((v >>> 14) & 16383) + 1; } else if (k === "EXIF") add(exif(latin(d, 0, 4) === "Exif" ? d.subarray(6) : d)); else if (k === "XMP ") add(xmp(utf(d))); else if (!["ALPH", "ANIM", "ANMF", "ICCP", "VP8 ", "VP8L"].includes(k)) say.push(...strings(d)); at += 8 + n + (n & 1); }
    if (!w) return odd("is damaged. Save it again.");
  } else {
    if (!/^GIF8[79]a/.test(latin(b, 0, 6))) return wrong(); w = u16(b, 6, true); h = u16(b, 8, true); let at = 13 + (b[10] & 128 ? 3 * 2 ** ((b[10] & 7) + 1) : 0), end = false; const blocks = (keep) => { let t = ""; for (;;) { const n = b[at++]; if (n === undefined) return odd("is damaged. Save it again."); if (!n) return t; if (keep) t += latin(b, at, at + n); at += n; } };
    while (at < b.length) { const k = b[at++]; if (k === 0x3b) { end = true; break; } if (k === 0x2c) { at += 9; const f = b[at - 1]; if (f & 128) at += 3 * 2 ** ((f & 7) + 1); at++; blocks(false); } else if (k === 0x21) { const l = b[at++], t = blocks(l === 0xfe || l === 0xff || l === 1); if (l === 0xfe || l === 1) say.push(t); else if (l === 0xff && !/^NETSCAPE|^ANIMEXTS/.test(t)) say.push(...(t.match(/[\x20-\x7e]{8,}/g) || [])); } else return odd("is damaged. Save it again."); }
    if (!end) return odd("is damaged. Save it again."); if (at < b.length) return tail();
  }
  if (!w || !h || w > 20_000 || h > 20_000) return odd("is damaged. Save it again.");
  const words = [...new Set(say.map((x) => x.trim()).filter(Boolean))], notes = [note("picture", "What a picture shows can’t be checked by a computer. Look at it.")];
  if (gps) notes.push(note("person", "The picture says where it was taken."));
  return { kind: "picture", words: "A picture, " + w + " × " + h + "." + (words.length ? "\n\nWords kept in the picture’s file\n" + words.join("\n") : ""), notes, links: [], picture: { type, w, h } };
}
