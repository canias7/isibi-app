// A FORMULA OF EXCEL, READ PIECE BY PIECE (2027-01-01), so what it points to can follow when rows, columns or sheets move. Only what is surely a cell, a
// range, whole rows or whole columns is changed; words in quotes, names, functions, parts of tables in [ ] and other workbooks stay as they are. What can't
// be followed rightly is not guessed: the caller is told, and refuses. (INDIRECT("A5") names a cell in words; Excel doesn't follow that either.)
import { colName, colNumber, ROWS_MAX, COLS_MAX } from "./ms365-office.mjs";

const STRING = /"(?:[^"]|"")*"/y, QUOTED = /'(?:[^']|'')*'!/y, ERROR = /#(?:REF!|DIV\/0!|N\/A|NAME\?|NULL!|NUM!|VALUE!|SPILL!|CALC!|FIELD!|BLOCKED!|CONNECT!|BUSY!|UNKNOWN!|GETTING_DATA)/y;
const WORD = "[\\p{L}_\\\\][\\p{L}\\p{N}\\p{M}_.\\\\?]*", SHEET = new RegExp("(?:\\[\\d+\\])?(?:" + WORD + "|\\d[\\p{L}\\p{N}\\p{M}_.]*)(?::" + WORD + ")?!|\\[\\d+\\]!", "uy"), NAME = new RegExp(WORD, "uy"), NUMBER = /(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?/iy;
const AREA = /(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?::(\$?)([A-Z]{1,3})(\$?)(\d{1,7}))?(?![\p{L}\p{N}_.\\?(![])/iuy, COLS = /(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![\p{L}\p{N}_.\\?(![])/iuy, ROWS = /(\$?)(\d{1,7}):(\$?)(\d{1,7})(?![\p{L}\p{N}_.])/uy;
const hit = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
/** Where a [ … ] ends (what is inside can have others, and ' before a sign that is only a letter of a title). */
function bracket(s, i) { let n = 0; for (let k = i; k < s.length; k++) { if (s[k] === "'") k++; else if (s[k] === "[") n++; else if (s[k] === "]" && --n === 0) return k + 1; } return s.length; }

/** Its pieces: { s } as written; a place has `ref` too: { kind: "cells" | "cols" | "rows", a: [col, row], b, abs: [c1, r1, c2, r2], one, sheet, to, book }. */
export function pieces(f) {
  const out = []; let i = 0, sheet = null; const put = (s, more) => { out.push({ s, ...more }); i += s.length; };
  while (i < f.length) {
    const before = sheet; sheet = null; let m;
    if ((m = hit(STRING, f, i))) { put(m[0]); continue; }
    if ((m = hit(QUOTED, f, i))) { const t = m[0].slice(1, -2).replace(/''/g, "'"), book = t.includes("["), [name, to] = book ? [t] : t.split(":"); sheet = { name, to: to || "", book }; put(m[0], { of: sheet }); continue; }
    if (!/[\p{L}\p{N}_.\\$]$/u.test(out.length ? out[out.length - 1].s : "") && (m = hit(SHEET, f, i))) { const t = m[0].slice(0, -1), book = t.includes("["), [name, to] = book ? [t] : t.split(":"); sheet = { name, to: to || "", book }; put(m[0], { of: sheet }); continue; }
    if ((m = hit(ERROR, f, i))) { put(m[0]); continue; }
    if (f[i] === "[") { put(f.slice(i, bracket(f, i))); continue; }
    const own = { sheet: before ? before.name : "", to: before ? before.to : "", book: !!before && before.book };
    if ((m = hit(AREA, f, i))) { const c1 = colNumber(m[2]), r1 = Number(m[4]), one = m[6] === undefined, c2 = one ? c1 : colNumber(m[6]), r2 = one ? r1 : Number(m[8]); if (c1 <= COLS_MAX && c2 <= COLS_MAX && r1 >= 1 && r2 >= 1 && r1 <= ROWS_MAX && r2 <= ROWS_MAX) { put(m[0], { ref: { kind: "cells", a: [c1, r1], b: [c2, r2], abs: [!!m[1], !!m[3], one ? !!m[1] : !!m[5], one ? !!m[3] : !!m[7]], one, ...own } }); continue; } }
    if ((m = hit(COLS, f, i)) && colNumber(m[2]) <= COLS_MAX && colNumber(m[4]) <= COLS_MAX) { put(m[0], { ref: { kind: "cols", a: [colNumber(m[2]), 1], b: [colNumber(m[4]), ROWS_MAX], abs: [!!m[1], true, !!m[3], true], one: false, ...own } }); continue; }
    if ((m = hit(ROWS, f, i)) && Number(m[2]) >= 1 && Number(m[4]) >= 1 && Number(m[2]) <= ROWS_MAX && Number(m[4]) <= ROWS_MAX) { put(m[0], { ref: { kind: "rows", a: [1, Number(m[2])], b: [COLS_MAX, Number(m[4])], abs: [true, !!m[1], true, !!m[3]], one: false, ...own } }); continue; }
    if ((m = hit(NAME, f, i))) { put(m[0], { word: true }); continue; }
    if ((m = hit(NUMBER, f, i))) { put(m[0]); continue; }
    put(f[i]);
  }
  return out;
}
/** A place as it is written. */
export function refText({ kind, a, b, abs, one }) {
  const c = (n, k) => (abs[k] ? "$" : "") + colName(n), r = (n, k) => (abs[k] ? "$" : "") + n;
  return kind === "cols" ? c(a[0], 0) + ":" + c(b[0], 2) : kind === "rows" ? r(a[1], 1) + ":" + r(b[1], 3) : c(a[0], 0) + r(a[1], 1) + (one ? "" : ":" + c(b[0], 2) + r(b[1], 3));
}
/** A formula with some of its places written anew: `how(ref)` gives the new one, or undefined for one that stays. */
export const withRefs = (f, how) => pieces(f).map((p) => { const n = p.ref && !p.ref.book ? how(p.ref) : undefined; return n === undefined ? p.s : typeof n === "string" ? n : refText(n); }).join("");
/** What a formula says in another cell, `dr` rows down and `dc` columns right, as when it is filled down. null when that leaves the sheet. */
export function offset(f, dr, dc) {
  let out = false; const go = (v, abs, d, max) => { const n = abs ? v : v + d; if (n < 1 || n > max) out = true; return n; };
  const s = withRefs(f, (r) => (r.kind === "cols" ? { ...r, a: [go(r.a[0], r.abs[0], dc, COLS_MAX), 1], b: [go(r.b[0], r.abs[2], dc, COLS_MAX), r.b[1]] } : r.kind === "rows" ? { ...r, a: [1, go(r.a[1], r.abs[1], dr, ROWS_MAX)], b: [r.b[0], go(r.b[1], r.abs[3], dr, ROWS_MAX)] } : { ...r, a: [go(r.a[0], r.abs[0], dc, COLS_MAX), go(r.a[1], r.abs[1], dr, ROWS_MAX)], b: [go(r.b[0], r.abs[2], dc, COLS_MAX), go(r.b[1], r.abs[3], dr, ROWS_MAX)] }));
  return out ? null : s;
}
const plain = (s) => /^[\p{L}_][\p{L}\p{N}_.]*$/u.test(s) && !/^(?:[A-Z]{1,3}\d+|R\d*C?\d*|C\d*|TRUE|FALSE)$/i.test(s);
/** A sheet's name as a formula writes it. */
export const sheetText = (s) => (plain(s) ? s : "'" + s.replace(/'/g, "''") + "'");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
/** A formula after a sheet got another name. */
export function renamed(f, from, to) {
  return pieces(f).map((p) => { if (!p.of || p.of.book || !(same(p.of.name, from) || (p.of.to && same(p.of.to, from)))) return p.s; const a = same(p.of.name, from) ? to : p.of.name, b = p.of.to && same(p.of.to, from) ? to : p.of.to; return b ? (plain(a) && plain(b) ? a + ":" + b : "'" + (a + ":" + b).replace(/'/g, "''") + "'") + "!" : sheetText(a) + "!"; }).join("");
}
/** The sheets a formula names: [{ name, to, book }]. */
export const sheetsIn = (f) => pieces(f).filter((p) => p.of).map((p) => p.of);
/** Whether a formula uses a name or a table, as a word of its own. */
export const usesWord = (f, word) => pieces(f).some((p) => p.word && same(p.s, word));
