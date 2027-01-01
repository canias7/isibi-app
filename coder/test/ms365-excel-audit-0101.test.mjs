// FAULTS FOUND IN THE EXCEL CONNECTOR'S AUDIT (2027-01-01), each with the workbook that showed it. Workbooks aren't only made by Excel: LibreOffice, openpyxl,
// SheetJS, ExcelJS and ClosedXML write the same things in other ways, and a file that is rightly theirs has to come out right too. (Every file these tools wrote
// was held against the official schemas and Excel's own rules by hand, over about a thousand workbooks.)
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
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

/** A workbook of several sheets made by hand: { name: inside of its <worksheet> }, and more parts. */
const TABLE = (ref, cols, more = "") => "<table xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" id=\"1\" name=\"T\" displayName=\"T\" ref=\"" + ref + "\"" + (more || " totalsRowShown=\"0\"") + "><autoFilter ref=\"" + (more ? ref.replace(/\d+$/, (n) => n - 1) : ref) + "\"/><tableColumns count=\"" + cols.length + "\">" + cols.map((c, i) => "<tableColumn id=\"" + (i + 1) + "\" name=\"" + c + "\"/>").join("") + "</tableColumns></table>";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", link = (type, to) => "<?xml version=\"1.0\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"" + REL + "/" + type + "\" Target=\"" + to + "\"/></Relationships>", SR = "xl/worksheets/_rels/sheet1.xml.rels";
const withTable = (ref, cols, more) => (p) => ({ ...p, [S1]: p[S1].replace("</worksheet>", "<tableParts count=\"1\"><tablePart xmlns:r=\"" + REL + "\" r:id=\"rId1\"/></tableParts></worksheet>"), [SR]: link("table", "/xl/tables/table1.xml"), "xl/tables/table1.xml": TABLE(ref, cols, more), [CT]: p[CT].replace("</Types>", "<Override PartName=\"/xl/tables/table1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml\"/></Types>") });

test("XA2 what other programs write in their own way: notes, a filter's name, names with &apos; or &#233;, every tag with x: in front; a table with totals grows right", async () => {
  // openpyxl names its drawing's parts ns0:, ns2: …: the note's box has to go along, or it stands on another cell.
  const VML = "<xml xmlns:ns0=\"urn:schemas-microsoft-com:vml\" xmlns:ns2=\"urn:schemas-microsoft-com:office:excel\"><ns0:shape id=\"_x0000_s1\"><ns2:ClientData ObjectType=\"Note\"><ns2:Anchor>1, 15, 2, 2, 3, 54, 5, 3</ns2:Anchor><ns2:Row>2</ns2:Row><ns2:Column>0</ns2:Column></ns2:ClientData></ns0:shape></xml>";
  const noted = (p) => ({ ...p, [S1]: p[S1].replace("</worksheet>", "<legacyDrawing xmlns:r=\"" + REL + "\" r:id=\"v\"/></worksheet>"), [SR]: link("comments", "/xl/comments1.xml").replace("</Relationships>", "<Relationship Id=\"v\" Type=\"" + REL + "/vmlDrawing\" Target=\"/xl/v.vml\"/></Relationships>"), "xl/comments1.xml": "<comments xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><authors><author>A</author></authors><commentList><comment ref=\"A3\" authorId=\"0\"><text><t>Hi</t></text></comment></commentList></comments>", "xl/v.vml": VML, [CT]: p[CT].replace("</Types>", "<Default Extension=\"vml\" ContentType=\"application/vnd.openxmlformats-officedocument.vmlDrawing\"/><Override PartName=\"/xl/comments1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml\"/></Types>") });
  let x = await rig({ cut: noted }); ok(await x.call("excel_insert", { rows: "2:3" })); let p = await x.parts(); assert.match(p["xl/comments1.xml"], /ref="A5"/); assert.match(p["xl/v.vml"], /<ns2:Anchor>1, 15, 4, 2, 3, 54, 7, 3<\/ns2:Anchor><ns2:Row>4<\/ns2:Row>/);
  ok(await x.call("excel_delete_note", { cell: "A5" })); p = await x.parts(); assert.ok(!p["xl/v.vml"] && !p["xl/comments1.xml"]);
  // SheetJS writes a filter's hidden name without $.
  const named = (d, f = "") => (q) => ({ ...q, [WB]: q[WB].replace("</sheets>", "</sheets><definedNames>" + d + "</definedNames>"), [S1]: q[S1].replace("</sheetData>", "</sheetData>" + f) });
  x = await rig({ cut: named("<definedName name=\"_xlnm._FilterDatabase\" localSheetId=\"0\" hidden=\"1\">Sales!A1:C4</definedName>", "<autoFilter ref=\"A1:C4\"/>") }); ok(await x.call("excel_insert", { rows: "3" })); p = await x.parts(); assert.match(p[WB], />Sales!A1:C5</); assert.match(p[S1], /<autoFilter ref="A1:C5"/);
  // A name kept as &apos; or &#233; is that name all the same.
  x = await rig({ cut: (q) => ({ ...q, [WB]: q[WB].replace("name=\"Sales\"", "name=\"Ana&apos;s caf&#233;\"").replace("</sheets>", "</sheets><definedNames><definedName name=\"Top\">&apos;Ana&apos;&apos;s caf&#233;&apos;!$B$3</definedName></definedNames>") }) }); ok(await x.call("excel_add_sheet", { name: "Two" })); ok(await x.call("excel_write", { sheet: "Two", start: "A1", rows: [["='Ana''s café'!B3"]] }));
  ok(await x.call("excel_insert", { sheet: "Ana's café", rows: "2" })); p = await x.parts(); assert.match(p[WB], /\$B\$4/); assert.match(p["xl/worksheets/sheet2.xml"], /!B4<\/f>/); ok(await x.call("excel_change_sheet", { sheet: "Ana's café", new_name: "Ana" })); p = await x.parts(); assert.match(p[WB], />Ana!\$B\$4</); assert.match(p["xl/worksheets/sheet2.xml"], /<f>Ana!B4<\/f>/);
  // ClosedXML and others of .NET: x:worksheet, x:c … (until then "may be damaged").
  const X = (t) => t.replace(/<(\/?)(?=[a-zA-Z])/g, "<$1x:").replace(" xmlns=\"", " xmlns:x=\""); x = await rig({ cut: (q) => ({ ...q, [S1]: X(q[S1]), [WB]: X(q[WB]), [ST]: X(q[ST]) }) }); assert.match(ok(await x.call("excel_read")), /2\tJan\t10/); ok(await x.call("excel_write", { start: "B2", rows: [[11]] })); ok(await x.call("excel_format", { range: "A1:C1", bold: true })); p = await x.parts(); assert.match(p[S1], /^(?:<\?[^>]*>\s*)?<worksheet xmlns="http/); assert.equal(cell(p[S1], "B2"), "<c r=\"B2\"><v>11</v></c>");
  // The filter of a table stops before its totals, also after rows were put in right over them.
  x = await rig({ cut: withTable("A1:C4", ["Month", "Sum", "Double"], " totalsRowCount=\"1\"") }); ok(await x.call("excel_insert", { rows: "4:5" })); assert.match((await x.parts())["xl/tables/table1.xml"], / ref="A1:C6" totalsRowCount="1"><autoFilter ref="A1:C5"\/>/);
  // A title on two lines, as Windows ends a line, and one too long.
  x = await rig({ rows: [["Net", "Tax"], [1, 2]], cut: (q) => ({ ...q, [S1]: q[S1].replace(">Net<", ">Net_x000D_\nsum\tx<") }) }); ok(await x.call("excel_make_table", { range: "A1:B2" })); p = await x.parts(); assert.match(p["xl/tables/table1.xml"], /name="Net_x000a_sum_x0009_x"/); assert.match(cell(p[S1], "A1"), />Net\nsum\tx</); x = await rig({ rows: [["n".repeat(256)], [1]] }); no(await x.call("excel_make_table", { range: "A1:A2" }), /longer than the 255/);
});

test("XA3 a formula is checked and written as the file keeps it, and read as Excel shows it", async () => {
  const x = await rig({ rows: [["Item", "Price", "Qty"], ["a", 2, 3], ["b", 4, 5]], cut: withTable("A1:C3", ["Item", "Price", "Qty"]) }), f = async (ref, text) => { ok(await x.call("excel_write", { start: ref, rows: [[text]] })); return cell((await x.parts())[S1], ref); };
  // Newer functions have another name in the file; without it Excel shows #NAME?. One that gives several cells is marked, or only the first shows.
  assert.equal(await f("E1", "=xlookup(\"b\",A2:A3,B2:B3)"), "<c r=\"E1\" cm=\"1\"><f t=\"array\" ref=\"E1\">_xlfn.XLOOKUP(\"b\",A2:A3,B2:B3)</f></c>"); assert.equal(await f("E2", "=TEXTJOIN(\", \",TRUE,A2:A3)&\" <\""), "<c r=\"E2\"><f>_xlfn.TEXTJOIN(\", \",TRUE,A2:A3)&amp;\" &lt;\"</f></c>"); assert.match(await f("G1", "=SORT(FILTER(A2:B3,B2:B3>2))"), /cm="1"><f t="array" ref="G1">_xlfn\._xlws\.SORT\(_xlfn\._xlws\.FILTER\(/); assert.match(await f("E3", "=LET(n,B2,n*2)"), /<f>_xlfn\.LET\(_xlpm\.n,B2,_xlpm\.n\*2\)<\/f>/); assert.match(await f("E4", "=SUM(B2:B3*C2:C3)"), /cm="1"><f t="array" ref="E4">/); assert.match(await f("E5", "=SUMPRODUCT(B2:B3*C2:C3)"), /"><f>SUMPRODUCT/);
  let p = await x.parts(); assert.match(p["xl/metadata.xml"], /XLDAPR[\s\S]*fDynamic="1"[\s\S]*<cellMetadata count="1"><bk><rc t="1" v="0"\/><\/bk><\/cellMetadata>/); assert.equal(p[CT].match(/sheetMetadata\+xml/g).length, 1); assert.equal(p["xl/_rels/workbook.xml.rels"].match(/relationships\/sheetMetadata"/g).length, 1);
  // A table's columns, as they are typed in it; from outside with its name.
  assert.match(await f("E6", "=SUM(t[price])"), /<f>SUM\(T\[price\]\)<\/f>/); assert.match(await f("C3", "=[@Price]*2"), /<f>T\[\[#This Row\],\[Price\]\]\*2<\/f>/); const said = ok(await x.call("excel_read")); assert.match(said, /E1 =XLOOKUP\(/); assert.match(said, /G1 =SORT\(FILTER\(/); assert.match(said, /E3 =LET\(n,B2,n\*2\)/); assert.ok(!said.includes("_xl"));
  // One Excel would call damaged, or that could only give an error, isn't written, and it is said why.
  const tag = x.file().tag; for (const [text, re] of [["=SUM(B2:B3", /a closing \) is missing/], ["=IF(B2>1;1;0)", /separated by commas/], ["=Stock!A1", /no sheet called “Stock”[\s\S]*“Sales”/], ["=B2+", /missing at its end/], ["=SUM(T[Cost])", /no column “Cost”[\s\S]*“Price”/], ["=SUM(Sold[Price])", /no table called “Sold”/], ["=[@Price]", /is a column of a table, and the cell is in none/], ["=IF(B2>1,“yes”,0)", /two straight/], ["='[Other.xlsx]S'!A1", /another workbook/], ["=B2 C2 3", /something is missing before “3”/]]) no(await x.call("excel_write", { start: "J9", rows: [[text]] }), re); assert.equal(x.file().tag, tag);
  // What a formula gave in the cells below it goes with it; those cells by themselves can't be written over.
  const y = await rig({ cut: (q) => ({ ...q, [S1]: q[S1].replace("</row><row r=\"3\"", "<c r=\"E2\" cm=\"1\"><f t=\"array\" ref=\"E2:E4\">_xlfn.UNIQUE(A2:A4)</f><v>1</v></c></row><row r=\"3\"").replace(/(<row r="([34])"[\s\S]*?)<\/row>/g, "$1<c r=\"E$2\"><v>7</v></c></row>") }) }); no(await y.call("excel_write", { start: "E3", rows: [[1]] }), /one formula fills E2:E4 from E2/); ok(await y.call("excel_write", { start: "E2", rows: [["x"]] })); p = await y.parts(); assert.match(cell(p[S1], "E2"), />x</); assert.equal(cell(p[S1], "E3") + cell(p[S1], "E4"), "");
});

test("XA4 days, times, numbers and words as people write them", async () => {
  let x = await rig(); ok(await x.call("excel_write", { start: "E1", rows: [["2026-12-28", "2026-12-28 10:30", "00123", "3/4", "1-2", "+351 21", "2026-02-30"]] })); let p = await x.parts(), s = p[S1];
  // A day in a cell with no look yet is a day, not words; it shows as one, and its column is wide enough.
  assert.match(cell(s, "E1"), /^<c r="E1" s="\d+"><v>46384<\/v><\/c>$/); assert.match(cell(s, "F1"), /<v>46384\.4375<\/v>/); assert.match(ok(await x.call("excel_read", { range: "E1:K1" })), /2026-12-28\t2026-12-28 10:30\t00123\t3\/4\t1-2\t\+351 21\t2026-02-30/); assert.match(s, /<col min="5" max="5" width="1[\d.]+"/); for (const r of ["G1", "H1", "I1", "J1", "K1"]) assert.match(cell(s, r), /inlineStr/);
  // A cell set to take words takes words, and one that shows hours takes them.
  ok(await x.call("excel_format", { range: "A10:A11", number: "text" })); ok(await x.call("excel_format", { range: "B10", number: "time" })); ok(await x.call("excel_format", { range: "B11", number: "[h]:mm" })); ok(await x.call("excel_write", { start: "A10", rows: [["2026-12-28", "9:45"], ["9:45", "30:15"]] })); s = (await x.parts())[S1]; assert.match(cell(s, "A10"), /inlineStr/); assert.match(cell(s, "A11"), /inlineStr/); assert.match(cell(s, "B10"), /<v>0\.40625<\/v>/); assert.match(ok(await x.call("excel_read", { range: "A10:B11" })), /9:45:00[\s\S]*9:45\t30:15:00/);
  // A number too big for Excel, and a calculation's last digits.
  no(await x.raw("excel_write", { path: P, start: "A1", rows: [[Number.MAX_VALUE]] }), /too big for Excel/); ok(await x.call("excel_write", { start: "A20", rows: [[0.1 + 0.2]] })); assert.match(ok(await x.call("excel_read", { range: "A20" })), /20\t0\.3$/);
  // Numbers as some programs write days.
  x = await rig({ cut: (q) => ({ ...q, [S1]: q[S1].replace(/<c r="B2"[^>]*>.*?<\/c>/, "<c r=\"B2\" t=\"d\"><v>2026-12-28T00:00:00</v></c>") }) }); assert.match(ok(await x.call("excel_read")), /2\tJan\t2026-12-28/); assert.match(ok(await x.call("excel_filter", { where: [{ column: "B", over: "2026-12-01" }] })), /1 row is shown/);
  // Replaced by 00456 or a card's number it is that, not another number.
  x = await rig({ rows: [["a", 5], ["123", 5]] }); ok(await x.call("excel_replace", { find: "123", replace_with: "00456", whole_cell: true })); ok(await x.call("excel_replace", { find: "5", replace_with: "4111111111111111", whole_cell: true })); s = (await x.parts())[S1]; assert.match(cell(s, "A2"), />00456</); assert.match(cell(s, "B2"), />4111111111111111<\/t>/);
});

test("XA5 rows are added under the others, also when the last one begins empty; what Excel writes itself isn't written over", async () => {
  let x = await rig({ rows: [["Day", "What", "Sum"], ["Mon", "x", 1], [null, "y", 2]] }); assert.match(ok(await x.call("excel_add_rows", { rows: [["Tue", "z", 3]] })), /at A4:C4/);
  // (A table further to the right isn't the same rows.)
  x = await rig({ rows: [["a", null, "b"], ["a", null, "b"], [null, null, "b"]] }); assert.match(ok(await x.call("excel_add_rows", { rows: [["n"]] })), /at C4/);
  const pivot = (q) => ({ ...q, [SR]: link("pivotTable", "/xl/pivotTables/p1.xml"), "xl/pivotTables/p1.xml": "<pivotTableDefinition xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" name=\"Pivot\" cacheId=\"1\"><location ref=\"A1:C4\" firstHeaderRow=\"1\" firstDataRow=\"1\" firstDataCol=\"1\"/></pivotTableDefinition>" });
  x = await rig({ cut: pivot }); no(await x.call("excel_write", { start: "B3", rows: [[1]] }), /pivot table “Pivot” is there/); no(await x.call("excel_clear", { range: "A1:B2", what: "contents" }), /pivot table/); no(await x.call("excel_sort", { range: "A1:C4", by: [{ column: "B" }] }), /pivot table/); assert.match(ok(await x.call("excel_replace", { find: "Feb", replace_with: "F" })), /Nothing was replaced/); ok(await x.call("excel_write", { start: "E1", rows: [[1]] }));
});

test("XA6 sorting doesn't tear rows apart, and a range to the end of the sheet is what is there", async () => {
  let x = await rig({ rows: [["Item", "Price", "Qty"], ["b", 2, 3], ["a", 4, 5]], cut: withTable("A1:C3", ["Item", "Price", "Qty"]) }); no(await x.call("excel_sort", { range: "A1:B3", by: [{ column: "A" }] }), /only some columns of the table “T” \(A1:C3\)/); ok(await x.call("excel_sort", { range: "A1:C3", by: [{ column: "A" }] })); assert.match(ok(await x.call("excel_read")), /2\ta\t4\t5/);
  // A formula that takes its number from the same row of another sheet would take another's afterwards.
  x = await rig({ rows: [["A", "B"], ["b", "=Two!A2"], ["a", "=Two!A3"]].map((r) => r.map((v) => (String(v)[0] === "=" ? "x" : v))) }); ok(await x.call("excel_add_sheet", { name: "Two" })); ok(await x.call("excel_write", { sheet: "Two", start: "A2", rows: [[1], [2]] })); ok(await x.call("excel_write", { start: "B2", rows: [["=Two!A2"], ["=Two!A3"]] })); no(await x.call("excel_sort", { range: "A1:B3", by: [{ column: "A" }] }), /looks at other rows than its own/); ok(await x.call("excel_write", { start: "B2", rows: [["=Two!$A$2"], ["=Two!$A$3"]] })); ok(await x.call("excel_sort", { range: "A1:B1048576", by: [{ column: "A" }] })); assert.match(cell((await x.parts())[S1], "B2"), /Two!\$A\$3/); assert.ok((await x.parts())[S1].length < 3000);
});

test("XA7 a big sheet is read in pieces an answer holds, and its size is said", async () => {
  const b = await newBook({ name: "Big", rows: [["n"]] }), row = (n) => "<row r=\"" + n + "\"><c r=\"A" + n + "\"><v>" + n + "</v></c></row>", x = await rig({ cut: (p) => ({ ...p, [S1]: p[S1].replace(/<sheetData>[\s\S]*<\/sheetData>/, "<sheetData>" + Array.from({ length: 150_000 }, (_, i) => row(i + 1)).join("") + "</sheetData>") }) }); assert.ok(b.length); assert.match(ok(await x.call("excel_sheets")), /used from A1 to A150000/);
  const y = await rig({ rows: Array.from({ length: 200 }, (_, i) => [i, "w".repeat(3000)]) }), t = ok(await y.call("excel_read")); assert.ok(t.length < 230_000, String(t.length)); assert.match(t, /… \(3,000 characters\)/); assert.match(t, /There is more: rows \d+ to 200/); assert.match(ok(await y.call("excel_read", { range: "B2" })), /w{3000}$/);
});

test("XA8 colour rules, limits and ways to show numbers that Excel would call damaged aren't written", async () => {
  const x = await rig(), tag = x.file().tag; for (const c of ["0 kg", "EUR 0.00", "0\"kg", "[foo]0", "0;0;0;0;0", "TT.MM.JJJJ"]) no(await x.call("excel_format", { range: "B2", number: c }), /isn’t a way to show numbers Excel knows/); for (const [a, re] of [[{ when: "over", value: "=B2+" }, /isn’t right/], [{ when: "over", value: "=T[Sum]" }, /can’t use a table/], [{ when: "over", value: "=Nope!A1" }, /no sheet called/], [{ when: "contains", value: "x".repeat(300) }, /at most 255/]]) no(await x.call("excel_add_colour_rule", { range: "B2:B4", fill: "red", ...a }), re);
  for (const [a, re] of [[{ kind: "whole", min: 5, max: 2 }, /"min" is more than "max"/], [{ kind: "number", min: "" }, /is no number/], [{ kind: "list", options_from: "My lists!A1:A3" }, /like Lists!A2:A20, or 'My lists'!A2:A20/]]) no(await x.call("excel_limit_cells", { range: "B2:B4", ...a }), re); assert.equal(x.file().tag, tag);
  for (const c of ["0 \"kg\"", "#,##0.00 €", "[h]:mm", "dd/mm/yyyy", "[Red]-0.0;0.0", "0.00E+00", "h:mm AM/PM", "# ?/?"]) ok(await x.call("excel_format", { range: "B2", number: c })); ok(await x.call("excel_limit_cells", { range: "B2:B4", kind: "list", options_from: "Sales!A:A" })); assert.match((await x.parts())[S1], /<formula1>Sales!\$A:\$A<\/formula1>/);
});

test("XA9 a work account: words stay words, a table and a chart are made on the sheet that was meant, and what was done is said when the rest fails", async () => {
  const sheets = () => ({ First: { cells: { A1: "x" } }, "Plan (2026)": { cells: { A1: "N", B1: "Sum", A2: "a", B2: { v: 1234, t: "1,234.00" } } } }), x = await rig({ kind: "work", book: sheets() }), S = () => x.file().book["Plan (2026)"];
  ok(await x.call("excel_write", { sheet: "Plan (2026)", start: "D1", rows: [["00123", "3/4", "+351 21", "Bolt", "2026-12-28T09:30", "=B2*2", "9:45", "TRUE", "'x", 5, null]] })); assert.deepEqual(x.file().asked.at(-1)[2].values[0], ["'00123", "'3/4", "'+351 21", "Bolt", "2026-12-28 09:30", "=B2*2", "9:45", "'TRUE", "'x", 5, null]); ok(await x.call("excel_add_rows", { sheet: "Plan (2026)", rows: [["007", 1]] })); assert.equal(S().cells.A3, "007");
  // Microsoft takes the sheet that is in front when the address doesn't say which.
  ok(await x.call("excel_make_table", { sheet: "Plan (2026)", range: "A1:B3" })); assert.equal(S().tables[0].ref, "A1:B3"); assert.equal(x.file().book.First.tables, undefined); ok(await x.call("excel_add_rows", { sheet: "Plan (2026)", rows: [["008", 2]] })); assert.equal(S().cells.A4, "008"); ok(await x.call("excel_add_chart", { sheet: "Plan (2026)", range: "A1:B3", kind: "line", title: "T" })); assert.equal(S().charts[0].data, "'Plan (2026)'!A1:B3");
  // A number is the number, however it is shown; a day isn't one.
  S().cells.C2 = { v: 1234, t: "5/18/1903" }; assert.match(ok(await x.call("excel_replace", { find: "1234", replace_with: "00456" })), /in 1 cell.*“Plan \(2026\)” B2/); assert.equal(S().cells.B2, "00456");
  const f = x.w.fetchFn; x.w.fetchFn = async (u, i) => (/setPosition/.test(String(u)) ? new Response(JSON.stringify({ error: { code: "InvalidArgument", message: "no" } }), { status: 400 }) : f(u, i)); const call = toolsOf(x.w); assert.match((await call("excel_add_chart", { path: P, sheet: "First", range: "A1:B3", kind: "line", title: "T" })).text, /^The chart was made, and is called “Chart 1”\. Then it stopped: /);
  const y = await rig({ kind: "work", book: { Sales: { cells: { A1: "N", A2: "a", A3: "b" }, tables: [{ id: "{t}", name: "T", ref: "A1:A3" }] } } }), h = y.w.fetchFn; y.w.fetchFn = async (u, i) => (/filter\/apply/.test(String(u)) ? new Response(JSON.stringify({ error: { code: "InvalidArgument", message: "no" } }), { status: 400 }) : h(u, i)); assert.match((await toolsOf(y.w)("excel_filter", { path: P, where: [{ column: "A", contains: "a" }] })).text, /^The filter that was there is off now\. Then it stopped: /);
});

test("XA10 a chart is where it was asked to be, whatever it hangs on, and made only of the cells that have something", async () => {
  const x = await rig(); assert.match(ok(await x.call("excel_add_chart", { range: "A1:B1048576", kind: "column", place: "H2:O17" })), /from A1:B4 .*at H2:O17/); assert.ok((await x.parts())["xl/charts/chart1.xml"].length < 6000); assert.match(ok(await x.call("excel_details")), /“Chart 1” \(column\), at H2:O17, from Sales!\$B\$1, Sales!\$A\$2:\$A\$4/);
  // openpyxl hangs a chart on one cell and says its size in the drawing.
  const one = (p) => ({ ...p, "xl/drawings/drawing1.xml": p["xl/drawings/drawing1.xml"].replace(/<xdr:to>[\s\S]*?<\/xdr:to>/, "<xdr:ext cx=\"5400000\" cy=\"2700000\"/>").replace(/twoCellAnchor/g, "oneCellAnchor").replace(" editAs=\"oneCell\"", "") }), parts = one(await x.parts()), w = await rig({ cut: () => parts }); ok(await w.call("excel_change_chart", { chart: "Chart 1", place: "J3:P20" })); const d = (await w.parts())["xl/drawings/drawing1.xml"]; assert.match(d, /<xdr:twoCellAnchor[^>]*><xdr:from><xdr:col>9<[\s\S]*<\/xdr:from><xdr:to[^>]*><xdr:col>16<[\s\S]*<\/xdr:twoCellAnchor>/); assert.ok(!/<xdr:ext /.test(d)); assert.match(ok(await w.call("excel_details")), /at J3:P20/);
});

test("XA11 a big sheet, 60,000 rows of words and formulas, is read, sorted, filtered and moved within a Worker's memory", () => {
  const r = spawnSync(process.execPath, ["--max-old-space-size=110", fileURLToPath(new URL("./fixtures/excel-big.mjs", import.meta.url))], { encoding: "utf8", timeout: 110_000 }); assert.equal(r.status, 0, (r.stderr || "").slice(0, 600)); const l = r.stdout.trim().split("\n"); assert.equal(l.length, 8, r.stdout); for (const x of l) assert.doesNotMatch(x, /^\w+: NOT/);
  assert.match(l[3], /Sorted A1:F60000/); assert.match(l[6], /30015 rows are shown, 29984 hidden/); assert.match(l[7], /Made a line chart from D1:E60000/);
});

test("XA12 a note in the sheet's very last cell moves as one cell, and a picture's link to a place in the workbook stays one in a copy", async () => {
  const x = await rig({ rows: [["a"]] }); ok(await x.call("excel_write_note", { cell: "XFD1048576", text: "end" })); const vml = async (w) => Object.entries(await w.parts()).find(([k]) => /\.vml$/.test(k))[1], notes = async (w) => Object.entries(await w.parts()).find(([k]) => /comments\d*\.xml$/.test(k))[1];
  assert.match(await vml(x), /<x:Anchor>16380, 15, 10485\d\d, 10, 16382, 31, 1048575, 9</); no(await x.call("excel_insert", { rows: "3" }), /note in the last rows/); no(await x.call("excel_insert", { columns: "C" }), /note in the last columns/); ok(await x.call("excel_delete_rows", { rows: "3:4" })); assert.match(await notes(x), /ref="XFD1048574"/); assert.match(await vml(x), /<x:Row>1048573</);
  const D = "xl/drawings/drawing1.xml", y = await rig({ cut: (p) => ({ ...p, [S1]: p[S1].replace("</worksheet>", "<drawing xmlns:r=\"" + REL + "\" r:id=\"rId1\"/></worksheet>"), [SR]: link("drawing", "/" + D), [D]: "<xdr:wsDr xmlns:xdr=\"http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing\"/>", "xl/drawings/_rels/drawing1.xml.rels": link("hyperlink", "#Sales!A1"), [CT]: p[CT].replace("</Types>", "<Override PartName=\"/" + D + "\" ContentType=\"application/vnd.openxmlformats-officedocument.drawing+xml\"/></Types>") }) });
  ok(await y.call("excel_copy_sheet", { sheet: "Sales" })); const r = (await y.parts())["xl/drawings/_rels/drawing2.xml.rels"]; assert.match(r, /Target="#Sales!A1"/); assert.doesNotMatch(r, /External/);
});

test("XA13 a workbook saved as “Strict Open XML” is read, and its cells are written; what needs new parts is not done", async () => {
  const own = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v).replaceAll("http://schemas.openxmlformats.org/spreadsheetml/2006/main", "http://purl.oclc.org/ooxml/spreadsheetml/main").replaceAll("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "http://purl.oclc.org/ooxml/officeDocument/relationships")])), x = await rig({ cut: own });
  assert.match(ok(await x.call("excel_read")), /2\tJan\t10/); ok(await x.call("excel_write", { start: "B3", rows: [[31, "=B3*3"]] })); ok(await x.call("excel_add_rows", { rows: [["Apr", 5]] })); const s = (await x.parts())[S1]; assert.match(cell(s, "B3"), /<v>31</); assert.match(cell(s, "A5"), /Apr/); assert.doesNotMatch(Object.values(await x.parts()).join(""), /schemas\.openxmlformats\.org\/(?:spreadsheetml|officeDocument)/);
  no(await x.call("excel_add_chart", { range: "A1:B4", kind: "line" }), /unusual way/); no(await x.call("excel_write", { start: "E1", rows: [["=UNIQUE(A1:A4)"]] }), /unusual way/);
});
