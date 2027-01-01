// FAULTS FOUND IN THE EXCEL CONNECTOR'S AUDIT (2027-01-01), each with the workbook that showed it. Workbooks aren't only made by Excel: LibreOffice, openpyxl,
// SheetJS, ExcelJS and ClosedXML write the same things in other ways, and a file that is rightly theirs has to come out right too. (Every file these tools wrote
// was held against the official schemas and Excel's own rules by hand, over about a thousand workbooks.)
import test from "node:test";
import assert from "node:assert/strict";
import { microsoft, account, put, toolsOf } from "./fixtures/graph-rig.mjs";
import { partsOf, zipOf } from "./fixtures/office-files.mjs";
import { newBook } from "../src/ms365-book-sheets.mjs";

const P = "/Books/Sales.xlsx", S1 = "xl/worksheets/sheet1.xml", WB = "xl/workbook.xml", ST = "xl/styles.xml", CT = "[Content_Types].xml", ok = (r) => { assert.equal(r.error, false, r.text); return r.text; }, no = (r, re) => { assert.equal(r.error, true, r.text); assert.match(r.text, re); };
const ROWS = [["Month", "Sum", "Double"], ["Jan", 10, "=B2*2"], ["Feb", 30, "=B3*2"], ["Mar", 20, "=B4*2"]];
/** A person with one workbook. `cut`: its parts changed by hand first. */
async function rig({ rows = ROWS, cut = null, book = null, kind = "personal" } = {}) {
  const me = account(kind === "work" ? "ana@contoso.test" : "ana@outlook.test", { kind }); let b = await newBook({ name: "Sales", rows }); if (cut) b = zipOf(cut(await partsOf(b))); put(me, P, b, book ? { book } : {}); const w = microsoft(me), call = toolsOf(w), file = () => me.files.get(P.slice(1)), tag = file().tag;
  return { me, w, call: (n, a = {}) => call(n, { path: P, ...a }), raw: call, parts: () => partsOf(file().bytes), file, saved: () => file().tag !== tag };
}
const cell = (xml, ref) => (new RegExp("<c r=\"" + ref + "\"[^>]*?(?:/>|>[\\s\\S]*?</c>)").exec(xml) || [""])[0];
/** No tag says the same thing twice: such a file doesn't open at all. */
const once = (xml) => { for (const [t] of xml.matchAll(/<\w[^>]*>/g)) { const l = [...t.matchAll(/\s([\w:.-]+)="/g)].map((m) => m[1]); assert.equal(new Set(l).size, l.length, t); } };

test("XA1 a filter: rows that say they are shown, one column in two pieces, and a range down to the end of the sheet", async () => {
  // LibreOffice writes hidden="false" on every row.
  let x = await rig({ cut: (p) => ({ ...p, [S1]: p[S1].replace(/<row /g, "<row hidden=\"false\" ") }) }); assert.match(ok(await x.call("excel_filter", { where: [{ column: "B", over: 15 }] })), /2 rows are shown, 1 hidden/); let s = (await x.parts())[S1]; once(s); assert.match(s, /<row r="2" hidden="1">/); ok(await x.call("excel_filter", { off: true })); once((await x.parts())[S1]);
  // Over and under said apart are one filter of that column; a column has only one in the file.
  x = await rig(); assert.match(ok(await x.call("excel_filter", { where: [{ column: "B", over: 15 }, { column: "B", under: 25 }] })), /1 row is shown, 2 hidden/); s = (await x.parts())[S1]; assert.equal(s.match(/<filterColumn /g).length, 1); assert.match(s, /<customFilters and="1">/);
  for (const where of [[{ column: "B", over: 15, is: [20] }], [{ column: "A", contains: "a" }, { column: "A", contains: "r" }], [{ column: "A", contains: "a", empty: true }]]) no(await x.call("excel_filter", { where }), /one column is filtered by one thing/); ok(await x.call("excel_filter", { where: [{ column: "A", contains: "a", empty: false }] }));
  const w = await rig({ kind: "work", book: { Sales: { cells: { A1: "M", B1: "S", A2: "Jan", B2: 10 }, tables: [{ id: "{t}", name: "T", ref: "A1:B2" }] } } }); ok(await w.call("excel_filter", { where: [{ column: "B", over: 5 }, { column: "B", under: 40 }] })); assert.deepEqual(w.file().book.Sales.tables[0].filters[1], { filterOn: "Custom", criterion1: ">5", criterion2: "<40", operator: "And" });
  // To the end of the sheet: only what is there.
  x = await rig(); assert.match(ok(await x.call("excel_filter", { range: "A1:C1048576", where: [{ column: "B", over: 15 }] })), /Filtered A1:C4.*2 rows are shown, 1 hidden/); assert.ok((await x.parts())[S1].length < 3000);
});
