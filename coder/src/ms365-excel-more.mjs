// MORE OF EXCEL (2027-01-01): new workbooks, sheets, rows and columns, sorting, filters, looks, tables, charts, colour rules, dropdowns, notes, protection.
//
// THE SAME TWO WAYS AS ms365-excel.mjs. Work and school accounts: through Excel at Microsoft, for all its version 1.0 has. Personal accounts, and what
// version 1.0 hasn't for anybody (copying a sheet, freezing, colour rules, dropdowns, notes, a filter that isn't a table's): in the file itself
// (ms365-book*.mjs), where only what has to change is changed. What others count on isn't deleted in either: for Excel at Microsoft the file is looked at first.
import { Say } from "./own-words.mjs";
import { part, quoted } from "./ms365-graph.mjs";
import { fileAt, fileBytes, placeFor, saveBytes, placed, line, findShared, sought } from "./ms365-files.mjs";
import { zoneOf } from "./ms365-time.mjs";
import { sheetOf, rangeOf, rangeName, colName, colNumber, cellsOf, openBook, dayLook, COLS_MAX, ROWS_MAX } from "./ms365-office.mjs";
import { bookAt, at, onlyWords, sheetsOf, bare, usedOf, onSheet, rowsOf, changed, BOOK_MAX, KEPT, str, PATH, SHEET, ROWS } from "./ms365-excel.mjs";
import { newBook, sheetName, addSheet, changeSheet, deleteSheet, copySheet } from "./ms365-book-sheets.mjs";
import { shift } from "./ms365-book-shift.mjs";
import { colour, numberCode, area, formatCells, setSizes, mergeCells, lose, freeze, addRule, deleteRules, limitCells, protect } from "./ms365-book-looks.mjs";
import { clearCells, replaceWords, PLAIN, seeker, sortRows, filterRows, makeTable, tableName, note } from "./ms365-book-cells.mjs";
import { KINDS, placeOf, makeChart, changeChart, deleteChart, besides } from "./ms365-book-charts.mjs";

const q = (s) => "“" + s + "”", on = (sheet, f) => " of the sheet " + q(sheet) + " in " + q(f.path), LOOK = 20_000, REPLACE = 100_000;
/** One of a workbook's own things asked through Excel at Microsoft: a part of the sheet by its cells. */
const cells = (api, sheet, range) => at(api, sheet) + "/range(address=" + part(quoted(range)) + ")";
/** What takes several calls at Microsoft: when a later one fails, it is said what the ones before did. → go(call), one after the other; `said()`: what was done. */
function steps(said, some = false) { return async (call) => { try { const x = await call; some = true; return x; } catch (e) { const s = some && e instanceof Say ? said() : ""; throw s ? new Say(s + " Then it stopped: " + e.message) : e; } }; }
const named = async (g, api, sheet) => sheetOf(await sheetsOf(g, api), sheet).name, NONE = { as: "none" };
/** "5:7" or "B:D" as numbers. */
function span(text, rows) { const m = (rows ? /^\$?(\d{1,7})(?::\$?(\d{1,7}))?$/ : /^\$?([a-z]{1,3})(?::\$?([a-z]{1,3}))?$/i).exec(String(text).trim()), v = (x) => (rows ? Number(x) : colNumber(x)), a = m ? v(m[1]) : 0, b = m ? v(m[2] || m[1]) : 0; if (!a || b < a || b > (rows ? ROWS_MAX : COLS_MAX)) throw new Say("Not done: " + (rows ? "\"rows\" is like 5 or 5:7." : "\"columns\" is like B or B:D.")); return [a, b]; }
/** Which rows or columns a tool is about: one of the two. → { axis, a, b, text, said } */
function lines(a) { if (!a.rows === !a.columns) throw new Say("Not done: give either \"rows\" or \"columns\"."); const rows = !!a.rows, [x, y] = span(a.rows || a.columns, rows), n = (v) => (rows ? String(v) : colName(v)); return { axis: rows ? "rows" : "cols", a: x, b: y, text: n(x) + ":" + n(y), said: (rows ? (x === y ? "row " : "rows ") : x === y ? "column " : "columns ") + n(x) + (x === y ? "" : " to " + n(y)) }; }
const big = (s) => s[0].toUpperCase() + s.slice(1);

// ── WORKBOOKS AND SHEETS ──
const BOOKS = /\.(?:xlsx|xlsm|xltx)$/i;
/** Workbooks by their name or words, in a folder, others', or the last changed. (So Excel needs no OneDrive beside it. Microsoft's own list of lately used files gives nothing since November 2026.) */
async function books(g, a) {
  const n = a.count || 25, tz = zoneOf(a.time_zone, "UTC"), when = (x) => String(x.lastModifiedDateTime || ""); if (a.shared) { if (!a.query) throw new Say("Not done: say a word of its name too (\"query\")."); return findShared(g, a, BOOKS); }
  if (a.folder) {
    const f = await fileAt(g, a.folder); if (!f.folder && !f.root) throw new Say("“" + f.path + "” is a file, not a folder."); if (f.shared) throw new Say("Not done: for a shared folder ask for the link to the workbook itself."); const r = await g.list(f.at + "/children", { $top: 200, $select: "id,name,size,file,folder,lastModifiedDateTime" }, 500), up = f.path === "/" ? "" : f.path, word = String(a.query || "").toLowerCase(), l = r.items.filter((x) => x.name.toLowerCase().includes(word) && BOOKS.test(x.name)), dirs = r.items.filter((x) => x.folder);
    return (l.length ? l.length + (l.length === 1 ? " workbook in “" : " workbooks in “") + f.path + "”. Times are in " + tz + ".\n" + l.slice(0, n).map((x) => line(x, up + "/" + x.name, tz)).join("\n") + (l.length > n ? "\n- and " + (l.length - n) + " more" : "") : "There are no workbooks in “" + f.path + "”" + (word ? " with that name" : "") + ".") + (dirs.length ? "\nFolders in it: " + dirs.slice(0, 50).map((x) => x.name).join(", ") + "." : "");
  }
  const r = await g.list("/me/drive/root/search(q=" + part(quoted(a.query ? sought(a.query) : ".xlsx")) + ")", { $top: 200, $select: "id,name,size,file,folder,lastModifiedDateTime,parentReference,remoteItem" }, 200, { keep: (x) => BOOKS.test(x.name || ""), seen: 1000 }), l = [...r.items].sort((x, y) => when(y).localeCompare(when(x))).slice(0, n), out = []; for (const x of l) out.push(line(x, await placed(g, x), tz));
  return out.length ? (a.query ? out.length + " found" : "The last changed") + (r.items.length > n || r.more ? " (there are more)" : "") + ". Times are in " + tz + ".\n" + out.join("\n") : a.query ? "No workbook was found for “" + a.query + "”." : "There are no workbooks in their OneDrive.";
}
async function create(g, a) {
  if (!/\.xlsx$/i.test(a.path)) throw new Say("Not done: a workbook’s name ends in .xlsx."); const rows = a.rows && a.rows.length ? rowsOf(a) : [], name = sheetName(a.sheet || "Sheet1"), { p } = await placeFor(g, a.path, false), b = await newBook({ name, rows });
  await saveBytes(g, p, null, b); return "Made the workbook " + q("/" + p.join("/")) + " with the sheet " + q(name) + (rows.length ? " and " + rows.length + (rows.length === 1 ? " row." : " rows.") : ", empty.");
}
async function sheetNew(g, a) {
  const { f, api } = await bookAt(g, a.path); let name; if (api) { name = sheetName(a.name, (await sheetsOf(g, api)).map((s) => s.name)); await g.post(api + "/worksheets/add", { name }); } else name = (await changed(g, f, addSheet, { name: a.name })).sheet; return "Added the sheet " + q(name) + " to " + q(f.path) + ".";
}
async function sheetChange(g, a) {
  if (a.new_name === undefined && a.position === undefined && a.hidden === undefined) throw new Say("Not done: say its new name, its position, or whether it is hidden."); const { f, api } = await bookAt(g, a.path); let was = a.sheet, now;
  if (api) {
    const all = await sheetsOf(g, api); was = sheetOf(all, a.sheet).name; now = a.new_name === undefined ? was : sheetName(a.new_name, all.filter((s) => s.name !== was).map((s) => s.name)); if (a.hidden && !all.some((s) => !s.hidden && s.name !== was)) throw new Say("Not done: one sheet has to stay shown."); if (a.position > all.length) throw new Say("Not done: the workbook has " + all.length + (all.length === 1 ? " sheet." : " sheets."));
    await g.patch(at(api, was), { ...(now !== was ? { name: now } : {}), ...(a.position ? { position: a.position - 1 } : {}), ...(a.hidden === undefined ? {} : { visibility: a.hidden ? "Hidden" : "Visible" }) });
  } else { const r = await changed(g, f, changeSheet, { sheet: a.sheet, name: a.new_name ?? null, position: a.position ?? null, hidden: a.hidden ?? null }); was = r.was; now = r.sheet; }
  return "The sheet " + q(was) + " in " + q(f.path) + " is now " + [now !== was ? "called " + q(now) : "", a.position ? "number " + a.position : "", a.hidden === undefined ? "" : a.hidden ? "hidden" : "shown"].filter(Boolean).join(", ") + ".";
}
async function sheetCopy(g, a) { const { f } = await bookAt(g, a.path), r = await changed(g, f, copySheet, { sheet: a.sheet, name: a.new_name || "" }); return "Copied the sheet " + q(a.sheet) + " in " + q(f.path) + ": the copy is " + q(r.sheet) + ", right after it."; }
async function sheetDelete(g, a) {
  const { f, api } = await bookAt(g, a.path); let name = a.sheet; if (api) { name = await named(g, api, a.sheet); await deleteSheet(await fileBytes(g, f, BOOK_MAX), { sheet: name, check: true }); await g.del(at(api, name)); } else name = (await changed(g, f, deleteSheet, { sheet: a.sheet })).sheet; return "Deleted the sheet " + q(name) + " from " + q(f.path) + "." + KEPT;
}

// ── WORDS FOUND AND REPLACED ──
async function find(g, a) {
  const { f } = await bookAt(g, a.path), book = await openBook(await fileBytes(g, f, BOOK_MAX)), on1 = a.sheet ? [sheetOf(book.sheets, a.sheet)] : book.sheets.filter((s) => !s.chart), look = seeker({ find: a.find, exact: a.match_case, whole: a.whole_cell }), out = []; let n = 0;
  for (const s of on1) { const hits = []; await cellsOf(book, s, null, { see: (c) => { const inF = c.f && c.f !== "=" && look.hit(c.f); if (!look.hit(String(c.v)) && !inF) return; n++; if (n <= 200) hits.push("- " + colName(c.c) + c.r + ": " + String(c.v).replace(/\s+/g, " ").slice(0, 160) + (inF ? " (formula " + c.f.slice(0, 160) + ")" : "")); } }); if (hits.length) out.push("Sheet " + q(s.name) + ":\n" + hits.join("\n")); }
  return n ? q(a.find) + " is in " + n + (n === 1 ? " cell of " : " cells of ") + q(f.path) + (n > 200 ? " (the first 200)" : "") + ":\n\n" + out.join("\n\n") : q(a.find) + " isn’t in " + q(f.path) + (a.sheet ? ", sheet " + q(on1[0].name) : "") + ".";
}
/** At Microsoft: what a sheet has is read, and only the cells that change are written. */
async function replaceAt(g, api, sheet, look, done = []) {
  const used = await usedOf(g, api, sheet); let formulas = 0; if (!used) return { done, formulas }; const w = used.c2 - used.c1 + 1, step = Math.max(1, Math.floor(5000 / w)); if (w * (used.r2 - used.r1 + 1) > REPLACE) throw new Say("Not done: the sheet " + q(sheet) + " has more than " + REPLACE.toLocaleString("en-US") + " cells. Change it on the computer.");
  for (let r1 = used.r1; r1 <= used.r2; r1 += step) {
    const r = { ...used, r1, r2: Math.min(used.r2, r1 + step - 1) }, x = await g.get(cells(api, sheet, rangeName(r)), { $select: "values,formulas,numberFormat" }), hits = [];
    const now = x.values.map((l, i) => l.map((v, k) => { const fx = x.formulas[i][k]; if (typeof fx === "string" && /^=./.test(fx)) { if (look.hit(fx)) formulas++; return null; } const num = typeof v === "number"; if (num ? !look.same(v) || dayLook(String(x.numberFormat[i][k])) : typeof v !== "string" || !look.hit(v)) return null; hits.push(colName(r.c1 + k) + (r.r1 + i)); const t = num ? look.to : look.swap(v); return t === "" ? "" : (num || look.all) && PLAIN.test(t) ? Number(t) : onlyWords(t) ? t : "'" + t; }));
    if (hits.length) { await g.patch(cells(api, sheet, rangeName(r)), { values: now }); done.push(...hits); }
  } return { done, formulas };
}
async function replace(g, a) {
  if (typeof a.replace_with !== "string") throw new Say("Not done: say what comes in its place (\"replace_with\"); \"\" takes it out.");
  const { f, api } = await bookAt(g, a.path), o = { find: a.find, to: a.replace_with, exact: !!a.match_case, whole: !!a.whole_cell }; let r; const where = () => r.done.filter(([, l]) => l.length).map(([s, l]) => q(s) + " " + l.slice(0, 50).join(", ") + (l.length > 50 ? " and " + (l.length - 50) + " more" : "")).join("; ");
  if (api) { const all = await sheetsOf(g, api), look = { ...seeker(o), to: o.to }, go = steps(() => (where() ? "Only a part was replaced: " + where() + "." : ""), true); r = { done: [], formulas: 0, titles: 0, left: [] }; for (const s of a.sheet ? [sheetOf(all, a.sheet)] : all) { const l = []; r.done.push([s.name, l]); r.formulas += (await go(replaceAt(g, api, s.name, look, l))).formulas; } r.done = r.done.filter(([, l]) => l.length); }
  else { r = await replaceWords(await fileBytes(g, f, BOOK_MAX), { sheet: a.sheet || "", ...o }); if (r.done.length) await changed(g, f, () => r); }
  const n = r.done.reduce((x, [, l]) => x + l.length, 0), rest = (r.formulas ? " " + r.formulas + (r.formulas === 1 ? " formula has" : " formulas have") + " it too; they were left as they are." : "") + (r.titles ? " " + r.titles + (r.titles === 1 ? " title" : " titles") + " of a table stayed, because formulas may use " + (r.titles === 1 ? "it" : "them") + ": Excel itself can change " + (r.titles === 1 ? "it." : "them.") : "") + (r.left.length ? " Protected and left alone: " + r.left.map(q).join(", ") + "." : "");
  return !n ? "Nothing was replaced in " + q(f.path) + ": " + q(a.find) + " isn’t in its cells." + rest : "Replaced in " + n + (n === 1 ? " cell" : " cells") + " of " + q(f.path) + ": " + where() + "." + rest;
}

// ── CELLS, ROWS AND COLUMNS ──
async function clear(g, a) {
  const { f, api } = await bookAt(g, a.path), r = area(a.range); let sheet; if (api) { sheet = await named(g, api, a.sheet); await g.post(cells(api, sheet, rangeName(r)) + "/clear", { applyTo: { contents: "Contents", looks: "Formats", both: "All" }[a.what] }, NONE); } else sheet = (await changed(g, f, clearCells, { sheet: a.sheet, range: r, what: a.what })).sheet;
  return (a.what === "looks" ? "Took the looks off " : "Emptied ") + rangeName(r) + on(sheet, f) + "." + KEPT;
}
async function insert(g, a) {
  const { f, api } = await bookAt(g, a.path), l = lines(a); let sheet; if (api) { sheet = await named(g, api, a.sheet); await g.post(cells(api, sheet, l.text) + "/insert", { shift: l.axis === "rows" ? "Down" : "Right" }, NONE); } else sheet = (await changed(g, f, shift, { sheet: a.sheet, axis: l.axis, at: l.a, n: l.b - l.a + 1 })).sheet;
  return big(l.said) + on(sheet, f) + (l.a === l.b ? " is" : " are") + " new and empty. What was there moved " + (l.axis === "rows" ? "down" : "to the right") + ", and the formulas with it.";
}
async function cutOut(g, a) {
  const { f, api } = await bookAt(g, a.path), l = lines(a), how = { axis: l.axis, at: l.a, n: l.b - l.a + 1, del: true }; let sheet; if (api) { sheet = await named(g, api, a.sheet); await shift(await fileBytes(g, f, BOOK_MAX), { sheet, ...how, check: true }); await g.post(cells(api, sheet, l.text) + "/delete", { shift: l.axis === "rows" ? "Up" : "Left" }, NONE); } else sheet = (await changed(g, f, shift, { sheet: a.sheet, ...how })).sheet;
  return "Deleted " + l.said + on(sheet, f) + ". What came after moved " + (l.axis === "rows" ? "up" : "to the left") + "." + KEPT;
}
/** A column of a tool's list, as its number. */
const column = (x, r) => { const [c] = span(x, false); if (r && (c < r.c1 || c > r.c2)) throw new Say("Not done: the column " + colName(c) + " isn’t in " + rangeName(r) + "."); return c; };
async function sort(g, a) {
  const { f, api } = await bookAt(g, a.path), r = area(a.range), titles = a.titles !== false, by = a.by.map((x) => ({ c: column(x.column, r), down: !!x.descending })); let sheet; if (r.r2 - r.r1 < (titles ? 2 : 1)) throw new Say("Not done: there is only one row to sort.");
  if (api) { sheet = await named(g, api, a.sheet); await g.post(cells(api, sheet, rangeName(r)) + "/sort/apply", { fields: by.map((x) => ({ key: x.c - r.c1, sortOn: "Value", ascending: !x.down })), matchCase: false, hasHeaders: titles, orientation: "Rows" }, NONE); } else sheet = (await changed(g, f, sortRows, { sheet: a.sheet, range: r, by, titles })).sheet;
  return "Sorted " + rangeName(r) + on(sheet, f) + " by " + by.map((x) => "column " + colName(x.c) + (x.down ? ", highest first" : "")).join(", then ") + (titles ? ". Its first row stayed on top." : ".");
}
/** A filter has one place for each column: what is said of one in several pieces is put together, and what doesn't go together is said, never left out. */
function joined(where) {
  const by = new Map(), no = () => new Say("Not done: one column is filtered by one thing: \"is\", \"contains\" or \"empty\", or by \"over\" and \"under\" together.");
  for (const x of where) { const o = by.get(x.c) || { column: x.column, c: x.c }; by.set(x.c, o); for (const k of ["is", "contains", "over", "under", "empty"]) if (x[k] !== undefined) { if (o[k] !== undefined) throw no(); o[k] = x[k]; } }
  for (const o of by.values()) { const has = (k) => o[k] !== undefined, n = [has("is"), has("contains"), has("over") || has("under")].filter(Boolean).length; if (o.empty === false && n) delete o.empty; if (n + (has("empty") ? 1 : 0) > 1) throw no(); } return [...by.values()];
}
/** What a table at Microsoft is filtered with, or null when its filter can't say it. */
function criteria(x) {
  const num = (v) => (typeof v === "number" ? v : /^-?\d+(?:\.\d+)?$/.test(String(v).trim()) ? Number(v) : null), two = (c, o) => ({ filterOn: "Custom", criterion1: c[0], ...(c[1] ? { criterion2: c[1], operator: o } : {}) });
  if (x.is) { const n = x.is.map(num); return x.is.some((v) => /^\d{4}-\d\d-\d\d/.test(String(v))) ? null : n.every((v) => v !== null) ? (n.length <= 2 ? two(n.map((v) => "=" + v), "Or") : null) : n.some((v) => v !== null) ? null : { filterOn: "Values", values: x.is.map(String) }; }
  if (x.contains) return two(["=*" + x.contains.replace(/[*?~]/g, "~$&") + "*"]); if (x.empty !== undefined) return two([x.empty ? "=" : "<>"]); const c = [["over", ">"], ["under", "<"]].filter(([k]) => x[k] !== undefined).map(([k, s]) => [s, num(x[k])]); return !c.length || c.some(([, v]) => v === null) ? null : two(c.map(([s, v]) => s + v), "And");
}
async function filter(g, a) {
  const { f, api } = await bookAt(g, a.path), r = a.range ? area(a.range) : null, where = joined((a.where || []).map((x) => ({ ...x, c: column(x.column, r) }))); if (!a.off && !where.length && !r) throw new Say("Not done: say what the rows that stay have (\"where\"), or \"off\".");
  if (api) {
    const sheet = await named(g, api, a.sheet), crit = where.map(criteria), c = where[0] && where[0].c, hit = [];
    for (const t of (await g.list(at(api, sheet) + "/tables", { $select: "id,name" }, 50)).items) { const x = rangeOf(bare((await g.get(at(api, sheet) + "/tables/" + part(t.id) + "/range", { $select: "address" })).address)); if (x && (r ? r.c1 >= x.c1 && r.c2 <= x.c2 && r.r1 >= x.r1 && r.r2 <= x.r2 : !c || (c >= x.c1 && c <= x.c2))) hit.push({ ...t, x }); }
    if (hit.length === 1 && crit.every(Boolean) && (a.off || where.length)) {
      const t = hit[0], base = at(api, sheet) + "/tables/" + part(t.id); for (const y of where) column(colName(y.c), t.x); await g.post(base + "/clearFilters", undefined, NONE); const go = steps(() => "The filter that was there is off now.", true); if (a.off) return "The filter of the table " + q(t.name) + " is off: every row is shown again.";
      const cols = (await go(g.list(base + "/columns", { $select: "id,index" }, 1000))).items; for (const [i, y] of where.entries()) { const col = cols.find((k) => k.index === y.c - t.x.c1); if (!col) throw new Say("Microsoft didn’t give that column. Look at the table again."); await go(g.post(base + "/columns/" + part(col.id) + "/filter/apply", { criteria: crit[i] }, NONE)); } return "Filtered the table " + q(t.name) + on(sheet, f) + ". The other rows are hidden, not deleted.";
    }
  }
  const x = await changed(g, f, filterRows, { sheet: a.sheet, range: r, where, off: !!a.off }); return a.off ? "The filter is off: " + (x.shown ? x.shown + (x.shown === 1 ? " hidden row is" : " hidden rows are") + " shown again." : "no row was hidden.") : "Filtered " + x.range + on(x.sheet, f) + ": " + x.shown + (x.shown === 1 ? " row is" : " rows are") + " shown, " + x.hidden + " hidden (not deleted).";
}

// ── LOOKS ──
const EDGE = { top: "EdgeTop", bottom: "EdgeBottom", left: "EdgeLeft", right: "EdgeRight" }, LINE = { thin: ["Continuous", "Thin"], medium: ["Continuous", "Medium"], thick: ["Continuous", "Thick"], dashed: ["Dash", "Thin"], dotted: ["Dot", "Thin"], double: ["Double", "Thick"] };
async function format(g, a) {
  const { f, api } = await bookAt(g, a.path), r = area(a.range, LOOK), font = {}, align = {}, how = {}; for (const [k, v] of [["b", a.bold], ["i", a.italic], ["u", a.underline], ["sz", a.size], ["name", a.font]]) if (v !== undefined && v !== null) font[k] = v; if (a.color) { font.color = colour(a.color, "\"color\""); if (!font.color) font.color = "000000"; }
  if (Object.keys(font).length) how.font = font; if (a.fill) how.fill = colour(a.fill, "\"fill\""); if (a.horizontal) align.horizontal = a.horizontal; if (a.vertical) align.vertical = a.vertical; if (a.wrap !== undefined && a.wrap !== null) align.wrapText = a.wrap ? 1 : 0; if (Object.keys(align).length) how.align = align; if (a.number) how.number = numberCode(a.number, { decimals: a.decimals ?? null, currency: a.currency || "" });
  if (a.lines) how.lines = { where: a.lines, style: a.line_style || "thin", color: a.line_color ? colour(a.line_color, "\"line_color\"") || "000000" : "000000" }; if (!Object.keys(how).length) throw new Say("Not done: say how the cells should look.");
  if (!api) { const x = await changed(g, f, formatCells, { sheet: a.sheet, range: r, how }); return rangeName(r) + on(x.sheet, f) + " look as asked."; }
  const sheet = await named(g, api, a.sheet), me = cells(api, sheet, rangeName(r)), hash = (c) => "#" + c;
  const go = steps(() => "Only some of the looks were changed.");
  if (how.font) await go(g.patch(me + "/format/font", { ...(font.b === undefined ? {} : { bold: font.b }), ...(font.i === undefined ? {} : { italic: font.i }), ...(font.u === undefined ? {} : { underline: font.u ? "Single" : "None" }), ...(font.sz ? { size: font.sz } : {}), ...(font.color ? { color: hash(font.color) } : {}), ...(font.name ? { name: font.name } : {}) }));
  if (how.fill) await go(g.patch(me + "/format/fill", { color: hash(how.fill) })); else if (how.fill === "") await go(g.post(me + "/format/fill/clear", undefined, NONE));
  if (how.align) await go(g.patch(me + "/format", { ...(align.horizontal ? { horizontalAlignment: big(align.horizontal) } : {}), ...(align.vertical ? { verticalAlignment: big(align.vertical) } : {}), ...(align.wrapText === undefined ? {} : { wrapText: !!align.wrapText }) })); if (how.number) await go(g.patch(me, { numberFormat: how.number }));
  if (how.lines) { const L = how.lines, [style, weight] = LINE[L.style], all = L.where === "all" || L.where === "none", sides = [...(L.where === "top" || L.where === "bottom" ? [EDGE[L.where]] : Object.values(EDGE)), ...(all && r.r2 > r.r1 ? ["InsideHorizontal"] : []), ...(all && r.c2 > r.c1 ? ["InsideVertical"] : [])]; for (const s of sides) await go(g.patch(me + "/format/borders/" + s, L.where === "none" ? { style: "None" } : { style, weight, color: hash(L.color) })); }
  return rangeName(r) + on(sheet, f) + " look as asked.";
}
async function size(g, a) {
  const { f, api } = await bookAt(g, a.path), l = lines(a), cols = l.axis === "cols", v = cols ? a.width : a.height; if (!a.fit === (v === undefined || v === null)) throw new Say("Not done: give " + (cols ? "\"width\"" : "\"height\"") + ", or \"fit\": true for what is in them."); if (cols ? v > 255 : v > 409) throw new Say("Not done: " + (cols ? "a column is at most 255 characters wide." : "a row is at most 409 points high.")); let sheet;
  // (At Microsoft a width is in points: a character of the usual letters is 7 pixels, and 5 are beside them.)
  if (api) { sheet = await named(g, api, a.sheet); const me = cells(api, sheet, l.text) + "/format"; if (a.fit) await g.post(me + (cols ? "/autofitColumns" : "/autofitRows"), undefined, NONE); else await g.patch(me, cols ? { columnWidth: Math.round((v * 7 + 5) * 75) / 100 } : { rowHeight: v }); }
  else sheet = (await changed(g, f, setSizes, { sheet: a.sheet, cols: cols ? [l.a, l.b] : null, rows: cols ? null : [l.a, l.b], width: cols ? v : null, height: cols ? null : v, fit: !!a.fit })).sheet; return big(l.said) + on(sheet, f) + (l.a === l.b ? " is" : " are") + " now " + (a.fit ? "as " + (cols ? "wide" : "high") + " as what is in " + (l.a === l.b ? "it." : "them.") : v + (cols ? " characters wide." : " points high."));
}
async function merge(g, a) {
  const { f, api } = await bookAt(g, a.path), r = area(a.range, LOOK); let sheet; if (!api) sheet = (await changed(g, f, mergeCells, { sheet: a.sheet, range: r, split: !!a.split })).sheet;
  else { sheet = await named(g, api, a.sheet); const me = cells(api, sheet, rangeName(r)); if (!a.split) { if (r.c1 === r.c2 && r.r1 === r.r2) throw new Say("Not done: that is one cell."); const x = await g.get(me, { $select: "formulas" }); for (const [i, l] of x.formulas.entries()) for (const [k, v] of l.entries()) if ((i || k) && v !== "" && v !== null) throw lose(colName(r.c1 + k) + (r.r1 + i)); } await g.post(me + (a.split ? "/unmerge" : "/merge"), a.split ? undefined : { across: false }, NONE); }
  return rangeName(r) + on(sheet, f) + (a.split ? " is split into its cells again." : " is now one cell.");
}
async function freezeAt(g, a) { const { f } = await bookAt(g, a.path), rows = a.rows || 0, cols = a.columns || 0, x = await changed(g, f, freeze, { sheet: a.sheet, rows, cols }), n = (v, w) => "the first " + (v === 1 ? w : v + " " + w + "s"); return rows || cols ? "On the sheet " + q(x.sheet) + " in " + q(f.path) + " " + [rows ? n(rows, "row") : "", cols ? n(cols, "column") : ""].filter(Boolean).join(" and ") + " now " + (rows + cols === 1 ? "stays" : "stay") + " in sight." : "Nothing is frozen any more on the sheet " + q(x.sheet) + " in " + q(f.path) + "."; }

// ── TABLES AND CHARTS ──
async function table(g, a) {
  const { f, api } = await bookAt(g, a.path), r = area(a.range), name = tableName(a.name); let x; if (!api) x = await changed(g, f, makeTable, { sheet: a.sheet, range: r, name });
  else { const sheet = await named(g, api, a.sheet); if (r.r2 <= r.r1) throw new Say("Not done: a table needs a title row and at least one row below it."); let t; const go = steps(() => "The table was made, and is called " + q(t.name) + "."); t = await go(g.post(at(api, sheet) + "/tables/add", { address: onSheet(sheet, r), hasHeaders: true })); if (name) await go(g.patch(at(api, sheet) + "/tables/" + part(t.id), { name })); x = { sheet, name: name || t.name }; }
  return "Made a table of " + rangeName(r) + on(x.sheet, f) + ". It is called " + q(x.name) + (x.titles ? "; " + x.titles + (x.titles === 1 ? " title was" : " titles were") + " written for it, because each needs its own in words" : "") + ".";
}
const TYPE = { column: "ColumnClustered", bar: "BarClustered", line: "Line", pie: "Pie", area: "Area", scatter: "XYScatter" }, by = (a) => ({ seriesBy: { columns: "Columns", rows: "Rows" }[a.series_in] || "Auto" });
const spot = (p) => { const x = rangeOf(p), one = x && x.c1 === x.c2 && x.r1 === x.r2; placeOf(p); return one ? { startCell: rangeName(x) } : { startCell: colName(x.c1) + x.r1, endCell: colName(x.c2) + x.r2 }; };
async function chart(g, a) {
  const { f, api } = await bookAt(g, a.path), r = area(a.range); if (!api) { const x = await changed(g, f, makeChart, { sheet: a.sheet, range: r, kind: a.kind, title: a.title || "", place: a.place || "", along: a.series_in || "" }); return "Made " + (a.kind === "area" ? "an " : "a ") + a.kind + " chart from " + x.range + on(x.sheet, f) + ". It is called " + q(x.name) + " and is at " + x.place + "."; }
  const sheet = await named(g, api, a.sheet), used = a.place ? null : await usedOf(g, api, sheet), to = placeOf(a.place || colName(Math.max(used ? used.c2 : 0, r.c2) + 2) + r.r1), c = await g.post(at(api, sheet) + "/charts/add", { type: TYPE[a.kind], sourceData: onSheet(sheet, r), ...by(a) }), me = at(api, sheet) + "/charts/" + part(c.name);
  const go = steps(() => "The chart was made, and is called " + q(c.name) + ".", true); await go(g.post(me + "/setPosition", spot(rangeName(to)), NONE)); await go(g.patch(me + "/title", a.title ? { text: a.title, visible: true } : { visible: false })); return "Made " + (a.kind === "area" ? "an " : "a ") + a.kind + " chart from " + rangeName(r) + on(sheet, f) + ". It is called " + q(c.name) + " and is at " + rangeName(to) + ".";
}
/** A chart at Microsoft, by its name. */
async function chartAt(g, api, sheet, name) { const l = (await g.list(at(api, sheet) + "/charts", { $select: "id,name" }, 200)).items, c = l.find((x) => x.name.toLowerCase() === name.trim().toLowerCase()); if (!c) throw new Say("There is no chart called " + q(name) + " on " + q(sheet) + "." + (l.length ? " There are: " + l.map((x) => q(x.name)).join(", ") + "." : " It has none.")); return { name: c.name, me: at(api, sheet) + "/charts/" + part(c.name) }; }
async function chartChange(g, a) {
  if (a.title === undefined && !a.place && !a.range) throw new Say("Not done: say its new title, place or range."); const { f, api } = await bookAt(g, a.path), r = a.range ? area(a.range) : null; let x; if (!api) x = await changed(g, f, changeChart, { sheet: a.sheet, chart: a.chart, title: a.title ?? null, place: a.place || "", range: r, along: a.series_in || "" });
  else { const sheet = await named(g, api, a.sheet), c = await chartAt(g, api, sheet, a.chart); const go = steps(() => "A part of it was changed."); if (r) await go(g.post(c.me + "/setData", { sourceData: onSheet(sheet, r), ...by(a) }, NONE)); if (a.place) await go(g.post(c.me + "/setPosition", spot(a.place), NONE)); if (a.title !== undefined) await go(g.patch(c.me + "/title", a.title ? { text: a.title, visible: true } : { visible: false })); x = { sheet, name: c.name }; }
  return "Changed the chart " + q(x.name) + on(x.sheet, f) + ".";
}
async function chartDelete(g, a) { const { f, api } = await bookAt(g, a.path); let x; if (!api) x = await changed(g, f, deleteChart, { sheet: a.sheet, chart: a.chart }); else { const sheet = await named(g, api, a.sheet), c = await chartAt(g, api, sheet, a.chart); await g.del(c.me); x = { sheet, name: c.name }; } return "Deleted the chart " + q(x.name) + on(x.sheet, f) + "." + KEPT; }

// ── RULES, LISTS, NOTES, PROTECTION ──
async function rule(g, a) {
  const { f } = await bookAt(g, a.path), r = area(a.range), scale = a.when === "scale" ? (a.scale || ["#F8696B", "#FFEB84", "#63BE7B"]).map((c) => colour(c, "A colour of \"scale\"") || "FFFFFF") : null; if (scale && scale.length !== 2 && scale.length !== 3) throw new Say("Not done: \"scale\" has two or three colours, for the lowest, (the middle) and the highest."); const fill = a.fill ? colour(a.fill, "\"fill\"") : "", color = a.color ? colour(a.color, "\"color\"") : ""; if (!scale && !fill && !color && !a.bold) throw new Say("Not done: say how those cells should look: \"fill\", \"color\" or \"bold\".");
  const x = await changed(g, f, addRule, { sheet: a.sheet, range: r, when: a.when, value: a.value, value2: a.value2, count: a.count, fill, color, bold: !!a.bold, scale }); return "Added a colour rule to " + rangeName(r) + on(x.sheet, f) + "."; }
async function limit(g, a) { const { f } = await bookAt(g, a.path), r = area(a.range), x = await changed(g, f, limitCells, { sheet: a.sheet, range: r, kind: a.kind, options: a.options || null, from: a.options_from || "", min: a.min ?? null, max: a.max ?? null, say: a.message || "", empty: a.empty !== false }); return rangeName(r) + on(x.sheet, f) + (a.kind === "list" ? " now has a dropdown list." : " now takes only what was said.") + " What was in the cells before stays, even if it doesn’t fit."; }
async function rulesDelete(g, a) { const { f } = await bookAt(g, a.path), r = area(a.range), x = await changed(g, f, deleteRules, { sheet: a.sheet, range: r, what: a.what }); return "Took the " + (a.what === "colours" ? "colour rules" : "lists and limits") + " off " + rangeName(r) + on(x.sheet, f) + "." + KEPT; }
const one = (cell) => { const r = area(cell, 0, "\"cell\""); if (r.c1 !== r.c2 || r.r1 !== r.r2) throw new Say("Not done: \"cell\" is one cell, like B2."); return rangeName(r); };
async function noteWrite(g, a) { const { f } = await bookAt(g, a.path), x = await changed(g, f, note, { sheet: a.sheet, cell: one(a.cell), text: a.text }); return "Wrote the note on " + x.cell + on(x.sheet, f) + (x.had ? ". It said before: " + x.had.slice(0, 500) : "."); }
async function noteDelete(g, a) { const { f } = await bookAt(g, a.path), x = await changed(g, f, note, { sheet: a.sheet, cell: one(a.cell), text: null }); return "Deleted the note on " + x.cell + on(x.sheet, f) + ". It said: " + x.had.slice(0, 500); }
async function lock(g, a) {
  const { f, api } = await bookAt(g, a.path); let sheet; if (!api) sheet = (await changed(g, f, protect, { sheet: a.sheet, on: a.on })).sheet;
  else { sheet = await named(g, api, a.sheet); const p = at(api, sheet) + "/protection", now = await g.get(p, { $select: "protected" }); if (!!now.protected === a.on) throw new Say("The sheet " + q(sheet) + " is " + (a.on ? "already" : "not") + " protected."); await g.post(p + (a.on ? "/protect" : "/unprotect"), a.on ? {} : undefined, NONE).catch((e) => { if (!a.on && [400, 401, 403, 409].includes(e.status)) throw new Say("Not done: " + q(sheet) + " is protected with a password, or its company protects it. Whoever knows the password takes it off in Excel (Review, Unprotect Sheet)."); throw e; }); }
  return "The sheet " + q(sheet) + " in " + q(f.path) + (a.on ? " is now protected, without a password: it keeps people from changing it by mistake, and anybody can take that off." : " isn’t protected any more.");
}
async function details(g, a) { const { f } = await bookAt(g, a.path), x = await besides(await fileBytes(g, f, BOOK_MAX), a.sheet); return q(f.path) + ", sheet " + q(x.sheet) + ":\n\n" + (x.text || "It has only its cells: no tables, filters, charts, colour rules, dropdowns, notes, merged cells or protection."); }

// ── THE TOOLS ──
const yes = (description) => ({ type: "boolean", description }), RANGE = str("The cells, like A1:D20."), ANY = ["string", "number"], ROWS_AT = str("Rows, like 5 or 5:7."), COLS_AT = str("Columns, like B or B:D."), COLOR = "like #1F4E79 or red", CHART = str("The chart's name, from excel_details."), SERIES = str("Whether each line or colour is a column or a row of the range. Left out: what fits.", { enum: ["columns", "rows"] }), tool = (name, title, run, description, properties, required, more = {}) => ({ name, title, ...more, run, description, input: { properties: { path: PATH, ...properties }, required: ["path", ...required] } }), DEL = { del: true }, READ = { read: true };
export const EXCEL_MORE = [
  { name: "find_workbooks", title: "Find workbooks", read: true, run: books, description: "Excel workbooks in the person's OneDrive: by words, in a folder, or the last changed when nothing is given. Gives their paths.", input: { properties: { query: str("Words in its name or in it."), folder: str("Only in this folder, like /Invoices."), shared: yes("true: other people's that were shared with the person. Needs words. For a personal account Microsoft gives only some; the link it was shared with always works."), count: { type: "integer", minimum: 1, maximum: 100, description: "How many at most (25 when left out)." }, time_zone: str("The person's time zone, like Europe/Lisbon.") } } },
  tool("excel_create", "Make a new workbook", create, "Makes an Excel workbook, empty or with first rows. Its folder has to be there.", { path: str("The new workbook, like /Invoices/2027.xlsx."), sheet: str("The name of its sheet. Left out: Sheet1."), rows: ROWS }, []),
  tool("excel_details", "See what a sheet has", details, "What a sheet has besides its cells: tables, filter, charts, colour rules, dropdowns and limits, notes, merged and frozen cells, protection.", { sheet: SHEET }, [], READ),
  tool("excel_find", "Find in a workbook", find, "Finds words or numbers in the cells and formulas of a workbook.", { find: str("What to look for."), sheet: str("Only this sheet. Left out: all."), match_case: yes("Capitals count."), whole_cell: yes("Only cells that are exactly this.") }, ["find"], READ),
  tool("excel_replace", "Replace in a workbook", replace, "Replaces words in cells, and numbers that are exactly the one looked for. Formulas stay. Look with excel_find first.", { find: str("What to replace."), replace_with: str("What comes in its place. \"\" takes it out."), sheet: str("Only this sheet. Left out: all."), match_case: yes("Capitals count."), whole_cell: yes("Only cells that are exactly this.") }, ["find"]),
  tool("excel_clear", "Empty cells of a workbook", clear, "Empties cells: what is in them, their looks, or both.", { sheet: SHEET, range: RANGE, what: str("What goes.", { enum: ["contents", "looks", "both"] }) }, ["range", "what"], DEL),
  tool("excel_add_sheet", "Add a sheet", sheetNew, "Adds an empty sheet at the end of a workbook.", { name: str("Its name.") }, ["name"]),
  tool("excel_change_sheet", "Rename, move or hide a sheet", sheetChange, "A sheet's name, its place, or whether it is hidden. Formulas follow.", { sheet: str("The sheet's name now."), new_name: str("Its new name."), position: { type: "integer", minimum: 1, maximum: 1000, description: "Its place: 1 is the first." }, hidden: yes("true hides it, false shows it.") }, ["sheet"]),
  tool("excel_copy_sheet", "Copy a sheet", sheetCopy, "Copies a sheet with everything on it, in the same workbook.", { sheet: str("The sheet's name."), new_name: str("The copy's name.") }, ["sheet"]),
  tool("excel_delete_sheet", "Delete a sheet", sheetDelete, "Deletes a sheet with everything on it. Not done while others count on it.", { sheet: str("The sheet's name.") }, ["sheet"], DEL),
  tool("excel_insert", "Insert rows or columns", insert, "Puts empty rows or columns in. What is there moves on.", { sheet: SHEET, rows: str("The new rows, like 5:7: three, before what is row 5 now."), columns: str("The new columns, like B:C.") }, []),
  tool("excel_delete_rows", "Delete rows or columns", cutOut, "Deletes whole rows or columns of a sheet. Not done while a formula counts on them.", { sheet: SHEET, rows: ROWS_AT, columns: COLS_AT }, [], DEL),
  tool("excel_sort", "Sort rows", sort, "Puts rows in order, by one or more columns.", { sheet: SHEET, range: str("All the cells of the rows, with their titles, like A1:F90."), by: { type: "array", minItems: 1, maxItems: 10, description: "By what, the first counts most.", items: { type: "object", properties: { column: str("Like C."), descending: yes("Highest or Z first.") }, required: ["column"] } }, titles: yes("Whether the first row has the titles and stays (true when left out).") }, ["range", "by"]),
  tool("excel_filter", "Filter rows", filter, "Hides the rows that don't fit, or shows all again with \"off\". It takes the place of the filter that is there.", { sheet: SHEET, range: str("The rows with their titles, like A1:F90. Left out: the table or the cells that are there."), where: { type: "array", maxItems: 20, description: "What the rows that stay have. All of it counts.", items: { type: "object", properties: { column: str("Like C."), is: { type: "array", items: { type: ANY }, minItems: 1, maxItems: 200, description: "One of these. A day like 2026-12-28." }, contains: str("Words in it."), over: { type: ANY, description: "More than this number or day." }, under: { type: ANY, description: "Less than this number or day." }, empty: yes("true: nothing in it. false: something.") }, required: ["column"] } }, off: yes("true: take the filter off.") }, []),
  tool("excel_format", "Change how cells look", format, "Letters, colours, lines, alignment and how numbers are shown. What isn't named stays.", { sheet: SHEET, range: RANGE, bold: yes("Bold."), italic: yes("Italic."), underline: yes("Underlined."), size: { type: "number", minimum: 1, maximum: 409, description: "Size of the letters." }, font: str("Like Arial.", { maxLength: 31 }), color: str("Of the letters, " + COLOR + "."), fill: str("Behind them, " + COLOR + "; none takes it off."), horizontal: str("Side to side.", { enum: ["left", "center", "right"] }), vertical: str("Up and down.", { enum: ["top", "center", "bottom"] }), wrap: yes("Long text goes on below."), number: str("How numbers are shown: general, number, money, percent, day, time, day and time, text, or Excel's own code like 0.00."), decimals: { type: "integer", minimum: 0, maximum: 10, description: "For number, money and percent." }, currency: str("For money, like € or $.", { maxLength: 5 }), lines: str("Where lines go.", { enum: ["all", "outline", "top", "bottom", "none"] }), line_style: str("thin when left out.", { enum: Object.keys(LINE) }), line_color: str("Like #999999.") }, ["range"]),
  tool("excel_size", "Set widths and heights", size, "How wide columns or how high rows are.", { sheet: SHEET, columns: COLS_AT, rows: ROWS_AT, width: { type: "number", minimum: 0, maximum: 255, description: "In characters. The usual is 8.43." }, height: { type: "number", minimum: 0, maximum: 409, description: "In points. The usual is 15." }, fit: yes("true: as big as what is in them.") }, []),
  tool("excel_merge", "Merge or split cells", merge, "Makes one cell of several, or splits it again.", { sheet: SHEET, range: RANGE, split: yes("true: split them.") }, ["range"]),
  tool("excel_freeze", "Freeze rows or columns", freezeAt, "Keeps the first rows or columns in sight while scrolling. Both 0 or left out: none.", { sheet: SHEET, rows: { type: "integer", minimum: 0, maximum: 200, description: "How many rows." }, columns: { type: "integer", minimum: 0, maximum: 50, description: "How many columns." } }, []),
  tool("excel_make_table", "Make a table", table, "Makes an Excel table of a range, with filters and striped rows. Its first row has the titles.", { sheet: SHEET, range: str("With the titles, like A1:D20."), name: str("The table's name, one word.") }, ["range"]),
  tool("excel_add_chart", "Add a chart", chart, "Makes a chart from a range. Its first row or column with words gives the names.", { sheet: SHEET, range: str("The numbers with their titles, like A1:C13."), kind: str("The kind.", { enum: KINDS }), title: str("Its title.", { maxLength: 255 }), place: str("Its top left cell, like H2, or all it covers, like H2:O17. Left out: beside the cells."), series_in: SERIES }, ["range", "kind"]),
  tool("excel_change_chart", "Change a chart", chartChange, "A chart's title, place or cells. For another kind, delete it and make a new one.", { sheet: SHEET, chart: CHART, title: str("Its new title. \"\" takes it off.", { maxLength: 255 }), place: str("Like H2, or H2:O17 for another size."), range: str("The cells it shows, like A1:C13."), series_in: SERIES }, ["chart"]),
  tool("excel_delete_chart", "Delete a chart", chartDelete, "Deletes a chart. The cells it shows stay.", { sheet: SHEET, chart: CHART }, ["chart"], DEL),
  tool("excel_add_colour_rule", "Add a colour rule", rule, "Colours cells by what is in them (conditional formatting).", { sheet: SHEET, range: RANGE, when: str("Which cells. \"scale\" colours all, from the lowest to the highest.", { enum: ["over", "under", "between", "equal", "contains", "top", "bottom", "duplicates", "scale"] }), value: { type: ANY, description: "For over, under, between, equal and contains. A day like 2026-12-28; another cell like \"=$B$1\"." }, value2: { type: ANY, description: "For between: up to this." }, count: { type: "integer", minimum: 1, maximum: 1000, description: "For top and bottom: how many (10 when left out)." }, fill: str("Behind them, " + COLOR + "."), color: str("Of the letters."), bold: yes("Bold."), scale: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 3, description: "For scale: two or three colours." } }, ["range", "when"]),
  tool("excel_limit_cells", "Limit what cells take", limit, "A dropdown list in cells, or a limit for numbers, days or the length of text (data validation).", { sheet: SHEET, range: RANGE, kind: str("What they take.", { enum: ["list", "whole", "number", "day", "length"] }), options: { type: "array", items: { type: ANY }, minItems: 1, maxItems: 100, description: "For list: what can be chosen." }, options_from: str("For list: the cells that have it, like Lists!A2:A20."), min: { type: ANY, description: "From this number or day." }, max: { type: ANY, description: "Up to this number or day." }, empty: yes("Whether they may stay empty (true when left out)."), message: str("What Excel says when something else is typed.", { maxLength: 225 }) }, ["range", "kind"]),
  tool("excel_delete_rules", "Delete rules of cells", rulesDelete, "Takes colour rules, or dropdowns and limits, off cells.", { sheet: SHEET, range: RANGE, what: str("Which.", { enum: ["colours", "limits"] }) }, ["range", "what"], DEL),
  tool("excel_write_note", "Write a note on a cell", noteWrite, "Writes a note on a cell, in place of the one it has.", { sheet: SHEET, cell: str("Like B2."), text: str("The note.", { maxLength: 5000 }) }, ["cell", "text"]),
  tool("excel_delete_note", "Delete a note", noteDelete, "Deletes the note on a cell.", { sheet: SHEET, cell: str("Like B2.") }, ["cell"], DEL),
  tool("excel_protect", "Protect or unprotect a sheet", lock, "Protects a sheet from changes, without a password, or takes that off. One with a password can't be opened here.", { sheet: SHEET, on: yes("true: protect. false: take it off.") }, ["on"]),
];
