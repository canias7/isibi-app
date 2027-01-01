// WHAT A WORD, POWERPOINT OR EXCEL FILE SAYS, AS TEXT (2026-12-31), and the parts of a workbook for ms365-xlsx.mjs. The files are zips of XML; each part is
// read with a few patterns, nothing in it is run, and a zip made to swell stops at the size it says it has (mate-skill-read.mjs unzip).
import { zipList, unzip } from "./mate-skill-read.mjs";
import { Say } from "./own-words.mjs";

const PART_MAX = 25_000_000, ALL_MAX = 40_000_000; // (opened in the Worker, which has 128 MB for everybody it is serving)
const DAMAGED = "That file could not be opened. It may be damaged, or not be what its name says.";
const NAMES = { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'" };
export const unesc = (s) => String(s).replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => { if (n) return Object.hasOwn(NAMES, n) ? NAMES[n] : m; const c = h ? Number.parseInt(h, 16) : Number(d); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ""; });
/** One attribute of a tag ("r" of <c r="A1">), "" when it has none. */
export const attr = (tag, name) => { const m = new RegExp("(?:^|[\\s])" + name.replace(/[:.]/g, "\\$&") + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')").exec(tag); return m ? unesc(m[1] ?? m[2]) : ""; };

/** An Office file's parts: { names, has(name), text(name), bytes(name), zip, all }. A Say for what is no such file. */
export function officeParts(b) {
  // (An old one, .doc .xls .ppt, and one with a password are another kind of file altogether.)
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) throw new Say("That file is locked with a password, or is from before 2007, so it can’t be read here.");
  const zip = zipList(b); if (!zip || !zip.length) throw new Say(DAMAGED);
  const by = new Map(zip.map((e) => [e.name, e])); let sum = 0;
  const bytes = async (n) => { const e = by.get(n); if (!e) return null; if (e.usize > PART_MAX || (sum += e.usize) > ALL_MAX) throw new Say("That file is too big to be read here. Take it to the computer instead (read_file with as “file”)."); try { return await unzip(b, e); } catch { throw new Say(DAMAGED); } };
  return { zip, all: b, names: zip.map((e) => e.name), has: (n) => by.has(n), bytes, text: async (n) => { const x = await bytes(n); return x ? new TextDecoder().decode(x) : ""; } };
}
/** What a part points to: id → { to, type }. */
export async function relsOf(p, name) {
  const at = name.lastIndexOf("/"), dir = name.slice(0, at + 1), xml = await p.text(dir + "_rels/" + name.slice(at + 1) + ".rels"), out = new Map();
  for (const [t] of xml.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
    if (/external/i.test(attr(t, "TargetMode"))) continue;
    const target = attr(t, "Target"), seg = []; for (const s of (target.startsWith("/") ? target.slice(1) : dir + target).split("/")) if (s === "..") seg.pop(); else if (s && s !== ".") seg.push(s);
    out.set(attr(t, "Id"), { to: seg.join("/"), type: attr(t, "Type").split("/").pop() });
  }
  return out;
}
/** The words of a stretch of Word's or PowerPoint's XML: its text, tabs and line breaks. */
const wordsIn = (xml) => [...xml.matchAll(/<(?:w|a):t(?:\s[^>]*)?>([^<]*)<\/(?:w|a):t>|<w:tab\/>|<w:noBreakHyphen\/>|<(?:w|a):br\b[^>]*\/>|<w:cr\/>/g)].map((m) => (m[1] !== undefined ? unesc(m[1]) : m[0].startsWith("<w:tab") ? "\t" : m[0].startsWith("<w:no") ? "-" : "\n")).join("");
/** XML without every <tag>…</tag>. Two are left out of what is read, as they say a thing twice: an older look of the same drawing for programs that can't show
 *  the newer one (mc:Fallback), and, with changes tracked, the place something was moved from (w:moveFrom). */
const without = (xml, tag) => { let out = "", at = 0; for (const [a, b] of blocks(xml, tag)) { out += xml.slice(at, a); at = b; } return out + xml.slice(at); };

async function docx(p) {
  const main = [...(await relsOf(p, "")).values()].find((r) => r.type === "officeDocument"), name = main && p.has(main.to) ? main.to : "word/document.xml", xml = without(without(await p.text(name), "mc:Fallback"), "w:moveFrom");
  if (!xml) throw new Say(DAMAGED);
  const line = (x) => { const style = attr((/<w:pStyle\b[^>]*>/.exec(x) || [""])[0], "w:val"), h = /^(?:heading|titre|(?:ü|)berschrift|t(?:í|)tulo|titolo)\s*(\d)/i.exec(style), t = wordsIn(x); return !t.trim() ? "" : h ? "#".repeat(Number(h[1])) + " " + t : /^title$/i.test(style) ? "# " + t : /<w:numPr\b/.test(x) ? "- " + t : t; };
  // (A text box stands inside a paragraph and has paragraphs of its own: they come after the paragraph's words. Cut at the first end of a paragraph, the words after
  // a box were lost. 2027-01-01.)
  const para = (x) => { const box = blocks(x, "w:txbxContent"); return box.length ? [line(without(x, "w:txbxContent")), ...box.flatMap(([a, b]) => read(x.slice(a + 1, b)))] : [line(x)]; }, paras = (x) => blocks(x, "w:p").flatMap(([a, b]) => para(x.slice(a, b)));
  // (A table row by row; one inside another is read as words of its cell.)
  const rows = (t) => blocks(t, "w:tr").map(([a, b]) => { const row = t.slice(a, b); return "| " + blocks(row, "w:tc").map(([c, d]) => paras(row.slice(c, d)).filter(Boolean).join(" ").replace(/\s+/g, " ")).join(" | ") + " |"; });
  const read = (x) => blocks(x, "(?:w:p|w:tbl)").flatMap(([a, b]) => (x.startsWith("<w:tbl", a) ? rows : para)(x.slice(a, b)));
  const out = read(xml.slice(Math.max(0, xml.indexOf("<w:body"))));
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** Where each outermost <tag>…</tag> begins and ends. */
function blocks(xml, tag) {
  const out = []; let deep = 0, from = 0;
  for (const m of xml.matchAll(new RegExp("<(/?)" + tag + "(?=[\\s>/])[^>]*?(/?)>", "g"))) {
    if (m[2]) continue; // (empty)
    if (!m[1]) { if (deep++ === 0) from = m.index; } else if (deep > 0 && --deep === 0) out.push([from, m.index + m[0].length]);
  }
  return out;
}
async function pptx(p) {
  const main = "ppt/presentation.xml", xml = await p.text(main); if (!xml) throw new Say(DAMAGED);
  const rels = await relsOf(p, main), out = []; let n = 0;
  for (const [t] of xml.matchAll(/<p:sldId\b[^>]*>/g)) {
    const r = rels.get(attr(t, "r:id")); if (!r || !p.has(r.to)) continue; n++;
    const paras = (x) => [...x.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g)].map((m) => wordsIn(m[1]).trim()).filter(Boolean), s = without(await p.text(r.to), "mc:Fallback"), note = [...(await relsOf(p, r.to)).values()].find((x) => x.type === "notesSlide");
    const notes = note && p.has(note.to) ? blocks(await p.text(note.to), "p:sp") : [], nx = notes.length ? await p.text(note.to) : "", said = notes.map(([a, b]) => nx.slice(a, b)).filter((x) => /type="body"/.test(x)).flatMap(paras);
    out.push("## Slide " + n + (/<p:sld\b[^>]*\bshow="0"/.test(s) ? " (hidden)" : "") + "\n" + (paras(s).join("\n") || "(no words)") + (said.length ? "\nNotes: " + said.join("\n") : ""));
  }
  return out.join("\n\n") || "(no slides)";
}

// ── A WORKBOOK ──
export const colName = (n) => { let s = ""; for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
export const colNumber = (s) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export const ROWS_MAX = 1_048_576, COLS_MAX = 16_384;
/** "B2" or "B2:D9" (also with $): { c1, r1, c2, r2 }, or null. */
export function rangeOf(s) {
  const m = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Z]{1,3})\$?([1-9]\d{0,6}))?$/i.exec(String(s || "").trim()); if (!m) return null;
  const a = colNumber(m[1]), b = m[3] ? colNumber(m[3]) : a, c = Number(m[2]), d = m[4] ? Number(m[4]) : c;
  return Math.max(a, b) > COLS_MAX || Math.max(c, d) > ROWS_MAX ? null : { c1: Math.min(a, b), r1: Math.min(c, d), c2: Math.max(a, b), r2: Math.max(c, d) };
}
export const rangeName = ({ c1, r1, c2, r2 }) => colName(c1) + r1 + (c1 === c2 && r1 === r2 ? "" : ":" + colName(c2) + r2);
const DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
/** An Excel workbook opened: { parts, main, book (its XML), rels, sheets: [{ name, path, hidden }], strings(), styles(), day0 }. */
export async function openBook(b) {
  const parts = officeParts(b), root = [...(await relsOf(parts, "")).values()].find((r) => r.type === "officeDocument"), main = root && parts.has(root.to) ? root.to : "xl/workbook.xml", book = await parts.text(main);
  // (Some programs write every tag with a name in front, "x:sheets". It is a good workbook, and Excel writes it the usual way when it saves it.)
  if (!/<sheets>/.test(book)) throw new Say(/\.bin$/.test(main) ? "That workbook is an .xlsb file, which can’t be read here. Save it as .xlsx in Excel first." : /<\w+:sheets>/.test(book) ? "That workbook was written by another program in a way that can’t be read here. Open it in Excel and save it once, or take the file to the computer." : DAMAGED);
  const rels = await relsOf(parts, main), sheets = [...book.matchAll(/<sheet\b[^>]*>/g)].map(([t]) => { const r = rels.get(attr(t, "r:id")); return { name: attr(t, "name"), path: r ? r.to : "", hidden: /hidden/i.test(attr(t, "state")), chart: !!r && r.type !== "worksheet" }; });
  let strings = null, styles = null; const of = (type) => ([...rels.values()].find((r) => r.type === type) || {}).to || "";
  return {
    parts, main, book, rels, sheets, day0: /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/.test(book) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30),
    async strings() { if (!strings) strings = [...(await parts.text(of("sharedStrings"))).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => inText(m[1] || "")); return strings; },
    /** For each style number: "date", "time", "both" or "" (anything else). */
    async styles() {
      if (styles) return styles;
      const x = await parts.text(of("styles")), own = new Map([...x.matchAll(/<numFmt\b[^>]*>/g)].map(([t]) => [Number(attr(t, "numFmtId")), attr(t, "formatCode").replace(/"[^"]*"|\\.|\[[^\]]*\]|_./g, "")]));
      const kind = (id) => { const f = own.get(id); if (f === undefined) return !DATES.has(id) ? "" : id === 22 ? "both" : (id >= 18 && id <= 21) || (id >= 45 && id <= 47) ? "time" : "date"; const d = /[yd]/i.test(f) || (/m/i.test(f) && !/[hs]/i.test(f)), t = /[hs]/i.test(f); return /general/i.test(f) ? "" : d && t ? "both" : d ? "date" : t ? "time" : ""; };
      styles = [...((/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(x) || [])[1] || "").matchAll(/<xf\b[^>]*>/g)].map(([t]) => kind(Number(attr(t, "numFmtId")) || 0));
      return styles;
    },
  };
}
// (A string's pieces, without the small readings beside Japanese words.)
const inText = (x) => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => unesc(m[1])).join("").replace(/_x([0-9A-F]{4})_/g, (m, h) => String.fromCharCode(Number.parseInt(h, 16)));
/** The sheet a person means by this name, or a Say that says which there are. Left out: the first that is shown. */
export function sheetOf(sheets, name) {
  const real = sheets.filter((s) => !s.chart), want = String(name || "").trim().toLowerCase(), s = want ? real.find((x) => x.name.toLowerCase() === want) : real.find((x) => !x.hidden) || real[0];
  if (!s) throw new Say("There is no sheet called “" + String(name).slice(0, 60) + "”. There are: " + real.map((x) => "“" + x.name + "”").join(", ") + "."); return s;
}
/** A sheet's cells: [{ r, c, v (what it shows), f (its formula) }] and its size. Empty ones are left out. */
export async function cellsOf(book, sheet, within = null) {
  const xml = await book.parts.text(sheet.path), strings = await book.strings(), styles = await book.styles(), out = []; let rows = 0, cols = 0, r = 0;
  for (const m of xml.slice(Math.max(0, xml.indexOf("<sheetData"))).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    r = Number(attr(m[1], "r")) || r + 1; let c = 0;
    for (const x of (m[2] || "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = rangeOf(attr(x[1], "r")); c = at ? at.c1 : c + 1;
      const f = /<f\b[^>]*?(?:\/>|>([^<]*)<\/f>)/.exec(x[2] || ""), raw = (/<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(x[2] || "") || [])[1], t = attr(x[1], "t"); if (raw === undefined && !f && t !== "inlineStr") continue;
      let v = raw === undefined ? (t === "inlineStr" ? inText(x[2]) : "") : t === "s" ? strings[Number(raw)] ?? "" : t === "b" ? (raw === "1" ? "TRUE" : "FALSE") : unesc(raw);
      if (raw !== undefined && (!t || t === "n") && styles[Number(attr(x[1], "s")) || 0] && Number.isFinite(Number(raw))) v = dateSaid(Number(raw), styles[Number(attr(x[1], "s"))], book.day0);
      if (v === "" && !f) continue;
      rows = Math.max(rows, r); cols = Math.max(cols, c);
      if (!within || (r >= within.r1 && r <= within.r2 && c >= within.c1 && c <= within.c2)) out.push({ r, c, v, ...(f ? { f: "=" + unesc(f[1] || ""), shared: !f[1] } : {}) });
    }
  }
  return { cells: out, rows, cols };
}
/** Excel's number for a day or a time, as one. */
export function dateSaid(n, kind, day0) { const d = new Date(day0 + Math.round(n * 86_400) * 1000); if (!Number.isFinite(d.getTime())) return String(n); const s = d.toISOString(); return kind === "time" ? s.slice(11, 19) : kind === "both" ? s.slice(0, 16).replace("T", " ") : s.slice(0, 10); }
/** Rows as lines: the row's number, then its cells, a tab between. `rows`: [[value, …], …], the first at r1, c1. */
export function tableText(rows, r1, c1) {
  const cell = (v) => String(v ?? "").replace(/[\t\r\n]+/g, " ").trim(), w = Math.max(0, ...rows.map((r) => r.length));
  return ["\t" + Array.from({ length: w }, (_, i) => colName(c1 + i)).join("\t"), ...rows.map((r, i) => (r1 + i) + "\t" + r.map(cell).join("\t").replace(/\t+$/, ""))].join("\n");
}
async function xlsx(b) {
  const book = await openBook(b), out = [];
  for (const s of book.sheets.filter((x) => !x.chart)) {
    const { cells, rows, cols } = await cellsOf(book, s), to = Math.min(rows, 2000), grid = Array.from({ length: to }, () => []);
    for (const x of cells) if (x.r <= to) grid[x.r - 1][x.c - 1] = x.v || x.f || ""; // (a formula nobody worked out yet is shown as it is)
    out.push("## Sheet “" + s.name + "”" + (s.hidden ? " (hidden)" : "") + (rows ? "\n" + tableText(grid.map((r) => Array.from({ length: Math.min(cols, 100) }, (_, i) => r[i] ?? "")), 1, 1) + (rows > to || cols > 100 ? "\n(Not shown: " + [rows > to ? (rows - to).toLocaleString("en-US") + " more rows" : "", cols > 100 ? (cols - 100).toLocaleString("en-US") + " more columns" : ""].filter(Boolean).join(" and ") + ". Ask for the file itself to see them.)" : "") : "\n(empty)"));
  }
  return out.join("\n\n");
}
const ext = (n) => (/\.([a-z0-9]+)$/i.exec(n) || ["", ""])[1].toLowerCase();
/** An Office file's words, or null when its name says it is none that can be read here. */
export async function officeText(name, b) {
  const e = ext(name);
  if (/^(?:docx|docm|dotx)$/.test(e)) return docx(officeParts(b)); if (/^(?:pptx|pptm|ppsx|potx)$/.test(e)) return pptx(officeParts(b)); if (/^(?:xlsx|xlsm|xltx)$/.test(e)) return xlsx(b);
  return null;
}
