// CELLS OF A WORKBOOK CHANGED WITHOUT EXCEL (2026-12-31), for a personal OneDrive, where Microsoft has no functions for it. What makes it safe is how little is
// done: only the cells asked for are written anew, inside their own sheet's XML; every other character of that sheet, and every other part of the file (styles,
// charts, pictures, pivot tables, macros, the other sheets), stays as it was, byte for byte. Formulas elsewhere stay and are worked out again when Excel
// opens the file (fullCalcOnLoad). WHAT CAN'T BE DONE THAT WAY IS NOT DONE: a cell inside a merged one, a matrix or a spilled formula, a table's title row,
// a locked sheet, a workbook with a signature or a password. Then it is said, and the file goes to the computer and back.
import { crc32 } from "./mate-skill-read.mjs";
import { Say } from "./own-words.mjs";
import { attr, colName, rangeOf, rangeName, openBook, sheetOf, relsOf } from "./ms365-office.mjs";

const TO_COMPUTER = " That has to be done on the computer: take the file there with OneDrive’s own tools, if OneDrive is connected, change it, and save it back in its place; or the person does it in Excel.";
export const cant = (why) => new Say("Not done: " + why + "." + TO_COMPUTER);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// eslint-disable-next-line no-control-regex
export const textXml = (s) => esc(String(s).replace(/\r\n?/g, "\n").replace(/_x([0-9A-F]{4})_/g, "_x005F_x$1_").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ""));
const enc = new TextEncoder(), meets = (a, b) => a.c1 <= b.c2 && b.c1 <= a.c2 && a.r1 <= b.r2 && b.r1 <= a.r2;
export const CELL_TEXT_MAX = 32_767;

/** A zip with the same parts in the same order; `changed`: name → new bytes, or null for one that goes; one that wasn't there comes last. Every other part's packed bytes are copied. */
export async function rezip({ zip, all }, changed) {
  const dv = new DataView(all.buffer, all.byteOffset, all.byteLength), out = [], head = []; let at = 0, n = 0;
  const put = (b) => { out.push(b); at += b.length; };
  const there = new Set(zip.map((e) => e.name)), more = [...changed].filter(([k, v]) => v && !there.has(k)).map(([name]) => ({ name }));
  for (const e of [...zip, ...more]) {
    const now = changed.get(e.name); if (now === null) continue;
    let data, { method, crc, usize } = e;
    if (now) { data = new Uint8Array(await new Response(new Blob([now]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); method = 8; crc = crc32(now); usize = now.length; }
    else { const from = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true); data = all.subarray(from, from + e.csize); }
    const name = enc.encode(e.name), h = new DataView(new ArrayBuffer(46)), from = at;
    // (The two headers say the same; a part's own begins two bytes sooner.)
    h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x800, true); h.setUint16(10, method, true); h.setUint16(12, 0, true); h.setUint16(14, 0x21, true); h.setUint32(16, crc, true); h.setUint32(20, data.length, true); h.setUint32(24, usize, true); h.setUint16(28, name.length, true); h.setUint32(42, from, true);
    const own = new Uint8Array(30); own.set([0x50, 0x4b, 3, 4]); own.set(new Uint8Array(h.buffer, 6, 24), 4); own.set([0, 0], 28);
    put(own); put(name); put(data); head.push(new Uint8Array(h.buffer), name); n++;
  }
  const dir = at; for (const b of head) put(b);
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, at - dir, true); end.setUint32(16, dir, true); put(new Uint8Array(end.buffer));
  const b = new Uint8Array(at); let i = 0; for (const x of out) { b.set(x, i); i += x.length; } return b;
}

/** The days since Excel's first, for "2026-12-28" or "2026-12-28 10:05"; null for what is no day. */
export function dayNumber(v, day0) { const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?$/.exec(v); if (!m) return null; const ms = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); return new Date(ms).toISOString().slice(0, 10) === v.slice(0, 10) ? (ms - day0) / 86_400_000 : null; }
/** One cell's XML: its address and look, and what is now in it. */
export function cellXml(ref, style, v, { kind, day0 }) {
  const c = "<c r=\"" + ref + "\"" + (style ? " s=\"" + style + "\"" : "");
  if (v === "") return style ? c + "/>" : "";
  if (typeof v === "number") return c + "><v>" + v + "</v></c>";
  if (typeof v === "boolean") return c + " t=\"b\"><v>" + (v ? 1 : 0) + "</v></c>";
  const s = String(v); if (s.length > 1 && s[0] === "=") return c + "><f>" + textXml(s.slice(1)) + "</f></c>";
  const day = kind ? dayNumber(s, day0) : null; if (day !== null) return c + "><v>" + day + "</v></c>";
  // (As in Excel: a ' in front makes what follows words, also one that begins with =.)
  return c + " t=\"inlineStr\"><is><t xml:space=\"preserve\">" + textXml(s[0] === "'" ? s.slice(1) : s) + "</t></is></c>";
}

/** What of a sheet can't be written over this way: [{ range, why }]. */
async function guards(book, sheet, xml) {
  const out = [];
  if (/<sheetProtection\b[^>]*\bsheet="(?:1|true)"/.test(xml)) throw cant("the sheet “" + sheet.name + "” is protected");
  for (const [t] of xml.matchAll(/<mergeCell\b[^>]*>/g)) { const r = rangeOf(attr(t, "ref")); if (r) out.push({ range: r, but: { ...r, c2: r.c1, r2: r.r1 }, why: "cells there are merged (" + rangeName(r) + ")" }); }
  for (const [t] of xml.matchAll(/<f\b[^>]*\bref="[^>]*>/g)) { const r = rangeOf(attr(t, "ref")), kind = attr(t, "t"); if (!r) continue; out.push(kind === "shared" ? { range: r, first: true, why: "a formula shared by " + rangeName(r) + " begins there" } : { range: r, why: "one formula fills " + rangeName(r) }); }
  const tables = [];
  for (const { to, type } of (await relsOf(book.parts, sheet.path)).values()) {
    if (type !== "table" || !book.parts.has(to)) continue;
    const x = await book.parts.text(to), tag = (/<table\b[^>]*>/.exec(x) || [""])[0], r = rangeOf(attr(tag, "ref")); if (!r) continue;
    const top = attr(tag, "headerRowCount") !== "0", sum = Number(attr(tag, "totalsRowCount")) > 0;
    tables.push({ path: to, xml: x, tag, range: r, top, sum, name: attr(tag, "displayName") || attr(tag, "name"), sums: /<calculatedColumnFormula\b/.test(x) });
    if (top) out.push({ range: { ...r, r2: r.r1 }, why: "that is the title row of the table “" + (attr(tag, "displayName") || "") + "”" });
    if (sum) out.push({ range: { ...r, r1: r.r2 }, why: "that is the totals row of the table “" + (attr(tag, "displayName") || "") + "”" });
  }
  return { out, tables };
}

/**
 * Cells written in a workbook. `rows`: [[value, …], …] from `start` on ("B2"), or with `add` after the last row that has something; null leaves a cell as it
 * is, "" empties it, "=…" is a formula. → { bytes, range, sheet, rows }. A Say when it can't be done without harm.
 */
export async function writeCells(bytes, { sheet: name = "", start = "", rows = [], add = false }) {
  const book = await openBook(bytes), { parts } = book, sheet = sheetOf(book.sheets, name), changed = new Map();
  if (parts.names.some((n) => /^_xmlsignatures\//.test(n))) throw cant("the workbook is signed, and a change would break its signature");
  if (new Set(parts.names).size !== parts.names.length || parts.zip.some((e) => e.locked || e.csize === 0xffffffff || e.offset === 0xffffffff)) throw cant("the workbook was made in an unusual way");
  let xml = await parts.text(sheet.path); const open = /<sheetData\s*\/>|<sheetData\b[^>]*>/.exec(xml); if (!open) throw cant("the workbook was made in an unusual way");
  if (open[0].endsWith("/>")) xml = xml.slice(0, open.index) + "<sheetData></sheetData>" + xml.slice(open.index + open[0].length);
  const from = open.index + (open[0].endsWith("/>") ? 11 : open[0].length), to = xml.indexOf("</sheetData>", from), styles = await book.styles(), { out: no, tables } = await guards(book, sheet, xml);
  // (Each row as it is written there, whole; only those touched are taken apart.)
  const have = [...xml.slice(from, to).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)].map((m) => ({ n: Number(attr(m[1], "r")), head: m[1], body: m[2] || "", raw: m[0] }));
  if (have.some((r, i) => !(r.n > (i ? have[i - 1].n : 0))) || have.map((r) => r.raw).join("").length !== xml.slice(from, to).replace(/>\s+<row\b/g, "><row").trim().length) throw cant("the workbook was made in an unusual way");
  const cells = (r) => { const l = [...r.body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((m) => { const at = rangeOf(attr(m[1], "r")); return { c: at ? at.c1 : 0, style: attr(m[1], "s"), raw: m[0], f: /<f\b/.test(m[2] || ""), full: /<v\b|<is\b|<f\b/.test(m[2] || "") }; }); if (l.some((x, i) => !(x.c > (i ? l[i - 1].c : 0)))) throw cant("the workbook was made in an unusual way"); return l; };
  const width = Math.max(0, ...rows.map((r) => r.length)); let c1 = 1, r1 = 1, above = null, table = null;
  if (add) {
    const last = have.findLast((r) => cells(r).some((x) => x.full)); r1 = last ? last.n + 1 : 1;
    table = last ? tables.find((t) => t.range.r2 === last.n) || null : null; if (!table && tables.some((t) => t.range.r2 >= r1)) throw cant("a table with empty rows is at the end of that sheet");
    if (table && (table.sum || table.sums)) throw cant("the table “" + table.name + "” has " + (table.sum ? "a totals row" : "a column with formulas"));
    c1 = table ? table.range.c1 : last ? cells(last).find((x) => x.full).c : 1; above = last ? new Map(cells(last).map((x) => [x.c, x])) : null;
    if (table && width > table.range.c2 - table.range.c1 + 1) throw new Say("Not done: the table “" + table.name + "” has " + (table.range.c2 - table.range.c1 + 1) + " columns, and a row has " + width + " values.");
    // (A title alone is no row to take the look from.)
    if (table && table.top && table.range.r1 === last.n) above = null;
  } else { const s = rangeOf(start); if (!s || s.c1 !== s.c2 || s.r1 !== s.r2) throw new Say("Not done: \"start\" is one cell, like B2."); c1 = s.c1; r1 = s.r1; }
  const range = { c1, r1, c2: c1 + Math.max(1, width) - 1, r2: r1 + Math.max(1, rows.length) - 1 }; if (!rangeOf(rangeName(range))) throw new Say("Not done: that goes past the end of the sheet.");
  const want = new Map(); let formulas = false;
  rows.forEach((row, i) => row.forEach((v, k) => {
    if (v === null || v === undefined) return; const c = c1 + k, r = r1 + i, one = { c1: c, r1: r, c2: c, r2: r };
    const bad = no.find((g) => meets(one, g.first ? { ...g.range, c2: g.range.c1, r2: g.range.r1 } : g.range) && !(g.but && meets(one, g.but))); if (bad) throw cant(colName(c) + r + " can’t be changed here: " + bad.why);
    if (!want.has(r)) want.set(r, new Map()); want.get(r).set(c, v); if (typeof v === "string" && v.length > 1 && v[0] === "=") formulas = true;
  }));
  if (!want.size) throw new Say("Not done: there is nothing to write.");
  const made = [], by = new Map(have.map((r) => [r.n, r])), write = (n) => {
    const r = by.get(n), old = r ? cells(r) : [], now = want.get(n), all = new Map(old.map((x) => [x.c, x.raw]));
    for (const [c, v] of now) { const o = old.find((x) => x.c === c), a = above && above.get(c), style = o ? o.style : a ? a.style : ""; if (o && o.f) formulas = true; const x = cellXml(colName(c) + n, style, v, { kind: styles[Number(style) || 0] || "", day0: book.day0 }); if (x) all.set(c, x); else all.delete(c); }
    // (`spans` is only a hint of which columns a row uses, and would be wrong now.)
    return "<row" + (r ? r.head.replace(/\sspans="[^"]*"/, "").replace(/\/?\s*$/, "") : " r=\"" + n + "\"") + ">" + [...all].sort((a, b) => a[0] - b[0]).map((x) => x[1]).join("") + "</row>";
  };
  const todo = [...want.keys()].sort((a, b) => a - b); let t = 0;
  for (const r of have) { while (t < todo.length && todo[t] < r.n) made.push(write(todo[t++])); if (todo[t] === r.n) { made.push(write(r.n)); t++; } else made.push(r.raw); } while (t < todo.length) made.push(write(todo[t++]));
  let sheetXml = xml.slice(0, from) + made.join("") + xml.slice(to);
  sheetXml = sheetXml.replace(/<dimension\b[^>]*>/, (d) => { const o = rangeOf(attr(d, "ref")); return o ? "<dimension ref=\"" + rangeName({ c1: Math.min(o.c1, range.c1), r1: Math.min(o.r1, range.r1), c2: Math.max(o.c2, range.c2), r2: Math.max(o.r2, range.r2) }) + "\"/>" : d; });
  changed.set(sheet.path, enc.encode(sheetXml));
  if (table) { const ref = (x) => x.replace(/\sref="[^"]*"/, " ref=\"" + rangeName({ ...table.range, r2: range.r2 }) + "\""); changed.set(table.path, enc.encode(table.xml.replace(/<table\b[^>]*>/, ref).replace(/<autoFilter\b[^>]*>/, ref))); }
  // (Excel's list of the order formulas are worked out in names cells that may have none now: it makes a new one by itself.)
  let bookXml = book.book;
  const chain = [...book.rels.values()].find((r) => r.type === "calcChain");
  if (formulas && chain) {
    const relsAt = book.main.replace(/([^/]*)$/, "_rels/$1.rels"); changed.set(chain.to, null);
    changed.set(relsAt, enc.encode((await parts.text(relsAt)).replace(/<Relationship\b[^>]*\/calcChain"[^>]*?(?:\/>|><\/Relationship>)/, "")));
    changed.set("[Content_Types].xml", enc.encode((await parts.text("[Content_Types].xml")).replace(/<Override\b[^>]*calcChain[^>]*?(?:\/>|><\/Override>)/, "")));
  }
  if (/<calcPr\b/.test(bookXml)) bookXml = bookXml.replace(/<calcPr\b[^>]*?(\/?)>/, (c, end) => c.replace(/\sfullCalcOnLoad="[^"]*"/, "").replace(/\/?>$/, " fullCalcOnLoad=\"1\"" + end + ">"));
  else { const after = ["</definedNames>", "</externalReferences>", "</functionGroups>", "</sheets>"].find((x) => bookXml.includes(x)); bookXml = bookXml.replace(after, () => after + "<calcPr fullCalcOnLoad=\"1\"/>"); }
  changed.set(book.main, enc.encode(bookXml));
  return { bytes: await rezip(parts, changed), range: rangeName(range), sheet: sheet.name, rows: rows.length };
}
