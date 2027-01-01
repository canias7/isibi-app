// CELLS OF A WORKBOOK CHANGED WITHOUT EXCEL (2026-12-31), for a personal OneDrive, where Microsoft has no functions for it. What makes it safe is how little is
// done: only the cells asked for are written anew, inside their own sheet's XML; every other character of that sheet, and every other part of the file (styles,
// charts, pictures, pivot tables, macros, the other sheets), stays as it was, byte for byte. Formulas elsewhere stay and are worked out again when Excel
// opens the file (fullCalcOnLoad). WHAT CAN'T BE DONE THAT WAY IS NOT DONE: a cell inside a merged one, a matrix or a spilled formula, a table's title row,
// a locked sheet, a workbook with a signature or a password. Then it is said, and the file goes to the computer and back.
import { crc32 } from "./mate-skill-read.mjs";
import { Say } from "./own-words.mjs";
import { attr, colName, rangeOf, rangeName, DAY0 } from "./ms365-office.mjs";
import { kid, kidsOf, deep, get, set } from "./ms365-xml.mjs";
import { edit, pick, cellsIn, cellAt, cellAttr, setCellAttr, formulaOf, full, mergedOf, tablesOf, tableNames, pivotsOf, manyMark, meets } from "./ms365-book.mjs";
import { stylesOf, lookAt, setCols } from "./ms365-book-looks.mjs";
import { apart, filled, first, unfill } from "./ms365-book-cells.mjs";
import { formulaIn } from "./ms365-formula-in.mjs";

const TO_COMPUTER = " That has to be done on the computer: take the file there with OneDrive’s own tools, if OneDrive is connected, change it, and save it back in its place; or the person does it in Excel.";
export const cant = (why) => new Say("Not done: " + why + "." + TO_COMPUTER);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// eslint-disable-next-line no-control-regex
export const textXml = (s) => esc(String(s).replace(/\r\n?/g, "\n").replace(/_x([0-9A-F]{4})_/gi, "_x005F_x$1_").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ""));
const enc = new TextEncoder();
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
export function dayNumber(v, day0) { const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?$/.exec(v); if (!m || m[4] > 23 || m[5] > 59 || m[6] > 59) return null; const ms = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); if (new Date(ms).toISOString().slice(0, 10) !== v.slice(0, 10) || ms < day0) return null; const n = (ms - day0) / 86_400_000; return day0 === DAY0 && n < 61 ? (n >= 2 ? n - 1 : null) : n; }
/** "9:05" as Excel's part of a day, for a cell that shows times; null for what is none. */
const timeNumber = (v, kind) => { const m = /^(\d{1,4}):([0-5]\d)(?::([0-5]\d))?$/.exec(v); return m && (kind === "hours" || (kind && m[1] < 24)) ? (m[1] * 3600 + m[2] * 60 + +(m[3] || 0)) / 86_400 : null; };
/** What a cell is given: its type and its inside. `v`: a number, yes or no, words, or { f, cm } for a formula (`cm`: one that gives several cells, and its mark). */
export function inside(v, ref = "") {
  if (v === "") return { t: null, body: "" }; if (typeof v === "number") return { t: null, body: "<v>" + v + "</v>" }; if (typeof v === "boolean") return { t: "b", body: "<v>" + (v ? 1 : 0) + "</v>" };
  if (typeof v === "object") return { t: null, cm: v.cm || null, body: "<f" + (v.cm ? " t=\"array\" ref=\"" + ref + "\"" : "") + ">" + esc(v.f) + "</f>" };
  // (As in Excel: a ' in front makes what follows words, also one that begins with =.)
  return { t: "inlineStr", body: "<is><t xml:space=\"preserve\">" + textXml(v[0] === "'" ? v.slice(1) : v) + "</t></is>" };
}

/**
 * Cells written in a workbook. `rows`: [[value, …], …] from `start` on ("B2"), or with `add` after the last row that has something; null leaves a cell as it
 * is, "" empties it, "=…" is a formula. → { bytes, range, sheet, rows }. A Say when it can't be done without harm.
 */
export async function writeCells(bytes, { sheet: name = "", start = "", rows = [], add = false }) {
  const e = await edit(bytes, { cells: true }), { w, all, sheet, s } = await pick(e, name), tables = await tablesOf(e, sheet), width = Math.max(0, ...rows.map((r) => r.length)), day0 = e.book.day0, kinds = await e.book.styles(); let c1 = 1, r1 = 1, above = null, table = null;
  if (add) {
    const has = (r, c) => cellsIn(r, false).some((x) => x.c === c && full(x)), l = s.list(), last = l.findLast((r) => cellsIn(r, false).some(full)); r1 = last ? last.n + 1 : 1;
    table = last ? tables.find((t) => t.range.r2 === last.n) || null : null; if (!table && tables.some((t) => t.range.r2 >= r1)) throw cant("a table with empty rows is at the end of that sheet");
    if (table && (table.sum || deep(table.node, "calculatedColumnFormula").length)) throw cant("the table “" + table.name + "” has " + (table.sum ? "a totals row" : "a column with formulas"));
    c1 = table ? table.range.c1 : last ? cellsIn(last, false).find(full).c : 1; above = last ? new Map(cellsIn(last, false).map((x) => [x.c, cellAttr(x, "s")])) : null;
    // (The last row may have nothing in its first cells: then the rows over it, without a gap, say where they begin.)
    if (last && !table) for (let i = l.indexOf(last); i > 0 && c1 > 1 && l[i - 1].n === l[i].n - 1 && cellsIn(l[i - 1], false).some(full); i--) while (c1 > 1 && has(l[i - 1], c1) && has(l[i - 1], c1 - 1)) c1--;
    if (table && width > table.range.c2 - table.range.c1 + 1) throw new Say("Not done: the table “" + table.name + "” has " + (table.range.c2 - table.range.c1 + 1) + " columns, and a row has " + width + " values.");
    // (A title alone is no row to take the look from.)
    if (table && table.top && table.range.r1 === last.n) above = null;
  } else { const o = rangeOf(start); if (!o || o.c1 !== o.c2 || o.r1 !== o.r2) throw new Say("Not done: \"start\" is one cell, like B2."); c1 = o.c1; r1 = o.r1; }
  const range = { c1, r1, c2: c1 + Math.max(1, width) - 1, r2: r1 + Math.max(1, rows.length) - 1 }; if (!rangeOf(rangeName(range))) throw new Say("Not done: that goes past the end of the sheet.");

  // What is there that can't be written over this way.
  const no = [], firsts = [], grown = table && { ...table.range, r2: range.r2 }; for (const m of mergedOf(s)) no.push({ range: m.range, but: { ...m.range, c2: m.range.c1, r2: m.range.r1 }, why: "cells there are merged (" + rangeName(m.range) + ")" });
  for (const [t] of s.data.matchAll(/<f\b[^>]*\bt="shared"[^>]*>/g)) { const r = rangeOf(attr(t, "ref")); if (r) firsts.push(r); } const fills = filled(s); for (const a of fills) no.push({ range: a.range, but: a.loose ? first(a.range) : null, why: "one formula fills " + rangeName(a.range) + (a.loose ? " from " + colName(a.range.c1) + a.range.r1 : "") });
  for (const t of tables) { if (t.top) no.push({ range: { ...t.range, r2: t.range.r1 }, why: "that is the title row of the table “" + t.name + "”" }); if (t.sum) no.push({ range: { ...t.range, r1: t.range.r2 }, why: "that is the totals row of the table “" + t.name + "”" }); } for (const p of await pivotsOf(e, sheet)) no.push({ range: p.range, why: "the pivot table “" + p.name + "” is there, and Excel writes it itself" });
  const want = []; rows.forEach((row, i) => row.forEach((v, k) => {
    if (v === null || v === undefined) return; const c = c1 + k, r = r1 + i, o = { c1: c, r1: r, c2: c, r2: r }, bad = no.find((g) => meets(o, g.range) && !(g.but && meets(o, g.but))); if (bad) throw cant(colName(c) + r + " can’t be changed here: " + bad.why); want.push({ c, r, v });
  })); if (!want.length) throw new Say("Not done: there is nothing to write.");
  // (A formula kept once for the cells it was filled down to: they get their own before the first of them changes.)
  if (want.some(({ c, r }) => firsts.some((f) => f.c1 === c && f.r1 === r))) apart(s);
  for (const a of fills) if (a.loose && want.some(({ c, r }) => c === a.range.c1 && r === a.range.r1)) unfill(s, a.range);

  const fx = want.filter(({ v }) => typeof v === "string" && v.length > 1 && v[0] === "="), known = { sheets: all.map((x) => x.name), books: kidsOf(kid(w, "externalReferences"), "externalReference").length, tables: fx.some(({ v }) => v.includes("[")) ? await tableNames(e, all) : null }; let mark = 0, st = null, formulas = fx.length > 0; const wide = new Map();
  for (const { c, r, v } of want) {
    const row = s.row(r, true), x = cellAt(row, c), ref = colName(c) + r; if (formulaOf(x)) formulas = true; let style = x.head || x.body ? cellAttr(x, "s") : (above && above.get(c)) || "", now = v;
    if (typeof v === "string" && v.length > 1 && v[0] === "=") { const own = tables.find((t) => meets({ c1: c, r1: r, c2: c, r2: r }, t === table ? grown : t.range)), f = formulaIn(v.slice(1), { ...known, own: own ? own.name : "", at: ref }); if (f.many && !mark) mark = await manyMark(e); now = { f: f.f, cm: f.many ? mark : 0 }; }
    else if (typeof v === "string" && v) {
      const kind = kinds[Number(style) || 0] || "", day = dayNumber(v, day0), time = day === null ? timeNumber(v, kind) : null; if (time !== null || (day !== null && kind)) now = time ?? day;
      // (A day in a cell that doesn't show days yet gets the look of one, as when it is typed. One that is set to take everything as words stays words.)
      else if (day !== null && (st = st || (await stylesOf(e).catch(() => null))) && !st.words(Number(style) || 0)) { now = day; style = String(st.derive(Number(style) || lookAt(s, row, c), { number: day % 1 ? "m/d/yyyy h:mm" : "m/d/yyyy" })); wide.set(c, Math.max(wide.get(c) || 0, day % 1 ? 16.7 : 11.7)); }
    }
    const i = inside(now, ref); setCellAttr(x, "s", style || null); setCellAttr(x, "t", i.t); setCellAttr(x, "cm", i.cm || null); setCellAttr(x, "vm", null); x.body = i.body; if (!x.head.trim() && !x.body) row.cells.splice(row.cells.indexOf(x), 1);
  }
  // (A day doesn't fit in a column of the usual width, and would show as ####.)
  const cols = kidsOf(kid(s.ws, "cols"), "col"); for (const [c, n] of wide) if (!cols.some((x) => Number(get(x, "min")) <= c && Number(get(x, "max")) >= c)) setCols(s, c, c, { width: n, customWidth: 1 }); if (st) st.put();
  const dim = kid(s.ws, "dimension"), o = dim && rangeOf(get(dim, "ref")); if (o) set(dim, "ref", rangeName({ c1: Math.min(o.c1, range.c1), r1: Math.min(o.r1, range.r1), c2: Math.max(o.c2, range.c2), r2: Math.max(o.r2, range.r2) })); s.put();
  if (table) { set(table.node, "ref", rangeName(grown)); const f = kid(table.node, "autoFilter"); if (f) set(f, "ref", rangeName(grown)); table.put(); }
  e.chain = formulas; e.values = true; return { bytes: await e.save(), range: rangeName(range), sheet: sheet.name, rows: rows.length };
}
