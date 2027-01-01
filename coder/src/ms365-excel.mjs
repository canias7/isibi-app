// EXCEL (2026-12-31): a workbook of OneDrive read and written cell by cell. Needs Files.ReadWrite (and Files.ReadWrite.All for one somebody else shared).
//
// WORK AND SCHOOL ACCOUNTS have Excel's own functions at Microsoft, which change the workbook as Excel does. PERSONAL ACCOUNTS have none: the file is opened
// here, only the cells asked for are written (ms365-xlsx.mjs), and it is saved in its place, if nobody changed it meanwhile. What can't be done that way
// without losing something is said, and the file goes to the computer and back.
import { Say } from "./own-words.mjs";
import { part, quoted } from "./ms365-graph.mjs";
import { fileAt, fileBytes, isWork, saveBytes } from "./ms365-files.mjs";
import { openBook, sheetOf, cellsOf, tableText, rangeOf, rangeName, colName } from "./ms365-office.mjs";
import { writeCells, CELL_TEXT_MAX } from "./ms365-xlsx.mjs";
import { sheetText } from "./ms365-formula.mjs";

export const BOOK_MAX = 15_000_000; const CELLS = 10_000, WRITE = 20_000, SAID = 200_000, CELL_SAID = 2000;
/** The workbook at a path: { f, api } (`api`: asked through Excel at Microsoft). */
export async function bookAt(g, path) {
  const f = await fileAt(g, path); if (f.folder) throw new Say("“" + f.path + "” is a folder."); if (!/\.(?:xlsx|xlsm|xltx)$/i.test(f.name)) throw new Say("“" + f.path + "” is no Excel workbook that can be read here (.xlsx)." + (/\.csv$/i.test(f.name) ? " It is a text file." : ""));
  return { f, api: /\.xlsx$/i.test(f.name) && (await isWork(g, f)) ? f.at + "/workbook" : "" };
}
// (A sheet is asked for by its name, and by its id when the name has a sign that means something else in an address: "Sales (2026)".)
const KEYS = new Map(), key = (api, sheet) => api + "\n" + sheet;
export const at = (api, sheet) => api + "/worksheets/" + part(KEYS.get(key(api, sheet)) || sheet);
export const sheetsOf = async (g, api) => { if (KEYS.size > 2000) KEYS.clear(); return (await g.list(api + "/worksheets", { $select: "id,name,visibility" }, 300)).items.map((s) => { if (/[()']/.test(s.name) && s.id) KEYS.set(key(api, s.name), s.id); return { name: s.name, hidden: s.visibility !== "Visible" }; }); };
/** A range with its sheet's name in front, for what would take the sheet that is in front in Excel otherwise. */
export const onSheet = (sheet, r) => sheetText(sheet) + "!" + rangeName(r);
/**
 * Excel at Microsoft reads a text as if somebody typed it: 00123 would be 123, 3/4 a day and +351 … a sum. What has to stay words gets a ' in front, which Excel
 * doesn't show. Days like 2026-12-28, times and formulas are left to it.
 */
export const onlyWords = (v) => /^\p{L}/u.test(v) && !/\d/.test(v) && !/^(?:true|false)$/i.test(v);
const typed = (v) => (typeof v !== "string" || !v || /^[=']/.test(v) || TIMES.test(v) || onlyWords(v) ? v : DAY.test(v) ? v.replace("T", " ") : "'" + v), TIMES = /^\d{1,4}:[0-5]\d(?::[0-5]\d)?$/, DAY = /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d)?)?$/, asTyped = (rows) => rows.map((r) => r.map(typed));
export const bare = (address) => String(address || "").slice(String(address || "").lastIndexOf("!") + 1);
/** What is used of a sheet, as a range, or null when it is empty. */
export async function usedOf(g, api, sheet) {
  const me = at(api, sheet) + "/usedRange(valuesOnly=true)", u = await g.get(me, { $select: "address" }, { soft: [404] }), r = u && u.status !== 404 ? rangeOf(bare(u.address)) : null; if (!r || r.c1 !== r.c2 || r.r1 !== r.r2) return r;
  // (An empty sheet is said to use A1. What is in the cells is asked for only then: of a big sheet it would be megabytes.)
  const one = await g.get(me, { $select: "values" }); return one.values && one.values[0][0] !== "" ? r : null;
}
const sizeSaid = (r) => (r ? "used from " + rangeName({ ...r, c2: r.c1, r2: r.r1 }) + " to " + colName(r.c2) + r.r2 : "empty");
async function sheets(g, a) {
  const { f, api } = await bookAt(g, a.path), out = []; if (api) for (const s of await sheetsOf(g, api)) out.push([s, sizeSaid(out.length < 20 ? await usedOf(g, api, s.name) : null), out.length < 20]);
  else { const book = await openBook(await fileBytes(g, f, BOOK_MAX)); for (const s of book.sheets) { if (s.chart) { out.push([s, "only a chart", true]); continue; } const c = await cellsOf(book, s, null, { most: 0 }); out.push([s, sizeSaid(c.rows ? { c1: c.c1, r1: c.r1, c2: c.cols, r2: c.rows } : null), true]); } }
  return "“" + f.path + "” has " + out.length + (out.length === 1 ? " sheet" : " sheets") + ":\n" + out.map(([s, size, known]) => "- “" + s.name + "”" + (s.hidden ? ", hidden" : "") + (known ? ", " + size : "")).join("\n");
}
/** As much of a range as is shown at once. */
const fitted = (r) => { const w = r.c2 - r.c1 + 1, rows = Math.max(1, Math.floor(CELLS / w)); return { ...r, r2: Math.min(r.r2, r.r1 + rows - 1) }; };
/** Rows as the AI gets them, as many as an answer holds. A very long text in a cell is cut, and that is said. → { text, rows: how many, cut } */
function told(rows, r1, c1) {
  let cut = false, size = 0, n = 0; const most = rows.length * rows[0].length === 1 ? Infinity : CELL_SAID, l = rows.map((r) => r.map((v) => { const s = String(v ?? ""); if (s.length <= most) return s; cut = true; return s.slice(0, CELL_SAID) + "… (" + s.length.toLocaleString("en-US") + " characters)"; }));
  for (const r of l) { size += r.reduce((x, v) => x + v.length + 1, 8); if (n && size > SAID) break; n++; } return { text: tableText(l.slice(0, n), r1, c1), rows: n, cut };
}
const formulasSaid = (l) => (l.length ? "\n\nFormulas: " + l.slice(0, 60).map(([k, f]) => k + " " + f).join(", ") + (l.length > 60 ? " and " + (l.length - 60) + " more" : "") : "");
async function read(g, a) {
  const { f, api } = await bookAt(g, a.path), want = a.range ? rangeOf(a.range) : null; if (a.range && !want) throw new Say("Not done: \"range\" is like A1:D20."); let rows = [], forms = [], r, all, name, old = false;
  if (api) {
    name = sheetOf(await sheetsOf(g, api), a.sheet).name; all = want || (await usedOf(g, api, name)); if (!all) return "The sheet “" + name + "” is empty."; if (all.c2 - all.c1 >= CELLS) throw new Say("Not done: that is too wide. Ask for fewer columns."); r = fitted(all);
    const x = await g.get(at(api, name) + "/range(address=" + part(quoted(rangeName(r))) + ")", { $select: "address,text,formulas" }); rows = x.text || []; for (const [i, l] of (x.formulas || []).entries()) for (const [k, v] of l.entries()) if (typeof v === "string" && /^=./.test(v)) forms.push([colName(r.c1 + k) + (r.r1 + i), v]);
  } else {
    const book = await openBook(await fileBytes(g, f, BOOK_MAX)), s = sheetOf(book.sheets, a.sheet), c = await cellsOf(book, s, want, { most: CELLS }); name = s.name; old = /<calcPr\b[^>]*fullCalcOnLoad="(?:1|true)"/.test(book.book);
    if (!want && !c.cells.length) return "The sheet “" + name + "” is empty."; all = want || { c1: 1, r1: 1, c2: c.cols, r2: c.rows }; if (all.c2 - all.c1 >= CELLS) throw new Say("Not done: that is too wide. Ask for fewer columns."); r = fitted(all); const to = Math.min(r.r2, Math.max(r.r1, c.rows));
    rows = Array.from({ length: to - r.r1 + 1 }, () => Array.from({ length: r.c2 - r.c1 + 1 }, () => "")); for (const x of c.cells) if (x.r >= r.r1 && x.r <= to && x.c >= r.c1 && x.c <= r.c2) { rows[x.r - r.r1][x.c - r.c1] = x.v; if (x.f) forms.push([colName(x.c) + x.r, x.f === "=" ? "(the same formula as beside it)" : x.f]); }
  }
  const t = told(rows, r.r1, r.c1); if (t.rows < rows.length) { r = { ...r, r2: r.r1 + t.rows - 1 }; forms = forms.filter(([k]) => rangeOf(k).r1 <= r.r2); }
  return "“" + f.path + "”, sheet “" + name + "”, " + rangeName(r) + ":\n\n" + t.text + formulasSaid(forms) + (t.cut ? "\n\nA text longer than " + CELL_SAID.toLocaleString("en-US") + " characters is cut here; ask for its cell alone to have all of it." : "") + (r.r2 < all.r2 ? "\n\nThere is more: rows " + (r.r2 + 1) + " to " + all.r2 + ". Ask for them with \"range\"." : "") + (old && forms.length ? "\n\n(It was last changed outside of Excel, which works its formulas out when it opens it. What they give may be old, or not there yet, until then.)" : "");
}
export function rowsOf(a) {
  const n = a.rows.reduce((x, r) => x + r.length, 0); if (!n) throw new Say("Not done: \"rows\" has nothing in it."); if (n > WRITE) throw new Say("Not done: that is " + n.toLocaleString("en-US") + " cells, at most " + WRITE.toLocaleString("en-US") + " at once."); for (const r of a.rows) for (const v of r) { if (v !== null && !["string", "number", "boolean"].includes(typeof v)) throw new Say("Not done: a cell is text, a number, true, false or null."); if (typeof v === "number" && !(Math.abs(v) < 1e308)) throw new Say("Not done: a number is too big for Excel."); if (typeof v === "string" && v.length > CELL_TEXT_MAX) throw new Say("Not done: a cell takes at most 32,767 characters."); }
  const w = Math.max(...a.rows.map((r) => r.length)); return a.rows.map((r) => [...r, ...Array.from({ length: w - r.length }, () => null)]);
}
export const KEPT = " The one from before is in OneDrive’s version history.", AFTER = " Formulas are worked out again when it is opened in Excel." + KEPT;
/** The workbook changed in the file itself by `how(bytes, o)`, and saved in its place. → what `how` gave */
export async function changed(g, f, how, o) {
  const r = await how(await fileBytes(g, f, BOOK_MAX), o);
  // (Excel at Microsoft holds a work account's workbook for some minutes after somebody, or a tool here, changed it there.)
  await saveBytes(g, null, f, r.bytes).catch((e) => { if (e.status === 423) throw new Say("Not done: that workbook is open at Microsoft, because somebody is in it or it was changed here a moment ago. Try again in a few minutes."); throw e; }); return r;
}
const patched = (g, f, how) => changed(g, f, writeCells, how);
async function write(g, a) {
  const rows = rowsOf(a), { f, api } = await bookAt(g, a.path), s = rangeOf(a.start); if (!s || s.c1 !== s.c2 || s.r1 !== s.r2) throw new Say("Not done: \"start\" is one cell, like B2.");
  if (!api) { const r = await patched(g, f, { sheet: a.sheet, start: a.start, rows }); return "Written: " + r.range + " of the sheet “" + r.sheet + "” in “" + f.path + "”." + AFTER; }
  const name = sheetOf(await sheetsOf(g, api), a.sheet).name, r = { c1: s.c1, r1: s.r1, c2: s.c1 + rows[0].length - 1, r2: s.r1 + rows.length - 1 }; if (!rangeOf(rangeName(r))) throw new Say("Not done: that goes past the end of the sheet.");
  await g.patch(at(api, name) + "/range(address=" + part(quoted(rangeName(r))) + ")", { values: asTyped(rows) }); return "Written: " + rangeName(r) + " of the sheet “" + name + "” in “" + f.path + "”.";
}
async function add(g, a) {
  const rows = rowsOf(a), { f, api } = await bookAt(g, a.path), n = rows.length + (rows.length === 1 ? " row" : " rows"); if (!api) { const r = await patched(g, f, { sheet: a.sheet, rows, add: true }); return "Added " + n + " at " + r.range + " of the sheet “" + r.sheet + "” in “" + f.path + "”." + AFTER; }
  const name = sheetOf(await sheetsOf(g, api), a.sheet).name, used = await usedOf(g, api, name);
  // (At the end of a table the rows become part of it, with its look and its formulas.)
  for (const t of (await g.list(at(api, name) + "/tables", { $select: "id,name,showTotals" }, 50)).items) {
    const r = rangeOf(bare((await g.get(at(api, name) + "/tables/" + part(t.id) + "/range", { $select: "address" })).address)); if (!r || !used || r.r2 !== used.r2) continue; const w = r.c2 - r.c1 + 1;
    if (rows[0].length > w) throw new Say("Not done: the table “" + t.name + "” has " + w + " columns, and a row has " + rows[0].length + " values."); await g.post(at(api, name) + "/tables/" + part(t.id) + "/rows", { index: null, values: asTyped(rows).map((x) => [...x, ...Array.from({ length: w - x.length }, () => null)]) }, { as: "none" }); return "Added " + n + " to the table “" + t.name + "” in “" + f.path + "”.";
  }
  const c1 = used ? used.c1 : 1, r1 = used ? used.r2 + 1 : 1, r = { c1, r1, c2: c1 + rows[0].length - 1, r2: r1 + rows.length - 1 }; if (!rangeOf(rangeName(r))) throw new Say("Not done: that goes past the end of the sheet.");
  await g.patch(at(api, name) + "/range(address=" + part(quoted(rangeName(r))) + ")", { values: asTyped(rows) }); return "Added " + n + " at " + rangeName(r) + " of the sheet “" + name + "” in “" + f.path + "”.";
}

// ── THE TOOLS ──
export const str = (description, more = {}) => ({ type: "string", description, ...more }), PATH = str("The workbook, like /Invoices/2026.xlsx. For somebody else's, the link it was shared with."), SHEET = str("The sheet's name. Left out: the first."), ROWS = { type: "array", minItems: 1, maxItems: 10_000, items: { type: "array", items: { type: ["string", "number", "boolean", "null"] } }, description: "Rows of cells. A cell is text, a number, true or false; a day like 2026-12-28; a formula like \"=SUM(B2:B9)\"; null leaves it as it is, \"\" empties it." };
export const EXCEL = [
  { name: "excel_sheets", title: "List the sheets of a workbook", read: true, run: sheets, description: "The sheets of an Excel workbook in OneDrive, and how much of each is used.", input: { properties: { path: PATH }, required: ["path"] } },
  { name: "excel_read", title: "Read cells of a workbook", read: true, run: read, description: "Cells of an Excel workbook in OneDrive, with their formulas.", input: { properties: { path: PATH, sheet: SHEET, range: str("Like A1:D20. Left out: everything that is used.") }, required: ["path"] } },
  { name: "excel_write", title: "Write cells of a workbook", run: write, description: "Writes cells of an Excel workbook in OneDrive, over what is there. Read them first. Looks, charts and everything else stay.", input: { properties: { path: PATH, sheet: SHEET, start: str("The top left cell, like B2."), rows: ROWS }, required: ["path", "start", "rows"] } },
  { name: "excel_add_rows", title: "Add rows to a workbook", run: add, description: "Adds rows after the last one of a sheet of an Excel workbook in OneDrive.", input: { properties: { path: PATH, sheet: SHEET, rows: ROWS }, required: ["path", "rows"] } },
];
