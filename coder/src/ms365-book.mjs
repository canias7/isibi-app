// A WORKBOOK OPENED TO BE CHANGED (2027-01-01), for everything that is more than writing cells (ms365-xlsx.mjs does that): what the changes of sheets, rows,
// looks, charts and notes share. A part of the file that isn't asked for stays as it is, byte for byte; a sheet's rows are kept as text and only the touched
// ones are taken apart (a big sheet would not fit in memory as a tree), and everything around them is a small tree (ms365-xml.mjs).
// A workbook made in a way that isn't known here (signed, shared with tracked changes, the "strict" kind) is not changed at all.
import { openBook, sheetOf, attr, unx, rangeOf, rangeName, colName, relsOf } from "./ms365-office.mjs";
import { rezip, cant } from "./ms365-xlsx.mjs";
import { parse, write, el, kid, kidsOf, nodes, get, set, place, drop, textOf, escXml } from "./ms365-xml.mjs";

const ODD = "the workbook was made in an unusual way", enc = new TextEncoder();
export const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
/** What stands in a sheet, in the order Excel wants it. */
export const SHEET_ORDER = ["sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData", "sheetCalcPr", "sheetProtection", "protectedRanges", "scenarios", "autoFilter", "sortState", "dataConsolidate", "customSheetViews", "mergeCells", "phoneticPr", "conditionalFormatting", "dataValidations", "hyperlinks", "printOptions", "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks", "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing", "legacyDrawing", "legacyDrawingHF", "drawingHF", "picture", "oleObjects", "AlternateContent", "controls", "webPublishItems", "tableParts", "extLst"];
export const BOOK_ORDER = ["fileVersion", "fileSharing", "workbookPr", "AlternateContent", "revisionPtr", "workbookProtection", "bookViews", "sheets", "functionGroups", "externalReferences", "definedNames", "calcPr", "oleSize", "customWorkbookViews", "pivotCaches", "smartTagPr", "smartTagTypes", "webPublishing", "fileRecoveryPr", "webPublishObjects", "extLst"];

/** A file's parts while they are changed: text(name), put(name, text), add(…), gone(name), rels … */
/** (`cells`: only what is in cells is changed. That a workbook saved as “Strict Open XML” takes too; new parts of it would have to be written in its own way.) */
export async function edit(bytes, { cells = false } = {}) {
  const book = await openBook(bytes), { parts } = book, changed = new Map(), kept = new Map();
  if (parts.names.some((n) => /^_xmlsignatures\//.test(n))) throw cant("the workbook is signed, and a change would break its signature");
  if (new Set(parts.names).size !== parts.names.length || parts.zip.some((e) => e.locked || e.csize === 0xffffffff || e.offset === 0xffffffff)) throw cant(ODD);
  if (!cells && parts.names.some((n) => /\/revisions\//.test(n))) throw cant("the workbook is shared in the old way, with its changes tracked");
  const strict = /purl\.oclc\.org/.test(book.book.slice(0, 3000)); if ((strict && !cells) || !/<workbook[\s>]/.test(book.book)) throw cant(ODD);
  const e = {
    book, parts, strict, chain: false, values: false,
    has: (n) => (changed.has(n) ? changed.get(n) !== null : parts.has(n)),
    names: () => [...new Set([...parts.names, ...changed.keys()])].filter((n) => e.has(n)),
    async text(n) { if (changed.has(n)) return changed.get(n) || ""; if (!kept.has(n)) kept.set(n, await parts.text(n)); return kept.get(n); },
    put(n, s) { kept.delete(n); changed.set(n, s); },
    bytes: (n) => parts.bytes(n),
    /** A free name for a new part: "xl/charts/chart" + number + ".xml". */
    free(a, b = ".xml") { const all = new Set([...parts.names, ...changed.keys()].map((x) => x.toLowerCase())); let n = 1; while (all.has((a + n + b).toLowerCase())) n++; return a + n + b; },
    async type(n, ct) { const t = parse(await e.text("[Content_Types].xml")), types = kid(t, "Types"); if (!types) throw cant(ODD); types.kids.push(el("Override", { PartName: "/" + n, ContentType: ct })); types.self = false; e.put("[Content_Types].xml", write(t)); },
    async typeOf(n) { const types = kid(parse(await e.text("[Content_Types].xml")), "Types"), o = kidsOf(types, "Override").find((x) => get(x, "PartName").toLowerCase() === "/" + n.toLowerCase()); return o ? get(o, "ContentType") : ""; },
    async ending(ext, ct) { const t = parse(await e.text("[Content_Types].xml")), types = kid(t, "Types"); if (kidsOf(types, "Default").some((x) => get(x, "Extension").toLowerCase() === ext)) return; types.kids.splice(types.kids.findIndex((k) => typeof k !== "string"), 0, el("Default", { Extension: ext, ContentType: ct })); e.put("[Content_Types].xml", write(t)); },
    async add(n, s, ct) { e.put(n, s); if (ct) await e.type(n, ct); },
    /** A part that goes, with what it pointed to only by itself. */
    async gone(n) {
      if (!e.has(n)) return; const t = parse(await e.text("[Content_Types].xml")), types = kid(t, "Types"), o = kidsOf(types, "Override").find((x) => get(x, "PartName").toLowerCase() === "/" + n.toLowerCase()); if (o) { drop(types, o); e.put("[Content_Types].xml", write(t)); }
      changed.set(n, null); if (e.has(relsName(n))) changed.set(relsName(n), null);
    },
    /** What a part points to: [{ id, type, to, out (an address outside the file, or a place in the workbook: no part), mode }]. */
    async rels(n) { const t = e.has(relsName(n)) ? kid(parse(await e.text(relsName(n))), "Relationships") : null; return kidsOf(t, "Relationship").map((r) => { const out = /external/i.test(get(r, "TargetMode")), to = get(r, "Target"); return { id: get(r, "Id"), type: get(r, "Type").split("/").pop(), full: get(r, "Type"), to: out || to.startsWith("#") ? to : inside(n, to), out: out || to.startsWith("#"), mode: get(r, "TargetMode") }; }); },
    async link(n, type, to, full = REL + "/" + type) {
      const have = e.has(relsName(n)) ? parse(await e.text(relsName(n))) : parse("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"/>"), r = kid(have, "Relationships"), ids = new Set(kidsOf(r, "Relationship").map((x) => get(x, "Id"))); let i = 1; while (ids.has("rId" + i)) i++;
      r.kids.push(el("Relationship", { Id: "rId" + i, Type: full, Target: "/" + to })); r.self = false; e.put(relsName(n), write(have)); return "rId" + i;
    },
    async unlink(n, id) { const have = parse(await e.text(relsName(n))), r = kid(have, "Relationships"), x = kidsOf(r, "Relationship").find((k) => get(k, "Id") === id); if (x) { drop(r, x); e.put(relsName(n), write(have)); } },
    /** The new file. `values`: something that formulas may use changed, so they are worked out again when it is opened. */
    async save() {
      if (e.chain) { const c = (await e.rels(book.main)).find((r) => r.type === "calcChain"); if (c) { await e.gone(c.to); await e.unlink(book.main, c.id); } }
      if (e.values) { const t = parse(await e.text(book.main)), w = kid(t, "workbook"); set(kid(w, "calcPr") || place(w, el("calcPr"), BOOK_ORDER), "fullCalcOnLoad", "1"); e.put(book.main, write(t)); }
      return rezip(parts, new Map([...changed].map(([k, v]) => [k, v === null ? null : typeof v === "string" ? enc.encode(v) : v])));
    },
  };
  return e;
}
const relsName = (n) => n.replace(/([^/]*)$/, "_rels/$1.rels");
const inside = (n, to) => { const seg = []; for (const s of (to.startsWith("/") ? to.slice(1) : n.slice(0, n.lastIndexOf("/") + 1) + to).split("/")) if (s === "..") seg.pop(); else if (s && s !== ".") seg.push(s); return seg.join("/"); };

/** The workbook's own part as a tree, with how it is put back. */
export async function bookTree(e) { const t = parse(await e.text(e.book.main)), w = kid(t, "workbook"); if (!w || !kid(w, "sheets")) throw cant(ODD); return { w, put: () => e.put(e.book.main, write(t)) }; }
/** The sheets as they are now: [{ name, path, state, node, i, chart }]. */
export async function sheetsNow(e, w) { const rels = await e.rels(e.book.main); return kidsOf(kid(w, "sheets"), "sheet").map((node, i) => { const id = (/\s[\w.-]+:id\s*=\s*"([^"]*)"/.exec(" " + node.head) || [])[1], r = rels.find((x) => x.id === id); return { name: get(node, "name"), path: r ? r.to : "", state: get(node, "state") || "visible", hidden: /hidden/i.test(get(node, "state")), node, i, rel: id, chart: !!r && r.type !== "worksheet" }; }); }

/** One sheet opened: its tree without the rows (`ws`), and its rows as text. */
export async function openSheet(e, sheet, { locked = false } = {}) {
  const xml = await e.text(sheet.path), m = /<sheetData\s*\/>|<sheetData\b[^>]*>/.exec(xml); if (!m || !/<worksheet[\s>]/.test(xml.slice(0, m.index))) throw cant(ODD);
  const empty = m[0].endsWith("/>"), from = m.index + m[0].length, to = empty ? from : xml.indexOf("</sheetData>", from); if (to < 0) throw cant(ODD);
  const t = parse(xml.slice(0, m.index) + "<sheetData/>" + xml.slice(empty ? from : to + 12)), ws = kid(t, "worksheet"); if (!ws) throw cant(ODD);
  const p = kid(ws, "sheetProtection"); if (!locked && p && /^(?:1|true)$/.test(get(p, "sheet"))) throw cant("the sheet “" + sheet.name + "” is protected. Take that off first with excel_protect");
  const s = {
    sheet, ws, head: empty ? "<sheetData>" : m[0], data: empty ? "" : xml.slice(from, to), rows: null,
    /** The rows, as [{ n, head, body, raw }]; a changed one has `raw` null. */
    list() { if (!s.rows) s.rows = rowsIn(s.data); return s.rows; },
    row(n, make = false) { const l = s.list(); let a = 0, b = l.length; while (a < b) { const k = (a + b) >> 1; if (l[k].n < n) a = k + 1; else b = k; } if (l[a] && l[a].n === n) return l[a]; if (!make) return null; const r = { n, head: " r=\"" + n + "\"", body: "", raw: null, cells: [] }; l.splice(a, 0, r); return r; },
    put() { if (s.rows) { s.data = s.rows.map(rowText).join(""); s.rows = null; } const at = s.data ? s.head + s.data + "</sheetData>" : "<sheetData/>"; e.put(sheet.path, t.kids.map((k) => (k === ws ? write(ws).replace("<sheetData/>", () => at) : write(k))).join("")); },
    place: (k) => place(ws, k, SHEET_ORDER),
  };
  return s;
}
const ROW = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, CELL = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
function rowsIn(data) {
  const l = []; ROW.lastIndex = 0; for (let m; (m = ROW.exec(data));) l.push({ n: Number(attr(m[1], "r")), head: m[1], body: m[2] || "", raw: m[0], cells: null });
  if (l.some((r, i) => !(r.n > (i ? l[i - 1].n : 0))) || l.reduce((n, r) => n + r.raw.length, 0) !== data.replace(/>\s+<row\b/g, "><row").trim().length) throw cant(ODD); return l;
}
/** A row's cells: [{ c, head (its attributes but the address), body }]. Asked for them, the row is written anew later. */
export function cellsIn(r, touch = true) {
  if (!r.cells) { r.cells = [...r.body.matchAll(CELL)].map((m) => { const at = rangeOf(attr(m[1], "r")); return { c: at ? at.c1 : 0, head: m[1].replace(/(^|\s)r="[^"]*"/, "").replace(/\s+$/, ""), body: m[2] || "" }; }); if (r.cells.some((x, i) => !(x.c > (i ? r.cells[i - 1].c : 0)))) throw cant(ODD); }
  if (touch) r.raw = null; return r.cells;
}
const cellText = (n) => (x) => "<c r=\"" + colName(x.c) + n + "\"" + (x.head ? (/^\s/.test(x.head) ? "" : " ") + x.head : "") + (x.body ? ">" + x.body + "</c>" : "/>");
function rowText(r) { if (r.raw !== null) return r.raw; const cells = r.cells ? r.cells.map(cellText(r.n)).join("") : r.body, head = r.head.replace(/\sspans="[^"]*"/, "").replace(/\/?\s*$/, ""); return cells ? "<row" + head + ">" + cells + "</row>" : "<row" + head + "/>"; }
export const cellsText = (cells, n) => cells.map(cellText(n)).join("");
/** A row that is done with becomes text again: the cells of a big sheet taken apart all at once don't fit in memory. (Its cells are asked for anew when they are needed again.) */
export function settle(r) { if (r.cells && r.raw === null) { r.body = cellsText(r.cells, r.n); r.cells = null; const t = rowText(r), n = r.body.length; r.raw = t; r.body = n ? t.slice(t.length - 6 - n, t.length - 6) : ""; } r.cells = null; }
/** A cell of a row, made when it isn't there. */
export function cellAt(r, c, make = true) { const l = cellsIn(r, make), i = l.findIndex((x) => x.c >= c); if (i >= 0 && l[i].c === c) return l[i]; if (!make) return null; const x = { c, head: "", body: "" }; if (i < 0) l.push(x); else l.splice(i, 0, x); return x; }
export const cellAttr = (x, k) => attr(x.head, k);
export function setCellAttr(x, k, v) { x.head = x.head.replace(new RegExp("(^|\\s)" + k + "=\"[^\"]*\""), ""); if (v !== null && v !== "") x.head = x.head.replace(/\s+$/, "") + " " + k + "=\"" + v + "\""; return x; }
export const full = (x) => /<v\b|<is\b|<f\b/.test(x.body);
export const formulaOf = (x) => { const m = /<f\b([^>]*?)(?:\/>|>([^<]*)<\/f>)/.exec(x.body); return m ? { head: m[1], text: m[2] || "", raw: m[0] } : null; };

/** Whether a part may name a sheet. (Programs write the same sign in several ways, &apos; or &#233;: then it is looked at, whatever it says.) */
export function mayName(xml, name) { if (/&(?:apos|quot|#)/.test(xml)) return true; const x = xml.toLowerCase(); return [name, name.replace(/'/g, "''")].some((n) => x.includes(escXml(n).toLowerCase())); }
/** The ranges of an sqref ("A1:B2 D4"), and back. */
export const areas = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).map((x) => rangeOf(x) || wide(x)).filter(Boolean);
const wide = (x) => { let m = /^\$?([A-Z]{1,3}):\$?([A-Z]{1,3})$/i.exec(x); if (m) return rangeOf(m[1] + "1:" + m[2] + "1048576"); m = /^\$?(\d+):\$?(\d+)$/.exec(x); return m ? rangeOf("A" + m[1] + ":XFD" + m[2]) : null; };
export const areasText = (l) => l.map(rangeName).join(" ");
export const meets = (a, b) => a.c1 <= b.c2 && b.c1 <= a.c2 && a.r1 <= b.r2 && b.r1 <= a.r2;
export const within = (a, b) => a.c1 >= b.c1 && a.c2 <= b.c2 && a.r1 >= b.r1 && a.r2 <= b.r2;
/** A range without another: what is left of it, as at most four ranges. */
export function minus(a, b) { if (!meets(a, b)) return [a]; const out = []; if (a.r1 < b.r1) out.push({ ...a, r2: b.r1 - 1 }); if (a.r2 > b.r2) out.push({ ...a, r1: b.r2 + 1 }); const r1 = Math.max(a.r1, b.r1), r2 = Math.min(a.r2, b.r2); if (a.c1 < b.c1) out.push({ c1: a.c1, c2: b.c1 - 1, r1, r2 }); if (a.c2 > b.c2) out.push({ c1: b.c2 + 1, c2: a.c2, r1, r2 }); return out; }

/** The tables of a sheet: [{ path, t, node, range, name, top, sum, id }]. */
export async function tablesOf(e, sheet) {
  const out = []; for (const r of await e.rels(sheet.path)) if (r.type === "table" && e.has(r.to)) { const t = parse(await e.text(r.to)), node = kid(t, "table"), range = node && rangeOf(get(node, "ref")); if (range) out.push({ path: r.to, rel: r.id, t, node, range, name: get(node, "displayName") || get(node, "name"), top: get(node, "headerRowCount") !== "0", sum: Number(get(node, "totalsRowCount")) > 0, put: () => e.put(r.to, write(t)) }); }
  return out;
}
/** Every table of the workbook as its formulas name it: [{ name, cols: [titles] }]. */
export async function tableNames(e, all) { const out = []; for (const x of all) if (!x.chart) for (const t of await tablesOf(e, x)) out.push({ name: t.name, cols: kidsOf(kid(t.node, "tableColumns"), "tableColumn").map((c) => unx(get(c, "name"))) }); return out; }
/** The pivot tables of a sheet: [{ name, range }]. What is in them is written by Excel, and written again whenever it works them out. */
export async function pivotsOf(e, sheet) { const out = []; for (const r of await e.rels(sheet.path)) if (r.type === "pivotTable" && e.has(r.to)) { const p = kid(parse(await e.text(r.to)), "pivotTableDefinition"), l = kid(p, "location"), range = l && rangeOf(get(l, "ref")); if (range) out.push({ name: get(p, "name"), range }); } return out; }
export async function noPivot(e, sheet, r) { const p = (await pivotsOf(e, sheet)).find((x) => meets(x.range, r)); if (p) throw cant("the pivot table “" + p.name + "” is there (" + rangeName(p.range) + "), and Excel writes it itself"); }
/** The mark of a cell whose formula gives several cells (cm="1"), and the part of the workbook that says what it means. Without it Excel shows only the first. */
export async function manyMark(e) {
  if (e.strict) throw cant(ODD);
  const r = (await e.rels(e.book.main)).find((x) => x.type === "sheetMetadata"), DYN = "XLDAPR", piece = (x) => nodes(parse(x))[0], type = () => piece("<metadataType name=\"" + DYN + "\" minSupportedVersion=\"120000\" copy=\"1\" pasteAll=\"1\" pasteValues=\"1\" merge=\"1\" splitFirst=\"1\" rowColShift=\"1\" clearFormats=\"1\" clearComments=\"1\" assign=\"1\" coerce=\"1\" cellMeta=\"1\"/>"), future = () => piece("<futureMetadata name=\"" + DYN + "\" count=\"1\"><bk><extLst><ext uri=\"{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}\"><xda:dynamicArrayProperties xmlns:xda=\"http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray\" fDynamic=\"1\" fCollapsed=\"0\"/></ext></extLst></bk></futureMetadata>"), ORDER = ["metadataTypes", "metadataStrings", "mdxMetadata", "futureMetadata", "cellMetadata", "valueMetadata", "extLst"];
  const t = r && e.has(r.to) ? parse(await e.text(r.to)) : parse("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<metadata xmlns=\"" + MAIN + "\"></metadata>"), m = kid(t, "metadata"); if (!m) throw cant(ODD);
  const box = (is) => kid(m, is) || place(m, el(is), ORDER), add = (b, k) => { b.kids.push(k); b.self = false; set(b, "count", nodes(b).length); }, types = box("metadataTypes"), at = () => kidsOf(types, "metadataType").findIndex((x) => get(x, "name") === DYN); if (at() < 0) add(types, type());
  const no = String(at() + 1); if (!kidsOf(m, "futureMetadata").some((x) => get(x, "name") === DYN)) place(m, future(), ORDER); const cells = box("cellMetadata"), l = kidsOf(cells, "bk"), i = l.findIndex((b) => kidsOf(b, "rc").some((x) => get(x, "t") === no)); if (i >= 0) return i + 1;
  add(cells, el("bk", {}, [el("rc", { t: no, v: 0 })])); if (r && e.has(r.to)) e.put(r.to, write(t)); else { const p = e.has("xl/metadata.xml") ? e.free("xl/metadata") : "xl/metadata.xml"; await e.add(p, write(t), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml"); await e.link(e.book.main, "sheetMetadata", p); } return l.length + 1;
}
/** As much of a range as has something in it: A1:C1048576 means what is there, not a million empty rows. `all`: from the first cell that has something, or null. */
export function inUse(s, r, all = false) {
  let r1 = 0, r2 = 0, c1 = Infinity, c2 = 0; for (const x of s.list()) { if (x.n < r.r1 || x.n > r.r2) continue; for (const y of cellsIn(x, false)) if (y.c >= r.c1 && y.c <= r.c2 && full(y)) { r1 = r1 || x.n; r2 = x.n; c1 = Math.min(c1, y.c); c2 = Math.max(c2, y.c); } settle(x); }
  return all ? (r2 ? { r1, r2, c1, c2 } : null) : r2 ? { ...r, r2, c2 } : r;
}
/** The merged cells of a sheet. */
export const mergedOf = (s) => kidsOf(kid(s.ws, "mergeCells"), "mergeCell").map((node) => ({ node, range: rangeOf(get(node, "ref")) })).filter((x) => x.range);
/** The sheet a tool means, opened for a change. */
export async function pick(e, name, o) { const { w, put } = await bookTree(e), all = await sheetsNow(e, w), sheet = sheetOf(all, name); return { w, put, all, sheet, s: await openSheet(e, sheet, o) }; }
/** A workbook whose sheets can't be moved about. */
export function notLocked(w) { const p = kid(w, "workbookProtection"); if (p && /^(?:1|true)$/.test(get(p, "lockStructure"))) throw cant("the workbook’s structure is protected, so its sheets can’t be changed"); }
export { textOf, nodes, escXml, relsOf, ODD };
