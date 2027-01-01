// A big workbook (60,000 rows of words and sums) changed and read by the Excel tools, in a process with about as much memory as a Cloudflare Worker has:
// node --max-old-space-size=110 test/fixtures/excel-big.mjs. Says what each answered; runs out of memory where a tool takes the whole sheet apart at once. (ms365-excel-audit-0101.test.mjs)
import { microsoft, account, put, toolsOf } from "./graph-rig.mjs";
import { partsOf, zipOf } from "./office-files.mjs";
import { newBook } from "../../src/ms365-book-sheets.mjs";

const N = 60_000, P = "/Big.xlsx", p = await partsOf(await newBook({ name: "Big", rows: [["a"]] })); let rows = "", words = ""; const col = "ABCDEF";
for (let r = 1; r <= N; r++) { rows += "<row r=\"" + r + "\">" + [...col].map((c, i) => (i < 4 ? "<c r=\"" + c + r + "\" t=\"s\"><v>" + ((r - 1) * 4 + i) + "</v></c>" : i === 4 ? "<c r=\"E" + r + "\"><v>" + ((r * 7919) % 10007) + "</v></c>" : "<c r=\"F" + r + "\"><f>E" + r + "*2</f><v>" + 2 * ((r * 7919) % 10007) + "</v></c>")).join("") + "</row>"; for (let i = 0; i < 4; i++) words += "<si><t>Word " + r + " of " + i + "</t></si>"; }
p["xl/worksheets/sheet1.xml"] = p["xl/worksheets/sheet1.xml"].replace(/<sheetData>[\s\S]*<\/sheetData>/, "<sheetData>" + rows + "</sheetData>"); p["xl/sharedStrings.xml"] = "<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">" + words + "</sst>"; rows = words = "";
p["[Content_Types].xml"] = p["[Content_Types].xml"].replace("</Types>", "<Override PartName=\"/xl/sharedStrings.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml\"/></Types>"); p["xl/_rels/workbook.xml.rels"] = p["xl/_rels/workbook.xml.rels"].replace("</Relationships>", "<Relationship Id=\"rIdW\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings\" Target=\"sharedStrings.xml\"/></Relationships>");
const bytes = zipOf(p); for (const k of Object.keys(p)) delete p[k];
for (const [n, a] of [["excel_sheets", {}], ["excel_read", {}], ["excel_find", { find: "Word 777 of 3" }], ["excel_sort", { range: "A1:F60000", by: [{ column: "E" }] }], ["excel_insert", { columns: "B" }], ["excel_insert", { rows: "5" }], ["excel_filter", { where: [{ column: "E", over: 5000 }] }], ["excel_add_chart", { range: "D1:E60000", kind: "line" }]]) {
  const me = account("ana@outlook.test", { kind: "personal" }); put(me, P, bytes); const r = await toolsOf(microsoft(me))(n, { path: P, ...a }); console.log(n + ": " + (r.error ? "NOT " : "") + r.text.slice(0, 120).replace(/\n/g, " "));
}
