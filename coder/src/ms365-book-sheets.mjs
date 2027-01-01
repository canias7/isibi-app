// A WORKBOOK'S SHEETS, CHANGED IN THE FILE (2027-01-01): a new workbook, a sheet added, renamed, moved, hidden, copied or deleted. Everything that names a sheet
// follows its new name: formulas, names, colour rules, lists, charts, links. A sheet others count on is not deleted, and what a copy can't take along
// (a pivot table, a slicer, a button) is said instead of left out.
import { Say } from "./own-words.mjs";
import { colName, rangeName } from "./ms365-office.mjs";
import { cant, cellXml, dayNumber, rezip } from "./ms365-xlsx.mjs";
import { parse, write, el, kid, kidsOf, deep, get, has, set, drop, textOf, setText, copy, escAttr } from "./ms365-xml.mjs";
import { edit, bookTree, sheetsNow, openSheet, tablesOf, notLocked, MAIN, REL } from "./ms365-book.mjs";
import { renamed, sheetsIn, usesWord, sheetText, pieces } from "./ms365-formula.mjs";

const XML = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n", SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml", same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
/** A sheet's name as Excel takes it. */
export function sheetName(name, all = []) {
  const s = String(name ?? "").trim(); if (!s || [...s].length > 31 || /[:\\/?*[\]]/.test(s) || /^'|'$/.test(s) || same(s, "history")) throw new Say("Not done: a sheet’s name has 1 to 31 characters, without : \\ / ? * [ ] and not with a ’ at its start or end.");
  if (all.some((x) => same(x, s))) throw new Say("Not done: there is a sheet called “" + s + "” already."); return s;
}
/** A new workbook with these first rows. A day in them gets the look of one. */
export async function newBook({ name = "Sheet1", rows = [] } = {}) {
  const day0 = Date.UTC(1899, 11, 30), body = rows.map((r, i) => "<row r=\"" + (i + 1) + "\">" + r.map((v, k) => { const day = typeof v === "string" ? dayNumber(v, day0) : null; return v === null || v === undefined || v === "" ? "" : cellXml(colName(k + 1) + (i + 1), day === null ? "" : day % 1 ? "2" : "1", v, { kind: day === null ? "" : "date", day0 }); }).join("") + "</row>").join("");
  const types = [["/xl/workbook.xml", "sheet.main"], ["/xl/worksheets/sheet1.xml", "worksheet"], ["/xl/styles.xml", "styles"]].map(([p, t]) => "<Override PartName=\"" + p + "\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml." + t + "+xml\"/>").join(""), rels = (l) => XML + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" + l.map(([id, type, to]) => "<Relationship Id=\"" + id + "\" Type=\"" + REL + "/" + type + "\" Target=\"" + to + "\"/>").join("") + "</Relationships>", w = Math.max(0, ...rows.map((r) => r.length));
  const parts = {
    "[Content_Types].xml": XML + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>" + types + "</Types>",
    "_rels/.rels": rels([["rId1", "officeDocument", "xl/workbook.xml"]]), "xl/_rels/workbook.xml.rels": rels([["rId1", "worksheet", "worksheets/sheet1.xml"], ["rId2", "styles", "styles.xml"]]),
    "xl/workbook.xml": XML + "<workbook xmlns=\"" + MAIN + "\" xmlns:r=\"" + REL + "\"><bookViews><workbookView/></bookViews><sheets><sheet name=\"" + escAttr(name) + "\" sheetId=\"1\" r:id=\"rId1\"/></sheets><calcPr calcId=\"191029\" fullCalcOnLoad=\"1\"/></workbook>",
    "xl/styles.xml": XML + "<styleSheet xmlns=\"" + MAIN + "\"><fonts count=\"1\"><font><sz val=\"11\"/><name val=\"Calibri\"/><family val=\"2\"/></font></fonts><fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills><borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"3\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/><xf numFmtId=\"14\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/><xf numFmtId=\"22\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/></cellXfs><cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles><dxfs count=\"0\"/><tableStyles count=\"0\" defaultTableStyle=\"TableStyleMedium2\" defaultPivotStyle=\"PivotStyleLight16\"/></styleSheet>",
    "xl/worksheets/sheet1.xml": XML + "<worksheet xmlns=\"" + MAIN + "\" xmlns:r=\"" + REL + "\"><dimension ref=\"" + (rows.length ? rangeName({ c1: 1, r1: 1, c2: Math.max(1, w), r2: rows.length }) : "A1") + "\"/><sheetViews><sheetView tabSelected=\"1\" workbookViewId=\"0\"/></sheetViews><sheetFormatPr defaultRowHeight=\"15\"/>" + days(rows, day0) + (body ? "<sheetData>" + body + "</sheetData>" : "<sheetData/>") + "<pageMargins left=\"0.7\" right=\"0.7\" top=\"0.75\" bottom=\"0.75\" header=\"0.3\" footer=\"0.3\"/></worksheet>",
  };
  return rezip({ zip: [], all: new Uint8Array(0) }, new Map(Object.entries(parts).map(([k, v]) => [k, new TextEncoder().encode(v)])));
}
// (A day doesn't fit in a column of the usual width, and would show as ####.)
function days(rows, day0) { const wide = new Map(); for (const r of rows) r.forEach((v, k) => { const n = typeof v === "string" ? dayNumber(v, day0) : null; if (n !== null) wide.set(k + 1, Math.max(wide.get(k + 1) || 0, n % 1 ? 16.7 : 11.7)); }); return wide.size ? "<cols>" + [...wide].sort((a, b) => a[0] - b[0]).map(([c, w]) => "<col min=\"" + c + "\" max=\"" + c + "\" width=\"" + w + "\" customWidth=\"1\"/>").join("") + "</cols>" : ""; }

/** A sheet's part put in the workbook's list, last or at `i`. (It says itself what "r:" is: some programs say it beside each one.) */
async function listed(e, w, name, path, i = Infinity) {
  const id = await e.link(e.book.main, "worksheet", path), sheets = kid(w, "sheets"), l = kidsOf(sheets, "sheet"), node = el("sheet", { name, sheetId: Math.max(0, ...l.map((x) => Number(get(x, "sheetId")) || 0)) + 1, "xmlns:r": REL, "r:id": id });
  const before = l[i]; if (before) sheets.kids.splice(sheets.kids.indexOf(before), 0, node); else sheets.kids.push(node); return node;
}
export async function addSheet(bytes, { name }) {
  const e = await edit(bytes), { w, put } = await bookTree(e); notLocked(w); const all = await sheetsNow(e, w), s = sheetName(name, all.map((x) => x.name)), path = e.free("xl/worksheets/sheet");
  await e.add(path, XML + "<worksheet xmlns=\"" + MAIN + "\" xmlns:r=\"" + REL + "\"><sheetFormatPr defaultRowHeight=\"15\"/><sheetData/><pageMargins left=\"0.7\" right=\"0.7\" top=\"0.75\" bottom=\"0.75\" header=\"0.3\" footer=\"0.3\"/></worksheet>", SHEET_TYPE); await listed(e, w, s, path); put();
  return { bytes: await e.save(), sheet: s };
}

// ── WHAT NAMES A SHEET ──
const F = /(<f\b[^>]*[^/]>|<f>)([^<]+)(<\/f>)/g, unq = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m, n) => ({ amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" })[n]), q = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/**
 * Every formula of the workbook, given to `how(text, { sheet, where, kind })`; what it gives back is put in its place (the same or undefined: it stays).
 * `only`: a text that has to be in a part for it to be looked at. `skip`: a sheet left out. `inside`: only what is in these sheets; `outside`: only the rest. Kinds: cell, rule, name, table, chart, shape, pivot, link.
 */
export async function everyFormula(e, w, all, how, { only = "", skip = "", inside = false, outside = false } = {}) {
  const may = (x) => !only || x.toLowerCase().includes(q(only).toLowerCase()) || x.toLowerCase().includes(escAttr(only.replace(/'/g, "''")).toLowerCase());
  const go = async (t, about) => { const n = await how(t, about); return n === undefined ? t : n; };
  for (const sheet of outside ? [] : all) {
    if (sheet.name === skip || sheet.chart) continue; const xml = await e.text(sheet.path); if (!may(xml)) continue; let out = "", at = 0, other = false;
    for (const m of xml.matchAll(F)) { const t = unq(m[2]), n = await go(t, { sheet: sheet.name, kind: "cell", where: () => (/.*<c\b[^>]*\br="([A-Z]+\d+)"/s.exec(xml.slice(Math.max(0, m.index - 400), m.index)) || [])[1] || "" }); if (n !== t) { other = true; out += xml.slice(at, m.index) + m[1] + q(n) + m[3]; at = m.index + m[0].length; } }
    if (other) e.put(sheet.path, out + xml.slice(at));
    const s = await openSheet(e, sheet, { locked: true }); let changed = false;
    for (const is of ["formula", "formula1", "formula2", "f"]) for (const n of deep(s.ws, is)) { const t = textOf(n), v = await go(t, { sheet: sheet.name, kind: "rule", where: () => "a colour rule or a list" }); if (v !== t) { setText(n, v); changed = true; } }
    for (const n of deep(s.ws, "hyperlink")) { const t = get(n, "location"); if (!t) continue; const v = await go(t, { sheet: sheet.name, kind: "link", where: () => "a link at " + get(n, "ref") }); if (v !== t) { set(n, "location", v); changed = true; } }
    if (changed) s.put();
    for (const t of await tablesOf(e, sheet)) { let c = false; for (const is of ["calculatedColumnFormula", "totalsRowFormula"]) for (const n of deep(t.node, is)) { const x = textOf(n), v = await go(x, { sheet: sheet.name, kind: "table", where: () => "the table “" + t.name + "”" }); if (v !== x) { setText(n, v); c = true; } } if (c) t.put(); }
  }
  if (inside) return;
  for (const n of kidsOf(kid(w, "definedNames"), "definedName")) { const t = textOf(n), local = get(n, "localSheetId"), v = await go(t, { sheet: local ? (all[Number(local)] || {}).name || "" : "", kind: "name", name: get(n, "name"), local, node: n, where: () => "the name “" + get(n, "name").replace(/^_xlnm\./, "") + "”" }); if (v !== t) setText(n, v); }
  for (const n of e.names()) {
    const pivot = /pivotCacheDefinition\d*\.xml$/.test(n), draw = /\/drawings\/drawing[^/]*\.xml$/.test(n); if (!pivot && !draw && !/\/charts\/[^/]*\.xml$|\/chartex\/|\/ctrlProps\/|\/chartEx\d*\.xml$/i.test(n)) continue; const xml = await e.text(n); if (!may(xml)) continue; const t = parse(xml); let c = false;
    if (pivot) { for (const x of deep(t, "worksheetSource")) { const s = get(x, "sheet"); if (!s) { if (get(x, "name")) await go(get(x, "name"), { sheet: "", kind: "pivot", where: () => "a pivot table" }); continue; } const v = await go(sheetText(s) + "!" + (get(x, "ref") || "A1"), { sheet: "", kind: "pivot", where: () => "a pivot table", node: x }), got = pieces(v).find((k) => k.ref); if (got && got.ref.sheet !== s) { set(x, "sheet", got.ref.sheet); c = true; } if (got && has(x, "ref") && got.s !== get(x, "ref")) { set(x, "ref", got.s); c = true; } } }
    else if (draw) { for (const x of deep(t, "sp")) { const v0 = get(x, "textlink"); if (!v0) continue; const v = await go(v0, { sheet: "", kind: "shape", where: () => "a text box" }); if (v !== v0) { set(x, "textlink", v); c = true; } } }
    else if (/ctrlProps/.test(n)) { for (const x of t.kids.filter((k) => typeof k !== "string")) for (const a of ["fmlaLink", "fmlaRange", "fmlaGroup", "fmlaTxbx"]) { const v0 = get(x, a); if (!v0) continue; const v = await go(v0, { sheet: "", kind: "shape", where: () => "a button or a box" }); if (v !== v0) { set(x, a, v); c = true; } } }
    else for (const x of deep(t, "f")) { const v0 = textOf(x), v = await go(v0, { sheet: "", kind: "chart", where: () => "a chart" }); if (v !== v0) { setText(x, v); c = true; } }
    if (c) e.put(n, write(t));
  }
}
/** Whether a formula says that sheet's name; one with a "Jan:Mar" between counts, whichever it is. */
const names = (f, sheet) => sheetsIn(f).some((x) => !x.book && (x.to || same(x.name, sheet)));
/** Sheets in a row ("Jan:Mar!A1") mean those that stand between, so their order can't change here. */
async function noneBetween(e, w, all) { await everyFormula(e, w, all, (f, a) => { if (sheetsIn(f).some((x) => x.to && !x.book)) throw cant("a formula counts over several sheets in a row (" + a.sheet + (a.where() ? ", " + a.where() : "") + ")"); }); }

/** Which tab is open: one that is shown, and the only one that is chosen (two chosen ones would be written in together). */
async function opened(e, w, all, was) {
  const views = kidsOf(kid(w, "bookViews"), "workbookView"), now = Math.max(0, all.findIndex((x) => x.node === was && !x.hidden)), i = all[now] && !all[now].hidden ? now : all.findIndex((x) => !x.hidden);
  for (const v of views.slice(0, 1)) { if (i || has(v, "activeTab")) set(v, "activeTab", i || null); if (has(v, "firstSheet") && Number(get(v, "firstSheet")) >= all.length) set(v, "firstSheet", null); }
  for (const [k, x] of all.entries()) { if (x.chart || !/\btabSelected="(?:1|true)"/.test((await e.text(x.path)).slice(0, 8000)) === (k !== i)) continue; const s = await openSheet(e, x, { locked: true }), v = kidsOf(kid(s.ws, "sheetViews"), "sheetView")[0]; if (!v) continue; set(v, "tabSelected", k === i ? "1" : null); s.put(); }
}
const activeOf = (w, all) => (all[Number(get(kidsOf(kid(w, "bookViews"), "workbookView")[0] || el("x"), "activeTab")) || 0] || {}).node;
/** Each name kept for one sheet says which by its place in the list: `to(i)` is its new place, or null when it goes. */
function places(w, to) { const d = kid(w, "definedNames"); for (const n of kidsOf(d, "definedName")) { if (!has(n, "localSheetId")) continue; const i = to(Number(get(n, "localSheetId"))); if (i === null) drop(d, n); else set(n, "localSheetId", i); } if (d && !kidsOf(d, "definedName").length) drop(w, d); }

/** A sheet's name, place (1 is the first) and whether it is hidden. */
export async function changeSheet(bytes, { sheet: which, name = null, position = null, hidden = null }) {
  const e = await edit(bytes), { w, put } = await bookTree(e); notLocked(w); let all = await sheetsNow(e, w); const sheet = all.find((x) => same(x.name, which)) || null; if (!sheet) throw new Say("There is no sheet called “" + which + "”. There are: " + all.map((x) => "“" + x.name + "”").join(", ") + "."); const was = activeOf(w, all), old = sheet.name; let now = old;
  if (position !== null && (position < 1 || position > all.length)) throw new Say("Not done: the workbook has " + all.length + (all.length === 1 ? " sheet." : " sheets."));
  if (hidden && !all.some((x) => !x.hidden && x.node !== sheet.node)) throw new Say("Not done: one sheet has to stay shown.");
  if (name !== null && name.trim() !== old) { now = sheetName(name, all.filter((x) => x.node !== sheet.node).map((x) => x.name)); await everyFormula(e, w, all, (f, a) => (a.kind === "link" && !/!/.test(f) ? undefined : renamed(f, old, now)), { only: old }); set(sheet.node, "name", now); }
  if (position !== null && position - 1 !== sheet.i) {
    await noneBetween(e, w, all); const list = kid(w, "sheets"), order = all.map((x) => x.node).filter((n) => n !== sheet.node); order.splice(position - 1, 0, sheet.node); const from = all.map((x) => x.node); list.kids = order; places(w, (i) => (from[i] ? order.indexOf(from[i]) : i));
  }
  if (hidden !== null) set(sheet.node, "state", hidden ? "hidden" : null);
  all = await sheetsNow(e, w); await opened(e, w, all, was); put(); return { bytes: await e.save(), sheet: now, was: old };
}

/** What counts on a sheet: a Say that says where, when something does. */
async function counted(e, w, all, sheet) {
  const tables = sheet.chart ? [] : (await tablesOf(e, sheet)).map((t) => t.name);
  await everyFormula(e, w, all, (f, a) => {
    if (a.kind === "name" && (a.sheet === sheet.name || /^_xlnm\./.test(a.name))) return; if (a.kind === "link") return;
    if (names(f, sheet.name) || tables.some((t) => usesWord(f, t))) throw new Say("Not done: " + (a.sheet && a.kind !== "name" ? "the sheet “" + a.sheet + "”" + (a.where() ? " (" + a.where() + ")" : "") : a.where()) + " uses what is in “" + sheet.name + "”, and would show an error without it. Change that first.");
  }, { skip: sheet.name });
}
/** A chart of the sheet itself isn't somebody else. */
async function ownParts(e, path, seen = new Set()) { seen.add(path); for (const r of await e.rels(path)) if (!r.out && e.has(r.to) && !seen.has(r.to) && !/\/(?:workbook|styles|sharedStrings|theme)/.test(r.to) && r.type !== "worksheet") await ownParts(e, r.to, seen); return seen; }
/** A sheet that goes. `check`: only looked whether it can (for a workbook Microsoft's Excel changes). */
export async function deleteSheet(bytes, { sheet: which, check = false }) {
  const e = await edit(bytes), { w, put } = await bookTree(e); notLocked(w); const all = await sheetsNow(e, w), sheet = all.find((x) => same(x.name, which)); if (!sheet) throw new Say("There is no sheet called “" + which + "”. There are: " + all.map((x) => "“" + x.name + "”").join(", ") + ".");
  if (!all.some((x) => !x.hidden && x !== sheet)) throw new Say("Not done: a workbook keeps at least one sheet that is shown.");
  // (Its own charts point to it, and go with it: they are looked past by taking them out first.)
  const own = await ownParts(e, sheet.path), others = new Set(); for (const n of e.names()) if (!own.has(n) && !/\.rels$/.test(n)) for (const r of await e.rels(n)) if (!r.out) others.add(r.to);
  const gone = [...own].filter((n) => n !== sheet.path && !others.has(n)); if (!check && [...own].some((n) => /pivotTable|slicer|timeline/i.test(n))) throw cant("the sheet “" + sheet.name + "” has a pivot table or a slicer");
  const before = new Map(); for (const n of gone) if (/\/(?:charts|drawings|chartex)\//i.test(n)) { before.set(n, 1); await e.gone(n); }
  await counted(e, w, all, sheet); if (check) return { sheet: sheet.name };
  await noneBetween(e, w, all); const was = activeOf(w, all) === sheet.node ? null : activeOf(w, all); for (const n of gone) if (!before.has(n)) await e.gone(n); await e.gone(sheet.path); await e.unlink(e.book.main, sheet.rel);
  drop(kid(w, "sheets"), sheet.node); places(w, (i) => (i === sheet.i ? null : i > sheet.i ? i - 1 : i)); await opened(e, w, await sheetsNow(e, w), was); put(); e.chain = true; return { bytes: await e.save(), sheet: sheet.name };
}

// ── A COPY ──
const guid = () => "{" + crypto.randomUUID().toUpperCase() + "}";
/** What a part points to, written anew: [{ id, full, to, out }]. */
const relsXml = (l) => XML + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" + l.map((r) => "<Relationship Id=\"" + escAttr(r.id) + "\" Type=\"" + escAttr(r.full) + "\" Target=\"" + escAttr(r.out ? r.to : "/" + r.to) + "\"" + (r.out ? " TargetMode=\"External\"" : "") + "/>").join("") + "</Relationships>";
const relsAt = (n) => n.replace(/([^/]*)$/, "_rels/$1.rels");
const TAKEN = { drawing: 1, chart: 1, chartUserShapes: 1, chartStyle: 1, chartColorStyle: 1, themeOverride: 1, comments: 1, vmlDrawing: 1, threadedComment: 1, table: 1, printerSettings: 1, chartEx: 1 }, KEPT = { image: 1, hyperlink: 1 };
/** A part with what hangs on it, copied under free names. `say`: what changes in the words of each. */
async function twin(e, path, say) {
  const to = e.free(path.replace(/\d*\.[^./]*$/, ""), path.slice(path.lastIndexOf("."))), l = []; const bin = /\.bin$/.test(path); if (bin) { e.put(to, await e.bytes(path)); } else e.put(to, await e.text(path)); const ct = await e.typeOf(path); if (ct) await e.type(to, ct);
  for (const r of await e.rels(path)) { if (r.out || KEPT[r.type]) { l.push(r); continue; } if (!TAKEN[r.type]) throw cant("the sheet has something a copy can’t take along here (" + r.type + ")"); l.push({ ...r, to: await twin(e, r.to, say) }); }
  if (l.length) e.put(relsAt(to), relsXml(l)); if (!bin) { const x = await e.text(to), n = await say(x, path, to); if (n !== x) e.put(to, n); } return to;
}
/** A copy of a sheet, right after it. */
export async function copySheet(bytes, { sheet: which, name = "" }) {
  const e = await edit(bytes), { w, put } = await bookTree(e); notLocked(w); const all = await sheetsNow(e, w), sheet = all.find((x) => same(x.name, which)); if (!sheet) throw new Say("There is no sheet called “" + which + "”. There are: " + all.map((x) => "“" + x.name + "”").join(", ") + "."); if (sheet.chart) throw cant("“" + sheet.name + "” is only a chart");
  let to = name; if (!to) { let n = 2; const base = sheet.name.replace(/ \(\d+\)$/, ""); do to = [...base].slice(0, 31 - (" (" + n + ")").length).join("") + " (" + n++ + ")"; while (all.some((x) => same(x.name, to))); } to = sheetName(to, all.map((x) => x.name));
  await noneBetween(e, w, all); const path = e.free("xl/worksheets/sheet"), ids = new Map(), words = new Map(), used = new Set(); let max = 0; for (const s of all) if (!s.chart) for (const t of await tablesOf(e, s)) { used.add(t.name.toLowerCase()); max = Math.max(max, Number(get(t.node, "id")) || 0); } for (const n of kidsOf(kid(w, "definedNames"), "definedName")) used.add(get(n, "name").toLowerCase());
  for (const t of await tablesOf(e, sheet)) { let n = 2; while (used.has((t.name + "_" + n).toLowerCase())) n++; words.set(t.name.toLowerCase(), t.name + "_" + n); used.add((t.name + "_" + n).toLowerCase()); }
  const here = (f) => pieces(renamed(f, sheet.name, to)).map((p) => (p.word && words.get(p.s.toLowerCase())) || p.s).join("");
  const say = async (x, from) => {
    if (/threadedComment/i.test(from) || /comments/i.test(from)) return x.replace(/\{[0-9A-F]{8}-[0-9A-F-]{27}\}/gi, (g, at) => (/personId="$/.test(x.slice(Math.max(0, at - 10), at)) ? g : (ids.has(g.toUpperCase()) ? 0 : ids.set(g.toUpperCase(), guid()), ids.get(g.toUpperCase()))));
    if (/\/tables\//.test(from)) { const t = parse(x), n = kid(t, "table"); set(n, "id", ++max); const now = words.get((get(n, "displayName") || get(n, "name")).toLowerCase()); set(n, "name", now); set(n, "displayName", now); for (const is of ["calculatedColumnFormula", "totalsRowFormula"]) for (const k of deep(n, is)) setText(k, here(textOf(k))); return write(t); }
    if (/\/charts\//.test(from)) { const t = parse(x); let c = false; for (const k of deep(t, "f")) { const v = textOf(k), n = here(v); if (n !== v) { setText(k, n); c = true; } } return c ? write(t) : x; }
    if (/\/drawings\/drawing/.test(from)) { const t = parse(x); let c = false; for (const k of deep(t, "sp")) { const v = get(k, "textlink"); if (v && here(v) !== v) { set(k, "textlink", here(v)); c = true; } } return c ? write(t) : x; }
    return x;
  };
  const l = []; for (const r of await e.rels(sheet.path)) { if (r.out || KEPT[r.type]) { l.push(r); continue; } if (!TAKEN[r.type]) throw cant("the sheet “" + sheet.name + "” has something a copy can’t take along here (" + ({ pivotTable: "a pivot table", slicer: "a slicer", timeline: "a timeline", control: "a button or a box", ctrlProp: "a button or a box", oleObject: "an object of another program", package: "an object of another program", queryTable: "data fetched from somewhere" }[r.type] || r.type) + ")"); l.push({ ...r, to: await twin(e, r.to, say) }); }
  await e.add(path, await e.text(sheet.path), SHEET_TYPE); if (l.length) e.put(relsAt(path), relsXml(l)); await listed(e, w, to, path, sheet.i + 1); places(w, (i) => (i > sheet.i ? i + 1 : i));
  const names2 = kid(w, "definedNames"); for (const n of kidsOf(names2, "definedName")) { const local = get(n, "localSheetId"), f = textOf(n), mine = local === String(sheet.i); if (!mine && (local || !names(f, sheet.name))) continue; if (!mine && kidsOf(names2, "definedName").some((x) => x !== n && same(get(x, "name"), get(n, "name")) && get(x, "localSheetId") === String(sheet.i))) continue; const k = copy(n); set(k, "localSheetId", sheet.i + 1); setText(k, here(f)); names2.kids.push(k); }
  const now = await sheetsNow(e, w), made = now[sheet.i + 1], s = await openSheet(e, made, { locked: true }); for (const v of kidsOf(kid(s.ws, "sheetViews"), "sheetView")) set(v, "tabSelected", null); const pr = kid(s.ws, "sheetPr"); if (pr) set(pr, "codeName", null); if (has(s.ws, "xr:uid")) set(s.ws, "xr:uid", guid()); s.put();
  await everyFormula(e, w, [made], (f) => here(f), { inside: true });
  const views = kidsOf(kid(w, "bookViews"), "workbookView")[0]; if (views && Number(get(views, "activeTab")) > sheet.i) set(views, "activeTab", Number(get(views, "activeTab")) + 1);
  put(); e.chain = true; e.values = true; return { bytes: await e.save(), sheet: to, was: sheet.name };
}
